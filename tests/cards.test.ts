import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, DailyEditDB } from '../src/db/db';
import * as repo from '../src/db/repo';
import { buildBackup, importBackup, parseBackup } from '../src/db/backup';
import {
  installmentCharges,
  installmentStatus,
  monthlyDates,
  payDateFor,
  periodFor,
  periodSummary,
  projection,
  shiftPeriod,
  statementFor,
  statementsPayableIn,
  sheetTotals,
  accumulatedSavings,
} from '../src/domain/finance';
import type { Card } from '../src/domain/types';

beforeEach(async () => {
  await db.delete();
  await db.open();
  await repo.initDatabase();
});

const card = (o: Partial<Card> = {}): Card => ({ id: 'c788', name: 'Classica 788', color: '#9DBBE8', cutDay: 11, payDay: 1, creditLimit: 0, balance: null, balanceDate: null, active: true, order: 0, createdAt: '', updatedAt: '', ...o });

describe('periodos de corte', () => {
  it('corte 11: “Noviembre–Diciembre” = 11 nov → 10 dic', () => {
    const p = periodFor('2026-12-04', 11);
    expect(p).toMatchObject({ start: '2026-11-11', end: '2026-12-10', label: 'Noviembre–Diciembre 2026' });
    expect(periodFor('2026-12-11', 11).start).toBe('2026-12-11');
    expect(periodFor('2027-01-05', 11).label).toBe('Diciembre–Enero 2026–2027');
    expect(shiftPeriod(p, 1, 11).start).toBe('2026-12-11');
    expect(periodFor('2026-12-04', 1)).toMatchObject({ start: '2026-12-01', end: '2026-12-31', label: 'Diciembre 2026' });
  });
  it('días que no existen en meses cortos caen en el último día', () => {
    expect(monthlyDates(31, '2027-02-01', '2027-03-31')).toEqual(['2027-02-28', '2027-03-31']);
  });
});

describe('estados de cuenta', () => {
  it('fecha límite de pago: mismo mes o siguiente', () => {
    expect(payDateFor(card({ cutDay: 11, payDay: 1 }), '2026-12-11')).toBe('2027-01-01');
    expect(payDateFor(card({ cutDay: 11, payDay: 31 }), '2026-11-11')).toBe('2026-11-30');
  });
  it('incluye gastos con la tarjeta, recurrentes y mensualidades dentro de la ventana de corte', async () => {
    const c = await repo.saveCard({ name: 'Classica 788', cutDay: 11, payDay: 1 });
    await repo.addTransaction({ kind: 'expense', amount: 10000, date: '2026-11-12', cardId: c.id, note: 'Súper' });
    await repo.addTransaction({ kind: 'expense', amount: 5000, date: '2026-12-11', cardId: c.id, note: 'Día de corte' });
    await repo.addTransaction({ kind: 'expense', amount: 7000, date: '2026-12-12', cardId: c.id, note: 'Siguiente estado' });
    await repo.addTransaction({ kind: 'expense', amount: 9999, date: '2026-11-20', note: 'Efectivo' });
    await repo.saveFixed({ name: 'Spotify', amount: 13900, day: 8, cardId: c.id });
    await repo.saveInstallment({ name: 'iPhone', monthly: 53733, months: 24, firstDate: '2026-01-12', cardId: c.id });
    const data = { tx: await db.transactions.toArray(), fixed: await db.fixedExpenses.toArray(), installments: await db.installments.toArray() };
    const st = statementFor((await db.cards.get(c.id))!, '2026-12-11', data);
    expect(st.from).toBe('2026-11-12');
    expect(st.pay).toBe('2027-01-01');
    expect(st.lines.map((l) => l.label)).toEqual(['Súper', 'iPhone (11 de 24)', 'Spotify', 'Día de corte']);
    expect(st.total).toBe(10000 + 13900 + 53733 + 5000);
    expect(statementsPayableIn(await db.cards.toArray(), '2026-12-11', '2027-01-10', data)[0].cut).toBe('2026-12-11');
  });
});

describe('meses sin intereses', () => {
  it('mensualidades, “13 de 24” y saldo restante', () => {
    const inst = { id: 'i', name: 'iPhone', monthly: 53733, months: 24, firstDate: '2025-11-12', cardId: null, categoryId: null, note: '', createdAt: '', updatedAt: '' };
    const s = installmentStatus(inst, '2026-12-04');
    expect(s.label).toBe('13 de 24');
    expect(s.remainingAmount).toBe(11 * 53733);
    expect(s.lastDate).toBe('2027-10-12');
    expect(installmentCharges([inst], '2026-11-11', '2026-12-10').map((c) => c.n)).toEqual([13]);
    expect(installmentStatus(inst, '2027-10-12').label).toBe('Liquidada');
  });
});

describe('resumen del periodo y proyección', () => {
  it('ingresos fijos por recibir, cargos fijos, mensualidades y variables', async () => {
    const p = periodFor('2026-12-04', 11);
    const sueldo = await repo.saveFixed({ name: 'Sueldo', kind: 'income', amount: 3085378, day: 15 });
    await repo.saveFixed({ name: 'Telcel', amount: 29900, day: 13 });
    await repo.saveInstallment({ name: 'Liverpool', monthly: 200000, months: 3, firstDate: '2026-11-20' });
    await repo.addTransaction({ kind: 'expense', amount: 47000, date: '2026-11-12', note: 'Alsuper' });
    const data = { tx: await db.transactions.toArray(), fixed: await db.fixedExpenses.toArray(), installments: await db.installments.toArray(), moves: [] };
    let s = periodSummary(p, data);
    expect(s).toMatchObject({ income: 0, incomeExpected: 3085378, fixed: 29900, installments: 200000, variable: 47000 });
    expect(s.left).toBe(3085378 - 29900 - 200000 - 47000);
    await repo.payFixed(sueldo.id, p, '2026-11-15');
    s = periodSummary(p, { ...data, tx: await db.transactions.toArray() });
    expect(s).toMatchObject({ income: 3085378, incomeExpected: 0 });
    const rows = projection(p, 4, 11, { ...data, tx: await db.transactions.toArray(), categories: await db.finCategories.toArray(), cards: [] });
    expect(rows).toHaveLength(4);
    expect(rows[2].installments).toBe(200000); // 3.ª mensualidad (20 ene)
    expect(rows[3].installments).toBe(0); // ya liquidada
    expect(rows[1].income).toBe(3085378); // sueldo esperado
  });
});

describe('datos', () => {
  it('eliminar una tarjeta conserva los movimientos sin tarjeta', async () => {
    const c = await repo.saveCard({ name: 'AMEX', cutDay: 14, payDay: 4 });
    await repo.addTransaction({ kind: 'expense', amount: 100, date: '2026-12-01', cardId: c.id });
    await repo.deleteCard(c.id);
    expect((await db.transactions.toArray())[0].cardId).toBeNull();
  });
  it('respaldo v5 con tarjetas y compras a meses', async () => {
    const c = await repo.saveCard({ name: 'Priority 417', cutDay: 13, payDay: 3 });
    await repo.saveInstallment({ name: 'Liverpool', monthly: 200000, months: 3, firstDate: '2026-11-20', cardId: c.id });
    const json = JSON.stringify(await buildBackup('t'));
    await db.cards.clear();
    await db.installments.clear();
    await importBackup(parseBackup(json), 'merge');
    expect(await db.cards.count()).toBe(1);
    expect((await db.installments.toArray())[0].cardId).toBe(c.id);
  });
  it('migración v4 → v5 añade tarjeta vacía y tipo a lo existente', async () => {
    db.close();
    await Dexie.delete('mig5');
    const v4 = new Dexie('mig5');
    v4.version(1).stores({ tasks: 'id', projects: 'id', categories: 'id, order', tags: 'id, &name', settings: 'key', activity: 'id', meta: 'key' });
    v4.version(2).stores({ customFields: 'id, order', attachments: 'id, taskId, addedAt', files: 'id' });
    v4.version(3).stores({ goals: 'id, status, order', habits: 'id, order', habitLogs: 'id, habitId, date', journal: 'date', tasks: 'id, status, dueDate, projectId, categoryId, completedAt, seriesId, [seriesId+dueDate], *tagIds, updatedAt, goalId' });
    v4.version(4).stores({ finCategories: 'id, order', transactions: 'id, date, categoryId, fixedId', savings: 'id, order', savingsMoves: 'id, savingsId, date', fixedExpenses: 'id, order' });
    await v4.open();
    await v4.table('transactions').add({ id: 't1', kind: 'expense', amount: 500, date: '2026-12-01', categoryId: null, note: 'Café', fixedId: null, createdAt: '', updatedAt: '' });
    await v4.table('fixedExpenses').add({ id: 'f1', name: 'Renta', amount: 800000, day: 1, categoryId: null, active: true, note: '', order: 1, createdAt: '', updatedAt: '' });
    v4.close();
    const v5 = new DailyEditDB('mig5');
    await v5.open();
    expect((await v5.transactions.get('t1'))!).toMatchObject({ note: 'Café', cardId: null });
    expect((await v5.fixedExpenses.get('f1'))!).toMatchObject({ kind: 'expense', cardId: null });
    v5.close();
    await db.open();
  });
});

describe('estado de cuenta del periodo', () => {
  it('cada tarjeta muestra el estado que cubre los gastos del periodo', async () => {
    const a = await repo.saveCard({ name: '788', cutDay: 11, payDay: 1 });
    const b = await repo.saveCard({ name: 'AMEX', cutDay: 14, payDay: 4 });
    const { statementsForPeriod } = await import('../src/domain/finance');
    const sts = statementsForPeriod(await db.cards.toArray(), { start: '2026-11-11', end: '2026-12-10' }, { tx: [], fixed: [], installments: [] });
    expect(sts.find((s) => s.card.id === a.id)!.cut).toBe('2026-12-11');
    expect(sts.find((s) => s.card.id === b.id)!.cut).toBe('2026-12-14');
    expect(sts.find((s) => s.card.id === a.id)!.pay).toBe('2027-01-01');
  });
});

describe('saldos de tarjetas', () => {
  it('saldo estimado = saldo capturado + gastos posteriores; un pago lo reduce', async () => {
    const { cardBalance } = await import('../src/domain/finance');
    const c = await repo.saveCard({ name: '788', cutDay: 11, payDay: 1, creditLimit: 2000000 });
    await repo.setCardBalance(c.id, 1164841, '2026-12-01');
    await repo.addTransaction({ kind: 'expense', amount: 47000, date: '2026-11-30', cardId: c.id }); // antes: ya incluido
    await repo.addTransaction({ kind: 'expense', amount: 10000, date: '2026-12-02', cardId: c.id });
    await repo.addTransaction({ kind: 'expense', amount: 5000, date: '2026-12-03' }); // otra forma de pago
    let b = cardBalance((await db.cards.get(c.id))!, await db.transactions.toArray(), '2026-12-04')!;
    expect(b).toMatchObject({ charges: 10000, estimated: 1174841, available: 2000000 - 1174841 });
    const next = await repo.registerCardPayment(c.id, 600000, '2026-12-04');
    expect(next).toBe(574841);
    b = cardBalance((await db.cards.get(c.id))!, await db.transactions.toArray(), '2026-12-04')!;
    expect(b.estimated).toBe(574841);
    await expect(repo.registerCardPayment(c.id, 100, '2026-11-01')).rejects.toThrow(/anterior/);
  });
});

describe('hoja del periodo (fórmulas del Excel)', () => {
  it('presupuesto, gastos fijos, disponible, ahorro del periodo y acumulado', async () => {
    const inc = await repo.saveFixed({ name: 'Sueldo', amount: 2000000, day: 15, kind: 'income', categoryId: null, cardId: null });
    await repo.saveFixed({ name: 'Internet', amount: 49900, day: 20, kind: 'expense', categoryId: null, cardId: null });
    const nov = periodFor('2026-11-20', 11);
    const dec = shiftPeriod(nov, 1, 11);
    await repo.payFixed(inc.id, nov, '2026-11-15');
    await repo.addTransaction({ kind: 'expense', amount: 100000, date: '2026-11-25', categoryId: null, note: 'Súper', cardId: null });
    await repo.payFixed(inc.id, dec, '2026-12-15');
    await repo.addTransaction({ kind: 'expense', amount: 50000, date: '2026-12-20', categoryId: null, note: 'Cena', cardId: null });
    const data = { tx: await db.transactions.toArray(), fixed: await db.fixedExpenses.toArray(), installments: [], moves: [] };
    const t = sheetTotals(periodSummary(nov, data));
    expect(t).toEqual({ budget: 2000000, fixed: 49900, available: 1950100, variable: 100000, savings: 1850100 });
    // Diciembre: 20,000 − 499 − 500 = 19,001; acumulado = 18,501 + 19,001
    expect(sheetTotals(periodSummary(dec, data)).savings).toBe(1900100);
    expect(accumulatedSavings(dec, 11, data, '2026-12-25')).toBe(1850100 + 1900100);
  });
});
