import type { Goal, Habit, HabitLog, ISODate, Task } from './types';
import { addDays, diffDays, formatDayMonth } from './dates';
import { goalProgress } from './personal';

/* ------------------------------------------------------------------ */
/* ¿Voy a tiempo? Ritmo de una meta                                     */
/* ------------------------------------------------------------------ */

export type PaceStatus = 'done' | 'ahead' | 'ontrack' | 'behind' | 'notStarted' | 'overdue' | 'noDate' | 'noSteps' | 'check';

export const PACE_LABEL: Record<PaceStatus, string> = {
  done: 'Lograda',
  ahead: 'Vas por delante',
  ontrack: 'Vas a tiempo',
  behind: 'Necesita un empujón',
  notStarted: 'Aún no empieza',
  overdue: 'Se pasó la fecha',
  noDate: 'Sin fecha',
  noSteps: 'Sin pasos',
  check: 'En camino',
};

/** Orden de atención: primero lo que necesita un empujón. */
export const PACE_RANK: Record<PaceStatus, number> = { behind: 0, overdue: 1, noSteps: 2, ontrack: 3, check: 4, noDate: 5, notStarted: 6, ahead: 7, done: 8 };

export interface GoalPace {
  status: PaceStatus;
  /** Cuánto deberías llevar hoy para llegar a tiempo (0–100), si aplica. */
  expectedPct: number | null;
  actualPct: number;
  daysLeft: number | null;
  /** Lo que falta, en las unidades de la meta (o pasos). */
  remaining: number | null;
  /** Frase corta: cuánto necesitas por semana o por mes. */
  needLabel: string | null;
  /** Frase para mostrar junto al estado. */
  message: string;
  start: ISODate;
}

export function goalStart(g: Goal): ISODate {
  return g.startDate ?? g.createdAt.slice(0, 10);
}

const fmtNum = (n: number) => (Number.isInteger(n) ? n.toLocaleString('es-MX') : n.toLocaleString('es-MX', { maximumFractionDigits: 1 }));

function needLabel(remaining: number, daysLeft: number, unit: string): string | null {
  if (remaining <= 0) return null;
  const u = unit ? ` ${unit}` : '';
  if (daysLeft <= 7) return `${fmtNum(Math.ceil(remaining * 10) / 10)}${u} en ${daysLeft <= 1 ? 'el último día' : `${daysLeft} días`}`;
  const perWeek = remaining / (daysLeft / 7);
  if (perWeek >= 1) return `~${fmtNum(Math.ceil(perWeek * 10) / 10)}${u} por semana`;
  const perMonth = remaining / (daysLeft / 30.4);
  if (perMonth >= 1) return `~${fmtNum(Math.ceil(perMonth * 10) / 10)}${u} al mes`;
  return `${fmtNum(remaining)}${u} en ${Math.round(daysLeft / 30.4)} meses`;
}

export function goalPace(g: Goal, tasks: Task[], today: ISODate): GoalPace {
  const p = goalProgress(g, tasks);
  const start = goalStart(g);
  const base = { expectedPct: null, actualPct: p.pct, daysLeft: null, remaining: null, needLabel: null, start };
  if (g.status === 'achieved') return { ...base, actualPct: 100, status: 'done', message: '¡Lo lograste!' };
  if (g.kind === 'tasks' && p.total === 0) return { ...base, status: 'noSteps', message: 'Divídela en pasos pequeños para avanzar' };
  if (!g.dueDate) return { ...base, status: g.kind === 'check' ? 'check' : 'noDate', message: 'Ponle fecha para saber si vas a tiempo' };

  const daysLeft = diffDays(g.dueDate, today);
  const remaining = g.kind === 'count' ? Math.max(0, g.target - g.current) : g.kind === 'tasks' ? Math.max(0, p.total - p.value) : null;
  const unit = g.kind === 'count' ? g.unit : remaining === 1 ? 'paso' : 'pasos';
  if (today < start) return { ...base, daysLeft, remaining, status: 'notStarted', message: `Empieza el ${formatDayMonth(start)}` };
  if (daysLeft < 0) return { ...base, daysLeft, remaining, status: 'overdue', message: 'Ponle una nueva fecha: aún puedes lograrla' };
  if (g.kind === 'check') return { ...base, daysLeft, status: 'check', message: daysLeft === 0 ? 'Es hoy' : `Faltan ${daysLeft} día${daysLeft === 1 ? '' : 's'}` };

  const total = Math.max(1, diffDays(g.dueDate, start));
  const elapsed = Math.min(total, Math.max(0, diffDays(today, start)));
  const expectedPct = Math.round((elapsed / total) * 100);
  const diff = p.pct - expectedPct;
  // Los primeros días no juzgamos: aún no hay suficiente tiempo para hablar de ritmo
  const status: PaceStatus = diff >= 10 ? 'ahead' : diff >= -8 || elapsed < 7 ? 'ontrack' : 'behind';
  const need = needLabel(remaining ?? 0, Math.max(1, daysLeft), unit);
  const message =
    status === 'ahead' ? 'Vas mejor que el ritmo que necesitas' : status === 'ontrack' ? 'Llevas el ritmo justo' : `Hoy deberías ir en ${expectedPct} % y vas en ${p.pct} %`;
  return { status, expectedPct, actualPct: p.pct, daysLeft, remaining, needLabel: need, message, start };
}

/* ------------------------------------------------------------------ */
/* Historial de avance (para la gráfica)                                */
/* ------------------------------------------------------------------ */

export interface SeriesPoint {
  date: ISODate;
  /** Avance en % del objetivo (0–100). */
  pct: number;
}

export function goalSeries(g: Goal, tasks: Task[]): SeriesPoint[] {
  if (g.kind === 'count') {
    const t = g.target > 0 ? g.target : 1;
    const pts = g.log.map((e) => ({ date: e.date, pct: Math.min(100, (e.value / t) * 100) }));
    return pts;
  }
  if (g.kind === 'tasks') {
    const steps = tasks.filter((x) => x.goalId === g.id && x.status !== 'cancelled');
    if (!steps.length) return [];
    const dates = steps
      .filter((x) => x.status === 'completed' && x.completedAt)
      .map((x) => x.completedAt!.slice(0, 10))
      .sort();
    const out: SeriesPoint[] = [{ date: goalStart(g), pct: 0 }];
    dates.forEach((d, i) => out.push({ date: d, pct: ((i + 1) / steps.length) * 100 }));
    return out;
  }
  return [];
}

/** Cuánto avanzó una meta entre dos fechas (en unidades de la meta o pasos). */
export function goalDelta(g: Goal, tasks: Task[], from: ISODate, to: ISODate): number {
  if (g.kind === 'count') {
    const prior = g.log.filter((e) => e.date < from).at(-1);
    const upTo = g.log.filter((e) => e.date <= to).at(-1);
    // Si la meta nació dentro del rango, cuenta desde su primer valor registrado
    const startVal = prior ? prior.value : (g.log.find((e) => e.date >= from)?.value ?? g.current);
    const endVal = upTo ? upTo.value : startVal;
    return Math.max(0, endVal - startVal);
  }
  if (g.kind === 'tasks') {
    return tasks.filter((t) => t.goalId === g.id && t.status === 'completed' && t.completedAt && t.completedAt.slice(0, 10) >= from && t.completedAt.slice(0, 10) <= to).length;
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/* Para que se cumpla: lo que hace fuerte a una meta                    */
/* ------------------------------------------------------------------ */

export interface CoachItem {
  id: 'why' | 'measure' | 'date' | 'system';
  ok: boolean;
  /** Lo que le falta, dicho en corto. */
  missing: string;
}

export function goalCoach(g: Goal, tasks: Task[], habits: Habit[], today: ISODate): CoachItem[] {
  const steps = tasks.filter((t) => t.goalId === g.id && t.status === 'open');
  const hasHabit = habits.some((h) => !h.archived && h.goalId === g.id);
  const nextStep = steps.some((t) => t.dueDate && t.dueDate >= today) || steps.some((t) => t.todayDate === today);
  return [
    { id: 'why', ok: !!g.why.trim(), missing: 'un porqué' },
    { id: 'measure', ok: g.kind === 'count' || (g.kind === 'tasks' && tasks.some((t) => t.goalId === g.id)), missing: g.kind === 'tasks' ? 'sus primeros pasos' : 'un número o pasos para medirla' },
    { id: 'date', ok: !!g.dueDate, missing: 'una fecha' },
    { id: 'system', ok: hasHabit || nextStep, missing: steps.length ? 'un hábito o un paso con fecha' : 'un hábito que te acerque' },
  ];
}

/* ------------------------------------------------------------------ */
/* Mi año                                                               */
/* ------------------------------------------------------------------ */

export function goalYear(g: Goal): number | null {
  if (g.dueDate) return Number(g.dueDate.slice(0, 4));
  if (g.startDate) return Number(g.startDate.slice(0, 4));
  return null;
}

export function goalsForYear(goals: Goal[], year: number): Goal[] {
  return goals.filter((g) => g.status !== 'archived' && goalYear(g) === year);
}

/** El año que conviene mostrar: en diciembre, ya el siguiente para planearlo. */
export function planningYear(today: ISODate): number {
  const y = Number(today.slice(0, 4));
  return today.slice(5, 7) === '12' ? y + 1 : y;
}

export function yearProgress(year: number, today: ISODate): { pct: number; daysLeft: number; daysToStart: number; days: number } {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const days = diffDays(end, start) + 1;
  if (today < start) return { pct: 0, daysLeft: days, daysToStart: diffDays(start, today), days };
  if (today > end) return { pct: 100, daysLeft: 0, daysToStart: 0, days };
  const elapsed = diffDays(today, start) + 1;
  return { pct: Math.round((elapsed / days) * 100), daysLeft: days - elapsed, daysToStart: 0, days };
}

/** Acciones hacia tus metas en cada mes del año: pasos terminados, avances registrados y hábitos ligados. */
export function monthActivity(year: number, goals: Goal[], tasks: Task[], habits: Habit[], habitLogs: HabitLog[]): number[] {
  const months = Array.from({ length: 12 }, () => 0);
  const y = String(year);
  const goalIds = new Set(goals.map((g) => g.id));
  for (const t of tasks) {
    if (t.goalId && goalIds.has(t.goalId) && t.status === 'completed' && t.completedAt?.startsWith(y)) months[Number(t.completedAt.slice(5, 7)) - 1]++;
  }
  for (const g of goals) {
    if (g.kind !== 'count') continue;
    for (let i = 1; i < g.log.length; i++) {
      const e = g.log[i];
      if (e.date.startsWith(y) && e.value > g.log[i - 1].value) months[Number(e.date.slice(5, 7)) - 1]++;
    }
  }
  const linked = new Set(habits.filter((h) => h.goalId && goalIds.has(h.goalId)).map((h) => h.id));
  for (const l of habitLogs) {
    if (linked.has(l.habitId) && l.date.startsWith(y)) months[Number(l.date.slice(5, 7)) - 1]++;
  }
  return months;
}

/** Días cumplidos de un hábito en los últimos `days` días (incluye hoy). */
export function habitRecent(habitId: string, logs: HabitLog[], today: ISODate, days = 7): number {
  const from = addDays(today, -(days - 1));
  return logs.filter((l) => l.habitId === habitId && l.date >= from && l.date <= today).length;
}
