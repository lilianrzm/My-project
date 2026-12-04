import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, DailyEditDB } from '../src/db/db';
import * as repo from '../src/db/repo';
import { buildBackup, importBackup, parseBackup } from '../src/db/backup';
import { budgetLines, fixedDueDate, fixedStatuses, money, monthSummary, parseMoney, savingsBalance, shiftMonth } from '../src/domain/finance';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await repo.initDatabase();
});

describe('dinero', () => {
  it('formatea y lee montos en centavos sin errores de redondeo', () => {
    expect(money(123456)).toBe('$1,234.56');
    expect(parseMoney('1,234.5')).toBe(123450);
    expect(parseMoney('$0.10')).toBe(10);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('0')).toBeNull();
    // 0.1 + 0.2 en centavos
    expect(parseMoney('0.1')! + parseMoney('0.2')!).toBe(30);
  });
  it('meses', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});

describe('finanzas', () => {
  it('siembra categorías iniciales una sola vez', async () => {
    const n = await db.finCategories.count();
    expect(n).toBeGreaterThan(5);
    await repo.initDatabase();
    expect(await db.finCategories.count()).toBe(n);
  });

  it('resumen del mes: ingresos, gastos, ahorro y disponible', async () => {
    await repo.addTransaction({ kind: 'income', amount: 2000000, date: '2026-12-01', categoryId: 'fin-sueldo' });
    await repo.addTransaction({ kind: 'expense', amount: 350050, date: '2026-12-03', categoryId: 'fin-comida' });
    await repo.addTransaction({ kind: 'expense', amount: 99999, date: '2026-11-30', categoryId: 'fin-comida' });
    const sv = await repo.saveSavings({ name: 'Viaje', target: 1000000 });
    await repo.addSavingsMove(sv.id, 300000, '2026-12-02');
    await repo.addSavingsMove(sv.id, -50000, '2026-12-04');
    const s = monthSummary(await db.transactions.toArray(), await db.savingsMoves.toArray(), '2026-12');
    expect(s).toEqual({ income: 2000000, expense: 350050, saved: 250000, available: 2000000 - 350050 - 250000 });
    expect(savingsBalance(await db.savingsMoves.toArray(), sv.id)).toBe(250000);
  });

  it('no permite retirar más de lo ahorrado', async () => {
    const sv = await repo.saveSavings({ name: 'Emergencias' });
    await repo.addSavingsMove(sv.id, 10000, '2026-12-01');
    await expect(repo.addSavingsMove(sv.id, -20000, '2026-12-02')).rejects.toThrow(/más de lo que llevas/);
  });

  it('presupuesto: aviso al 80 % y excedido', async () => {
    await repo.saveFinanceCategory({ id: 'fin-comida', name: 'Comida y súper', kind: 'expense', budget: 100000 });
    await repo.saveFinanceCategory({ id: 'fin-ocio', name: 'Salidas', kind: 'expense', budget: 100000 });
    await repo.addTransaction({ kind: 'expense', amount: 85000, date: '2026-12-02', categoryId: 'fin-comida' });
    await repo.addTransaction({ kind: 'expense', amount: 120000, date: '2026-12-02', categoryId: 'fin-ocio' });
    const lines = budgetLines(await db.finCategories.toArray(), await db.transactions.toArray(), '2026-12');
    expect(lines.find((l) => l.category.id === 'fin-comida')).toMatchObject({ pct: 85, state: 'near' });
    expect(lines.find((l) => l.category.id === 'fin-ocio')).toMatchObject({ pct: 120, state: 'over' });
    expect(lines.find((l) => l.category.id === 'fin-casa')!.state).toBe('none');
  });

  it('gastos fijos: fecha en meses cortos, estado y pago sin duplicar', async () => {
    const renta = await repo.saveFixed({ name: 'Renta', amount: 800000, day: 31, categoryId: 'fin-casa' });
    expect(fixedDueDate(renta, '2027-02')).toBe('2027-02-28');
    const dic = { start: '2026-12-01', end: '2026-12-31' };
    let st = fixedStatuses([renta], await db.transactions.toArray(), dic, '2026-12-28');
    expect(st[0]).toMatchObject({ state: 'soon', daysLeft: 3 });
    await repo.payFixed(renta.id, dic, '2026-12-28');
    await repo.payFixed(renta.id, dic, '2026-12-29');
    expect(await db.transactions.count()).toBe(1);
    st = fixedStatuses([renta], await db.transactions.toArray(), dic, '2026-12-28');
    expect(st[0].state).toBe('paid');
    expect(fixedStatuses([renta], await db.transactions.toArray(), { start: '2027-01-01', end: '2027-01-31' }, '2027-02-02')[0].state).toBe('overdue');
  });

  it('respaldo v4 incluye finanzas y un respaldo anterior conserva las categorías iniciales', async () => {
    await repo.addTransaction({ kind: 'expense', amount: 5000, date: '2026-12-01', categoryId: 'fin-comida', note: 'Café' });
    const sv = await repo.saveSavings({ name: 'Viaje' });
    await repo.addSavingsMove(sv.id, 1000, '2026-12-01');
    await repo.saveFixed({ name: 'Internet', amount: 49900, day: 10 });
    const json = JSON.stringify(await buildBackup('t'));
    expect(JSON.parse(json).formatVersion).toBe(5);
    await Promise.all([db.transactions.clear(), db.savings.clear(), db.savingsMoves.clear(), db.fixedExpenses.clear()]);
    await importBackup(parseBackup(json), 'merge');
    expect(await db.transactions.count()).toBe(1);
    expect(await db.savingsMoves.count()).toBe(1);
    expect(await db.fixedExpenses.count()).toBe(1);
    await importBackup(parseBackup(json), 'merge');
    expect(await db.savingsMoves.count()).toBe(1);
    const v3 = { format: 'the-daily-edit-backup', formatVersion: 3, data: { tasks: [] } };
    await importBackup(parseBackup(JSON.stringify(v3)), 'replace');
    expect(await db.finCategories.count()).toBeGreaterThan(5);
    expect(await db.transactions.count()).toBe(0);
  });
});

describe('migración v3 → v4', () => {
  it('añade las tablas de finanzas sin tocar lo existente', async () => {
    db.close();
    await Dexie.delete('mig4');
    const v3 = new DailyEditDB('mig4');
    await v3.open();
    await v3.tasks.add({ ...repo.buildTask({ title: 'Conservar' }), id: 'keep' });
    v3.close();
    const v4 = new DailyEditDB('mig4');
    await v4.open();
    expect(v4.verno).toBe(6);
    expect((await v4.tasks.get('keep'))!.title).toBe('Conservar');
    expect(await v4.transactions.count()).toBe(0);
    v4.close();
    await db.open();
  });
});
