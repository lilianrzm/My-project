import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal, Plus } from 'lucide-react';
import { useData } from '../state/data';
import { useFeedback, useUI } from '../state/ui';
import * as repo from '../db/repo';
import type { FinanceCategory, FixedExpense, MoneyKind, SavingsGoal, Transaction } from '../domain/types';
import { SWATCHES } from '../domain/types';
import { formatDayMonthYear, formatRelative } from '../domain/dates';
import { normalizeText } from '../domain/selectors';
import {
  budgetLines,
  fixedDueDate,
  fixedStatuses,
  formatMonth,
  money,
  monthOf,
  monthSummary,
  parseMoney,
  savingsBalance,
  shiftMonth,
} from '../domain/finance';
import { errorMessage } from '../hooks/useTaskActions';
import { EmptyState, Menu, Modal, PageHeader, ProgressBar, Section } from '../components/ui';
import { ColorPicker } from './Projects';

type Tab = 'summary' | 'movements' | 'savings' | 'fixed';
const TABS: { id: Tab; label: string }[] = [
  { id: 'summary', label: 'Resumen' },
  { id: 'movements', label: 'Movimientos' },
  { id: 'savings', label: 'Ahorros' },
  { id: 'fixed', label: 'Gastos fijos' },
];

/** Fecha sugerida para registrar algo en el mes mostrado: hoy si es el mes actual; si no, el día 1. */
const defaultDate = (month: string, today: string) => (monthOf(today) === month ? today : `${month}-01`);

export function FinancesPage() {
  const { today } = useUI();
  const [month, setMonth] = useState(monthOf(today));
  const [tab, setTab] = useState<Tab>('summary');
  const [editingTx, setEditingTx] = useState<Transaction | { kind: MoneyKind } | null>(null);

  return (
    <div className="page page-finance">
      <PageHeader
        eyebrow="Tu dinero"
        title="Finanzas"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditingTx({ kind: 'expense' })}>
            <Plus size={17} aria-hidden="true" /> Registrar
          </button>
        }
      />

      <div className="fin-bar">
        <div className="month-nav">
          <button type="button" className="icon-btn icon-btn-bordered" aria-label="Mes anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={18} />
          </button>
          <span className="month-label" aria-live="polite">
            {formatMonth(month)}
          </span>
          <button type="button" className="icon-btn icon-btn-bordered" aria-label="Mes siguiente" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={18} />
          </button>
          {month !== monthOf(today) && (
            <button type="button" className="btn btn-link btn-sm" onClick={() => setMonth(monthOf(today))}>
              Este mes
            </button>
          )}
        </div>
        <div className="segmented" role="tablist" aria-label="Secciones de finanzas">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`seg${tab === t.id ? ' is-on' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'summary' && <SummaryTab month={month} onAdd={(kind) => setEditingTx({ kind })} />}
      {tab === 'movements' && <MovementsTab month={month} onEdit={setEditingTx} />}
      {tab === 'savings' && <SavingsTab month={month} />}
      {tab === 'fixed' && <FixedTab month={month} />}

      <TransactionForm value={editingTx} defaultDay={defaultDate(month, today)} onClose={() => setEditingTx(null)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Resumen                                                              */
/* ------------------------------------------------------------------ */

function SummaryTab({ month, onAdd }: { month: string; onAdd: (k: MoneyKind) => void }) {
  const { transactions, savingsMoves, finCategories, fixedExpenses } = useData();
  const { today } = useUI();
  const [editCats, setEditCats] = useState(false);
  const s = monthSummary(transactions, savingsMoves, month);
  const lines = useMemo(
    () => budgetLines(finCategories, transactions, month).filter((l) => l.spent > 0 || l.budget > 0).sort((a, b) => b.spent - a.spent),
    [finCategories, transactions, month],
  );
  const pending = fixedStatuses(fixedExpenses, transactions, month, today).filter((f) => f.state !== 'paid');
  const totalBudget = lines.reduce((n, l) => n + l.budget, 0);
  const budgeted = lines.filter((l) => l.budget > 0).reduce((n, l) => n + l.spent, 0);

  return (
    <>
      <div className="fin-tiles">
        <div className="fin-tile fin-income">
          <span className="fin-tile-label">Ingresos</span>
          <span className="fin-tile-value">{money(s.income)}</span>
        </div>
        <div className="fin-tile fin-expense">
          <span className="fin-tile-label">Gastos</span>
          <span className="fin-tile-value">{money(s.expense)}</span>
        </div>
        <div className="fin-tile fin-saved">
          <span className="fin-tile-label">Ahorrado</span>
          <span className="fin-tile-value">{money(s.saved)}</span>
        </div>
        <div className={`fin-tile fin-available${s.available < 0 ? ' is-negative' : ''}`}>
          <span className="fin-tile-label">Disponible</span>
          <span className="fin-tile-value">{money(s.available)}</span>
          <span className="fin-tile-hint">ingresos − gastos − ahorro</span>
        </div>
      </div>

      <div className="row-wrap">
        <button type="button" className="btn btn-quiet" onClick={() => onAdd('expense')}>
          Registrar gasto
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onAdd('income')}>
          Registrar ingreso
        </button>
      </div>

      {pending.length > 0 && (
        <Section title="Pagos pendientes del mes" count={pending.length}>
          <ul className="fin-list card">
            {pending.map((p) => (
              <FixedRow key={p.fixed.id} status={p} month={month} compact />
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Presupuesto del mes"
        actions={
          <button type="button" className="btn btn-link btn-sm" onClick={() => setEditCats(true)}>
            Categorías y presupuesto
          </button>
        }
      >
        {lines.length === 0 ? (
          <p className="muted small pad">
            Aún no hay gastos este mes. Define un presupuesto por categoría para ver cuánto te queda.
          </p>
        ) : (
          <div className="card budget-card">
            {totalBudget > 0 && (
              <p className="budget-total">
                {money(budgeted)} de {money(totalBudget)} presupuestados
              </p>
            )}
            <ul className="budget-list">
              {lines.map((l) => (
                <li key={l.category.id} className={`budget-line is-${l.state}`} style={{ '--c': l.category.color } as CSSProperties}>
                  <div className="budget-top">
                    <span className="budget-name">
                      <span className="dot" style={{ background: l.category.color }} aria-hidden="true" /> {l.category.name}
                    </span>
                    <span className="budget-amount">
                      {money(l.spent)}
                      {l.budget > 0 && <span className="muted"> / {money(l.budget, true)}</span>}
                    </span>
                  </div>
                  {l.budget > 0 && (
                    <>
                      <div className="budget-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, l.pct!)} aria-label={`${l.category.name}: ${l.pct}% del presupuesto`}>
                        <span style={{ width: `${Math.min(100, l.pct!)}%` }} />
                      </div>
                      <span className="budget-note">
                        {l.state === 'over'
                          ? `Te pasaste por ${money(l.spent - l.budget)}`
                          : l.state === 'near'
                            ? `Cerca del límite · quedan ${money(l.budget - l.spent)}`
                            : `Quedan ${money(l.budget - l.spent)}`}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
      <CategoryEditor open={editCats} onClose={() => setEditCats(false)} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Movimientos                                                          */
/* ------------------------------------------------------------------ */

function MovementsTab({ month, onEdit }: { month: string; onEdit: (t: Transaction) => void }) {
  const { transactions, finCategoryById, finCategories } = useData();
  const { today } = useUI();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<MoneyKind | 'all'>('all');
  const [cat, setCat] = useState('any');

  const list = useMemo(() => {
    const q = normalizeText(query.trim());
    return transactions
      .filter((t) => monthOf(t.date) === month)
      .filter((t) => kind === 'all' || t.kind === kind)
      .filter((t) => cat === 'any' || t.categoryId === cat)
      .filter((t) => !q || normalizeText(`${t.note} ${finCategoryById.get(t.categoryId ?? '')?.name ?? ''}`).includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [transactions, month, kind, cat, query, finCategoryById]);

  const groups = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of list) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [list]);

  return (
    <>
      <div className="toolbar-row fin-filters">
        <input type="search" className="fin-search" placeholder="Buscar por nota o categoría" aria-label="Buscar movimientos" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as MoneyKind | 'all')}>
          <option value="all">Gastos e ingresos</option>
          <option value="expense">Solo gastos</option>
          <option value="income">Solo ingresos</option>
        </select>
        <select aria-label="Categoría" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="any">Todas las categorías</option>
          {finCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {groups.length === 0 ? (
        <EmptyState title="Sin movimientos">No hay movimientos en {formatMonth(month).toLowerCase()} con estos filtros.</EmptyState>
      ) : (
        groups.map(([d, items]) => (
          <Section key={d} title={formatRelative(d, today)} count={items.length}>
            <ul className="fin-list card">
              {items.map((t) => {
                const c = t.categoryId ? finCategoryById.get(t.categoryId) : undefined;
                return (
                  <li key={t.id}>
                    <button type="button" className="tx-row" onClick={() => onEdit(t)}>
                      <span className="dot" style={{ background: c?.color ?? 'var(--border-strong)' }} aria-hidden="true" />
                      <span className="tx-main">
                        <span className="tx-title">{t.note || c?.name || (t.kind === 'income' ? 'Ingreso' : 'Gasto')}</span>
                        {t.note && c && <span className="tx-sub">{c.name}</span>}
                      </span>
                      <span className={`tx-amount${t.kind === 'income' ? ' is-income' : ''}`}>
                        {t.kind === 'income' ? '+' : '−'}
                        {money(t.amount)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Section>
        ))
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Ahorros                                                              */
/* ------------------------------------------------------------------ */

function SavingsTab({ month }: { month: string }) {
  const { savings, savingsMoves } = useData();
  const { today } = useUI();
  const { toast, confirm } = useFeedback();
  const [editing, setEditing] = useState<SavingsGoal | 'new' | null>(null);
  const [moving, setMoving] = useState<{ goal: SavingsGoal; dir: 1 | -1 } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const active = savings.filter((s) => !s.archived);
  const archived = savings.filter((s) => s.archived);
  const total = active.reduce((n, s) => n + savingsBalance(savingsMoves, s.id), 0);

  const remove = async (g: SavingsGoal) => {
    const ok = await confirm({ title: `Eliminar “${g.name}”`, message: 'Se borrarán también sus aportaciones y retiros.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    const d = await repo.deleteSavings(g.id);
    if (d) toast({ message: 'Apartado eliminado', action: { label: 'Deshacer', run: () => repo.restoreSavings(d) } });
  };

  return (
    <>
      <div className="fin-tiles fin-tiles-2">
        <div className="fin-tile fin-saved">
          <span className="fin-tile-label">Total ahorrado</span>
          <span className="fin-tile-value">{money(total)}</span>
        </div>
        <div className="fin-tile">
          <span className="fin-tile-label">Este mes</span>
          <span className="fin-tile-value">{money(savingsMoves.filter((m) => monthOf(m.date) === month).reduce((n, m) => n + m.amount, 0))}</span>
        </div>
      </div>
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} aria-hidden="true" /> Nuevo apartado
        </button>
      </div>
      {active.length === 0 ? (
        <EmptyState title="Aún no tienes apartados">Crea uno para tu fondo de emergencia, un viaje o algo que quieras comprar, y registra cuánto le vas sumando.</EmptyState>
      ) : (
        <ul className="savings-grid">
          {active.map((g) => {
            const bal = savingsBalance(savingsMoves, g.id);
            const pct = g.target > 0 ? Math.min(100, Math.round((bal / g.target) * 100)) : null;
            const moves = savingsMoves.filter((m) => m.savingsId === g.id).sort((a, b) => b.date.localeCompare(a.date));
            return (
              <li key={g.id} className="savings-card" style={{ '--g': g.color } as CSSProperties}>
                <div className="savings-head">
                  <span className="savings-name">{g.name}</span>
                  <Menu
                    label={`Opciones de ${g.name}`}
                    trigger={<MoreHorizontal size={18} />}
                    items={[
                      { label: 'Editar', onSelect: () => setEditing(g) },
                      { label: 'Archivar', onSelect: () => void repo.saveSavings({ ...g, archived: true }) },
                      'sep',
                      { label: 'Eliminar', danger: true, onSelect: () => void remove(g) },
                    ]}
                  />
                </div>
                <span className="savings-balance">{money(bal)}</span>
                {g.target > 0 && (
                  <>
                    <ProgressBar value={pct! / 100} label={`${g.name}: ${pct}% de la meta`} />
                    <span className="small muted">
                      {pct}% de {money(g.target, true)}
                      {g.dueDate ? ` · para el ${formatDayMonthYear(g.dueDate)}` : ''}
                      {bal >= g.target ? ' · ¡meta alcanzada!' : ` · faltan ${money(g.target - bal)}`}
                    </span>
                  </>
                )}
                <div className="savings-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setMoving({ goal: g, dir: 1 })}>
                    Aportar
                  </button>
                  <button type="button" className="btn btn-quiet btn-sm" disabled={bal <= 0} onClick={() => setMoving({ goal: g, dir: -1 })}>
                    Retirar
                  </button>
                  {moves.length > 0 && (
                    <button type="button" className="btn btn-link btn-sm" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                      {open === g.id ? 'Ocultar historial' : `Historial (${moves.length})`}
                    </button>
                  )}
                </div>
                {open === g.id && (
                  <ul className="savings-moves">
                    {moves.map((m) => (
                      <li key={m.id}>
                        <span className="small muted">{formatRelative(m.date, today)}</span>
                        <span className="savings-move-note">{m.note || (m.amount > 0 ? 'Aportación' : 'Retiro')}</span>
                        <span className={m.amount > 0 ? 'tx-amount is-income' : 'tx-amount'}>
                          {m.amount > 0 ? '+' : '−'}
                          {money(Math.abs(m.amount))}
                        </span>
                        <button
                          type="button"
                          className="btn btn-link btn-sm"
                          aria-label="Eliminar este movimiento"
                          onClick={async () => {
                            const d = await repo.deleteSavingsMove(m.id);
                            if (d) toast({ message: 'Movimiento eliminado', action: { label: 'Deshacer', run: () => void import('../db/db').then(({ db }) => db.savingsMoves.put(d)) } });
                          }}
                        >
                          Quitar
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {archived.length > 0 && (
        <Section title="Archivados" count={archived.length}>
          <ul className="manage-list">
            {archived.map((g) => (
              <li key={g.id} className="manage-item">
                <span className="manage-name">{g.name}</span>
                <span className="muted small">{money(savingsBalance(savingsMoves, g.id))}</span>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => void repo.saveSavings({ ...g, archived: false })}>
                  Reactivar
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <SavingsForm value={editing} onClose={() => setEditing(null)} />
      <SavingsMoveForm value={moving} defaultDay={defaultDate(month, today)} onClose={() => setMoving(null)} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Gastos fijos                                                         */
/* ------------------------------------------------------------------ */

function FixedTab({ month }: { month: string }) {
  const { fixedExpenses, transactions } = useData();
  const { today } = useUI();
  const [editing, setEditing] = useState<FixedExpense | 'new' | null>(null);
  const statuses = fixedStatuses(fixedExpenses, transactions, month, today);
  const inactive = fixedExpenses.filter((f) => !f.active);
  const total = statuses.reduce((n, s) => n + s.fixed.amount, 0);
  const paid = statuses.filter((s) => s.state === 'paid').reduce((n, s) => n + (s.paid?.amount ?? 0), 0);

  return (
    <>
      <div className="fin-tiles fin-tiles-2">
        <div className="fin-tile">
          <span className="fin-tile-label">Gastos fijos del mes</span>
          <span className="fin-tile-value">{money(total)}</span>
        </div>
        <div className="fin-tile fin-income">
          <span className="fin-tile-label">Ya pagado</span>
          <span className="fin-tile-value">{money(paid)}</span>
        </div>
      </div>
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} aria-hidden="true" /> Nuevo gasto fijo
        </button>
      </div>
      {statuses.length === 0 ? (
        <EmptyState title="Sin gastos fijos">Agrega la renta, el internet o tus suscripciones. Cada mes verás cuáles ya pagaste y cuáles se acercan.</EmptyState>
      ) : (
        <ul className="fin-list card">
          {statuses.map((s) => (
            <FixedRow key={s.fixed.id} status={s} month={month} onEdit={() => setEditing(s.fixed)} />
          ))}
        </ul>
      )}
      {inactive.length > 0 && (
        <Section title="Pausados" count={inactive.length}>
          <ul className="manage-list">
            {inactive.map((f) => (
              <li key={f.id} className="manage-item">
                <span className="manage-name">{f.name}</span>
                <span className="muted small">{money(f.amount)}</span>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(f)}>
                  Editar
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="hint pad">La app no envía notificaciones: los pagos que vencen en 5 días o menos aparecen en Resumen y en tu Inicio.</p>
      <FixedForm value={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function FixedRow({ status: s, month, compact = false, onEdit }: { status: ReturnType<typeof fixedStatuses>[number]; month: string; compact?: boolean; onEdit?: () => void }) {
  const { finCategoryById } = useData();
  const { today } = useUI();
  const { toast } = useFeedback();
  const c = s.fixed.categoryId ? finCategoryById.get(s.fixed.categoryId) : undefined;
  const label =
    s.state === 'paid'
      ? `Pagado ${formatRelative(s.paid!.date, today).toLowerCase()}`
      : s.state === 'overdue'
        ? `Venció ${formatRelative(s.due, today).toLowerCase()}`
        : s.daysLeft === 0
          ? 'Vence hoy'
          : `Vence ${formatRelative(s.due, today).toLowerCase()}`;
  const pay = async () => {
    try {
      const date = monthOf(today) === month ? today : s.due;
      const t = await repo.payFixed(s.fixed.id, month, date);
      toast({ message: `${s.fixed.name}: pago registrado`, action: { label: 'Deshacer', run: () => void repo.deleteTransaction(t.id) } });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    }
  };
  return (
    <li className={`fixed-row is-${s.state}`}>
      <span className="dot" style={{ background: c?.color ?? 'var(--border-strong)' }} aria-hidden="true" />
      <span className="tx-main">
        <span className="tx-title">{s.fixed.name}</span>
        <span className={`tx-sub fixed-state`}>
          {label}
          {!compact && ` · día ${s.fixed.day} de cada mes`}
        </span>
      </span>
      <span className="tx-amount">{money(s.paid?.amount ?? s.fixed.amount)}</span>
      {s.state === 'paid' ? (
        <button type="button" className="btn btn-link btn-sm" onClick={() => void repo.deleteTransaction(s.paid!.id)}>
          Desmarcar
        </button>
      ) : (
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => void pay()}>
          Marcar pagado
        </button>
      )}
      {onEdit && (
        <button type="button" className="btn btn-link btn-sm" onClick={onEdit}>
          Editar
        </button>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Formularios                                                          */
/* ------------------------------------------------------------------ */

function MoneyInput({ id, value, onChange, autoFocus = false, big = false }: { id?: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; big?: boolean }) {
  return (
    <div className={`money-input${big ? ' is-big' : ''}`}>
      <span aria-hidden="true">$</span>
      <input id={id} inputMode="decimal" autoComplete="off" placeholder="0.00" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

const centsToInput = (c: number) => (c ? (c / 100).toFixed(2) : '');

function TransactionForm({ value, defaultDay, onClose }: { value: Transaction | { kind: MoneyKind } | null; defaultDay: string; onClose: () => void }) {
  const { finCategories } = useData();
  const { toast } = useFeedback();
  const editing = value && 'id' in value ? value : null;
  const [kind, setKind] = useState<MoneyKind>('expense');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(defaultDay);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!value) return;
    setKind(value.kind);
    setAmount(editing ? centsToInput(editing.amount) : '');
    setDate(editing?.date ?? defaultDay);
    setCategoryId(editing?.categoryId ?? null);
    setNote(editing?.note ?? '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const cats = finCategories.filter((c) => c.kind === kind && (!c.archived || c.id === categoryId));

  const submit = async (again = false) => {
    const cents = parseMoney(amount);
    if (cents === null) return setError('Escribe un monto válido, por ejemplo 250 o 1,250.50.');
    if (!date) return setError('Elige una fecha.');
    try {
      if (editing) await repo.updateTransaction(editing.id, { kind, amount: cents, date, categoryId, note: note.trim() });
      else await repo.addTransaction({ kind, amount: cents, date, categoryId, note: note.trim() });
      toast({ message: editing ? 'Movimiento actualizado' : `${kind === 'income' ? 'Ingreso' : 'Gasto'} de ${money(cents)} registrado`, tone: 'success' });
      if (again) {
        setAmount('');
        setNote('');
      } else onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!editing) return;
    const t = await repo.deleteTransaction(editing.id);
    onClose();
    if (t) toast({ message: 'Movimiento eliminado', action: { label: 'Deshacer', run: () => repo.restoreTransaction(t) } });
  };

  return (
    <Modal open={!!value} onClose={onClose} title={editing ? 'Editar movimiento' : kind === 'income' ? 'Nuevo ingreso' : 'Nuevo gasto'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="segmented" role="radiogroup" aria-label="Tipo de movimiento">
          {(['expense', 'income'] as MoneyKind[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className={`seg${kind === k ? ' is-on' : ''}`}
              onClick={() => {
                setKind(k);
                setCategoryId(null);
              }}
            >
              {k === 'expense' ? 'Gasto' : 'Ingreso'}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field-label">Monto</span>
          <MoneyInput value={amount} onChange={(v) => (setAmount(v), setError(''))} autoFocus big />
        </label>
        <fieldset className="field">
          <legend className="field-label">Categoría</legend>
          <div className="area-chips">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={categoryId === c.id}
                className={`area-chip${categoryId === c.id ? ' is-on' : ''}`}
                style={{ '--area': c.color } as CSSProperties}
                onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
              >
                <span className="dot" style={{ background: c.color }} aria-hidden="true" /> {c.name}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Fecha</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Nota (opcional)</span>
            <input value={note} maxLength={200} placeholder={kind === 'expense' ? 'Ej. Súper de la semana' : 'Ej. Quincena'} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          {editing ? (
            <button type="button" className="btn btn-ghost text-danger" onClick={() => void remove()}>
              Eliminar
            </button>
          ) : (
            <button type="button" className="btn btn-ghost" onClick={() => void submit(true)}>
              Guardar y registrar otro
            </button>
          )}
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function CategoryEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { finCategories } = useData();
  const { toast } = useFeedback();
  const [kind, setKind] = useState<MoneyKind>('expense');
  const [newName, setNewName] = useState('');
  const list = finCategories.filter((c) => c.kind === kind);

  const add = async () => {
    const n = newName.trim();
    if (!n) return;
    await repo.saveFinanceCategory({ name: n, kind, color: SWATCHES[(list.length * 3) % SWATCHES.length].value });
    setNewName('');
  };

  return (
    <Modal open={open} onClose={onClose} title="Categorías y presupuesto" size="md">
      <div className="form">
        <div className="segmented" role="radiogroup" aria-label="Tipo">
          {(['expense', 'income'] as MoneyKind[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={`seg${kind === k ? ' is-on' : ''}`} onClick={() => setKind(k)}>
              {k === 'expense' ? 'Gastos' : 'Ingresos'}
            </button>
          ))}
        </div>
        {kind === 'expense' && <p className="hint">Escribe un presupuesto mensual para cada categoría (déjalo vacío si no quieres límite).</p>}
        <ul className="cat-edit-list">
          {list.map((c) => (
            <CategoryEditRow key={c.id} cat={c} onError={(m) => toast({ message: m, tone: 'error' })} />
          ))}
        </ul>
        <div className="add-sub">
          <Plus size={16} aria-hidden="true" />
          <input
            aria-label="Nueva categoría"
            placeholder="Nueva categoría"
            value={newName}
            maxLength={120}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void add();
              }
            }}
          />
          {newName.trim() && (
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => void add()}>
              Añadir
            </button>
          )}
        </div>
        <div className="row-end">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </Modal>
  );
}

function CategoryEditRow({ cat, onError }: { cat: FinanceCategory; onError: (m: string) => void }) {
  const [name, setName] = useState(cat.name);
  const [budget, setBudget] = useState(centsToInput(cat.budget));
  const [color, setColor] = useState(false);
  useEffect(() => setName(cat.name), [cat.name]);
  useEffect(() => setBudget(centsToInput(cat.budget)), [cat.budget]);
  const save = (patch: Partial<FinanceCategory>) => repo.saveFinanceCategory({ ...cat, ...patch }).catch((e) => onError(errorMessage(e)));
  return (
    <li className={`cat-edit${cat.archived ? ' is-archived' : ''}`}>
      <button type="button" className="swatch swatch-sm" style={{ background: cat.color }} aria-label={`Cambiar color de ${cat.name}`} aria-expanded={color} onClick={() => setColor((v) => !v)} />
      <input
        className="subtask-input"
        aria-label="Nombre de la categoría"
        value={name}
        maxLength={120}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => (name.trim() ? name.trim() !== cat.name && void save({ name: name.trim() }) : setName(cat.name))}
      />
      {cat.kind === 'expense' && (
        <div className="cat-budget">
          <MoneyInput
            value={budget}
            onChange={setBudget}
          />
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={() => {
              const c = budget.trim() ? parseMoney(budget) : 0;
              if (c === null) return onError('El presupuesto debe ser un monto válido.');
              void save({ budget: c });
            }}
          >
            Guardar
          </button>
        </div>
      )}
      <button type="button" className="btn btn-link btn-sm" onClick={() => void repo.archiveFinanceCategory(cat.id, !cat.archived)}>
        {cat.archived ? 'Reactivar' : 'Archivar'}
      </button>
      {color && (
        <div className="cat-colors">
          <ColorPicker
            value={cat.color}
            onChange={(c) => {
              void save({ color: c });
              setColor(false);
            }}
          />
        </div>
      )}
    </li>
  );
}

function SavingsForm({ value, onClose }: { value: SavingsGoal | 'new' | null; onClose: () => void }) {
  const { toast } = useFeedback();
  const g = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [color, setColor] = useState(SWATCHES[3].value);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setName(g?.name ?? '');
    setTarget(g ? centsToInput(g.target) : '');
    setDueDate(g?.dueDate ?? '');
    setColor(g?.color ?? SWATCHES[3].value);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const submit = async () => {
    if (!name.trim()) return setError('Ponle nombre al apartado.');
    const t = target.trim() ? parseMoney(target) : 0;
    if (t === null) return setError('La meta debe ser un monto válido.');
    try {
      await repo.saveSavings({ ...(g ?? {}), name: name.trim(), target: t, dueDate: dueDate || null, color });
      toast({ message: g ? 'Apartado actualizado' : 'Apartado creado', tone: 'success' });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <Modal open={!!value} onClose={onClose} title={g ? 'Editar apartado' : 'Nuevo apartado de ahorro'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">Nombre</span>
          <input autoFocus value={name} maxLength={120} placeholder="Ej. Fondo de emergencia" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Meta (opcional)</span>
            <MoneyInput value={target} onChange={setTarget} />
          </label>
          <label className="field">
            <span className="field-label">¿Para cuándo? (opcional)</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        </div>
        <fieldset className="field">
          <legend className="field-label">Color</legend>
          <ColorPicker value={color} onChange={setColor} />
        </fieldset>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SavingsMoveForm({ value, defaultDay, onClose }: { value: { goal: SavingsGoal; dir: 1 | -1 } | null; defaultDay: string; onClose: () => void }) {
  const { toast } = useFeedback();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(defaultDay);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setAmount('');
    setDate(defaultDay);
    setNote('');
    setError('');
  }, [value, defaultDay]);
  const submit = async () => {
    if (!value) return;
    const c = parseMoney(amount);
    if (c === null) return setError('Escribe un monto válido.');
    try {
      await repo.addSavingsMove(value.goal.id, c * value.dir, date, note.trim());
      toast({ message: value.dir > 0 ? `Aportaste ${money(c)} a ${value.goal.name}` : `Retiraste ${money(c)} de ${value.goal.name}`, tone: 'success' });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <Modal open={!!value} onClose={onClose} title={value ? `${value.dir > 0 ? 'Aportar a' : 'Retirar de'} ${value.goal.name}` : ''} size="sm">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">Monto</span>
          <MoneyInput value={amount} onChange={(v) => (setAmount(v), setError(''))} autoFocus big />
        </label>
        <label className="field">
          <span className="field-label">Fecha</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Nota (opcional)</span>
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            {value?.dir === -1 ? 'Retirar' : 'Aportar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FixedForm({ value, onClose }: { value: FixedExpense | 'new' | null; onClose: () => void }) {
  const { finCategories } = useData();
  const { toast, confirm } = useFeedback();
  const f = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setName(f?.name ?? '');
    setAmount(f ? centsToInput(f.amount) : '');
    setDay(String(f?.day ?? 1));
    setCategoryId(f?.categoryId ?? 'fin-servicios');
    setActive(f?.active ?? true);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const submit = async () => {
    if (!name.trim()) return setError('Ponle nombre, por ejemplo “Renta”.');
    const c = parseMoney(amount);
    if (c === null) return setError('Escribe un monto válido.');
    const d = Number(day);
    if (!Number.isInteger(d) || d < 1 || d > 31) return setError('El día de pago debe estar entre 1 y 31.');
    try {
      await repo.saveFixed({ ...(f ?? {}), name: name.trim(), amount: c, day: d, categoryId, active });
      toast({ message: f ? 'Gasto fijo actualizado' : 'Gasto fijo agregado', tone: 'success' });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const remove = async () => {
    if (!f) return;
    const ok = await confirm({ title: `Eliminar “${f.name}”`, message: 'Los pagos que ya registraste se conservan como gastos normales.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    await repo.deleteFixed(f.id);
    onClose();
  };
  return (
    <Modal open={!!value} onClose={onClose} title={f ? 'Editar gasto fijo' : 'Nuevo gasto fijo'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">Nombre</span>
          <input autoFocus value={name} maxLength={120} placeholder="Ej. Renta, Internet, Netflix" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Monto mensual</span>
            <MoneyInput value={amount} onChange={setAmount} />
          </label>
          <label className="field">
            <span className="field-label">Día de pago</span>
            <input inputMode="numeric" value={day} maxLength={2} onChange={(e) => setDay(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Categoría</span>
          <select value={categoryId ?? ''} onChange={(e) => setCategoryId(e.target.value || null)}>
            <option value="">Sin categoría</option>
            {finCategories
              .filter((c) => c.kind === 'expense' && (!c.archived || c.id === categoryId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          Activo (pausar si ya no lo pagas)
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          {f && (
            <button type="button" className="btn btn-ghost text-danger" onClick={() => void remove()}>
              Eliminar
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Tarjeta breve para el Inicio: cómo va el mes y pagos que se acercan. */
export function FinanceGlance() {
  const { transactions, savingsMoves, fixedExpenses } = useData();
  const { today, navigate } = useUI();
  const month = monthOf(today);
  if (!transactions.length && !fixedExpenses.length && !savingsMoves.length) return null;
  const s = monthSummary(transactions, savingsMoves, month);
  const due = fixedStatuses(fixedExpenses, transactions, month, today).filter((f) => f.state === 'overdue' || f.state === 'soon');
  return (
    <section className="card fin-glance" aria-labelledby="fin-glance">
      <div className="card-head">
        <h2 id="fin-glance" className="card-title">
          Finanzas de {formatMonth(month).split(' ')[0].toLowerCase()}
        </h2>
        <button type="button" className="btn btn-link btn-sm" onClick={() => navigate({ name: 'finances' })}>
          Ver
        </button>
      </div>
      <dl className="fin-glance-grid">
        <div>
          <dt>Gastado</dt>
          <dd>{money(s.expense)}</dd>
        </div>
        <div>
          <dt>Disponible</dt>
          <dd className={s.available < 0 ? 'text-danger' : ''}>{money(s.available)}</dd>
        </div>
      </dl>
      {due.length > 0 && (
        <ul className="fin-glance-due">
          {due.slice(0, 3).map((d) => (
            <li key={d.fixed.id} className={d.state === 'overdue' ? 'text-danger' : ''}>
              {d.fixed.name} · {money(d.fixed.amount)} · {d.state === 'overdue' ? 'vencido' : d.daysLeft === 0 ? 'vence hoy' : `vence ${formatRelative(fixedDueDate(d.fixed, month), today).toLowerCase()}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
