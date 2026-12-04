import { useMemo, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal, Plus } from 'lucide-react';
import { useData } from '../state/data';
import { useFeedback, useUI } from '../state/ui';
import * as repo from '../db/repo';
import { db } from '../db/db';
import type { FixedExpense, Installment, MoneyKind, SavingsGoal, Transaction } from '../domain/types';
import { addDays, capitalize, formatDayMonth, formatDayMonthYear, formatRelative, formatWeekdayLong, parseISODate, startOfWeek, weekdayHeaders } from '../domain/dates';
import { normalizeText } from '../domain/selectors';
import {
  fixedStatuses,
  inRange,
  installmentCharges,
  installmentStatus,
  monthlyDates,
  money,
  periodFor,
  periodSummary,
  projection,
  savingsBalance,
  shiftPeriod,
  statementsForPeriod,
  statementsPayableIn,
  type FixedStatus,
  type Period,
  type Statement,
} from '../domain/finance';
import { errorMessage } from '../hooks/useTaskActions';
import { EmptyState, Menu, PageHeader, ProgressBar, Section } from '../components/ui';
import {
  CardsManager,
  CategoryEditor,
  FixedForm,
  InstallmentForm,
  SavingsForm,
  SavingsMoveForm,
  TransactionForm,
} from './finance/FinanceForms';

type Tab = 'period' | 'movements' | 'projection' | 'fixed' | 'savings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'period', label: 'Periodo' },
  { id: 'movements', label: 'Movimientos' },
  { id: 'projection', label: 'Proyección' },
  { id: 'fixed', label: 'Fijos y meses' },
  { id: 'savings', label: 'Ahorros' },
];

/** Fecha sugerida para registrar algo: hoy si cae en el periodo mostrado; si no, su primer día. */
const defaultDate = (p: Period, today: string) => (inRange(today, p.start, p.end) ? today : p.start);

function useFinanceData() {
  const { transactions, fixedExpenses, installments, savingsMoves, finCategories, cards } = useData();
  return useMemo(
    () => ({ tx: transactions, fixed: fixedExpenses, installments, moves: savingsMoves, categories: finCategories, cards }),
    [transactions, fixedExpenses, installments, savingsMoves, finCategories, cards],
  );
}

export function FinancesPage() {
  const { settings } = useData();
  const { today } = useUI();
  const cut = settings.financeCutDay;
  const [offset, setOffset] = useState(0);
  const current = periodFor(today, cut);
  const period = offset ? shiftPeriod(current, offset, cut) : current;
  const [tab, setTab] = useState<Tab>('period');
  const [editingTx, setEditingTx] = useState<Transaction | { kind: MoneyKind } | null>(null);
  const [cardsOpen, setCardsOpen] = useState(false);

  return (
    <div className="page page-wide page-finance">
      <PageHeader
        eyebrow="Tu dinero"
        title="Finanzas"
        actions={
          <>
            <button type="button" className="btn btn-quiet" onClick={() => setCardsOpen(true)}>
              Tarjetas
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setEditingTx({ kind: 'expense' })}>
              <Plus size={17} aria-hidden="true" /> Registrar
            </button>
          </>
        }
      />

      <div className="fin-bar">
        <div className="month-nav">
          <button type="button" className="icon-btn icon-btn-bordered" aria-label="Periodo anterior" onClick={() => setOffset(offset - 1)}>
            <ChevronLeft size={18} />
          </button>
          <span className="month-label" aria-live="polite">
            {period.label}
            <span className="period-range">
              {formatDayMonth(period.start)} – {formatDayMonth(period.end)}
            </span>
          </span>
          <button type="button" className="icon-btn icon-btn-bordered" aria-label="Periodo siguiente" onClick={() => setOffset(offset + 1)}>
            <ChevronRight size={18} />
          </button>
          {offset !== 0 && (
            <button type="button" className="btn btn-link btn-sm" onClick={() => setOffset(0)}>
              Periodo actual
            </button>
          )}
        </div>
        <div className="segmented fin-tabs" role="tablist" aria-label="Secciones de finanzas">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`seg${tab === t.id ? ' is-on' : ''}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'period' && <PeriodTab period={period} onAdd={(kind) => setEditingTx({ kind })} onCards={() => setCardsOpen(true)} />}
      {tab === 'movements' && <MovementsTab period={period} onEdit={setEditingTx} />}
      {tab === 'projection' && <ProjectionTab period={period} />}
      {tab === 'fixed' && <FixedTab period={period} />}
      {tab === 'savings' && <SavingsTab period={period} />}

      <TransactionForm value={editingTx} defaultDay={defaultDate(period, today)} onClose={() => setEditingTx(null)} />
      <CardsManager open={cardsOpen} onClose={() => setCardsOpen(false)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Periodo                                                              */
/* ------------------------------------------------------------------ */

function PeriodTab({ period, onAdd, onCards }: { period: Period; onAdd: (k: MoneyKind) => void; onCards: () => void }) {
  const data = useFinanceData();
  const { finCategories, transactions, fixedExpenses, cards } = useData();
  const { today } = useUI();
  const [editCats, setEditCats] = useState(false);
  const s = periodSummary(period, data);
  const cut = statementsForPeriod(cards, period, data);
  const payable = statementsPayableIn(cards, period.start, period.end, data);
  const pending = fixedStatuses(fixedExpenses, transactions, period, today);

  // Guía de gasto por categoría (presupuesto mensual vs. gastado en el periodo)
  const lines = useMemo(() => {
    const spent = new Map<string, number>();
    for (const t of transactions) {
      if (t.kind !== 'expense' || !inRange(t.date, period.start, period.end)) continue;
      spent.set(t.categoryId ?? '__none', (spent.get(t.categoryId ?? '__none') ?? 0) + t.amount);
    }
    return finCategories
      .filter((c) => c.kind === 'expense' && (spent.has(c.id) || (c.budget > 0 && !c.archived)))
      .map((c) => {
        const sp = spent.get(c.id) ?? 0;
        const pct = c.budget > 0 ? Math.round((sp / c.budget) * 100) : null;
        return { c, spent: sp, pct, state: pct === null ? 'none' : pct > 100 ? 'over' : pct >= 80 ? 'near' : 'ok' };
      })
      .sort((a, b) => b.spent - a.spent);
  }, [finCategories, transactions, period]);
  const totalBudget = lines.reduce((n, l) => n + l.c.budget, 0);

  return (
    <>
      <div className="fin-tiles fin-tiles-period">
        <div className="fin-tile fin-income">
          <span className="fin-tile-label">Ingresos</span>
          <span className="fin-tile-value">{money(s.income + s.incomeExpected)}</span>
          {s.incomeExpected > 0 && <span className="fin-tile-hint">{money(s.incomeExpected)} por recibir</span>}
        </div>
        <div className="fin-tile">
          <span className="fin-tile-label">Cargos fijos</span>
          <span className="fin-tile-value">{money(s.fixed)}</span>
        </div>
        <div className="fin-tile">
          <span className="fin-tile-label">Meses sin intereses</span>
          <span className="fin-tile-value">{money(s.installments)}</span>
        </div>
        <div className="fin-tile fin-expense">
          <span className="fin-tile-label">Gastos variables</span>
          <span className="fin-tile-value">{money(s.variable)}</span>
        </div>
        <div className="fin-tile fin-saved">
          <span className="fin-tile-label">Apartado</span>
          <span className="fin-tile-value">{money(s.saved)}</span>
        </div>
        <div className={`fin-tile fin-available${s.left < 0 ? ' is-negative' : ''}`}>
          <span className="fin-tile-label">Te queda</span>
          <span className="fin-tile-value">{money(s.left)}</span>
          <span className="fin-tile-hint">ahorro del periodo</span>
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

      <div className="period-grid">
        <section className="card" aria-labelledby="pc-title">
          <h2 id="pc-title" className="card-title">
            Calendario del periodo
          </h2>
          <PeriodCalendar period={period} />
        </section>

        <div className="period-side">
          <section className="card" aria-labelledby="st-title">
            <div className="card-head">
              <h2 id="st-title" className="card-title">
                Tarjetas
              </h2>
              <button type="button" className="btn btn-link btn-sm" onClick={onCards}>
                {cards.length ? 'Editar' : 'Agregar tarjetas'}
              </button>
            </div>
            {cards.length === 0 ? (
              <p className="muted small">Agrega tus tarjetas con su día de corte y de pago para ver cuánto pagarás en cada estado de cuenta.</p>
            ) : (
              <>
                {cut.length > 0 && <p className="group-title">Lo que llevas cargado en este periodo</p>}
                <ul className="statement-list">
                  {cut.map((st) => (
                    <StatementItem key={`${st.card.id}${st.cut}`} st={st} />
                  ))}
                </ul>
                {payable.length > 0 && <p className="group-title">Pagos que vencen en este periodo</p>}
                <ul className="statement-list">
                  {payable.map((st) => (
                    <li key={`p${st.card.id}${st.cut}`} className="statement-pay">
                      <span className="card-swatch" style={{ background: st.card.color }} aria-hidden="true" />
                      <span className="tx-main">
                        <span className="tx-title">{st.card.name}</span>
                        <span className="tx-sub">
                          corte {formatDayMonth(st.cut)} · paga antes del {formatDayMonth(st.pay)}
                          {st.pay < today ? ' · fecha pasada' : ''}
                        </span>
                      </span>
                      <span className="tx-amount">{money(st.total)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {pending.length > 0 && (
            <section className="card" aria-labelledby="rec-title">
              <h2 id="rec-title" className="card-title">
                Recurrentes del periodo
              </h2>
              <ul className="fin-list">
                {pending.map((p) => (
                  <FixedRow key={p.fixed.id} status={p} period={period} compact />
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <Section
        title="Guía de gasto del periodo"
        actions={
          <button type="button" className="btn btn-link btn-sm" onClick={() => setEditCats(true)}>
            Categorías y presupuesto
          </button>
        }
      >
        {lines.length === 0 ? (
          <p className="muted small pad">Aún no hay gastos en este periodo. Define un presupuesto por categoría para ver cuánto te queda.</p>
        ) : (
          <div className="card budget-card">
            {totalBudget > 0 && (
              <p className="budget-total">
                {money(lines.filter((l) => l.c.budget > 0).reduce((n, l) => n + l.spent, 0))} de {money(totalBudget)} presupuestados
              </p>
            )}
            <ul className="budget-list">
              {lines.map((l) => (
                <li key={l.c.id} className={`budget-line is-${l.state}`} style={{ '--c': l.c.color } as CSSProperties}>
                  <div className="budget-top">
                    <span className="budget-name">
                      <span className="dot" style={{ background: l.c.color }} aria-hidden="true" /> {l.c.name}
                    </span>
                    <span className="budget-amount">
                      {money(l.spent)}
                      {l.c.budget > 0 && <span className="muted"> / {money(l.c.budget, true)}</span>}
                    </span>
                  </div>
                  {l.c.budget > 0 && (
                    <>
                      <div className="budget-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, l.pct!)} aria-label={`${l.c.name}: ${l.pct}% del presupuesto`}>
                        <span style={{ width: `${Math.min(100, l.pct!)}%` }} />
                      </div>
                      <span className="budget-note">
                        {l.state === 'over'
                          ? `Te pasaste por ${money(l.spent - l.c.budget)}`
                          : l.state === 'near'
                            ? `Cerca del límite · quedan ${money(l.c.budget - l.spent)}`
                            : `Quedan ${money(l.c.budget - l.spent)}`}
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

function StatementItem({ st }: { st: Statement }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="statement">
      <button type="button" className="statement-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="card-swatch" style={{ background: st.card.color }} aria-hidden="true" />
        <span className="tx-main">
          <span className="tx-title">{st.card.name}</span>
          <span className="tx-sub">
            corta el {formatDayMonth(st.cut)} · se paga antes del {formatDayMonth(st.pay)}
          </span>
        </span>
        <span className="tx-amount">{money(st.total)}</span>
      </button>
      {open && (
        <ul className="statement-lines">
          {st.lines.length === 0 && <li className="muted small">Sin cargos registrados.</li>}
          {st.lines.map((l, i) => (
            <li key={i}>
              <span className="muted">{formatDayMonth(l.date)}</span>
              <span className="statement-label">
                {l.label}
                {l.source === 'fixed' && <span className="muted"> · recurrente</span>}
              </span>
              <span>{money(l.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/* ---------- Mini calendario de dos meses ---------- */

interface DayMark {
  kind: 'cut' | 'pay' | 'fixed' | 'income' | 'msi' | 'spent';
  label: string;
  color?: string;
  amount?: number;
}

function PeriodCalendar({ period }: { period: Period }) {
  const { transactions, fixedExpenses, installments, cards, settings } = useData();
  const { today } = useUI();
  const [selected, setSelected] = useState<string | null>(null);

  const months = useMemo(() => {
    const a = period.start.slice(0, 7);
    const b = period.end.slice(0, 7);
    return a === b ? [a] : [a, b];
  }, [period]);

  const marks = useMemo(() => {
    const from = `${months[0]}-01`;
    const lastMonth = months[months.length - 1];
    const [y, m] = lastMonth.split('-').map(Number);
    const to = `${lastMonth}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const map = new Map<string, DayMark[]>();
    const add = (d: string, mk: DayMark) => map.set(d, [...(map.get(d) ?? []), mk]);
    for (const c of cards.filter((x) => x.active)) {
      for (const d of monthlyDates(c.cutDay, from, to)) add(d, { kind: 'cut', label: `Corte ${c.name}`, color: c.color });
      for (const d of monthlyDates(c.payDay, from, to)) add(d, { kind: 'pay', label: `Pago ${c.name}`, color: c.color });
    }
    for (const f of fixedExpenses.filter((x) => x.active)) {
      for (const d of monthlyDates(f.day, from, to)) add(d, { kind: f.kind === 'income' ? 'income' : 'fixed', label: f.name, amount: f.amount });
    }
    for (const ch of installmentCharges(installments, from, to)) add(ch.date, { kind: 'msi', label: `${ch.installment.name} (${ch.n} de ${ch.installment.months})`, amount: ch.amount });
    const spent = new Map<string, number>();
    for (const t of transactions) if (t.kind === 'expense' && !t.fixedId && inRange(t.date, from, to)) spent.set(t.date, (spent.get(t.date) ?? 0) + t.amount);
    for (const [d, a] of spent) add(d, { kind: 'spent', label: 'Gastos del día', amount: a });
    return map;
  }, [months, cards, fixedExpenses, installments, transactions]);

  const headers = weekdayHeaders(settings.weekStart);
  const sel = selected ? marks.get(selected) ?? [] : [];

  return (
    <div className="pcal">
      <div className="pcal-months">
        {months.map((mo) => {
          const first = `${mo}-01`;
          const start = startOfWeek(first, settings.weekStart);
          const [y, m] = mo.split('-').map(Number);
          const dim = new Date(y, m, 0).getDate();
          const cells = Math.ceil((parseISODate(first).getDay() - settings.weekStart + 7) % 7 + dim) > 35 ? 42 : 35;
          return (
            <div key={mo} className="pcal-month">
              <p className="pcal-title">{capitalize(new Intl.DateTimeFormat('es-MX', { month: 'long' }).format(parseISODate(first)))}</p>
              <div className="pcal-grid" role="grid" aria-label={`Calendario de ${mo}`}>
                {headers.map((h) => (
                  <span key={h} className="pcal-h" role="columnheader">
                    {h.slice(0, 1)}
                  </span>
                ))}
                {Array.from({ length: cells }, (_, i) => {
                  const d = addDays(start, i);
                  if (d.slice(0, 7) !== mo) return <span key={d} className="pcal-empty" />;
                  const mk = marks.get(d) ?? [];
                  const inPeriod = inRange(d, period.start, period.end);
                  const cutMark = mk.find((x) => x.kind === 'cut');
                  const payMark = mk.find((x) => x.kind === 'pay');
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`pcal-day${inPeriod ? ' in-period' : ''}${d === today ? ' is-today' : ''}${selected === d ? ' is-selected' : ''}${cutMark ? ' has-cut' : ''}${payMark ? ' has-pay' : ''}`}
                      style={{ '--cut': cutMark?.color, '--pay': payMark?.color } as CSSProperties}
                      aria-label={`${formatWeekdayLong(d)} ${parseISODate(d).getDate()}${mk.length ? `: ${mk.map((x) => x.label).join(', ')}` : ''}`}
                      onClick={() => setSelected(selected === d ? null : d)}
                    >
                      {parseISODate(d).getDate()}
                      <span className="pcal-dots" aria-hidden="true">
                        {mk.some((x) => x.kind === 'fixed' || x.kind === 'msi') && <i className="dot-fixed" />}
                        {mk.some((x) => x.kind === 'income') && <i className="dot-income" />}
                        {mk.some((x) => x.kind === 'spent') && <i className="dot-spent" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="pcal-legend small muted">
        <span>
          <i className="lg-cut" /> corte
        </span>
        <span>
          <i className="lg-pay" /> pago de tarjeta
        </span>
        <span>
          <i className="dot-fixed" /> cargo fijo o mensualidad
        </span>
        <span>
          <i className="dot-income" /> ingreso
        </span>
        <span>
          <i className="dot-spent" /> gastos
        </span>
      </div>
      {selected && (
        <div className="pcal-detail">
          <p className="group-title">{formatDayMonthYear(selected)}</p>
          {sel.length === 0 ? (
            <p className="muted small">Nada programado este día.</p>
          ) : (
            <ul>
              {sel.map((x, i) => (
                <li key={i}>
                  {(x.kind === 'cut' || x.kind === 'pay') && <span className="card-swatch" style={{ background: x.color }} aria-hidden="true" />}
                  <span className="statement-label">{x.label}</span>
                  {x.amount !== undefined && <span>{money(x.amount)}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Movimientos                                                          */
/* ------------------------------------------------------------------ */

function MovementsTab({ period, onEdit }: { period: Period; onEdit: (t: Transaction) => void }) {
  const { transactions, finCategoryById, finCategories, cards, cardById } = useData();
  const { today } = useUI();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<MoneyKind | 'all'>('all');
  const [cat, setCat] = useState('any');
  const [card, setCard] = useState('any');

  const list = useMemo(() => {
    const q = normalizeText(query.trim());
    return transactions
      .filter((t) => inRange(t.date, period.start, period.end))
      .filter((t) => kind === 'all' || t.kind === kind)
      .filter((t) => cat === 'any' || t.categoryId === cat)
      .filter((t) => card === 'any' || (card === 'none' ? !t.cardId : t.cardId === card))
      .filter((t) => !q || normalizeText(`${t.note} ${finCategoryById.get(t.categoryId ?? '')?.name ?? ''}`).includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [transactions, period, kind, cat, card, query, finCategoryById]);

  const total = list.reduce((n, t) => n + (t.kind === 'income' ? t.amount : -t.amount), 0);
  const groups = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of list) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [list]);

  return (
    <>
      <div className="toolbar-row fin-filters">
        <input type="search" className="fin-search" placeholder="Buscar por concepto o categoría" aria-label="Buscar movimientos" value={query} onChange={(e) => setQuery(e.target.value)} />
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
        {cards.length > 0 && (
          <select aria-label="Tarjeta" value={card} onChange={(e) => setCard(e.target.value)}>
            <option value="any">Todas las formas de pago</option>
            <option value="none">Efectivo o débito</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {list.length > 0 && (
        <p className="small muted pad-x">
          {list.length} movimiento{list.length === 1 ? '' : 's'} · balance {money(total)}
        </p>
      )}
      {groups.length === 0 ? (
        <EmptyState title="Sin movimientos">No hay movimientos en este periodo con estos filtros.</EmptyState>
      ) : (
        groups.map(([d, items]) => (
          <Section key={d} title={formatRelative(d, today)} count={items.length}>
            <ul className="fin-list card">
              {items.map((t) => {
                const c = t.categoryId ? finCategoryById.get(t.categoryId) : undefined;
                const cd = t.cardId ? cardById.get(t.cardId) : undefined;
                return (
                  <li key={t.id}>
                    <button type="button" className="tx-row" onClick={() => onEdit(t)}>
                      <span className="dot" style={{ background: c?.color ?? 'var(--border-strong)' }} aria-hidden="true" />
                      <span className="tx-main">
                        <span className="tx-title">{t.note || c?.name || (t.kind === 'income' ? 'Ingreso' : 'Gasto')}</span>
                        <span className="tx-sub">
                          {[t.note && c ? c.name : '', t.kind === 'expense' ? cd?.name ?? 'Efectivo o débito' : '', t.fixedId ? 'recurrente' : ''].filter(Boolean).join(' · ')}
                        </span>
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
/* Proyección                                                           */
/* ------------------------------------------------------------------ */

function ProjectionTab({ period }: { period: Period }) {
  const data = useFinanceData();
  const { settings, installments, savings, savingsMoves } = useData();
  const { today } = useUI();
  const [count, setCount] = useState(6);
  const rows = projection(period, count, settings.financeCutDay, data);
  const msiDebt = installments.reduce((n, i) => n + installmentStatus(i, today).remainingAmount, 0);
  const saved = savings.filter((s) => !s.archived).reduce((n, s) => n + savingsBalance(savingsMoves, s.id), 0);
  let cumulative = 0;

  return (
    <>
      <div className="fin-tiles fin-tiles-2">
        <div className="fin-tile">
          <span className="fin-tile-label">Por pagar en meses sin intereses</span>
          <span className="fin-tile-value">{money(msiDebt)}</span>
        </div>
        <div className="fin-tile fin-saved">
          <span className="fin-tile-label">Ahorro en apartados</span>
          <span className="fin-tile-value">{money(saved)}</span>
        </div>
      </div>
      <div className="toolbar-row proj-tools">
        <span className="group-title">Próximos periodos</span>
        <div className="segmented" role="radiogroup" aria-label="Periodos a proyectar">
          {[3, 6, 12].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={count === n} className={`seg${count === n ? ' is-on' : ''}`} onClick={() => setCount(n)}>
              {n} periodos
            </button>
          ))}
        </div>
      </div>
      <div className="card proj-card">
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Proyección por periodo (desplazable)">
          <table className="rtable proj-table">
            <thead>
              <tr>
                <th scope="col">Periodo</th>
                <th scope="col" className="num">
                  Ingresos
                </th>
                <th scope="col" className="num">
                  Cargos fijos
                </th>
                <th scope="col" className="num">
                  Meses s/i
                </th>
                <th scope="col" className="num">
                  Variables
                </th>
                <th scope="col" className="num">
                  Libre
                </th>
                <th scope="col" className="num">
                  Acumulado
                </th>
                <th scope="col" className="num">
                  Pagos de tarjeta
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                cumulative += r.left;
                return (
                  <tr key={r.period.key} className={i === 0 ? 'is-current' : ''}>
                    <td>
                      <strong>{r.period.label.replace(/ \d{4}(–\d{4})?$/, '')}</strong>
                      <span className="muted small"> {formatDayMonth(r.period.start)}–{formatDayMonth(r.period.end)}</span>
                    </td>
                    <td className="num">{money(r.income)}</td>
                    <td className="num">{money(r.fixed)}</td>
                    <td className="num">{money(r.installments)}</td>
                    <td className="num">
                      {money(r.variable)}
                      {r.variableIsEstimate && <span className="est" title="Estimado">*</span>}
                    </td>
                    <td className={`num ${r.left < 0 ? 'text-danger' : 'proj-left'}`}>{money(r.left)}</td>
                    <td className={`num ${cumulative < 0 ? 'text-danger' : ''}`}>{money(cumulative)}</td>
                    <td className="num">{money(r.cardPayments)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="hint pad">
        Libre = ingresos − cargos fijos − mensualidades − gastos variables, antes de apartar ahorro; “Acumulado” suma lo libre de cada periodo.
        Ingresos: tus ingresos fijos (o los ya registrados). Gasto variable estimado
        <span className="est">*</span> igual a la suma de tus presupuestos por categoría (o, si no tienes presupuestos, el promedio de tus 3 periodos anteriores).
        “Pagos de tarjeta” es lo que vence en ese periodo según los cortes de tus tarjetas, con lo registrado hasta hoy.
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Fijos y meses                                                        */
/* ------------------------------------------------------------------ */

function FixedTab({ period }: { period: Period }) {
  const { fixedExpenses, transactions, installments, cardById } = useData();
  const { today } = useUI();
  const [editing, setEditing] = useState<FixedExpense | 'new' | null>(null);
  const [newKind, setNewKind] = useState<MoneyKind>('expense');
  const [editingMsi, setEditingMsi] = useState<Installment | 'new' | null>(null);
  const statuses = fixedStatuses(fixedExpenses, transactions, period, today);
  const expenses = statuses.filter((s) => s.fixed.kind === 'expense');
  const incomes = statuses.filter((s) => s.fixed.kind === 'income');
  const inactive = fixedExpenses.filter((f) => !f.active);
  const msi = installments.map((i) => installmentStatus(i, today)).sort((a, b) => (a.remaining === 0 ? 1 : 0) - (b.remaining === 0 ? 1 : 0) || a.lastDate.localeCompare(b.lastDate));

  const open = (k: MoneyKind) => {
    setNewKind(k);
    setEditing('new');
  };

  return (
    <>
      <Section
        title="Cargos recurrentes"
        count={expenses.length}
        actions={
          <button type="button" className="btn btn-link btn-sm" onClick={() => open('expense')}>
            <Plus size={14} aria-hidden="true" /> Agregar
          </button>
        }
      >
        {expenses.length === 0 ? (
          <p className="muted small pad">Spotify, Telcel, renta… lo que se cobra cada mes. Indica a qué tarjeta se carga.</p>
        ) : (
          <ul className="fin-list card">
            {expenses.map((s) => (
              <FixedRow key={s.fixed.id} status={s} period={period} onEdit={() => setEditing(s.fixed)} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Ingresos fijos"
        count={incomes.length}
        actions={
          <button type="button" className="btn btn-link btn-sm" onClick={() => open('income')}>
            <Plus size={14} aria-hidden="true" /> Agregar
          </button>
        }
      >
        {incomes.length === 0 ? (
          <p className="muted small pad">Tu sueldo o quincenas. Se usan para el resumen del periodo y la proyección.</p>
        ) : (
          <ul className="fin-list card">
            {incomes.map((s) => (
              <FixedRow key={s.fixed.id} status={s} period={period} onEdit={() => setEditing(s.fixed)} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Meses sin intereses"
        count={msi.filter((m) => m.remaining > 0).length}
        actions={
          <button type="button" className="btn btn-link btn-sm" onClick={() => setEditingMsi('new')}>
            <Plus size={14} aria-hidden="true" /> Agregar
          </button>
        }
      >
        {msi.length === 0 ? (
          <p className="muted small pad">Registra tus compras a meses: verás en qué mensualidad vas (“13 de 24”), cuánto te falta y en qué periodo se termina.</p>
        ) : (
          <ul className="fin-list card">
            {msi.map((m) => {
              const cd = m.installment.cardId ? cardById.get(m.installment.cardId) : undefined;
              return (
                <li key={m.installment.id}>
                  <button type="button" className={`tx-row${m.remaining === 0 ? ' is-done-row' : ''}`} onClick={() => setEditingMsi(m.installment)}>
                    {cd ? <span className="card-swatch" style={{ background: cd.color }} aria-hidden="true" /> : <span className="dot" aria-hidden="true" />}
                    <span className="tx-main">
                      <span className="tx-title">
                        {m.installment.name} <span className="msi-badge">{m.label}</span>
                      </span>
                      <span className="tx-sub">
                        {money(m.installment.monthly)} al mes{cd ? ` · ${cd.name}` : ''}
                        {m.remaining > 0 ? ` · faltan ${money(m.remainingAmount)} · termina en ${formatDayMonthYear(m.lastDate)}` : ''}
                      </span>
                    </span>
                    <span className="msi-progress" aria-hidden="true">
                      <ProgressBar value={m.paid / m.installment.months} label="" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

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
      <p className="hint pad">La app no envía notificaciones: lo que vence en 5 días o menos aparece en el Periodo y en tu Inicio.</p>
      <FixedForm value={editing} newKind={newKind} onClose={() => setEditing(null)} />
      <InstallmentForm value={editingMsi} defaultDay={defaultDate(period, today)} onClose={() => setEditingMsi(null)} />
    </>
  );
}

function FixedRow({ status: s, period, compact = false, onEdit }: { status: FixedStatus; period: Period; compact?: boolean; onEdit?: () => void }) {
  const { cardById } = useData();
  const { today } = useUI();
  const { toast } = useFeedback();
  const income = s.fixed.kind === 'income';
  const cd = s.fixed.cardId ? cardById.get(s.fixed.cardId) : undefined;
  const label =
    s.state === 'paid'
      ? `${income ? 'Recibido' : 'Pagado'} ${formatRelative(s.paid!.date, today).toLowerCase()}`
      : s.state === 'overdue'
        ? `${income ? 'Esperado' : 'Venció'} ${formatRelative(s.due, today).toLowerCase()}`
        : s.daysLeft === 0
          ? income
            ? 'Llega hoy'
            : 'Se cobra hoy'
          : `${income ? 'Llega' : 'Se cobra'} ${formatRelative(s.due, today).toLowerCase()}`;
  const pay = async () => {
    try {
      const date = inRange(today, period.start, period.end) ? today : s.due;
      const t = await repo.payFixed(s.fixed.id, period, date);
      toast({ message: `${s.fixed.name}: ${income ? 'ingreso' : 'cargo'} registrado`, action: { label: 'Deshacer', run: () => void repo.deleteTransaction(t.id) } });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    }
  };
  return (
    <li className={`fixed-row is-${s.state}${income ? ' is-income' : ''}`}>
      {cd ? <span className="card-swatch" style={{ background: cd.color }} aria-hidden="true" /> : <span className="dot" aria-hidden="true" />}
      <span className="tx-main">
        <span className="tx-title">{s.fixed.name}</span>
        <span className="tx-sub fixed-state">
          {label}
          {!compact && ` · día ${s.fixed.day}`}
          {cd ? ` · ${cd.name}` : ''}
        </span>
      </span>
      <span className={`tx-amount${income ? ' is-income' : ''}`}>{money(s.paid?.amount ?? s.fixed.amount)}</span>
      {s.state === 'paid' ? (
        <button type="button" className="btn btn-link btn-sm" onClick={() => void repo.deleteTransaction(s.paid!.id)}>
          Desmarcar
        </button>
      ) : (
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => void pay()}>
          {income ? 'Marcar recibido' : 'Registrar cargo'}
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
/* Ahorros                                                              */
/* ------------------------------------------------------------------ */

function SavingsTab({ period }: { period: Period }) {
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
          <span className="fin-tile-label">En este periodo</span>
          <span className="fin-tile-value">{money(savingsMoves.filter((m) => inRange(m.date, period.start, period.end)).reduce((n, m) => n + m.amount, 0))}</span>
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
                            if (d) toast({ message: 'Movimiento eliminado', action: { label: 'Deshacer', run: () => void db.savingsMoves.put(d) } });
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
      <SavingsMoveForm value={moving} defaultDay={defaultDate(period, today)} onClose={() => setMoving(null)} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Inicio                                                               */
/* ------------------------------------------------------------------ */

/** Tarjeta breve para el Inicio: cómo va el periodo y pagos que se acercan. */
export function FinanceGlance() {
  const data = useFinanceData();
  const { settings, transactions, fixedExpenses, savingsMoves, cards } = useData();
  const { today, navigate } = useUI();
  if (!transactions.length && !fixedExpenses.length && !savingsMoves.length && !cards.length) return null;
  const p = periodFor(today, settings.financeCutDay);
  const s = periodSummary(p, data);
  const due = fixedStatuses(fixedExpenses, transactions, p, today).filter((f) => f.state === 'overdue' || f.state === 'soon');
  const soonLimit = addDays(today, 7);
  const cardDue = statementsPayableIn(cards, today, soonLimit, data).filter((st) => st.total > 0);
  return (
    <section className="card fin-glance" aria-labelledby="fin-glance">
      <div className="card-head">
        <h2 id="fin-glance" className="card-title">
          Finanzas · {p.label.replace(/ \d{4}(–\d{4})?$/, '')}
        </h2>
        <button type="button" className="btn btn-link btn-sm" onClick={() => navigate({ name: 'finances' })}>
          Ver
        </button>
      </div>
      <dl className="fin-glance-grid">
        <div>
          <dt>Gastado</dt>
          <dd>{money(s.variable + s.fixed + s.installments)}</dd>
        </div>
        <div>
          <dt>Te queda</dt>
          <dd className={s.left < 0 ? 'text-danger' : ''}>{money(s.left)}</dd>
        </div>
      </dl>
      {(due.length > 0 || cardDue.length > 0) && (
        <ul className="fin-glance-due">
          {cardDue.map((st) => (
            <li key={st.card.id + st.cut}>
              Pagar {st.card.name} · {money(st.total)} · antes del {formatDayMonth(st.pay)}
            </li>
          ))}
          {due.slice(0, 3).map((d) => (
            <li key={d.fixed.id} className={d.state === 'overdue' ? 'text-danger' : ''}>
              {d.fixed.name} · {money(d.fixed.amount)} · {d.daysLeft < 0 ? 'pendiente' : d.daysLeft === 0 ? 'hoy' : formatRelative(d.due, today).toLowerCase()}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
