/**
 * Vision boards: tableros con fotos, frases y metas.
 * Las fotos se guardan en `visionImages` con el MISMO id que su elemento del tablero.
 */
import { db } from './db';
import { newId, normalizeVisionBoard, normalizeVisionItem } from '../domain/validate';
import type { VisionBoard, VisionImage, VisionItem } from '../domain/types';

const nowTs = () => new Date().toISOString();

export async function saveBoard(b: Partial<VisionBoard> & Pick<VisionBoard, 'title'>): Promise<VisionBoard> {
  const ts = nowTs();
  const existing = b.id ? await db.visionBoards.get(b.id) : undefined;
  const last = existing ? null : await db.visionBoards.orderBy('order').last();
  const board = normalizeVisionBoard({
    intention: '',
    archived: false,
    ...existing,
    ...b,
    id: existing?.id ?? newId(),
    order: existing?.order ?? (last?.order ?? 0) + 1,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.visionBoards.put(board);
  return board;
}

export interface DeletedBoard {
  board: VisionBoard;
  items: VisionItem[];
  images: VisionImage[];
}

/** Elimina un tablero con todo su contenido. Devuelve lo borrado para poder deshacer. */
export async function deleteBoard(id: string): Promise<DeletedBoard | null> {
  return db.transaction('rw', [db.visionBoards, db.visionItems, db.visionImages], async () => {
    const board = await db.visionBoards.get(id);
    if (!board) return null;
    const items = await db.visionItems.where('boardId').equals(id).toArray();
    const images = (await db.visionImages.bulkGet(items.map((i) => i.id))).filter((x): x is VisionImage => !!x);
    await db.visionImages.bulkDelete(items.map((i) => i.id));
    await db.visionItems.bulkDelete(items.map((i) => i.id));
    await db.visionBoards.delete(id);
    return { board, items, images };
  });
}

export async function restoreBoard(d: DeletedBoard): Promise<void> {
  await db.transaction('rw', [db.visionBoards, db.visionItems, db.visionImages], async () => {
    await db.visionBoards.put(d.board);
    await db.visionItems.bulkPut(d.items);
    await db.visionImages.bulkPut(d.images);
  });
}

async function nextOrder(boardId: string): Promise<number> {
  const items = await db.visionItems.where('boardId').equals(boardId).toArray();
  return items.reduce((m, i) => Math.max(m, i.order), 0) + 1;
}

/** Agrega una foto (ya preparada) al tablero. */
export async function addVisionImage(boardId: string, blob: Blob, opts: { text?: string; size?: VisionItem['size'] } = {}): Promise<VisionItem> {
  return db.transaction('rw', [db.visionBoards, db.visionItems, db.visionImages], async () => {
    if (!(await db.visionBoards.get(boardId))) throw new Error('El tablero ya no existe.');
    const ts = nowTs();
    const item = normalizeVisionItem({
      id: newId(),
      boardId,
      kind: 'image',
      text: opts.text ?? '',
      size: opts.size ?? 'medium',
      mime: blob.type || 'image/jpeg',
      order: await nextOrder(boardId),
      createdAt: ts,
      updatedAt: ts,
    });
    await db.visionImages.put({ id: item.id, blob });
    await db.visionItems.put(item);
    return item;
  });
}

/** Crea o actualiza una frase, una meta o el pie/tamaño de una foto. */
export async function saveVisionItem(i: Partial<VisionItem> & Pick<VisionItem, 'boardId' | 'kind'>): Promise<VisionItem> {
  const ts = nowTs();
  const existing = i.id ? await db.visionItems.get(i.id) : undefined;
  const item = normalizeVisionItem({
    text: '',
    size: 'medium',
    ...existing,
    ...i,
    id: existing?.id ?? newId(),
    order: existing?.order ?? (await nextOrder(i.boardId)),
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.visionItems.put(item);
  return item;
}

export async function deleteVisionItem(id: string): Promise<{ item: VisionItem; image: VisionImage | null } | null> {
  return db.transaction('rw', [db.visionItems, db.visionImages], async () => {
    const item = await db.visionItems.get(id);
    if (!item) return null;
    const image = (await db.visionImages.get(id)) ?? null;
    await db.visionImages.delete(id);
    await db.visionItems.delete(id);
    return { item, image };
  });
}

export async function restoreVisionItem(d: { item: VisionItem; image: VisionImage | null }): Promise<void> {
  await db.transaction('rw', [db.visionItems, db.visionImages], async () => {
    if (d.image) await db.visionImages.put(d.image);
    await db.visionItems.put(d.item);
  });
}

/** Mueve un elemento antes (-1) o después (+1) en su tablero. */
export async function moveVisionItem(id: string, dir: -1 | 1): Promise<void> {
  await db.transaction('rw', [db.visionItems], async () => {
    const item = await db.visionItems.get(id);
    if (!item) return;
    const list = (await db.visionItems.where('boardId').equals(item.boardId).toArray()).sort((a, b) => a.order - b.order);
    const idx = list.findIndex((x) => x.id === id);
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    const ts = nowTs();
    await db.visionItems.bulkPut(list.map((x, k) => ({ ...x, order: k + 1, updatedAt: x.id === id || k === idx || k === j ? ts : x.updatedAt })));
  });
}
