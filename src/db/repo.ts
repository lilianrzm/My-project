/**
 * Capa de datos: todas las escrituras pasan por aquí.
 * La interfaz nunca toca Dexie directamente para escribir.
 */
import { db } from './db';
import { addDays, todayISO } from '../domain/dates';
import { nextOccurrenceDate } from '../domain/recurrence';
import type {
  Goal,
  Habit,
  JournalEntry,
  Mood,
  Activity,
  ActivityType,
  Attachment,
  Category,
  Closure,
  CustomField,
  CustomFieldType,
  FieldChange,
  FileBlob,
  Project,
  Settings,
  Subtask,
  Tag,
  Task,
} from '../domain/types';
import { DEFAULT_SETTINGS } from '../domain/types';
import {
  LIMITS,
  newId,
  normalizeClosure,
  normalizeCustomField,
  normalizeCard,
  normalizeFinanceCategory,
  normalizeFixed,
  normalizeInstallment,
  normalizeGoal,
  normalizeHabit,
  normalizeSavings,
  normalizeSettings,
  normalizeTask,
  normalizeTransaction,
} from '../domain/validate';
import type { Card, FinanceCategory, FixedExpense, Installment, SavingsGoal, SavingsMove, Transaction } from '../domain/types';
import { localDateOf } from '../domain/selectors';

/** Error de una regla de negocio, con un mensaje listo para mostrar. */
export class RuleError extends Error {
  constructor(
    public code: 'pending-subtasks' | 'reopen-required' | 'file-too-large' | 'file-type' | 'storage-full',
    message: string,
  ) {
    super(message);
    this.name = 'RuleError';
  }
}

export const pendingSubtasks = (t: Pick<Task, 'subtasks'>) => t.subtasks.filter((s) => !s.done).length;

const nowTs = () => new Date().toISOString();

/* ------------------------------------------------------------------ */
/* Inicialización                                                       */
/* ------------------------------------------------------------------ */

/** Áreas de vida iniciales (editables). El trabajo es un área más. */
export const DEFAULT_CATEGORIES: { id: string; name: string; emoji: string; color: string }[] = [
  { id: 'cat-personal', name: 'Personal', emoji: '🌿', color: '#F4A6B8' },
  { id: 'cat-salud', name: 'Salud y entrenamiento', emoji: '💪', color: '#9FD3A8' },
  { id: 'cat-estudios', name: 'Estudios y aprendizaje', emoji: '📚', color: '#9DBBE8' },
  { id: 'cat-finanzas', name: 'Finanzas', emoji: '💸', color: '#F5CF6B' },
  { id: 'cat-proyectos', name: 'Proyectos personales', emoji: '✨', color: '#B9A3E3' },
  { id: 'cat-trabajo', name: 'Trabajo', emoji: '💼', color: '#A9B28A' },
];

/** Categorías iniciales de finanzas (editables, con presupuesto opcional). */
export const DEFAULT_FIN_CATEGORIES: { id: string; name: string; kind: 'expense' | 'income'; color: string }[] = [
  { id: 'fin-comida', name: 'Comida y súper', kind: 'expense', color: '#F7B58C' },
  { id: 'fin-casa', name: 'Casa', kind: 'expense', color: '#C9B8A3' },
  { id: 'fin-servicios', name: 'Servicios', kind: 'expense', color: '#9DBBE8' },
  { id: 'fin-transporte', name: 'Transporte', kind: 'expense', color: '#8FC9C4' },
  { id: 'fin-salud', name: 'Salud', kind: 'expense', color: '#9FD3A8' },
  { id: 'fin-ropa', name: 'Ropa y cuidado personal', kind: 'expense', color: '#E59AC8' },
  { id: 'fin-ocio', name: 'Salidas y entretenimiento', kind: 'expense', color: '#B9A3E3' },
  { id: 'fin-educacion', name: 'Educación', kind: 'expense', color: '#F5CF6B' },
  { id: 'fin-regalos', name: 'Regalos', kind: 'expense', color: '#F4A6B8' },
  { id: 'fin-otros', name: 'Otros gastos', kind: 'expense', color: '#A39E93' },
  { id: 'fin-sueldo', name: 'Sueldo', kind: 'income', color: '#9FD3A8' },
  { id: 'fin-extra', name: 'Ingresos extra', kind: 'income', color: '#8FC9C4' },
  { id: 'fin-otros-ing', name: 'Otros ingresos', kind: 'income', color: '#C9B8A3' },
];

const LEGACY_KEY = 'lista-de-tareas';

export async function initDatabase(): Promise<void> {
  await db.open();
  await db.transaction('rw', [db.meta, db.categories, db.settings, db.finCategories], async () => {
    const seeded = await db.meta.get('seeded');
    if (!seeded) {
      const ts = nowTs();
      await db.categories.bulkPut(
        DEFAULT_CATEGORIES.map((c, i) => ({ ...c, order: i, createdAt: ts, updatedAt: ts })),
      );
      await db.meta.put({ key: 'seeded', value: ts });
    }
    if (!(await db.meta.get('finSeeded'))) {
      const ts = nowTs();
      await db.finCategories.bulkPut(
        DEFAULT_FIN_CATEGORIES.map((c, i) => ({ ...c, budget: 0, order: i, archived: false, createdAt: ts, updatedAt: ts })),
      );
      await db.meta.put({ key: 'finSeeded', value: ts });
    }
    if (!(await db.settings.get('settings'))) {
      await db.settings.put({ key: 'settings', value: { ...DEFAULT_SETTINGS } });
    }
  });
  await migrateLegacyLocalStorage();
}

/** Importa (una sola vez) las tareas de la versión anterior basada en localStorage. No borra el original. */
async function migrateLegacyLocalStorage(): Promise<number> {
  if (typeof localStorage === 'undefined') return 0;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return 0;
  }
  if (!raw) return 0;
  return db.transaction('rw', [db.meta, db.tasks], async () => {
    if (await db.meta.get('legacyMigrated')) return 0;
    let items: unknown;
    try {
      items = JSON.parse(raw!);
    } catch {
      items = [];
    }
    const ts = nowTs();
    const tasks: Task[] = [];
    if (Array.isArray(items)) {
      items.forEach((it, i) => {
        if (!it || typeof it !== 'object') return;
        const o = it as { id?: unknown; texto?: unknown; hecha?: unknown };
        const title = typeof o.texto === 'string' ? o.texto.trim() : '';
        if (!title) return;
        const done = o.hecha === true;
        tasks.push(
          normalizeTask({
            id: `legacy-${typeof o.id === 'string' ? o.id : i}`,
            title,
            status: done ? 'completed' : 'open',
            completedAt: done ? ts : null,
            createdAt: ts,
            order: i,
          }),
        );
      });
    }
    await db.tasks.bulkPut(tasks);
    await db.meta.put({ key: 'legacyMigrated', value: { at: ts, count: tasks.length } });
    return tasks.length;
  });
}

/** Solicita almacenamiento persistente (no se garantiza que el navegador lo conceda). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage || typeof navigator.storage.persist !== 'function') return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Actividad                                                            */
/* ------------------------------------------------------------------ */

function activity(type: ActivityType, task: Pick<Task, 'id' | 'projectId' | 'title'>, changes?: FieldChange[]): Activity {
  return { id: newId(), taskId: task.id, projectId: task.projectId, type, at: nowTs(), title: task.title, ...(changes ? { changes } : {}) };
}

/** Eventos de historial derivados de una edición (solo los cambios relevantes). */
function diffEvents(before: Task, after: Task): Activity[] {
  const out: Activity[] = [];
  if (before.responsible !== after.responsible) {
    out.push(activity('responsible', after, [{ field: 'Responsable', from: before.responsible || null, to: after.responsible || null }]));
  }
  if (before.dueDate !== after.dueDate) {
    out.push(activity('dueDate', after, [{ field: 'Vencimiento', from: before.dueDate, to: after.dueDate }]));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Tareas                                                               */
/* ------------------------------------------------------------------ */

export type TaskDraft = Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>> & { title: string };

export function buildTask(draft: TaskDraft): Task {
  const ts = nowTs();
  const id = newId();
  return normalizeTask(
    {
      description: '',
      notes: '',
      dueDate: null,
      dueTime: null,
      priority: 0,
      categoryId: null,
      projectId: null,
      tagIds: [],
      subtasks: [],
      status: 'open',
      completedAt: null,
      todayDate: null,
      recurrence: null,
      seriesId: null,
      nextOccurrenceId: null,
      order: Date.now(),
      cancelledAt: null,
      startDate: null,
      responsible: '',
      folio: '',
      closure: null,
      customValues: {},
      ...draft,
      id,
      createdAt: ts,
      updatedAt: ts,
    },
    ts,
  );
}

export async function createTask(draft: TaskDraft): Promise<Task> {
  const title = draft.title.trim().slice(0, LIMITS.title);
  if (!title) throw new Error('La tarea necesita un título.');
  const task = buildTask({ ...draft, title });
  if (task.recurrence && !task.seriesId) task.seriesId = task.id;
  await db.transaction('rw', [db.tasks, db.activity], async () => {
    await db.tasks.add(task);
    await db.activity.add(activity('created', task));
  });
  return task;
}

/**
 * Actualiza una tarea. Reglas:
 * - Si la tarea está completada y el cambio deja subtareas pendientes, exige `allowReopen`
 *   (la interfaz pide confirmación) y entonces la reabre.
 * - Registra en el historial los cambios de responsable y de vencimiento.
 */
export async function updateTask(
  id: string,
  patch: Partial<Omit<Task, 'id' | 'createdAt'>>,
  opts: { allowReopen?: boolean } = {},
): Promise<void> {
  await db.transaction('rw', [db.tasks, db.activity], async () => {
    const current = await db.tasks.get(id);
    if (!current) throw new Error('La tarea ya no existe.');
    const merged = normalizeTask({ ...current, ...patch, id, updatedAt: nowTs() });
    if (merged.recurrence && !merged.seriesId) merged.seriesId = merged.id;
    const events = diffEvents(current, merged);
    if (current.status === 'completed' && patch.subtasks && pendingSubtasks(merged) > 0) {
      if (!opts.allowReopen) {
        throw new RuleError('reopen-required', 'La actividad está completada. Confirma su reapertura para añadir o reabrir subtareas pendientes.');
      }
      merged.status = 'open';
      merged.completedAt = null;
      events.push(activity('reopened', merged, [{ field: 'Estado', from: 'Completada', to: 'Pendiente' }]));
    }
    await db.tasks.put(merged);
    if (events.length) await db.activity.bulkAdd(events);
  });
}

/** Guarda (o edita) el registro de cierre. La fecha efectiva solo se propone la primera vez. */
export async function saveClosure(id: string, data: Partial<Closure>): Promise<void> {
  await db.transaction('rw', [db.tasks, db.activity], async () => {
    const task = await db.tasks.get(id);
    if (!task) throw new Error('La tarea ya no existe.');
    const ts = nowTs();
    const prev = task.closure;
    const closure = normalizeClosure({
      resultId: null,
      attentionTypeId: null,
      effectiveDate: prev ? prev.effectiveDate : task.completedAt ? localDateOf(task.completedAt) : null,
      responsible: task.responsible,
      observations: '',
      folio: task.folio,
      evidenceIds: [],
      recordedAt: prev?.recordedAt ?? ts,
      ...prev,
      ...data,
      updatedAt: ts,
    })!;
    const changes: FieldChange[] = [];
    const keys: [keyof Closure, string][] = [
      ['resultId', 'Resultado'],
      ['attentionTypeId', 'Tipo de atención'],
      ['effectiveDate', 'Fecha efectiva'],
      ['responsible', 'Responsable'],
      ['folio', 'Folio'],
      ['observations', 'Observaciones'],
    ];
    for (const [k, label] of keys) {
      const a = prev ? (prev[k] as string | null) : null;
      const b = closure[k] as string | null;
      if ((a || null) !== (b || null)) changes.push({ field: label, from: a || null, to: b || null });
    }
    await db.tasks.put({ ...task, closure, updatedAt: ts });
    if (changes.length || !prev) await db.activity.add(activity('closure', task, changes));
  });
}

/**
 * Completa una tarea. Si es recurrente, genera la siguiente ocurrencia
 * (ver reglas en domain/recurrence.ts) sin duplicados.
 */
export async function completeTask(id: string, opts: { completeSubtasks?: boolean } = {}): Promise<{ next: Task | null }> {
  return db.transaction('rw', [db.tasks, db.activity], async () => {
    let task = await db.tasks.get(id);
    if (!task || task.status === 'completed') return { next: null };
    if (opts.completeSubtasks && pendingSubtasks(task) > 0) {
      const at = nowTs();
      task = { ...task, subtasks: task.subtasks.map((s) => (s.done ? s : { ...s, done: true, completedAt: at })) };
    }
    const pending = pendingSubtasks(task);
    if (pending > 0) {
      throw new RuleError(
        'pending-subtasks',
        pending === 1 ? 'Queda 1 subtarea pendiente. Complétala para cerrar la actividad.' : `Quedan ${pending} subtareas pendientes. Complétalas para cerrar la actividad.`,
      );
    }
    const ts = nowTs();
    const today = todayISO();
    const updated: Task = { ...task, status: 'completed', completedAt: ts, updatedAt: ts };
    let next: Task | null = null;

    if (task.recurrence) {
      const seriesId = task.seriesId ?? task.id;
      updated.seriesId = seriesId;
      const base = task.dueDate ?? today;
      const nextDate = nextOccurrenceDate(task.recurrence, base, today);
      if (nextDate) {
        const existing = await db.tasks.where('[seriesId+dueDate]').equals([seriesId, nextDate]).first();
        if (existing) {
          updated.nextOccurrenceId = existing.id;
        } else {
          next = buildTask({
            title: task.title,
            description: task.description,
            notes: task.notes,
            dueDate: nextDate,
            dueTime: task.dueTime,
            priority: task.priority,
            categoryId: task.categoryId,
            projectId: task.projectId,
            tagIds: task.tagIds,
            subtasks: task.subtasks.map((s) => ({ ...s, id: newId(), done: false, createdAt: ts, completedAt: null })),
            recurrence: task.recurrence,
            seriesId,
            order: task.order,
            responsible: task.responsible,
            customValues: task.customValues,
          });
          await db.tasks.add(next);
          updated.nextOccurrenceId = next.id;
        }
      }
    }
    await db.tasks.put(updated);
    await db.activity.add(activity('completed', updated));
    return { next };
  });
}

export async function reopenTask(id: string): Promise<void> {
  await db.transaction('rw', [db.tasks, db.activity], async () => {
    const task = await db.tasks.get(id);
    if (!task || task.status === 'open') return;
    if (task.status === 'cancelled') {
      const updated: Task = { ...task, status: 'open', cancelledAt: null, updatedAt: nowTs() };
      await db.tasks.put(updated);
      await db.activity.add(activity('reopened', updated, [{ field: 'Estado', from: 'Cancelada', to: 'Pendiente' }]));
      return;
    }
    // Si ya se generó la siguiente ocurrencia y no se ha tocado, se retira para no tener dos abiertas.
    if (task.nextOccurrenceId) {
      const next = await db.tasks.get(task.nextOccurrenceId);
      if (next && next.status === 'open' && next.createdAt === next.updatedAt) {
        await db.tasks.delete(next.id);
      }
    }
    const updated: Task = { ...task, status: 'open', completedAt: null, nextOccurrenceId: null, updatedAt: nowTs() };
    await db.tasks.put(updated);
    await db.activity.add(activity('reopened', updated));
  });
}

/** Cancela una actividad: estado separado que no cuenta como concluida. */
export async function cancelTask(id: string): Promise<void> {
  await db.transaction('rw', [db.tasks, db.activity], async () => {
    const task = await db.tasks.get(id);
    if (!task || task.status === 'cancelled') return;
    const ts = nowTs();
    const prev = task.status === 'completed' ? 'Completada' : 'Pendiente';
    const updated: Task = { ...task, status: 'cancelled', cancelledAt: ts, completedAt: null, updatedAt: ts };
    await db.tasks.put(updated);
    await db.activity.add(activity('cancelled', updated, [{ field: 'Estado', from: prev, to: 'Cancelada' }]));
  });
}

export async function toggleTask(task: Task): Promise<{ next: Task | null }> {
  if (task.status !== 'open') {
    await reopenTask(task.id);
    return { next: null };
  }
  return completeTask(task.id);
}

export interface TaskDeletion {
  tasks: Task[];
  attachments: Attachment[];
  files: FileBlob[];
}

/** Elimina tareas (y sus documentos) y devuelve una copia para poder deshacer. */
export async function deleteTasks(ids: string[]): Promise<TaskDeletion> {
  return db.transaction('rw', [db.tasks, db.activity, db.attachments, db.files], async () => {
    const tasks = (await db.tasks.bulkGet(ids)).filter((t): t is Task => !!t);
    const taskIds = tasks.map((t) => t.id);
    const attachments = taskIds.length ? await db.attachments.where('taskId').anyOf(taskIds).toArray() : [];
    const files = (await db.files.bulkGet(attachments.map((a) => a.id))).filter((f): f is FileBlob => !!f);
    await db.tasks.bulkDelete(taskIds);
    await db.attachments.bulkDelete(attachments.map((a) => a.id));
    await db.files.bulkDelete(files.map((f) => f.id));
    await db.activity.bulkAdd(tasks.map((t) => activity('deleted', t)));
    return { tasks, attachments, files };
  });
}

export async function restoreTasks(d: TaskDeletion): Promise<void> {
  if (!d.tasks.length) return;
  await db.transaction('rw', [db.tasks, db.attachments, db.files], async () => {
    await db.tasks.bulkPut(d.tasks);
    await db.attachments.bulkPut(d.attachments);
    await db.files.bulkPut(d.files);
  });
}

export async function duplicateTask(id: string): Promise<Task | null> {
  const t = await db.tasks.get(id);
  if (!t) return null;
  return createTask({
    ...t,
    title: `${t.title} (copia)`.slice(0, LIMITS.title),
    status: 'open',
    completedAt: null,
    cancelledAt: null,
    closure: null,
    subtasks: t.subtasks.map((s) => ({ ...s, id: newId() })),
    seriesId: null,
    nextOccurrenceId: null,
    order: t.order + 0.5,
  });
}

/** Reordena: reutiliza las posiciones existentes del grupo en el nuevo orden (no afecta a otras listas). */
export async function reorderTasks(orderedIds: string[]): Promise<void> {
  await db.transaction('rw', db.tasks, async () => {
    const tasks = (await db.tasks.bulkGet(orderedIds)).filter((t): t is Task => !!t);
    const slots = tasks.map((t) => t.order).sort((a, b) => a - b);
    // Garantiza posiciones distintas
    for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const updates: Task[] = [];
    orderedIds.forEach((id, i) => {
      const t = byId.get(id);
      if (t && t.order !== slots[i]) updates.push({ ...t, order: slots[i] });
    });
    await db.tasks.bulkPut(updates);
  });
}

/* ------------------------------------------------------------------ */
/* Proyectos                                                            */
/* ------------------------------------------------------------------ */

export async function createProject(p: Pick<Project, 'name'> & Partial<Project>): Promise<Project> {
  const ts = nowTs();
  const project: Project = {
    description: '',
    color: '#81866A',
    targetDate: null,
    status: 'active',
    order: Date.now(),
    ...p,
    name: p.name.trim().slice(0, LIMITS.name),
    id: newId(),
    createdAt: ts,
    updatedAt: ts,
  };
  if (!project.name) throw new Error('El proyecto necesita un nombre.');
  await db.projects.add(project);
  return project;
}

export async function updateProject(id: string, patch: Partial<Omit<Project, 'id' | 'createdAt'>>): Promise<void> {
  if (patch.name !== undefined && !patch.name.trim()) throw new Error('El proyecto necesita un nombre.');
  await db.projects.update(id, { ...patch, updatedAt: nowTs() });
}

export interface ProjectDeletion {
  project: Project;
  movedTaskIds: string[];
  deletedTasks: Task[];
  deleted?: TaskDeletion;
}

/** Elimina un proyecto. mode 'keep' mueve sus tareas al Inbox; 'delete' también elimina sus tareas. */
export async function deleteProject(id: string, mode: 'keep' | 'delete'): Promise<ProjectDeletion | null> {
  return db.transaction('rw', [db.projects, db.tasks, db.attachments, db.files, db.activity], async () => {
    const project = await db.projects.get(id);
    if (!project) return null;
    const tasks = await db.tasks.where('projectId').equals(id).toArray();
    let deleted: TaskDeletion | undefined;
    if (mode === 'delete') {
      deleted = await deleteTasks(tasks.map((t) => t.id));
    } else {
      const ts = nowTs();
      await db.tasks.bulkPut(tasks.map((t) => ({ ...t, projectId: null, updatedAt: ts })));
    }
    await db.projects.delete(id);
    return {
      project,
      movedTaskIds: mode === 'keep' ? tasks.map((t) => t.id) : [],
      deletedTasks: mode === 'delete' ? tasks : [],
      deleted,
    };
  });
}

export async function undoDeleteProject(d: ProjectDeletion): Promise<void> {
  await db.transaction('rw', [db.projects, db.tasks, db.attachments, db.files], async () => {
    await db.projects.put(d.project);
    if (d.deleted) await restoreTasks(d.deleted);
    else if (d.deletedTasks.length) await db.tasks.bulkPut(d.deletedTasks);
    const moved = (await db.tasks.bulkGet(d.movedTaskIds)).filter((t): t is Task => !!t && t.projectId === null);
    await db.tasks.bulkPut(moved.map((t) => ({ ...t, projectId: d.project.id })));
  });
}

/* ------------------------------------------------------------------ */
/* Categorías                                                           */
/* ------------------------------------------------------------------ */

export async function createCategory(name: string, color: string, emoji = '✨'): Promise<Category> {
  const n = name.trim().slice(0, LIMITS.name);
  if (!n) throw new Error('El área necesita un nombre.');
  const ts = nowTs();
  const last = await db.categories.orderBy('order').last();
  const c: Category = { id: newId(), name: n, emoji, color, order: (last?.order ?? 0) + 1, createdAt: ts, updatedAt: ts };
  await db.categories.add(c);
  return c;
}

export async function updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'color' | 'emoji'>>): Promise<void> {
  if (patch.name !== undefined && !patch.name.trim()) throw new Error('El área necesita un nombre.');
  await db.categories.update(id, { ...patch, updatedAt: nowTs() });
}

export async function reorderCategories(orderedIds: string[]): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    await Promise.all(orderedIds.map((id, i) => db.categories.update(id, { order: i })));
  });
}

/**
 * Elimina una categoría. Sus tareas NUNCA se eliminan: se reasignan a `reassignTo`
 * o quedan sin categoría (null).
 */
export async function deleteCategory(id: string, reassignTo: string | null): Promise<number> {
  return db.transaction('rw', [db.categories, db.tasks], async () => {
    if (reassignTo === id) reassignTo = null;
    const tasks = await db.tasks.where('categoryId').equals(id).toArray();
    const ts = nowTs();
    await db.tasks.bulkPut(tasks.map((t) => ({ ...t, categoryId: reassignTo, updatedAt: ts })));
    await db.categories.delete(id);
    return tasks.length;
  });
}

/* ------------------------------------------------------------------ */
/* Etiquetas                                                            */
/* ------------------------------------------------------------------ */

export async function getOrCreateTag(name: string): Promise<Tag> {
  const n = name.trim().replace(/^#/, '').slice(0, 60);
  if (!n) throw new Error('La etiqueta necesita un nombre.');
  return db.transaction('rw', db.tags, async () => {
    const all = await db.tags.toArray();
    const found = all.find((t) => t.name.toLocaleLowerCase('es-MX') === n.toLocaleLowerCase('es-MX'));
    if (found) return found;
    const tag: Tag = { id: newId(), name: n, createdAt: nowTs() };
    await db.tags.add(tag);
    return tag;
  });
}

export async function renameTag(id: string, name: string): Promise<void> {
  const n = name.trim().replace(/^#/, '').slice(0, 60);
  if (!n) throw new Error('La etiqueta necesita un nombre.');
  const clash = await db.tags.where('name').equals(n).first();
  if (clash && clash.id !== id) throw new Error('Ya existe una etiqueta con ese nombre.');
  await db.tags.update(id, { name: n });
}

export async function deleteTag(id: string): Promise<void> {
  await db.transaction('rw', [db.tags, db.tasks], async () => {
    const tasks = await db.tasks.where('tagIds').equals(id).toArray();
    const ts = nowTs();
    await db.tasks.bulkPut(tasks.map((t) => ({ ...t, tagIds: t.tagIds.filter((x) => x !== id), updatedAt: ts })));
    await db.tags.delete(id);
  });
}

/* ------------------------------------------------------------------ */
/* Configuración                                                        */
/* ------------------------------------------------------------------ */

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('settings'))?.value ?? DEFAULT_SETTINGS;
    await db.settings.put({ key: 'settings', value: normalizeSettings({ ...current, ...patch }) });
  });
}


/* ------------------------------------------------------------------ */
/* Subtareas                                                            */
/* ------------------------------------------------------------------ */

export function newSubtask(title: string): Subtask {
  return { id: newId(), title: title.trim().slice(0, LIMITS.title), done: false, createdAt: nowTs(), completedAt: null };
}

/** Marca/desmarca subtareas conservando la fecha de ejecución. */
export function toggleSubtask(list: Subtask[], id: string): Subtask[] {
  return list.map((s) => (s.id === id ? { ...s, done: !s.done, completedAt: s.done ? null : nowTs() } : s));
}

/* ------------------------------------------------------------------ */
/* Campos personalizados                                                */
/* ------------------------------------------------------------------ */

export async function createCustomField(f: Pick<CustomField, 'name' | 'type'> & Partial<CustomField>): Promise<CustomField> {
  const ts = nowTs();
  const last = await db.customFields.orderBy('order').last();
  const field = normalizeCustomField({ options: [], scope: { kind: 'all' }, description: '', ...f, id: newId(), order: (last?.order ?? 0) + 1, archived: false, createdAt: ts, updatedAt: ts });
  await db.customFields.add(field);
  return field;
}

/** Conversiones de tipo que no destruyen información. */
const SAFE_CONVERSIONS: Partial<Record<CustomFieldType, CustomFieldType[]>> = {
  text: ['longtext'],
  longtext: ['text'],
  number: ['currency', 'text', 'longtext'],
  currency: ['number', 'text', 'longtext'],
  select: ['multiselect'],
  date: ['text', 'longtext'],
};

export function isSafeConversion(from: CustomFieldType, to: CustomFieldType): boolean {
  return from === to || (SAFE_CONVERSIONS[from]?.includes(to) ?? false);
}

/** Cuántas actividades tienen valor en un campo. */
export async function countFieldValues(fieldId: string): Promise<number> {
  return db.tasks.filter((t) => t.customValues?.[fieldId] !== undefined).count();
}

/**
 * Actualiza un campo. Si cambia de tipo, convierte los valores cuando es posible; los que
 * no se pueden convertir solo se eliminan si `discardIncompatible` es true (la interfaz advierte antes).
 */
export async function updateCustomField(id: string, patch: Partial<Omit<CustomField, 'id' | 'createdAt'>>, discardIncompatible = false): Promise<void> {
  await db.transaction('rw', [db.customFields, db.tasks], async () => {
    const cur = await db.customFields.get(id);
    if (!cur) throw new Error('El campo ya no existe.');
    const next = normalizeCustomField({ ...cur, ...patch, id, updatedAt: nowTs() });
    if (next.type !== cur.type) {
      const safe = isSafeConversion(cur.type, next.type);
      if (!safe && !discardIncompatible) throw new Error('Cambiar el tipo eliminaría valores existentes. Confirma para continuar.');
      const tasks = await db.tasks.filter((t) => t.customValues?.[id] !== undefined).toArray();
      const updated = tasks.map((t) => {
        const values = { ...t.customValues };
        const v = values[id];
        if (!safe) delete values[id];
        else if (next.type === 'multiselect' && typeof v === 'string') values[id] = [v];
        else if ((next.type === 'text' || next.type === 'longtext') && typeof v !== 'string') values[id] = String(v);
        return { ...t, customValues: values };
      });
      await db.tasks.bulkPut(updated);
    }
    await db.customFields.put(next);
  });
}

export async function reorderCustomFields(ids: string[]): Promise<void> {
  await db.transaction('rw', db.customFields, async () => {
    await Promise.all(ids.map((id, i) => db.customFields.update(id, { order: i })));
  });
}

/** Elimina definitivamente un campo y sus valores (archivar es la opción que conserva datos). */
export async function deleteCustomField(id: string): Promise<void> {
  await db.transaction('rw', [db.customFields, db.tasks], async () => {
    const tasks = await db.tasks.filter((t) => t.customValues?.[id] !== undefined).toArray();
    await db.tasks.bulkPut(
      tasks.map((t) => {
        const values = { ...t.customValues };
        delete values[id];
        return { ...t, customValues: values };
      }),
    );
    await db.customFields.delete(id);
  });
}

/* ------------------------------------------------------------------ */
/* Documentos adjuntos                                                  */
/* ------------------------------------------------------------------ */

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const ACCEPTED_EXT = /\.(pdf|docx|xlsx|txt|md|csv|jpe?g|png|gif|webp|heic|heif)$/i;
export const ACCEPT_ATTR = '.pdf,.docx,.xlsx,.txt,.md,.csv,.jpg,.jpeg,.png,.gif,.webp,.heic,.heif,application/pdf,image/*,text/plain';

export async function addAttachment(taskId: string, file: File): Promise<Attachment> {
  if (!ACCEPTED_EXT.test(file.name)) {
    throw new RuleError('file-type', `“${file.name}” no es un tipo compatible. Usa PDF, Word (.docx), Excel (.xlsx), TXT o imágenes.`);
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new RuleError('file-too-large', `“${file.name}” supera el límite de 25 MB por documento.`);
  }
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.usage !== undefined && est.quota - est.usage < file.size * 1.2) {
      throw new RuleError('storage-full', 'No hay espacio suficiente en el almacenamiento de la app para este documento.');
    }
  } catch (e) {
    if (e instanceof RuleError) throw e;
  }
  const att: Attachment = {
    id: newId(),
    taskId,
    name: file.name.slice(0, 255),
    mime: file.type || 'application/octet-stream',
    size: file.size,
    addedAt: nowTs(),
    description: '',
    descriptionSource: 'none',
    extractStatus: 'pending',
  };
  // Safari guarda Blobs en IndexedDB; se copia a un Blob propio para no depender del File original.
  const blob = new Blob([await file.arrayBuffer()], { type: att.mime });
  await db.transaction('rw', [db.attachments, db.files, db.tasks], async () => {
    if (!(await db.tasks.get(taskId))) throw new Error('La actividad ya no existe.');
    await db.files.add({ id: att.id, blob });
    await db.attachments.add(att);
  });
  return att;
}

export async function updateAttachment(id: string, patch: Partial<Pick<Attachment, 'description' | 'descriptionSource' | 'extractStatus' | 'name'>>): Promise<void> {
  await db.attachments.update(id, patch);
}

export async function getAttachmentBlob(id: string): Promise<Blob | null> {
  return (await db.files.get(id))?.blob ?? null;
}

export interface AttachmentDeletion {
  attachment: Attachment;
  file: FileBlob | null;
}

export async function deleteAttachment(id: string): Promise<AttachmentDeletion | null> {
  return db.transaction('rw', [db.attachments, db.files, db.tasks], async () => {
    const attachment = await db.attachments.get(id);
    if (!attachment) return null;
    const file = (await db.files.get(id)) ?? null;
    await db.attachments.delete(id);
    await db.files.delete(id);
    // Quitarlo de la evidencia del cierre, si estaba
    const task = await db.tasks.get(attachment.taskId);
    if (task?.closure?.evidenceIds.includes(id)) {
      await db.tasks.put({ ...task, closure: { ...task.closure, evidenceIds: task.closure.evidenceIds.filter((x) => x !== id) } });
    }
    return { attachment, file };
  });
}

export async function restoreAttachment(d: AttachmentDeletion): Promise<void> {
  await db.transaction('rw', [db.attachments, db.files], async () => {
    if (d.file) await db.files.put(d.file);
    await db.attachments.put(d.attachment);
  });
}


/* ------------------------------------------------------------------ */
/* Metas                                                                */
/* ------------------------------------------------------------------ */

export async function createGoal(g: Pick<Goal, 'title'> & Partial<Goal>): Promise<Goal> {
  const ts = nowTs();
  const base = normalizeGoal({ kind: 'check', target: 1, current: 0, ...g, id: newId(), status: 'active', order: Date.now(), createdAt: ts, updatedAt: ts });
  // Las metas de número guardan su punto de partida (con fecha de ayer, para que el avance de hoy cuente)
  const goal = base.kind === 'count' && base.log.length === 0 ? { ...base, log: [{ date: addDays(todayISO(), -1), value: base.current }] } : base;
  await db.goals.add(goal);
  return goal;
}

/** Actualiza una meta. Si es de tipo número y alcanza su objetivo, se marca lograda. */
export async function updateGoal(id: string, patch: Partial<Omit<Goal, 'id' | 'createdAt'>>): Promise<{ achieved: boolean }> {
  return db.transaction('rw', db.goals, async () => {
    const cur = await db.goals.get(id);
    if (!cur) throw new Error('La meta ya no existe.');
    const ts = nowTs();
    const next = normalizeGoal({ ...cur, ...patch, id, updatedAt: ts });
    // Historial: el valor con el que termina cada día (una sola entrada por día)
    if (next.kind === 'count' && (next.current !== cur.current || next.log.length === 0)) {
      const today = todayISO();
      // Metas de antes de 3.7 (sin historial): su valor previo queda como punto de partida
      if (next.log.length === 0) next.log = [{ date: addDays(today, -1), value: cur.current }];
      next.log = [...next.log.filter((e) => e.date !== today), { date: today, value: next.current }].sort((a, b) => a.date.localeCompare(b.date));
    }
    let achieved = false;
    if (next.kind === 'count' && next.status === 'active' && next.target > 0 && next.current >= next.target) {
      next.status = 'achieved';
      next.achievedAt = ts;
      achieved = true;
    }
    if (next.status === 'achieved' && cur.status !== 'achieved') {
      next.achievedAt ??= ts;
      achieved = true;
    }
    if (next.status !== 'achieved') next.achievedAt = null;
    await db.goals.put(next);
    return { achieved };
  });
}

/** Elimina una meta. Sus tareas se conservan (solo pierden el vínculo). */
export async function deleteGoal(id: string): Promise<{ goal: Goal; taskIds: string[]; habitIds: string[] } | null> {
  return db.transaction('rw', [db.goals, db.tasks, db.habits], async () => {
    const goal = await db.goals.get(id);
    if (!goal) return null;
    const tasks = await db.tasks.where('goalId').equals(id).toArray();
    await db.tasks.bulkPut(tasks.map((t) => ({ ...t, goalId: null })));
    const habits = (await db.habits.toArray()).filter((h) => h.goalId === id);
    await db.habits.bulkPut(habits.map((h) => ({ ...h, goalId: null })));
    await db.goals.delete(id);
    return { goal, taskIds: tasks.map((t) => t.id), habitIds: habits.map((h) => h.id) };
  });
}

export async function restoreGoal(d: { goal: Goal; taskIds: string[]; habitIds?: string[] }): Promise<void> {
  await db.transaction('rw', [db.goals, db.tasks, db.habits], async () => {
    await db.goals.put(d.goal);
    const tasks = (await db.tasks.bulkGet(d.taskIds)).filter((t): t is Task => !!t && t.goalId === null);
    await db.tasks.bulkPut(tasks.map((t) => ({ ...t, goalId: d.goal.id })));
    const habits = (await db.habits.bulkGet(d.habitIds ?? [])).filter((h): h is Habit => !!h && !h.goalId);
    await db.habits.bulkPut(habits.map((h) => ({ ...h, goalId: d.goal.id })));
  });
}

/** Guarda tu palabra e intención del año. */
export async function saveYearPlan(year: number, plan: { word: string; intention: string }): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('settings'))?.value ?? DEFAULT_SETTINGS;
    const years = { ...(current.years ?? {}), [String(year)]: plan };
    await db.settings.put({ key: 'settings', value: normalizeSettings({ ...current, years }) });
  });
}

/* ------------------------------------------------------------------ */
/* Hábitos                                                              */
/* ------------------------------------------------------------------ */

export async function createHabit(h: Pick<Habit, 'title'> & Partial<Habit>): Promise<Habit> {
  const ts = nowTs();
  const habit = normalizeHabit({ weekdays: [], ...h, id: newId(), archived: false, order: Date.now(), createdAt: ts, updatedAt: ts });
  await db.habits.add(habit);
  return habit;
}

export async function updateHabit(id: string, patch: Partial<Omit<Habit, 'id' | 'createdAt'>>): Promise<void> {
  await db.transaction('rw', db.habits, async () => {
    const cur = await db.habits.get(id);
    if (!cur) throw new Error('El hábito ya no existe.');
    await db.habits.put(normalizeHabit({ ...cur, ...patch, id, updatedAt: nowTs() }));
  });
}

/** Marca o desmarca un hábito en un día. Devuelve si quedó cumplido. Nunca duplica registros. */
export async function toggleHabit(habitId: string, date: string): Promise<boolean> {
  return db.transaction('rw', db.habitLogs, async () => {
    const id = `${habitId}:${date}`;
    if (await db.habitLogs.get(id)) {
      await db.habitLogs.delete(id);
      return false;
    }
    await db.habitLogs.put({ id, habitId, date, at: nowTs() });
    return true;
  });
}

/** Elimina un hábito y su historial (devuelve copia para deshacer). Archivar es la opción que conserva. */
export async function deleteHabit(id: string): Promise<{ habit: Habit; logs: import('../domain/types').HabitLog[] } | null> {
  return db.transaction('rw', [db.habits, db.habitLogs], async () => {
    const habit = await db.habits.get(id);
    if (!habit) return null;
    const logs = await db.habitLogs.where('habitId').equals(id).toArray();
    await db.habitLogs.bulkDelete(logs.map((l) => l.id));
    await db.habits.delete(id);
    return { habit, logs };
  });
}

export async function restoreHabit(d: { habit: Habit; logs: import('../domain/types').HabitLog[] }): Promise<void> {
  await db.transaction('rw', [db.habits, db.habitLogs], async () => {
    await db.habits.put(d.habit);
    await db.habitLogs.bulkPut(d.logs);
  });
}

/* ------------------------------------------------------------------ */
/* Diario: ánimo, gratitud y orgullo                                    */
/* ------------------------------------------------------------------ */

export async function saveJournal(date: string, patch: { mood?: Mood | null; gratitude?: string; proud?: string }): Promise<void> {
  await db.transaction('rw', db.journal, async () => {
    const cur: JournalEntry = (await db.journal.get(date)) ?? { date, mood: null, gratitude: '', proud: '', updatedAt: nowTs() };
    const next: JournalEntry = {
      ...cur,
      ...patch,
      gratitude: (patch.gratitude ?? cur.gratitude).slice(0, LIMITS.description),
      proud: (patch.proud ?? cur.proud).slice(0, LIMITS.description),
      date,
      updatedAt: nowTs(),
    };
    await db.journal.put(next);
  });
}


/* ------------------------------------------------------------------ */
/* Finanzas                                                             */
/* ------------------------------------------------------------------ */

export type TransactionDraft = Pick<Transaction, 'kind' | 'amount' | 'date'> & Partial<Pick<Transaction, 'categoryId' | 'note' | 'fixedId' | 'cardId'>>;

export async function addTransaction(d: TransactionDraft): Promise<Transaction> {
  const ts = nowTs();
  const t = normalizeTransaction({ categoryId: null, note: '', fixedId: null, cardId: null, ...d, id: newId(), createdAt: ts, updatedAt: ts });
  await db.transactions.add(t);
  return t;
}

export async function updateTransaction(id: string, patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>): Promise<void> {
  await db.transaction('rw', db.transactions, async () => {
    const cur = await db.transactions.get(id);
    if (!cur) throw new Error('El movimiento ya no existe.');
    await db.transactions.put(normalizeTransaction({ ...cur, ...patch, id, updatedAt: nowTs() }));
  });
}

export async function deleteTransaction(id: string): Promise<Transaction | null> {
  return db.transaction('rw', db.transactions, async () => {
    const t = await db.transactions.get(id);
    if (t) await db.transactions.delete(id);
    return t ?? null;
  });
}

export async function restoreTransaction(t: Transaction): Promise<void> {
  await db.transactions.put(t);
}

export async function saveFinanceCategory(c: Partial<FinanceCategory> & Pick<FinanceCategory, 'name' | 'kind'>): Promise<FinanceCategory> {
  const ts = nowTs();
  const existing = c.id ? await db.finCategories.get(c.id) : undefined;
  const last = existing ? null : await db.finCategories.orderBy('order').last();
  const cat = normalizeFinanceCategory({
    color: '#C9B8A3',
    budget: 0,
    archived: false,
    ...existing,
    ...c,
    id: existing?.id ?? newId(),
    order: existing?.order ?? (last?.order ?? 0) + 1,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.finCategories.put(cat);
  return cat;
}

/** Archiva una categoría (sus movimientos se conservan y siguen contando en su mes). */
export async function archiveFinanceCategory(id: string, archived = true): Promise<void> {
  await db.finCategories.update(id, { archived, updatedAt: nowTs() });
}

/** Elimina una categoría. Sus movimientos, recurrentes y compras a meses se conservan, sin categoría. */
export async function deleteFinanceCategory(id: string): Promise<void> {
  const ts = nowTs();
  await db.transaction('rw', [db.finCategories, db.transactions, db.fixedExpenses, db.installments], async () => {
    await db.transactions.filter((t) => t.categoryId === id).modify({ categoryId: null, updatedAt: ts });
    await db.fixedExpenses.filter((f) => f.categoryId === id).modify({ categoryId: null, updatedAt: ts });
    await db.installments.filter((i) => i.categoryId === id).modify({ categoryId: null, updatedAt: ts });
    await db.finCategories.delete(id);
  });
}

export async function saveSavings(g: Partial<SavingsGoal> & Pick<SavingsGoal, 'name'>): Promise<SavingsGoal> {
  const ts = nowTs();
  const existing = g.id ? await db.savings.get(g.id) : undefined;
  const sv = normalizeSavings({
    target: 0,
    note: '',
    archived: false,
    ...existing,
    ...g,
    id: existing?.id ?? newId(),
    order: existing?.order ?? Date.now(),
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.savings.put(sv);
  return sv;
}

/** Aportar (monto > 0) o retirar (monto < 0) de un apartado. No permite dejar saldo negativo. */
export async function addSavingsMove(savingsId: string, amount: number, date: string, note = ''): Promise<SavingsMove> {
  return db.transaction('rw', [db.savings, db.savingsMoves], async () => {
    if (!(await db.savings.get(savingsId))) throw new Error('El apartado ya no existe.');
    const amt = Math.round(amount);
    if (!amt) throw new Error('Indica un monto.');
    if (amt < 0) {
      const balance = (await db.savingsMoves.where('savingsId').equals(savingsId).toArray()).reduce((n, m) => n + m.amount, 0);
      if (balance + amt < 0) throw new Error('No puedes retirar más de lo que llevas ahorrado en este apartado.');
    }
    const m: SavingsMove = { id: newId(), savingsId, amount: amt, date, note: note.slice(0, LIMITS.description), createdAt: nowTs() };
    await db.savingsMoves.add(m);
    return m;
  });
}

export async function deleteSavingsMove(id: string): Promise<SavingsMove | null> {
  const m = await db.savingsMoves.get(id);
  if (m) await db.savingsMoves.delete(id);
  return m ?? null;
}

export async function deleteSavings(id: string): Promise<{ goal: SavingsGoal; moves: SavingsMove[] } | null> {
  return db.transaction('rw', [db.savings, db.savingsMoves], async () => {
    const goal = await db.savings.get(id);
    if (!goal) return null;
    const moves = await db.savingsMoves.where('savingsId').equals(id).toArray();
    await db.savingsMoves.bulkDelete(moves.map((m) => m.id));
    await db.savings.delete(id);
    return { goal, moves };
  });
}

export async function restoreSavings(d: { goal: SavingsGoal; moves: SavingsMove[] }): Promise<void> {
  await db.transaction('rw', [db.savings, db.savingsMoves], async () => {
    await db.savings.put(d.goal);
    await db.savingsMoves.bulkPut(d.moves);
  });
}

export async function saveFixed(f: Partial<FixedExpense> & Pick<FixedExpense, 'name' | 'amount' | 'day'>): Promise<FixedExpense> {
  // kind y cardId se normalizan (los ingresos no llevan tarjeta)
  const ts = nowTs();
  const existing = f.id ? await db.fixedExpenses.get(f.id) : undefined;
  const fx = normalizeFixed({
    categoryId: null,
    active: true,
    note: '',
    kind: 'expense',
    cardId: null,
    ...existing,
    ...f,
    id: existing?.id ?? newId(),
    order: existing?.order ?? Date.now(),
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.fixedExpenses.put(fx);
  return fx;
}

export async function deleteFixed(id: string): Promise<FixedExpense | null> {
  // Los pagos ya registrados se conservan como gastos normales.
  const f = await db.fixedExpenses.get(id);
  if (f) await db.fixedExpenses.delete(id);
  return f ?? null;
}

/**
 * Registra el cargo (o ingreso) recurrente de un periodo como movimiento, con su tarjeta.
 * Idempotente: si ya hay un registro de ese recurrente dentro del periodo, no lo duplica.
 */
export async function payFixed(fixedId: string, period: { start: string; end: string }, date: string, amount?: number): Promise<Transaction> {
  return db.transaction('rw', [db.fixedExpenses, db.transactions], async () => {
    const f = await db.fixedExpenses.get(fixedId);
    if (!f) throw new Error('El gasto fijo ya no existe.');
    const existing = (await db.transactions.where('fixedId').equals(fixedId).toArray()).find((t) => t.date >= period.start && t.date <= period.end);
    if (existing) return existing;
    const ts = nowTs();
    const t = normalizeTransaction({ id: newId(), kind: f.kind, amount: amount ?? f.amount, date, categoryId: f.categoryId, note: f.name, fixedId, cardId: f.kind === 'expense' ? f.cardId : null, createdAt: ts, updatedAt: ts });
    await db.transactions.add(t);
    return t;
  });
}

/* ---------- Tarjetas ---------- */

export async function saveCard(c: Partial<Card> & Pick<Card, 'name' | 'cutDay' | 'payDay'>): Promise<Card> {
  const ts = nowTs();
  const existing = c.id ? await db.cards.get(c.id) : undefined;
  const last = existing ? null : await db.cards.orderBy('order').last();
  const card = normalizeCard({
    color: '#9DBBE8',
    active: true,
    ...existing,
    ...c,
    id: existing?.id ?? newId(),
    order: existing?.order ?? (last?.order ?? 0) + 1,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.cards.put(card);
  return card;
}

/** Elimina una tarjeta. Los gastos, cargos fijos y compras a meses se conservan sin tarjeta. */
export async function deleteCard(id: string): Promise<void> {
  await db.transaction('rw', [db.cards, db.transactions, db.fixedExpenses, db.installments, db.settings], async () => {
    const ts = nowTs();
    const tx = await db.transactions.where('cardId').equals(id).toArray();
    await db.transactions.bulkPut(tx.map((t) => ({ ...t, cardId: null, updatedAt: ts })));
    const fx = (await db.fixedExpenses.toArray()).filter((f) => f.cardId === id);
    await db.fixedExpenses.bulkPut(fx.map((f) => ({ ...f, cardId: null, updatedAt: ts })));
    const ins = await db.installments.where('cardId').equals(id).toArray();
    await db.installments.bulkPut(ins.map((i) => ({ ...i, cardId: null, updatedAt: ts })));
    const row = await db.settings.get('settings');
    if (row && (row.value as { defaultCardId?: string | null }).defaultCardId === id) {
      await db.settings.put({ ...row, value: normalizeSettings({ ...row.value, defaultCardId: null }) });
    }
    await db.cards.delete(id);
  });
}

/* ---------- Compras a meses ---------- */

export async function saveInstallment(i: Partial<Installment> & Pick<Installment, 'name' | 'monthly' | 'months' | 'firstDate'>): Promise<Installment> {
  const ts = nowTs();
  const existing = i.id ? await db.installments.get(i.id) : undefined;
  const inst = normalizeInstallment({
    cardId: null,
    categoryId: null,
    note: '',
    ...existing,
    ...i,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  });
  await db.installments.put(inst);
  return inst;
}

export async function deleteInstallment(id: string): Promise<Installment | null> {
  const i = await db.installments.get(id);
  if (i) await db.installments.delete(id);
  return i ?? null;
}

export async function restoreInstallment(i: Installment): Promise<void> {
  await db.installments.put(i);
}

/* ---------- Saldos de tarjetas ---------- */

/** Captura el saldo que te muestra tu banco (lo que debes) a una fecha. */
export async function setCardBalance(id: string, balance: number, date: string): Promise<void> {
  await db.transaction('rw', db.cards, async () => {
    const c = await db.cards.get(id);
    if (!c) throw new Error('La tarjeta ya no existe.');
    await db.cards.put(normalizeCard({ ...c, balance: Math.round(balance), balanceDate: date, updatedAt: nowTs() }));
  });
}

/**
 * Registra un pago a la tarjeta: el nuevo saldo = saldo estimado a esa fecha − pago.
 * No es un gasto (los gastos ya se contaron al hacer cada compra).
 */
export async function registerCardPayment(id: string, amount: number, date: string): Promise<number> {
  return db.transaction('rw', [db.cards, db.transactions], async () => {
    const c = await db.cards.get(id);
    if (!c) throw new Error('La tarjeta ya no existe.');
    if (c.balance === null || c.balance === undefined || !c.balanceDate) throw new Error('Primero captura el saldo actual de la tarjeta.');
    if (date < c.balanceDate) throw new Error('La fecha del pago no puede ser anterior a la del último saldo capturado.');
    const charges = (await db.transactions.where('cardId').equals(id).toArray())
      .filter((t) => t.kind === 'expense' && t.date > c.balanceDate! && t.date <= date)
      .reduce((n, t) => n + t.amount, 0);
    const next = c.balance + charges - Math.round(amount);
    await db.cards.put(normalizeCard({ ...c, balance: next, balanceDate: date, updatedAt: nowTs() }));
    return next;
  });
}
