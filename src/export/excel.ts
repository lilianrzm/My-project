import { buildXlsx, type CellValue, type Sheet } from './xlsx';
import { allColumns, type RecordContext } from '../domain/records';
import type { Metrics } from '../domain/analytics';
import { localDateOf } from '../domain/selectors';
import { bestHabitStreak, goalProgress, habitRate, habitStreak, logSet } from '../domain/personal';
import type { Card, Installment, FinanceCategory, FixedExpense, Goal, Habit, HabitLog, SavingsGoal, SavingsMove, Task, Transaction, VisionBoard, VisionItem } from '../domain/types';
import { cardBalance, installmentStatus, savingsBalance } from '../domain/finance';

export interface ExcelSummary {
  metrics: Metrics;
  filters: [string, string][];
  scope: 'filtered' | 'all';
}

export interface PersonalData {
  goals: Goal[];
  habits: Habit[];
  habitLogs: HabitLog[];
  today: string;
  finance?: {
    categories: FinanceCategory[];
    transactions: Transaction[];
    savings: SavingsGoal[];
    savingsMoves: SavingsMove[];
    fixed: FixedExpense[];
    cards: Card[];
    installments: Installment[];
  };
  vision?: { boards: VisionBoard[]; items: VisionItem[] };
}

const GOAL_STATUS: Record<Goal['status'], string> = { active: 'En camino', achieved: 'Lograda', archived: 'Archivada' };
const GOAL_KIND: Record<Goal['kind'], string> = { count: 'Número', tasks: 'Con pasos', check: 'Sí / no' };

/**
 * Libro de Excel: Tareas (una fila por tarea principal), Subtareas (vinculadas por ID),
 * Metas, Hábitos y Resumen. No incluye documentos adjuntos.
 */
export function buildActivitiesWorkbook(tasks: Task[], ctx: RecordContext, summary: ExcelSummary, personal?: PersonalData): Uint8Array {
  const cols = allColumns(ctx.customFields);
  const activities: Sheet = {
    name: 'Tareas',
    header: true,
    widths: cols.map((c) => c.width ?? 16),
    rows: [cols.map((c) => c.label), ...tasks.map((t) => cols.map((c) => c.get(t, ctx)))],
  };

  const subRows: CellValue[][] = [['ID tarea', 'Tarea', 'Orden', 'ID subtarea', 'Subtarea', 'Estado', 'Fecha de creación', 'Fecha en que se completó']];
  for (const t of tasks) {
    t.subtasks.forEach((s, i) => {
      subRows.push([
        t.id,
        t.title,
        i + 1,
        s.id,
        s.title,
        s.done ? 'Hecha' : 'Pendiente',
        s.createdAt ? { date: localDateOf(s.createdAt) } : null,
        s.completedAt ? { date: localDateOf(s.completedAt) } : null,
      ]);
    });
  }
  const sheets: Sheet[] = [activities, { name: 'Subtareas', header: true, widths: [38, 40, 8, 38, 40, 12, 14, 14], rows: subRows }];

  if (personal) {
    const catName = (id: string | null) => (id ? ctx.categoryById.get(id)?.name ?? '' : '');
    sheets.push({
      name: 'Metas',
      header: true,
      widths: [36, 8, 16, 14, 12, 12, 12, 10, 12, 14, 14, 40],
      rows: [
        ['Meta', 'Emoji', 'Área', 'Tipo', 'Avance', 'Objetivo', 'Unidad', '%', 'Estado', 'Fecha límite', 'Lograda el', '¿Por qué?'],
        ...personal.goals.map((g) => {
          const p = goalProgress(g, tasks);
          return [
            g.title,
            g.emoji,
            catName(g.categoryId),
            GOAL_KIND[g.kind],
            p.value,
            p.total,
            g.unit,
            p.pct,
            GOAL_STATUS[g.status],
            g.dueDate ? { date: g.dueDate } : null,
            g.achievedAt ? { date: localDateOf(g.achievedAt) } : null,
            g.why,
          ] as CellValue[];
        }),
      ],
    });
    const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    sheets.push({
      name: 'Hábitos',
      header: true,
      widths: [32, 8, 16, 24, 12, 12, 16, 14, 12],
      rows: [
        ['Hábito', 'Emoji', 'Área', 'Días', 'Racha actual', 'Mejor racha', '% últimos 30 días', 'Veces cumplido', 'Estado'],
        ...personal.habits.map((h) => {
          const done = logSet(personal.habitLogs, h.id);
          const rate = habitRate(h, done, personal.today, 30);
          return [
            h.title,
            h.emoji,
            catName(h.categoryId),
            h.weekdays.length ? h.weekdays.map((d) => DAYS[d]).join(', ') : 'Todos los días',
            habitStreak(h, done, personal.today),
            bestHabitStreak(h, done, personal.today),
            rate,
            done.size,
            h.archived ? 'Pausado' : 'Activo',
          ] as CellValue[];
        }),
      ],
    });
  }

  const fin = personal?.finance;
  if (fin) {
    const catName = (id: string | null) => (id ? fin.categories.find((c) => c.id === id)?.name ?? '' : '');
    const cardName = (id: string | null) => (id ? fin.cards.find((c) => c.id === id)?.name ?? '' : '');
    sheets.push({
      name: 'Movimientos',
      header: true,
      widths: [12, 10, 26, 14, 40, 18, 12],
      rows: [
        ['Fecha', 'Tipo', 'Categoría', 'Monto', 'Concepto', 'Tarjeta', 'Recurrente'],
        ...[...fin.transactions]
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((t) => [{ date: t.date }, t.kind === 'income' ? 'Ingreso' : 'Gasto', catName(t.categoryId), { money: t.kind === 'income' ? t.amount : -t.amount }, t.note, t.kind === 'expense' ? cardName(t.cardId) || 'Efectivo o débito' : '', t.fixedId ? 'Sí' : ''] as CellValue[]),
      ],
    });
    sheets.push({
      name: 'Ahorros',
      header: true,
      widths: [28, 14, 14, 14, 12],
      rows: [
        ['Apartado', 'Ahorrado', 'Meta', 'Fecha meta', 'Estado'],
        ...fin.savings.map((s) => [s.name, { money: savingsBalance(fin.savingsMoves, s.id) }, s.target ? { money: s.target } : null, s.dueDate ? { date: s.dueDate } : null, s.archived ? 'Archivado' : 'Activo'] as CellValue[]),
      ],
    });
    sheets.push({
      name: 'Recurrentes',
      header: true,
      widths: [28, 12, 14, 10, 26, 18, 10],
      rows: [
        ['Concepto', 'Tipo', 'Monto mensual', 'Día', 'Categoría', 'Tarjeta', 'Activo'],
        ...fin.fixed.map((f) => [f.name, f.kind === 'income' ? 'Ingreso' : 'Cargo', { money: f.amount }, f.day, catName(f.categoryId), cardName(f.cardId), f.active] as CellValue[]),
      ],
    });
    sheets.push({
      name: 'Meses sin intereses',
      header: true,
      widths: [28, 14, 8, 12, 12, 14, 14, 18],
      rows: [
        ['Compra', 'Mensualidad', 'Meses', 'Primer cargo', 'Va en', 'Por pagar', 'Último cargo', 'Tarjeta'],
        ...fin.installments.map((i) => {
          const st = installmentStatus(i, personal!.today);
          return [i.name, { money: i.monthly }, i.months, { date: i.firstDate }, st.label, { money: st.remainingAmount }, { date: st.lastDate }, cardName(i.cardId)] as CellValue[];
        }),
      ],
    });
    sheets.push({
      name: 'Tarjetas',
      header: true,
      widths: [24, 12, 14, 16, 16, 14, 18, 16, 10],
      rows: [
        ['Tarjeta', 'Día de corte', 'Día de pago', 'Límite de crédito', 'Saldo capturado', 'Saldo al', 'Saldo estimado hoy', 'Disponible', 'Activa'],
        ...fin.cards.map((c) => {
          const b = cardBalance(c, fin.transactions, personal!.today);
          return [
            c.name,
            c.cutDay,
            c.payDay,
            c.creditLimit ? { money: c.creditLimit } : null,
            c.balance !== null ? { money: c.balance } : null,
            c.balanceDate ? { date: c.balanceDate } : null,
            b ? { money: b.estimated } : null,
            b && b.available !== null ? { money: b.available } : null,
            c.active,
          ] as CellValue[];
        }),
      ],
    });
  }

  const vis = personal?.vision;
  if (vis && vis.boards.length) {
    const KIND: Record<VisionItem['kind'], string> = { image: 'Foto', quote: 'Frase', goal: 'Meta' };
    const goalTitle = (id: string | null) => (id ? personal!.goals.find((g) => g.id === id)?.title ?? '' : '');
    sheets.push({
      name: 'Mi visión',
      header: true,
      widths: [28, 34, 10, 50, 12],
      rows: [
        ['Tablero', 'Intención', 'Tipo', 'Contenido', 'Tamaño'],
        ...vis.boards.flatMap((b) =>
          vis.items
            .filter((i) => i.boardId === b.id)
            .sort((x, y) => x.order - y.order)
            .map((i) => [b.title, b.intention, KIND[i.kind], i.kind === 'goal' ? goalTitle(i.goalId) : i.text, { small: 'Chica', medium: 'Mediana', large: 'Grande' }[i.size]] as CellValue[]),
        ),
      ],
    });
  }

  const m = summary.metrics;
  const n = (v: number | null) => (v === null ? 'Sin datos suficientes' : v);
  const res: CellValue[][] = [
    ['Mi resumen · The Daily Edit', ''],
    ['Fecha de exportación', { date: localDateOf(new Date().toISOString()) }],
    ['Tareas exportadas', tasks.length],
    ...summary.filters.map(([k, v]) => [k, v] as CellValue[]),
    [],
    ['Mis números', ''],
    ['Tareas creadas', m.created],
    ['Tareas completadas', m.completed],
    ['Tareas pendientes (hoy)', m.pending],
    ['Tareas con fecha pasada (hoy)', m.overdue],
    ['Tareas canceladas', m.cancelled],
    ['Completadas a tiempo (%)', n(m.onTimePct)],
    ['Días promedio hasta completar', n(m.avgDays)],
    ['Subtareas hechas', m.subtasksDone],
    ['Subtareas por tarea (promedio)', n(m.avgSubtasks)],
    [],
    ['Cómo se cuenta', ''],
    ['Unidad', 'Cada tarea principal cuenta una vez; sus subtareas se cuentan aparte.'],
    ['Completadas a tiempo', 'Completadas en o antes de su fecha ÷ completadas que tenían fecha × 100'],
    ['Días promedio', 'Días calendario de la creación a la finalización, en promedio'],
  ];
  sheets.push({ name: 'Resumen', widths: [40, 70], rows: res });

  return buildXlsx(sheets);
}
