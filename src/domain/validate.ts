import { isValidISODate, isValidTime } from './dates';
import type {
  VisionBoard,
  VisionItem,
  VisionItemKind,
  VisionItemSize,
  Card,
  Installment,
  FinanceCategory,
  FixedExpense,
  SavingsGoal,
  SavingsMove,
  Transaction,
  Goal,
  Habit,
  HabitLog,
  JournalEntry,
  Activity,
  Appearance,
  Attachment,
  Category,
  Closure,
  CustomField,
  CustomFieldType,
  CustomValue,
  FieldChange,
  FieldScope,
  Option,
  Priority,
  Project,
  ProjectStatus,
  Recurrence,
  Settings,
  SortMode,
  Subtask,
  Tag,
  Task,
} from './types';
import { DEFAULT_APPEARANCE, DEFAULT_ATTENTION_TYPES, DEFAULT_CLOSURE_RESULTS, DEFAULT_SETTINGS } from './types';

export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const LIMITS = {
  title: 500,
  description: 2000,
  notes: 20000,
  name: 120,
  subtasks: 200,
  tags: 50,
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, fallback = ''): string =>
  typeof v === 'string' ? v.slice(0, max) : fallback;
const idOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 && v.length <= 100 ? v : null);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;
const ts = (v: unknown, fallback: string): string =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : fallback;
const tsOrNull = (v: unknown): string | null =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const color = (v: unknown, fallback: string): string =>
  typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;

export class ValidationError extends Error {}

/** Un emoji (o texto muy corto) para identificar áreas, metas y hábitos. */
export const emoji = (v: unknown, fallback: string): string => {
  if (typeof v !== 'string') return fallback;
  const t = v.trim();
  return t && [...t].length <= 4 ? t : fallback;
};

export function normalizePriority(v: unknown): Priority {
  return v === 1 || v === 2 || v === 3 ? v : 0;
}

export function normalizeRecurrence(v: unknown, fallbackAnchor: string | null): Recurrence | null {
  if (!isObj(v)) return null;
  const freq = v.freq;
  if (freq !== 'daily' && freq !== 'weekly' && freq !== 'monthly' && freq !== 'yearly') return null;
  const anchor = isValidISODate(v.anchor) ? v.anchor : fallbackAnchor;
  if (!anchor) return null;
  const interval = Math.min(365, Math.max(1, Math.floor(num(v.interval, 1))));
  const weekdays = Array.isArray(v.weekdays)
    ? [...new Set(v.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [];
  return {
    freq,
    interval,
    weekdays: freq === 'weekly' ? weekdays : [],
    anchor,
    until: isValidISODate(v.until) ? v.until : null,
  };
}

function normalizeSubtasks(v: unknown): Subtask[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: Subtask[] = [];
  for (const s of v.slice(0, LIMITS.subtasks)) {
    if (!isObj(s)) continue;
    const title = str(s.title, LIMITS.title).trim();
    if (!title) continue;
    let id = isId(s.id) ? s.id : newId();
    if (seen.has(id)) id = newId();
    seen.add(id);
    const done = s.done === true;
    out.push({ id, title, done, createdAt: tsOrNull(s.createdAt), completedAt: done ? tsOrNull(s.completedAt) : null });
  }
  return out;
}

/** Valida y normaliza una tarea. Lanza ValidationError si no es recuperable. */
export function normalizeTask(v: unknown, now = new Date().toISOString()): Task {
  if (!isObj(v)) throw new ValidationError('La tarea no es un objeto válido.');
  if (!isId(v.id)) throw new ValidationError('Una tarea no tiene identificador.');
  const title = str(v.title, LIMITS.title).trim();
  if (!title) throw new ValidationError(`La tarea ${v.id} no tiene título.`);
  const dueDate = isValidISODate(v.dueDate) ? v.dueDate : null;
  const status = v.status === 'completed' ? 'completed' : v.status === 'cancelled' ? 'cancelled' : 'open';
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    title,
    description: str(v.description, LIMITS.description),
    notes: str(v.notes, LIMITS.notes),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
    dueDate,
    dueTime: dueDate && isValidTime(v.dueTime) ? v.dueTime : null,
    priority: normalizePriority(v.priority),
    categoryId: idOrNull(v.categoryId),
    projectId: idOrNull(v.projectId),
    tagIds: Array.isArray(v.tagIds) ? [...new Set(v.tagIds.filter(isId))].slice(0, LIMITS.tags) : [],
    subtasks: normalizeSubtasks(v.subtasks),
    status,
    completedAt: status === 'completed' ? tsOrNull(v.completedAt) ?? ts(v.updatedAt, now) : null,
    cancelledAt: status === 'cancelled' ? tsOrNull(v.cancelledAt) ?? ts(v.updatedAt, now) : null,
    startDate: isValidISODate(v.startDate) ? v.startDate : null,
    responsible: str(v.responsible, LIMITS.name).trim(),
    folio: str(v.folio, LIMITS.name).trim(),
    closure: normalizeClosure(v.closure),
    customValues: normalizeCustomValues(v.customValues),
    goalId: idOrNull(v.goalId),
    todayDate: isValidISODate(v.todayDate) ? v.todayDate : null,
    recurrence: normalizeRecurrence(v.recurrence, dueDate),
    seriesId: idOrNull(v.seriesId),
    nextOccurrenceId: idOrNull(v.nextOccurrenceId),
    order: num(v.order, 0),
  };
}

const PROJECT_STATUSES: ProjectStatus[] = ['active', 'paused', 'completed', 'archived'];

export function normalizeProject(v: unknown, now = new Date().toISOString()): Project {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un proyecto no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`El proyecto ${v.id} no tiene nombre.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    description: str(v.description, LIMITS.description),
    color: color(v.color, '#81866A'),
    targetDate: isValidISODate(v.targetDate) ? v.targetDate : null,
    status: PROJECT_STATUSES.includes(v.status as ProjectStatus) ? (v.status as ProjectStatus) : 'active',
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeCategory(v: unknown, now = new Date().toISOString()): Category {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Una categoría no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`La categoría ${v.id} no tiene nombre.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    emoji: emoji(v.emoji, '✨'),
    color: color(v.color, '#A7B09A'),
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeTag(v: unknown, now = new Date().toISOString()): Tag {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Una etiqueta no tiene identificador.');
  const name = str(v.name, 60).trim();
  if (!name) throw new ValidationError(`La etiqueta ${v.id} no tiene nombre.`);
  return { id: v.id, name, createdAt: ts(v.createdAt, now) };
}

export function normalizeActivity(v: unknown): Activity | null {
  if (!isObj(v) || !isId(v.id) || !isId(v.taskId)) return null;
  const types = ['created', 'completed', 'reopened', 'deleted', 'updated', 'cancelled', 'status', 'responsible', 'dueDate', 'closure'];
  if (!types.includes(v.type as string)) return null;
  const at = tsOrNull(v.at);
  if (!at) return null;
  return {
    id: v.id,
    taskId: v.taskId,
    projectId: idOrNull(v.projectId),
    type: v.type as Activity['type'],
    at,
    title: str(v.title, LIMITS.title),
    ...(Array.isArray(v.changes) ? { changes: normalizeChanges(v.changes) } : {}),
  };
}

function normalizeChanges(arr: unknown[]): FieldChange[] {
  const cell = (x: unknown) => (x === null || x === undefined ? null : String(x).slice(0, 500));
  return arr
    .filter(isObj)
    .slice(0, 50)
    .map((c) => ({ field: str(c.field, 60), from: cell(c.from), to: cell(c.to) }));
}

export function normalizeClosure(v: unknown): Closure | null {
  if (!isObj(v)) return null;
  const now = new Date().toISOString();
  const recordedAt = ts(v.recordedAt, now);
  return {
    resultId: idOrNull(v.resultId),
    attentionTypeId: idOrNull(v.attentionTypeId),
    effectiveDate: isValidISODate(v.effectiveDate) ? v.effectiveDate : null,
    responsible: str(v.responsible, LIMITS.name).trim(),
    observations: str(v.observations, LIMITS.notes),
    folio: str(v.folio, LIMITS.name).trim(),
    evidenceIds: Array.isArray(v.evidenceIds) ? [...new Set(v.evidenceIds.filter(isId))].slice(0, 100) : [],
    recordedAt,
    updatedAt: ts(v.updatedAt, recordedAt),
  };
}

export function normalizeCustomValues(v: unknown): Record<string, CustomValue> {
  if (!isObj(v)) return {};
  const out: Record<string, CustomValue> = {};
  for (const [k, val] of Object.entries(v).slice(0, 200)) {
    if (!isId(k)) continue;
    if (typeof val === 'string') out[k] = val.slice(0, LIMITS.notes);
    else if (typeof val === 'number' && Number.isFinite(val)) out[k] = val;
    else if (typeof val === 'boolean') out[k] = val;
    else if (Array.isArray(val)) out[k] = val.filter(isId).slice(0, 100);
  }
  return out;
}

export function normalizeOptions(v: unknown, fallback: Option[] = []): Option[] {
  if (!Array.isArray(v)) return fallback;
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const o of v.slice(0, 200)) {
    if (!isObj(o) || !isId(o.id) || seen.has(o.id)) continue;
    const label = str(o.label, LIMITS.name).trim();
    if (!label) continue;
    seen.add(o.id);
    out.push(o.archived === true ? { id: o.id, label, archived: true } : { id: o.id, label });
  }
  return out;
}

const FIELD_TYPES: CustomFieldType[] = ['text', 'longtext', 'number', 'date', 'select', 'multiselect', 'checkbox', 'currency'];

function normalizeScope(v: unknown): FieldScope {
  if (isObj(v) && (v.kind === 'category' || v.kind === 'project') && isId(v.id)) return { kind: v.kind, id: v.id };
  return { kind: 'all' };
}

export function normalizeCustomField(v: unknown, now = new Date().toISOString()): CustomField {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un campo personalizado no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`El campo ${v.id} no tiene nombre.`);
  if (!FIELD_TYPES.includes(v.type as CustomFieldType)) throw new ValidationError(`El campo "${name}" tiene un tipo desconocido.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    type: v.type as CustomFieldType,
    description: str(v.description, LIMITS.description),
    options: normalizeOptions(v.options),
    scope: normalizeScope(v.scope),
    archived: v.archived === true,
    order: num(v.order, 0),
    currency: /^[A-Z]{3}$/.test(String(v.currency)) ? String(v.currency) : 'MXN',
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

const EXTRACT: Attachment['extractStatus'][] = ['pending', 'ok', 'no-text', 'needs-ocr', 'unsupported', 'error'];

export function normalizeAttachment(v: unknown, now = new Date().toISOString()): Attachment {
  if (!isObj(v) || !isId(v.id) || !isId(v.taskId)) throw new ValidationError('Un documento adjunto no es válido.');
  const name = str(v.name, 255).trim() || 'documento';
  return {
    id: v.id,
    taskId: v.taskId,
    name,
    mime: str(v.mime, 120) || 'application/octet-stream',
    size: Math.max(0, Math.floor(num(v.size, 0))),
    addedAt: ts(v.addedAt, now),
    description: str(v.description, LIMITS.description),
    descriptionSource: v.descriptionSource === 'auto' || v.descriptionSource === 'manual' ? v.descriptionSource : 'none',
    extractStatus: EXTRACT.includes(v.extractStatus as Attachment['extractStatus']) ? (v.extractStatus as Attachment['extractStatus']) : 'unsupported',
  };
}

function normalizeAppearance(v: unknown): Appearance {
  const a = isObj(v) ? v : {};
  return {
    style: a.style === 'bloques' || a.style === 'noche' || a.style === 'clasico' || a.style === 'amanecer' ? a.style : DEFAULT_APPEARANCE.style,
    font: a.font === 'editorial' || a.font === 'clean' || a.font === 'diary' ? a.font : DEFAULT_APPEARANCE.font,
    palette: a.palette === 'olive' || a.palette === 'rose' || a.palette === 'sage' || a.palette === 'blue' || a.palette === 'paper' ? a.palette : DEFAULT_APPEARANCE.palette,
    radius: a.radius === 'soft' ? 'soft' : a.radius === 'round' ? 'round' : DEFAULT_APPEARANCE.radius,
  };
}

const SORTS: SortMode[] = ['manual', 'due', 'priority', 'created', 'title'];

export function normalizeSettings(v: unknown): Settings {
  const s = isObj(v) ? v : {};
  return {
    userName: str(s.userName, 60, DEFAULT_SETTINGS.userName),
    weekStart: s.weekStart === 0 ? 0 : 1,
    timeFormat: s.timeFormat === '24h' ? '24h' : '12h',
    defaultSort: SORTS.includes(s.defaultSort as SortMode) ? (s.defaultSort as SortMode) : DEFAULT_SETTINGS.defaultSort,
    showCompleted: s.showCompleted === true,
    density: s.density === 'compact' ? 'compact' : 'comfortable',
    appearance: normalizeAppearance(s.appearance),
    todayGroupBy:
      s.todayGroupBy === 'none' || s.todayGroupBy === 'project' || s.todayGroupBy === 'priority' ? s.todayGroupBy : 'category',
    closurePrompt: s.closurePrompt !== false,
    celebrations: s.celebrations !== false,
    financeCutDay: Number.isInteger(s.financeCutDay) && (s.financeCutDay as number) >= 1 && (s.financeCutDay as number) <= 28 ? (s.financeCutDay as number) : 11,
    defaultCardId: idOrNull(s.defaultCardId),
    years: normalizeYears(s.years),
    closureResults: normalizeOptions(s.closureResults, DEFAULT_CLOSURE_RESULTS),
    attentionTypes: normalizeOptions(s.attentionTypes, DEFAULT_ATTENTION_TYPES),
    analytics: {
      order: Array.isArray((s.analytics as Obj | undefined)?.order) ? ((s.analytics as Obj).order as unknown[]).filter(isId).slice(0, 50) : [],
      hidden: Array.isArray((s.analytics as Obj | undefined)?.hidden) ? ((s.analytics as Obj).hidden as unknown[]).filter(isId).slice(0, 50) : [],
      columns: Array.isArray((s.analytics as Obj | undefined)?.columns) ? ((s.analytics as Obj).columns as unknown[]).filter(isId).slice(0, 200) : [],
    },
  };
}


const GOAL_KINDS = ['count', 'tasks', 'check'];

function normalizeGoalLog(v: unknown): Goal['log'] {
  if (!Array.isArray(v)) return [];
  const byDate = new Map<string, number>();
  for (const e of v) {
    if (isObj(e) && isValidISODate(e.date) && typeof e.value === 'number' && Number.isFinite(e.value)) byDate.set(e.date, Math.max(0, e.value));
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-1500)
    .map(([date, value]) => ({ date, value }));
}

function normalizeYears(v: unknown): Settings['years'] {
  if (!isObj(v)) return {};
  const out: Settings['years'] = {};
  for (const [k, y] of Object.entries(v)) {
    if (!/^\d{4}$/.test(k) || !isObj(y)) continue;
    const word = str(y.word, 40).trim();
    const intention = str(y.intention, 300).trim();
    if (word || intention) out[k] = { word, intention };
  }
  return out;
}

export function normalizeGoal(v: unknown, now = new Date().toISOString()): Goal {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Una meta no tiene identificador.');
  const title = str(v.title, LIMITS.title).trim();
  if (!title) throw new ValidationError(`La meta ${v.id} no tiene título.`);
  const createdAt = ts(v.createdAt, now);
  const status = v.status === 'achieved' || v.status === 'archived' ? v.status : 'active';
  return {
    id: v.id,
    title,
    emoji: emoji(v.emoji, '🎯'),
    color: color(v.color, '#F4A6B8'),
    categoryId: idOrNull(v.categoryId),
    kind: GOAL_KINDS.includes(v.kind as string) ? (v.kind as Goal['kind']) : 'check',
    target: Math.max(0, num(v.target, 1)),
    current: Math.max(0, num(v.current, 0)),
    unit: str(v.unit, 40).trim(),
    dueDate: isValidISODate(v.dueDate) ? v.dueDate : null,
    why: str(v.why, LIMITS.description),
    startDate: isValidISODate(v.startDate) ? v.startDate : null,
    log: normalizeGoalLog(v.log),
    status,
    achievedAt: status === 'achieved' ? tsOrNull(v.achievedAt) ?? ts(v.updatedAt, now) : null,
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeHabit(v: unknown, now = new Date().toISOString()): Habit {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un hábito no tiene identificador.');
  const title = str(v.title, LIMITS.title).trim();
  if (!title) throw new ValidationError(`El hábito ${v.id} no tiene título.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    title,
    emoji: emoji(v.emoji, '✨'),
    color: color(v.color, '#9FD3A8'),
    categoryId: idOrNull(v.categoryId),
    weekdays: Array.isArray(v.weekdays) ? [...new Set(v.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [],
    goalId: idOrNull(v.goalId),
    archived: v.archived === true,
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeHabitLog(v: unknown): HabitLog | null {
  if (!isObj(v) || !isId(v.habitId) || !isValidISODate(v.date)) return null;
  return { id: `${v.habitId}:${v.date}`, habitId: v.habitId, date: v.date, at: ts(v.at, new Date().toISOString()) };
}

export function normalizeJournal(v: unknown): (JournalEntry & { id: string }) | null {
  if (!isObj(v) || !isValidISODate(v.date)) return null;
  const mood = v.mood === 1 || v.mood === 2 || v.mood === 3 || v.mood === 4 || v.mood === 5 ? v.mood : null;
  return {
    id: v.date,
    date: v.date,
    mood,
    gratitude: str(v.gratitude, LIMITS.description),
    proud: str(v.proud, LIMITS.description),
    updatedAt: ts(v.updatedAt, new Date().toISOString()),
  };
}

/* ------------------------------------------------------------------ */
/* Finanzas                                                             */
/* ------------------------------------------------------------------ */

const cents = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.max(-1e13, Math.min(1e13, n));
};
const kind = (v: unknown): 'expense' | 'income' => (v === 'income' ? 'income' : 'expense');

export function normalizeFinanceCategory(v: unknown, now = new Date().toISOString()): FinanceCategory {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Una categoría de finanzas no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`La categoría ${v.id} no tiene nombre.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    kind: kind(v.kind),
    color: color(v.color, '#C9B8A3'),
    budget: Math.max(0, cents(v.budget)),
    order: num(v.order, 0),
    archived: v.archived === true,
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeTransaction(v: unknown, now = new Date().toISOString()): Transaction {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un movimiento no tiene identificador.');
  const amount = cents(v.amount);
  if (amount <= 0) throw new ValidationError(`El movimiento ${v.id} no tiene un monto válido.`);
  if (!isValidISODate(v.date)) throw new ValidationError(`El movimiento ${v.id} no tiene fecha válida.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    kind: kind(v.kind),
    amount,
    date: v.date,
    categoryId: idOrNull(v.categoryId),
    note: str(v.note, LIMITS.description),
    fixedId: idOrNull(v.fixedId),
    cardId: idOrNull(v.cardId),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeSavings(v: unknown, now = new Date().toISOString()): SavingsGoal {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un apartado de ahorro no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`El apartado ${v.id} no tiene nombre.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    color: color(v.color, '#9FD3A8'),
    target: Math.max(0, cents(v.target)),
    dueDate: isValidISODate(v.dueDate) ? v.dueDate : null,
    note: str(v.note, LIMITS.description),
    archived: v.archived === true,
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeSavingsMove(v: unknown): SavingsMove | null {
  if (!isObj(v) || !isId(v.id) || !isId(v.savingsId) || !isValidISODate(v.date)) return null;
  const amount = cents(v.amount);
  if (!amount) return null;
  return { id: v.id, savingsId: v.savingsId, amount, date: v.date, note: str(v.note, LIMITS.description), createdAt: ts(v.createdAt, new Date().toISOString()) };
}

export function normalizeFixed(v: unknown, now = new Date().toISOString()): FixedExpense {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un gasto fijo no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`El gasto fijo ${v.id} no tiene nombre.`);
  const amount = cents(v.amount);
  if (amount <= 0) throw new ValidationError(`El gasto fijo “${name}” no tiene monto válido.`);
  const createdAt = ts(v.createdAt, now);
  const k = kind(v.kind);
  return {
    id: v.id,
    name,
    kind: k,
    cardId: k === 'expense' ? idOrNull(v.cardId) : null,
    amount,
    day: Math.min(31, Math.max(1, Math.floor(num(v.day, 1)))),
    categoryId: idOrNull(v.categoryId),
    active: v.active !== false,
    note: str(v.note, LIMITS.description),
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeCard(v: unknown, now = new Date().toISOString()): Card {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Una tarjeta no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`La tarjeta ${v.id} no tiene nombre.`);
  const day = (x: unknown, f: number) => Math.min(31, Math.max(1, Math.floor(num(x, f))));
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    color: color(v.color, '#9DBBE8'),
    cutDay: day(v.cutDay, 11),
    payDay: day(v.payDay, 1),
    creditLimit: Math.max(0, cents(v.creditLimit)),
    balance: typeof v.balance === 'number' && Number.isFinite(v.balance) ? cents(v.balance) : null,
    balanceDate: typeof v.balance === 'number' && isValidISODate(v.balanceDate) ? v.balanceDate : null,
    active: v.active !== false,
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

export function normalizeInstallment(v: unknown, now = new Date().toISOString()): Installment {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Una compra a meses no tiene identificador.');
  const name = str(v.name, LIMITS.name).trim();
  if (!name) throw new ValidationError(`La compra a meses ${v.id} no tiene nombre.`);
  const monthly = cents(v.monthly);
  if (monthly <= 0) throw new ValidationError(`La compra a meses “${name}” no tiene mensualidad válida.`);
  if (!isValidISODate(v.firstDate)) throw new ValidationError(`La compra a meses “${name}” no tiene fecha de primer cargo.`);
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    name,
    monthly,
    months: Math.min(120, Math.max(1, Math.floor(num(v.months, 1)))),
    firstDate: v.firstDate,
    cardId: idOrNull(v.cardId),
    categoryId: idOrNull(v.categoryId),
    note: str(v.note, LIMITS.description),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

/* ------------------------------------------------------------------ */
/* Vision boards                                                        */
/* ------------------------------------------------------------------ */

export function normalizeVisionBoard(v: unknown, now = new Date().toISOString()): VisionBoard {
  if (!isObj(v) || !isId(v.id)) throw new ValidationError('Un tablero de visión no tiene identificador.');
  const title = str(v.title, LIMITS.name).trim();
  if (!title) throw new ValidationError('Ponle un nombre a tu tablero.');
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    title,
    intention: str(v.intention, LIMITS.description),
    color: color(v.color, '#F2DDE2'),
    order: num(v.order, 0),
    archived: v.archived === true,
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}

const VISION_KINDS: VisionItemKind[] = ['image', 'quote', 'goal'];
const VISION_SIZES: VisionItemSize[] = ['small', 'medium', 'large'];

export function normalizeVisionItem(v: unknown, now = new Date().toISOString()): VisionItem {
  if (!isObj(v) || !isId(v.id) || !isId(v.boardId)) throw new ValidationError('Un elemento del tablero no es válido.');
  const k = VISION_KINDS.includes(v.kind as VisionItemKind) ? (v.kind as VisionItemKind) : 'quote';
  const text = str(v.text, LIMITS.description);
  if (k === 'quote' && !text.trim()) throw new ValidationError('Escribe la frase.');
  const goalId = idOrNull(v.goalId);
  if (k === 'goal' && !goalId) throw new ValidationError('Elige una meta.');
  const createdAt = ts(v.createdAt, now);
  return {
    id: v.id,
    boardId: v.boardId,
    kind: k,
    text,
    color: color(v.color, '#FFF1F4'),
    size: VISION_SIZES.includes(v.size as VisionItemSize) ? (v.size as VisionItemSize) : 'medium',
    goalId: k === 'goal' ? goalId : null,
    mime: k === 'image' && typeof v.mime === 'string' && /^image\/[a-z0-9.+-]+$/i.test(v.mime) ? v.mime : k === 'image' ? 'image/jpeg' : null,
    order: num(v.order, 0),
    createdAt,
    updatedAt: ts(v.updatedAt, createdAt),
  };
}
