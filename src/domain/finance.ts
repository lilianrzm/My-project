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
import { addDays, addMonthsAnchored, daysInMonth, diffDays, parseISODate } from './dates';
import type { Card, FinanceCategory, FixedExpense, Installment, ISODate, SavingsMove, Transaction } from './types';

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

/** Estado de cada recurrente activo en el periodo. "soon" = vence en 5 días o menos. */
export function fixedStatuses(fixed: FixedExpense[], tx: Transaction[], range: { start: ISODate; end: ISODate }, today: ISODate): FixedStatus[] {
  return fixed
    .filter((f) => f.active)
    .map((f) => {
      const due = monthlyDates(f.day, range.start, range.end)[0] ?? range.end;
      const paid = tx.find((t) => t.fixedId === f.id && t.date >= range.start && t.date <= range.end) ?? null;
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

/* ================================================================== */
/* Periodos de corte, tarjetas, meses sin intereses y proyección        */
/* ================================================================== */
/*
 * PERIODO: va de tu día de corte a la víspera del siguiente corte.
 *   Con corte el 11: “Noviembre–Diciembre” = 11 nov → 10 dic.
 *   Con corte el 1 equivale al mes calendario.
 * ESTADO DE CUENTA de una tarjeta: cargos del día siguiente a su corte anterior
 *   hasta su corte (incluido). Se paga en su día límite: el mismo mes del corte si
 *   el día de pago es mayor que el de corte; si no, el mes siguiente.
 * MESES SIN INTERESES: una mensualidad por mes desde la fecha del primer cargo,
 *   el mismo día (en meses cortos, el último día).
 */

export interface Period {
  /** Fecha de inicio: identifica el periodo. */
  key: ISODate;
  start: ISODate;
  end: ISODate;
  label: string;
}

const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function dayOf(y: number, m0: number, day: number): ISODate {
  const d = Math.min(day, daysInMonth(y, m0));
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function periodStarting(start: ISODate, cutDay: number): Period {
  const [y, m] = start.split('-').map(Number);
  const nextStart = addMonthsAnchored(start, 1, cutDay);
  const end = addDays(nextStart, -1);
  const [ey, em] = end.split('-').map(Number);
  const label =
    cutDay <= 1
      ? `${MONTH_NAMES[m - 1]} ${y}`
      : `${MONTH_NAMES[m - 1]}–${MONTH_NAMES[em - 1]}${ey !== y ? ` ${y}–${ey}` : ` ${ey}`}`;
  return { key: start, start, end, label };
}

/** Periodo que contiene una fecha. */
export function periodFor(date: ISODate, cutDay: number): Period {
  const [y, m, d] = date.split('-').map(Number);
  const c = Math.max(1, Math.min(28, cutDay));
  const start = d >= c ? dayOf(y, m - 1, c) : m === 1 ? dayOf(y - 1, 11, c) : dayOf(y, m - 2, c);
  return periodStarting(start, c);
}

export function shiftPeriod(p: Period, n: number, cutDay: number): Period {
  return periodStarting(addMonthsAnchored(p.start, n, Math.max(1, Math.min(28, cutDay))), cutDay);
}

export const inRange = (d: ISODate, from: ISODate, to: ISODate) => d >= from && d <= to;

/** Fechas en que cae un día-del-mes dentro de un rango (p. ej. cargo recurrente el día 31). */
export function monthlyDates(day: number, from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let [y, m] = from.split('-').map(Number);
  m -= 1;
  for (let i = 0; i < 400; i++) {
    const d = dayOf(y, m, day);
    if (d > to) break;
    if (d >= from) out.push(d);
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return out;
}

/* ---------- Meses sin intereses ---------- */

export interface InstallmentCharge {
  installment: Installment;
  /** Número de mensualidad (1 … months). */
  n: number;
  date: ISODate;
  amount: number;
}

export function installmentDate(inst: Installment, k: number): ISODate {
  const anchor = Number(inst.firstDate.slice(8, 10));
  return addMonthsAnchored(inst.firstDate, k, anchor);
}

export function installmentCharges(list: Installment[], from: ISODate, to: ISODate): InstallmentCharge[] {
  const out: InstallmentCharge[] = [];
  for (const inst of list) {
    for (let k = 0; k < inst.months; k++) {
      const date = installmentDate(inst, k);
      if (date > to) break;
      if (date >= from) out.push({ installment: inst, n: k + 1, date, amount: inst.monthly });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface InstallmentStatus {
  installment: Installment;
  paid: number;
  remaining: number;
  remainingAmount: number;
  lastDate: ISODate;
  /** Texto como en tu Excel: "13 de 24". */
  label: string;
}

export function installmentStatus(inst: Installment, today: ISODate): InstallmentStatus {
  let paid = 0;
  for (let k = 0; k < inst.months; k++) if (installmentDate(inst, k) <= today) paid++;
  const remaining = inst.months - paid;
  return {
    installment: inst,
    paid,
    remaining,
    remainingAmount: remaining * inst.monthly,
    lastDate: installmentDate(inst, inst.months - 1),
    label: paid === 0 ? `Empieza el ${inst.firstDate.split('-').reverse().join('/')}` : remaining === 0 ? 'Liquidada' : `${paid} de ${inst.months}`,
  };
}

/* ---------- Estados de cuenta por tarjeta ---------- */

export interface StatementLine {
  date: ISODate;
  label: string;
  amount: number;
  source: 'tx' | 'fixed' | 'msi';
}

export interface Statement {
  card: Card;
  /** Primer día incluido (día siguiente al corte anterior). */
  from: ISODate;
  /** Fecha de corte (incluida). */
  cut: ISODate;
  /** Fecha límite de pago. */
  pay: ISODate;
  total: number;
  lines: StatementLine[];
}

export function payDateFor(card: Card, cut: ISODate): ISODate {
  const [y, m] = cut.split('-').map(Number);
  const sameMonth = card.payDay > card.cutDay;
  const y2 = sameMonth ? y : m === 12 ? y + 1 : y;
  const m0 = sameMonth ? m - 1 : m === 12 ? 0 : m;
  return dayOf(y2, m0, card.payDay);
}

export function statementFor(
  card: Card,
  cut: ISODate,
  data: { tx: Transaction[]; fixed: FixedExpense[]; installments: Installment[] },
): Statement {
  const prevCut = addMonthsAnchored(cut, -1, card.cutDay);
  const from = addDays(prevCut, 1);
  const lines: StatementLine[] = [];
  for (const t of data.tx) {
    if (t.kind === 'expense' && t.cardId === card.id && inRange(t.date, from, cut)) {
      lines.push({ date: t.date, label: t.note || 'Gasto', amount: t.amount, source: 'tx' });
    }
  }
  // Cargos recurrentes aún no registrados como pagados en esa ventana
  for (const f of data.fixed) {
    if (!f.active || f.kind !== 'expense' || f.cardId !== card.id) continue;
    for (const d of monthlyDates(f.day, from, cut)) {
      const registered = data.tx.some((t) => t.fixedId === f.id && inRange(t.date, from, cut));
      if (!registered) lines.push({ date: d, label: f.name, amount: f.amount, source: 'fixed' });
    }
  }
  for (const c of installmentCharges(data.installments.filter((i) => i.cardId === card.id), from, cut)) {
    lines.push({ date: c.date, label: `${c.installment.name} (${c.n} de ${c.installment.months})`, amount: c.amount, source: 'msi' });
  }
  lines.sort((a, b) => a.date.localeCompare(b.date));
  return { card, from, cut, pay: payDateFor(card, cut), total: lines.reduce((n, l) => n + l.amount, 0), lines };
}

/** Estados de cuenta cuyo corte cae dentro del rango. */
export function statementsCutIn(cards: Card[], from: ISODate, to: ISODate, data: Parameters<typeof statementFor>[2]): Statement[] {
  return cards
    .filter((c) => c.active)
    .flatMap((c) => monthlyDates(c.cutDay, from, to).map((cut) => statementFor(c, cut, data)))
    .sort((a, b) => a.cut.localeCompare(b.cut));
}

/** Estados de cuenta que hay que PAGAR dentro del rango (su fecha límite cae ahí). */
export function statementsPayableIn(cards: Card[], from: ISODate, to: ISODate, data: Parameters<typeof statementFor>[2]): Statement[] {
  const out: Statement[] = [];
  for (const c of cards.filter((x) => x.active)) {
    // El corte que se paga en el rango está entre 2 meses antes y el final del rango
    for (const cut of monthlyDates(c.cutDay, addMonthsAnchored(from, -2, 1), to)) {
      const st = statementFor(c, cut, data);
      if (inRange(st.pay, from, to)) out.push(st);
    }
  }
  return out.sort((a, b) => a.pay.localeCompare(b.pay));
}

/* ---------- Resumen del periodo ---------- */

export interface PeriodSummary {
  /** Ingresos ya registrados. */
  income: number;
  /** Ingresos fijos del periodo que aún no registras. */
  incomeExpected: number;
  /** Cargos recurrentes del periodo (pagados o por pagar). */
  fixed: number;
  /** Mensualidades de compras a meses que caen en el periodo. */
  installments: number;
  /** Gastos registrados que no son cargos recurrentes. */
  variable: number;
  /** Aportaciones − retiros a apartados. */
  saved: number;
  /** Lo que queda: ingresos (+ por recibir) − fijos − mensualidades − variables − ahorro. */
  left: number;
}

export function periodSummary(
  p: Period,
  data: { tx: Transaction[]; fixed: FixedExpense[]; installments: Installment[]; moves: SavingsMove[] },
): PeriodSummary {
  let income = 0;
  let variable = 0;
  for (const t of data.tx) {
    if (!inRange(t.date, p.start, p.end)) continue;
    if (t.kind === 'income') {
      if (!t.fixedId) income += t.amount;
    } else if (!t.fixedId) variable += t.amount;
  }
  let fixed = 0;
  let incomeExpected = 0;
  for (const f of data.fixed) {
    if (!f.active && !data.tx.some((t) => t.fixedId === f.id && inRange(t.date, p.start, p.end))) continue;
    for (const d of monthlyDates(f.day, p.start, p.end)) {
      void d;
      const paid = data.tx.find((t) => t.fixedId === f.id && inRange(t.date, p.start, p.end));
      if (f.kind === 'income') {
        if (paid) income += paid.amount;
        else if (f.active) incomeExpected += f.amount;
      } else fixed += paid ? paid.amount : f.active ? f.amount : 0;
    }
  }
  const installments = installmentCharges(data.installments, p.start, p.end).reduce((n, c) => n + c.amount, 0);
  const saved = data.moves.filter((m) => inRange(m.date, p.start, p.end)).reduce((n, m) => n + m.amount, 0);
  return { income, incomeExpected, fixed, installments, variable, saved, left: income + incomeExpected - fixed - installments - variable - saved };
}

/* ---------- Proyección ---------- */

export interface ProjectionRow {
  period: Period;
  income: number;
  fixed: number;
  installments: number;
  /** Gasto variable estimado (presupuesto o promedio) o real si el periodo ya pasó. */
  variable: number;
  variableIsEstimate: boolean;
  left: number;
  cardPayments: number;
}

/**
 * Proyección de los próximos periodos.
 *  - Ingresos: los ingresos fijos (o lo registrado, si ya lo hay).
 *  - Cargos fijos y mensualidades: los programados.
 *  - Gasto variable: suma de presupuestos por categoría; si no hay presupuestos,
 *    promedio de los 3 periodos anteriores; en el periodo actual, el mayor entre
 *    lo ya gastado y esa estimación.
 */
export function projection(
  current: Period,
  count: number,
  cutDay: number,
  data: { tx: Transaction[]; fixed: FixedExpense[]; installments: Installment[]; moves: SavingsMove[]; categories: FinanceCategory[]; cards: Card[] },
): ProjectionRow[] {
  const budgets = data.categories.filter((c) => c.kind === 'expense' && !c.archived).reduce((n, c) => n + c.budget, 0);
  const past = [1, 2, 3].map((i) => periodSummary(shiftPeriod(current, -i, cutDay), data).variable).filter((v) => v > 0);
  const avg = past.length ? Math.round(past.reduce((a, b) => a + b, 0) / past.length) : 0;
  const estimate = budgets > 0 ? budgets : avg;
  const rows: ProjectionRow[] = [];
  for (let i = 0; i < count; i++) {
    const p = shiftPeriod(current, i, cutDay);
    const s = periodSummary(p, data);
    const variable = i === 0 ? Math.max(s.variable, estimate) : Math.max(s.variable, estimate);
    const income = s.income + s.incomeExpected;
    const cardPayments = statementsPayableIn(data.cards, p.start, p.end, data).reduce((n, st) => n + st.total, 0);
    rows.push({
      period: p,
      income,
      fixed: s.fixed,
      installments: s.installments,
      variable,
      variableIsEstimate: variable !== s.variable,
      left: income - s.fixed - s.installments - variable,
      cardPayments,
    });
  }
  return rows;
}

/**
 * Estado de cuenta de cada tarjeta que corresponde a los gastos del periodo:
 * el que tiene más días en común con el periodo (p. ej. periodo 11 nov–10 dic,
 * tarjeta con corte el 11 → estado que corta el 11 dic; corte el 14 → el 14 dic).
 */
export function statementsForPeriod(cards: Card[], p: { start: ISODate; end: ISODate }, data: Parameters<typeof statementFor>[2]): Statement[] {
  const overlap = (a1: ISODate, a2: ISODate) => {
    const s = a1 > p.start ? a1 : p.start;
    const e = a2 < p.end ? a2 : p.end;
    return s > e ? 0 : diffDays(e, s) + 1;
  };
  const out: Statement[] = [];
  for (const c of cards.filter((x) => x.active)) {
    let best: Statement | null = null;
    let bestDays = -1;
    for (const cut of monthlyDates(c.cutDay, p.start, addMonthsAnchored(p.end, 1, 28))) {
      const st = statementFor(c, cut, data);
      const days = overlap(st.from, st.cut);
      if (days > bestDays) {
        best = st;
        bestDays = days;
      }
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.cut.localeCompare(b.cut));
}

/* ---------- Saldos de tarjetas ---------- */

export interface CardBalance {
  /** Saldo que capturaste (según tu banco). */
  base: number;
  since: ISODate;
  /** Gastos con la tarjeta registrados después de esa fecha (hasta hoy). */
  charges: number;
  /** Saldo estimado hoy = saldo capturado + gastos registrados después. */
  estimated: number;
  /** Límite − saldo estimado (null si no indicaste límite). */
  available: number | null;
}

/**
 * Saldo estimado de una tarjeta: el saldo que capturaste más los gastos que registraste
 * con ella DESPUÉS de esa fecha y hasta hoy. Los pagos a la tarjeta se registran
 * actualizando el saldo (quedan como nuevo saldo con su fecha).
 * Los cargos recurrentes y mensualidades solo cuentan cuando los registras como movimiento.
 */
export function cardBalance(card: Card, tx: Transaction[], today: ISODate): CardBalance | null {
  if (card.balance === null || card.balance === undefined || !card.balanceDate) return null;
  const charges = tx
    .filter((t) => t.kind === 'expense' && t.cardId === card.id && t.date > card.balanceDate! && t.date <= today)
    .reduce((n, t) => n + t.amount, 0);
  const estimated = card.balance + charges;
  return {
    base: card.balance,
    since: card.balanceDate,
    charges,
    estimated,
    available: card.creditLimit > 0 ? card.creditLimit - estimated : null,
  };
}

/* ---------- Hoja del periodo (como el control en Excel) ---------- */

/**
 * Como en la hoja de Excel:
 *   Presupuesto            = ingresos del periodo (registrados + fijos por recibir)
 *   Gastos fijos           = cargos recurrentes + mensualidades de meses sin intereses
 *   Presupuesto disponible = Presupuesto − Gastos fijos
 *   Ahorro del periodo     = Presupuesto disponible − Gastos variables
 *   Ahorro acumulado       = suma del ahorro de todos los periodos hasta este
 *                            (en periodos pasados solo cuentan los ingresos registrados)
 * Lo que mandas a apartados es un destino de tu ahorro: no se resta aquí.
 */
export interface SheetTotals {
  budget: number;
  fixed: number;
  available: number;
  variable: number;
  savings: number;
}

export function sheetTotals(s: PeriodSummary, includeExpected = true): SheetTotals {
  const budget = s.income + (includeExpected ? s.incomeExpected : 0);
  const fixed = s.fixed + s.installments;
  return { budget, fixed, available: budget - fixed, variable: s.variable, savings: budget - fixed - s.variable };
}

export function accumulatedSavings(
  current: Period,
  cutDay: number,
  data: { tx: Transaction[]; fixed: FixedExpense[]; installments: Installment[]; moves: SavingsMove[] },
  today: ISODate,
): number {
  const first = data.tx.reduce<ISODate | null>((m, t) => (m === null || t.date < m ? t.date : m), null);
  if (!first || first > current.end) return sheetTotals(periodSummary(current, data)).savings;
  let p = periodFor(first, cutDay);
  let total = 0;
  for (let i = 0; i < 240 && p.start <= current.start; i++) {
    const isPast = p.end < today;
    total += sheetTotals(periodSummary(p, data), !isPast).savings;
    p = shiftPeriod(p, 1, cutDay);
  }
  return total;
}
