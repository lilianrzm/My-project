import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import * as repo from '../src/db/repo';
import { buildBackup, importBackup, parseBackup } from '../src/db/backup';
import { addDays, todayISO } from '../src/domain/dates';
import { goalCoach, goalDelta, goalPace, goalSeries, goalsForYear, monthActivity, planningYear, yearProgress } from '../src/domain/goals';
import { normalizeGoal, normalizeSettings } from '../src/domain/validate';
import type { Goal, Task } from '../src/domain/types';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await repo.initDatabase();
});

const goal = (o: Partial<Goal> = {}): Goal =>
  normalizeGoal({ id: 'g1', title: 'Leer 24 libros', kind: 'count', target: 24, current: 0, unit: 'libros', createdAt: '2027-01-01T12:00:00.000Z', ...o });

describe('¿voy a tiempo?', () => {
  it('compara tu avance con el ritmo que necesitas', () => {
    const base = { startDate: '2027-01-01', dueDate: '2027-12-31' };
    // A mitad de año (≈50 %): 12 de 24 = a tiempo
    expect(goalPace(goal({ ...base, current: 12 }), [], '2027-07-02').status).toBe('ontrack');
    // 18 de 24 = por delante
    expect(goalPace(goal({ ...base, current: 18 }), [], '2027-07-02').status).toBe('ahead');
    // 4 de 24 = necesita un empujón, y dice cuánto
    const behind = goalPace(goal({ ...base, current: 4 }), [], '2027-07-02');
    expect(behind.status).toBe('behind');
    expect(behind.expectedPct).toBe(50);
    expect(behind.needLabel).toBe('~3.4 libros al mes');
    expect(goalPace(goal({ ...base, current: 4, target: 100 }), [], '2027-07-02').needLabel).toBe('~3.7 libros por semana');
  });

  it('los primeros días no juzga, y antes de empezar lo dice', () => {
    const g = goal({ startDate: '2027-01-01', dueDate: '2027-12-31' });
    expect(goalPace(g, [], '2027-01-04').status).toBe('ontrack');
    const before = goalPace(g, [], '2026-12-28');
    expect(before.status).toBe('notStarted');
    expect(before.message).toBe('Empieza el 1 ene');
  });

  it('sin fecha, sin pasos, pasada de fecha y lograda', () => {
    expect(goalPace(goal(), [], '2027-03-01').status).toBe('noDate');
    expect(goalPace(goal({ kind: 'tasks' }), [], '2027-03-01').status).toBe('noSteps');
    expect(goalPace(goal({ dueDate: '2027-02-01' }), [], '2027-03-01').status).toBe('overdue');
    expect(goalPace(goal({ status: 'achieved' }), [], '2027-03-01').status).toBe('done');
  });

  it('metas con pasos: cuenta los pasos que faltan', () => {
    const g = goal({ id: 'g2', kind: 'tasks', startDate: '2027-01-01', dueDate: '2027-12-31' });
    const t = (id: string, status: Task['status'], completedAt: string | null = null) => ({ id, goalId: 'g2', status, completedAt }) as Task;
    const tasks = [t('a', 'completed', '2027-02-10T10:00:00Z'), t('b', 'open'), t('c', 'open'), t('d', 'open')];
    const p = goalPace(g, tasks, '2027-07-02');
    expect(p.actualPct).toBe(25);
    expect(p.status).toBe('behind');
    expect(p.remaining).toBe(3);
    expect(goalSeries(g, tasks).map((x) => x.pct)).toEqual([0, 25]);
    expect(goalDelta(g, tasks, '2027-02-08', '2027-02-14')).toBe(1);
  });
});

describe('historial de avance', () => {
  it('guarda el punto de partida y un valor por día', async () => {
    const g = await repo.createGoal({ title: 'Correr 100 km', kind: 'count', target: 100, unit: 'km' });
    expect(g.log).toEqual([{ date: addDays(todayISO(), -1), value: 0 }]);
    await repo.updateGoal(g.id, { current: 5 });
    await repo.updateGoal(g.id, { current: 8 });
    const saved = (await db.goals.get(g.id))!;
    expect(saved.log).toEqual([
      { date: addDays(todayISO(), -1), value: 0 },
      { date: todayISO(), value: 8 },
    ]);
    // El avance de esta semana cuenta desde el punto de partida
    expect(goalDelta(saved, [], addDays(todayISO(), -6), todayISO())).toBe(8);
    expect(goalSeries(saved, []).at(-1)!.pct).toBe(8);
  });

  it('una meta antigua sin historial empieza a registrarlo al avanzar', async () => {
    const g = await repo.createGoal({ title: 'Ahorrar', kind: 'count', target: 1000, current: 300 });
    await db.goals.put({ ...g, log: [] });
    await repo.updateGoal(g.id, { current: 350 });
    const saved = (await db.goals.get(g.id))!;
    expect(saved.log.map((e) => e.value)).toEqual([300, 350]);
    expect(goalDelta(saved, [], todayISO(), todayISO())).toBe(50);
  });

  it('el historial se limpia al importar (fechas inválidas y duplicados)', () => {
    const g = normalizeGoal({ id: 'x', title: 'X', kind: 'count', log: [{ date: '2027-01-02', value: 3 }, { date: 'nope', value: 1 }, { date: '2027-01-01', value: 1 }, { date: '2027-01-02', value: 4 }] });
    expect(g.log).toEqual([
      { date: '2027-01-01', value: 1 },
      { date: '2027-01-02', value: 4 },
    ]);
  });
});

describe('para que se cumpla', () => {
  it('detecta lo que le falta a una meta', () => {
    const g = goal({ id: 'g3', kind: 'tasks' });
    const missing = goalCoach(g, [], [], '2027-03-01').filter((c) => !c.ok).map((c) => c.missing);
    expect(missing).toEqual(['un porqué', 'sus primeros pasos', 'una fecha', 'un hábito que te acerque']);
    const strong = goal({ why: 'Porque me calma', dueDate: '2027-12-31' });
    const habit = { id: 'h', goalId: strong.id, archived: false } as never;
    expect(goalCoach(strong, [], [habit], '2027-03-01').every((c) => c.ok)).toBe(true);
  });
});

describe('Mi año', () => {
  it('en diciembre ya muestra el año siguiente', () => {
    expect(planningYear('2026-12-28')).toBe(2027);
    expect(planningYear('2027-03-10')).toBe(2027);
  });

  it('avance del año y días para empezar', () => {
    expect(yearProgress(2027, '2026-12-28')).toMatchObject({ pct: 0, daysToStart: 4 });
    expect(yearProgress(2027, '2027-07-02').pct).toBe(50);
    expect(yearProgress(2027, '2027-12-31')).toMatchObject({ pct: 100, daysLeft: 0 });
  });

  it('metas del año por su fecha, y constancia por mes', () => {
    const a = goal({ id: 'a', dueDate: '2027-12-31', log: [{ date: '2027-01-05', value: 1 }, { date: '2027-01-20', value: 2 }, { date: '2027-03-02', value: 3 }] });
    const b = goal({ id: 'b', dueDate: '2026-12-31' });
    const c = goal({ id: 'c', startDate: '2027-01-01' });
    expect(goalsForYear([a, b, c], 2027).map((g) => g.id)).toEqual(['a', 'c']);
    const habit = { id: 'h', goalId: 'a', archived: false } as never;
    const months = monthActivity(2027, [a], [], [habit], [{ id: 'h:2027-03-03', habitId: 'h', date: '2027-03-03', at: '' }]);
    expect(months[0]).toBe(1);
    expect(months[2]).toBe(2);
  });

  it('guarda tu palabra del año en los ajustes y viaja en la copia', async () => {
    await repo.saveYearPlan(2027, { word: 'Calma', intention: 'Con energía' });
    const backup = await buildBackup('test');
    expect(backup.data.settings.years['2027']).toEqual({ word: 'Calma', intention: 'Con energía' });
    expect(normalizeSettings({ years: { '2027': { word: '', intention: '' }, abc: { word: 'x' } } }).years).toEqual({});
  });
});

describe('hábitos ligados a metas', () => {
  it('eliminar la meta suelta sus hábitos y deshacer los vuelve a ligar', async () => {
    const g = await repo.createGoal({ title: 'Leer', kind: 'count', target: 12 });
    const h = await repo.createHabit({ title: 'Leer 20 minutos', goalId: g.id });
    const d = await repo.deleteGoal(g.id);
    expect((await db.habits.get(h.id))!.goalId).toBeNull();
    await repo.restoreGoal(d!);
    expect((await db.habits.get(h.id))!.goalId).toBe(g.id);
  });

  it('al importar, un hábito ligado a una meta que no viene se suelta', async () => {
    const g = await repo.createGoal({ title: 'Leer', kind: 'count', target: 12 });
    await repo.createHabit({ title: 'Leer 20 minutos', goalId: g.id });
    const backup = await buildBackup('test');
    backup.data.goals = [];
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.data.habits[0].goalId).toBeNull();
    await importBackup(parsed, 'replace');
    expect((await db.habits.toArray())[0].goalId).toBeNull();
  });
});

describe('estilos de la app (4.0)', () => {
  it('una apariencia guardada antes de 4.0 abre en Amanecer y conserva lo demás', () => {
    const a = normalizeSettings({ appearance: { font: 'diary', palette: 'paper', radius: 'soft' } }).appearance;
    expect(a).toEqual({ style: 'amanecer', font: 'diary', palette: 'paper', radius: 'soft' });
  });
  it('acepta los cuatro estilos y descarta valores desconocidos', () => {
    for (const style of ['amanecer', 'bloques', 'noche', 'clasico']) expect(normalizeSettings({ appearance: { style } }).appearance.style).toBe(style);
    expect(normalizeSettings({ appearance: { style: 'neón' } }).appearance.style).toBe('amanecer');
  });
});
