import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Card, Installment, Category, CustomField, FinanceCategory, FixedExpense, Goal, Habit, HabitLog, JournalEntry, Project, SavingsGoal, SavingsMove, Settings, Tag, Task, Transaction, VisionBoard, VisionItem } from '../domain/types';
import { DEFAULT_SETTINGS } from '../domain/types';
import { normalizeSettings } from '../domain/validate';

export interface DataState {
  ready: boolean;
  tasks: Task[];
  projects: Project[];
  categories: Category[];
  tags: Tag[];
  settings: Settings;
  /** Campos personalizados (incluye archivados), en orden de visualización. */
  customFields: CustomField[];
  visionBoards: VisionBoard[];
  visionItems: VisionItem[];
  goals: Goal[];
  habits: Habit[];
  habitLogs: HabitLog[];
  journal: JournalEntry[];
  finCategories: FinanceCategory[];
  transactions: Transaction[];
  savings: SavingsGoal[];
  savingsMoves: SavingsMove[];
  fixedExpenses: FixedExpense[];
  cards: Card[];
  installments: Installment[];
  cardById: Map<string, Card>;
  finCategoryById: Map<string, FinanceCategory>;
  projectById: Map<string, Project>;
  categoryById: Map<string, Category>;
  tagById: Map<string, Tag>;
  tagNames: Map<string, string>;
}

const DataContext = createContext<DataState | null>(null);

/**
 * Suscripciones reactivas a IndexedDB (Dexie liveQuery).
 * Cada tabla se observa por separado: cambiar una tarea no vuelve a consultar proyectos, etc.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const projects = useLiveQuery(() => db.projects.orderBy('order').toArray(), []);
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []);
  const tags = useLiveQuery(() => db.tags.toArray(), []);
  const settingsRow = useLiveQuery(() => db.settings.get('settings'), []);
  const customFields = useLiveQuery(() => db.customFields.orderBy('order').toArray(), []);
  const goals = useLiveQuery(() => db.goals.orderBy('order').toArray(), []);
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const journal = useLiveQuery(() => db.journal.toArray(), []);
  const finCategories = useLiveQuery(() => db.finCategories.orderBy('order').toArray(), []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), []);
  const savings = useLiveQuery(() => db.savings.orderBy('order').toArray(), []);
  const savingsMoves = useLiveQuery(() => db.savingsMoves.toArray(), []);
  const fixedExpenses = useLiveQuery(() => db.fixedExpenses.orderBy('order').toArray(), []);
  const cards = useLiveQuery(() => db.cards.orderBy('order').toArray(), []);
  const installments = useLiveQuery(() => db.installments.toArray(), []);
  const visionBoards = useLiveQuery(() => db.visionBoards.orderBy('order').toArray(), []);
  const visionItems = useLiveQuery(() => db.visionItems.toArray(), []);
  const cardById = useMemo(() => new Map((cards ?? []).map((c) => [c.id, c])), [cards]);
  const finCategoryById = useMemo(() => new Map((finCategories ?? []).map((c) => [c.id, c])), [finCategories]);

  const projectById = useMemo(() => new Map((projects ?? []).map((p) => [p.id, p])), [projects]);
  const categoryById = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);
  const tagById = useMemo(() => new Map((tags ?? []).map((t) => [t.id, t])), [tags]);
  const tagNames = useMemo(() => new Map((tags ?? []).map((t) => [t.id, t.name])), [tags]);
  const sortedTags = useMemo(
    () => [...(tags ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'es-MX', { sensitivity: 'base' })),
    [tags],
  );
  const settings = useMemo(
    () => (settingsRow ? normalizeSettings(settingsRow.value) : DEFAULT_SETTINGS),
    [settingsRow],
  );

  const value = useMemo<DataState>(
    () => ({
      ready: tasks !== undefined && projects !== undefined && categories !== undefined && tags !== undefined,
      tasks: tasks ?? [],
      projects: projects ?? [],
      categories: categories ?? [],
      tags: sortedTags,
      settings,
      customFields: customFields ?? [],
      goals: goals ?? [],
      habits: habits ?? [],
      habitLogs: habitLogs ?? [],
      journal: journal ?? [],
      finCategories: finCategories ?? [],
      transactions: transactions ?? [],
      savings: savings ?? [],
      savingsMoves: savingsMoves ?? [],
      fixedExpenses: fixedExpenses ?? [],
      cards: cards ?? [],
      installments: installments ?? [],
      visionBoards: visionBoards ?? [],
      visionItems: visionItems ?? [],
      cardById,
      finCategoryById,
      projectById,
      categoryById,
      tagById,
      tagNames,
    }),
    [tasks, projects, categories, sortedTags, tags, settings, customFields, goals, habits, habitLogs, journal, finCategories, transactions, savings, savingsMoves, fixedExpenses, cards, installments, visionBoards, visionItems, cardById, finCategoryById, projectById, categoryById, tagById, tagNames],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData fuera de DataProvider');
  return ctx;
}
