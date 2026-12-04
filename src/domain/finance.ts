/**
 * Finanzas personales: formato de dinero, resúmenes del mes, presupuesto,
 * gastos fijos y ahorros. Montos en centavos enteros (sin errores de redondeo).
 *
 * Resumen del mes:
 *   Ingresos  = suma de ingresos con fecha en el mes
 *   Gastos    = suma de gastos con fecha en el mes (incluye gastos fijos pagados)
 *   Ahorrado  = aportaciones − retiros a apartados de ahorro en el mes
 *   Disponible = Ingresos − Gastos − Ahorrado
 */
import { addDays, daysInMonth, diffDays, parseISODate } from './dates';
import type { FinanceCategory, FixedExpense, ISODate, SavingsMove, Transaction } from './types';

const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtShort = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

/** 123456 centavos → "$1,234.56" */
export function money(cents: number, short = false): string {
  const v = cents / 100;
  return short && Number.isInteger(v) ? fmtShort.format(v) : fmt.format(v);
}

/** "1,234.5" / "$1234.50" / "1234" → centavos. null si no es un monto válido. */
export function parseMoney(input: string): number | null {
  const clean = input.replace(/[$\s,]/g, '');
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(clean)) return null;
  const n = Math.round(Number(clean) * 100);
  return Number.isFinite(n) && n > 0 && n < 1e13 ? n : null;
}

/** 'YYYY-MM' del día dado. */
export const monthOf = (d: ISODate) => d.slice(0, 7);

export function monthRange(month: string): { from: ISODate; to: ISODate } {
  const [y, m] = month.split('-').map(Number);
  return { from: `${month}-01`, to: `${month}-${String(daysInMonth(y, m - 1)).padStart(2, '0')}` };
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export function formatMonth(month: string): string {
  const s = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(parseISODate(`${month}-01`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const inMonth = (d: ISODate, month: string) => d.slice(0, 7) === month;

export interface MonthSummary {
  income: number;
  expense: number;
  saved: number;
  available: number;
}

export function monthSummary(tx: Transaction[], moves: SavingsMove[], month: string): MonthSummary {
  let income = 0;
  let expense = 0;
  for (const t of tx) {
    if (!inMonth(t.date, month)) continue;
    if (t.kind === 'income') income += t.amount;
    else expense += t.amount;
  }
  const saved = moves.filter((m) => inMonth(m.date, month)).reduce((n, m) => n + m.amount, 0);
  return { income, expense, saved, available: income - expense - saved };
}

export interface BudgetLine {
  category: FinanceCategory;
  spent: number;
  budget: number;
  /** 0–100+ (puede pasar de 100). null si no hay presupuesto. */
  pct: number | null;
  state: 'ok' | 'near' | 'over' | 'none';
}

/** Gasto por categoría del mes contra su presupuesto. Aviso al 80 %. */
export function budgetLines(categories: FinanceCategory[], tx: Transaction[], month: string): BudgetLine[] {
  const spent = new Map<string, number>();
  for (const t of tx) {
    if (t.kind !== 'expense' || !inMonth(t.date, month)) continue;
    const k = t.categoryId ?? '__none';
    spent.set(k, (spent.get(k) ?? 0) + t.amount);
  }
  return categories
    .filter((c) => c.kind === 'expense' && (!c.archived || spent.has(c.id)))
    .map((c) => {
      const s = spent.get(c.id) ?? 0;
      const pct = c.budget > 0 ? Math.round((s / c.budget) * 100) : null;
      const state: BudgetLine['state'] = pct === null ? 'none' : pct > 100 ? 'over' : pct >= 80 ? 'near' : 'ok';
      return { category: c, spent: s, budget: c.budget, pct, state };
    });
}

/** Fecha de pago de un gasto fijo en un mes (día 31 → último día del mes). */
export function fixedDueDate(f: FixedExpense, month: string): ISODate {
  const [y, m] = month.split('-').map(Number);
  const d = Math.min(Math.max(1, f.day), daysInMonth(y, m - 1));
  return `${month}-${String(d).padStart(2, '0')}`;
}

export interface FixedStatus {
  fixed: FixedExpense;
  due: ISODate;
  paid: Transaction | null;
  state: 'paid' | 'overdue' | 'soon' | 'later';
  daysLeft: number;
}

/** Estado de cada gasto fijo activo en el mes. "soon" = vence en 5 días o menos. */
export function fixedStatuses(fixed: FixedExpense[], tx: Transaction[], month: string, today: ISODate): FixedStatus[] {
  return fixed
    .filter((f) => f.active)
    .map((f) => {
      const due = fixedDueDate(f, month);
      const paid = tx.find((t) => t.fixedId === f.id && inMonth(t.date, month)) ?? null;
      const daysLeft = diffDays(due, today);
      const state: FixedStatus['state'] = paid ? 'paid' : daysLeft < 0 ? 'overdue' : daysLeft <= 5 ? 'soon' : 'later';
      return { fixed: f, due, paid, state, daysLeft };
    })
    .sort((a, b) => (a.state === 'paid' ? 1 : 0) - (b.state === 'paid' ? 1 : 0) || a.due.localeCompare(b.due));
}

export function savingsBalance(moves: SavingsMove[], savingsId: string): number {
  return moves.filter((m) => m.savingsId === savingsId).reduce((n, m) => n + m.amount, 0);
}

/** Gasto diario de los últimos `days` días (para la gráfica del resumen). */
export function dailyExpense(tx: Transaction[], from: ISODate, days: number): { date: ISODate; amount: number }[] {
  const out = Array.from({ length: days }, (_, i) => ({ date: addDays(from, i), amount: 0 }));
  const idx = new Map(out.map((o, i) => [o.date, i]));
  for (const t of tx) {
    if (t.kind !== 'expense') continue;
    const i = idx.get(t.date);
    if (i !== undefined) out[i].amount += t.amount;
  }
  return out;
}
