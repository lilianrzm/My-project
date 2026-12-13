import { beforeEach, describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { db } from '../src/db/db';
import * as repo from '../src/db/repo';
import * as vision from '../src/db/vision';
import { buildBackup, buildZipBackup, importBackup, parseBackup, parseBackupFile, restorePreImportSnapshot } from '../src/db/backup';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await repo.initDatabase();
});

const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])], { type: 'image/png' });

describe('vision boards', () => {
  it('crea un tablero con foto, frase y meta; ordena, quita y deshace', async () => {
    const b = await vision.saveBoard({ title: 'Mi 2027', intention: 'Calma y aventura' });
    const photo = await vision.addVisionImage(b.id, png(), { text: 'Japón' });
    const quote = await vision.saveVisionItem({ boardId: b.id, kind: 'quote', text: 'Lo que siembras con calma, florece.' });
    const g = await repo.createGoal({ title: 'Correr 10 km', kind: 'check' });
    const goalItem = await vision.saveVisionItem({ boardId: b.id, kind: 'goal', goalId: g.id, size: 'large' });
    const order = async () => (await db.visionItems.where('boardId').equals(b.id).toArray()).sort((x, y) => x.order - y.order).map((i) => i.id);
    expect(await order()).toEqual([photo.id, quote.id, goalItem.id]);
    await vision.moveVisionItem(goalItem.id, -1);
    expect(await order()).toEqual([photo.id, goalItem.id, quote.id]);
    expect((await db.visionImages.get(photo.id))!.blob.type).toBe('image/png');

    await expect(vision.saveVisionItem({ boardId: b.id, kind: 'quote', text: '  ' })).rejects.toThrow(/frase/);

    const d = await vision.deleteVisionItem(photo.id);
    expect(await db.visionImages.count()).toBe(0);
    await vision.restoreVisionItem(d!);
    expect(await db.visionImages.count()).toBe(1);

    const del = await vision.deleteBoard(b.id);
    expect(await db.visionItems.count()).toBe(0);
    expect(await db.visionImages.count()).toBe(0);
    await vision.restoreBoard(del!);
    expect(await db.visionItems.count()).toBe(3);
    expect(await db.visionImages.count()).toBe(1);
  });

  it('el respaldo ZIP lleva las fotos y el JSON avisa que no', async () => {
    const b = await vision.saveBoard({ title: 'Casa' });
    const photo = await vision.addVisionImage(b.id, png());
    await vision.saveVisionItem({ boardId: b.id, kind: 'quote', text: 'Hogar' });

    const zip = await buildZipBackup('t');
    expect(Object.keys(unzipSync(new Uint8Array(await zip.arrayBuffer())))).toContain(`vision/${photo.id}`);

    const json = parseBackup(JSON.stringify(await buildBackup('t')));
    expect(json.data.visionBoards).toHaveLength(1);
    expect(json.warnings.join(' ')).toMatch(/foto/);

    // Reemplazo desde el ZIP en un dispositivo "vacío"
    await db.visionBoards.clear();
    await db.visionItems.clear();
    await db.visionImages.clear();
    const parsed = await parseBackupFile(new File([zip], 'r.zip', { type: 'application/zip' }));
    await importBackup(parsed, 'replace');
    expect(await db.visionItems.count()).toBe(2);
    const blob = (await db.visionImages.get(photo.id))!.blob;
    expect(new Uint8Array(await blob.arrayBuffer())[0]).toBe(137);

    // JSON sin la foto en un dispositivo que no la tiene: la foto se omite, la frase se queda
    await db.visionImages.clear();
    await importBackup(json, 'replace');
    expect((await db.visionItems.toArray()).map((i) => i.kind)).toEqual(['quote']);
    // y se puede volver atrás
    expect(await restorePreImportSnapshot()).toBe(true);
  });

  it('fusionar no duplica y conserva lo más reciente', async () => {
    const b = await vision.saveBoard({ title: 'Viajes' });
    const q = await vision.saveVisionItem({ boardId: b.id, kind: 'quote', text: 'Antes' });
    const backup = parseBackup(JSON.stringify(await buildBackup('t')));
    await new Promise((r) => setTimeout(r, 5));
    await vision.saveVisionItem({ ...q, text: 'Después' });
    await importBackup(backup, 'merge');
    expect(await db.visionItems.count()).toBe(1);
    expect((await db.visionItems.get(q.id))!.text).toBe('Después');
  });
});
