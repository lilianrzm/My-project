import { useMemo, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { useData } from '../../state/data';
import { useFeedback, useUI } from '../../state/ui';
import * as repo from '../../db/repo';
import type { Card, FixedExpense, Installment, MoneyKind, Transaction } from '../../domain/types';
import { formatDayMonth, formatDayMonthYear } from '../../domain/dates';
import {
  accumulatedSavings,
  cardBalance,
  fixedStatuses,
  inRange,
  installmentCharges,
  installmentStatus,
  money,
  parseMoney,
  periodSummary,
  sheetTotals,
  statementsForPeriod,
  type Period,
} from '../../domain/finance';
import { errorMessage } from '../../hooks/useTaskActions';
import { CardBalanceForm, CardForm, FixedForm, InstallmentForm } from './FinanceForms';

/**
 * Hoja del periodo: mismo orden que el control en Excel.
 * Calendarios + resumen · Cargos recurrentes · Ingresos · Gastos variables ·
 * Por tarjeta · Meses sin intereses · Guía de gasto.
 */
export function PeriodSheet({
  period,
  calendar,
  onEditTx,
  onCategories,
  onCards,
}: {
  period: Period;
  calendar: React.ReactNode;
  onEditTx: (t: Transaction | { kind: MoneyKind }) => void;
  onCategories: () => void;
  onCards: () => void;
}) {
  const { transactions, fixedExpenses, installments, savingsMoves, finCategories, finCategoryById, cards, cardById, settings } = useData();
  const { today } = useUI();
  const { toast } = useFeedback();
  const [balanceFor, setBalanceFor] = useState<{ card: Card; mode: 'set' | 'pay' } | null>(null);
  const [editFixed, setEditFixed] = useState<FixedExpense | 'new' | null>(null);
  const [newFixedKind, setNewFixedKind] = useState<MoneyKind>('expense');
  const [editMsi, setEditMsi] = useState<Installment | 'new' | null>(null);
  const [editCard, setEditCard] = useState<Card | null>(null);
  const addFixed = (k: MoneyKind) => {
    setNewFixedKind(k);
    setEditFixed('new');
  };
  const rowKeys = (fn: () => void) => ({
    tabIndex: 0,
    onClick: fn,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && e.target === e.currentTarget) fn();
    },
  });
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  const data = useMemo(() => ({ tx: transactions, fixed: fixedExpenses, installments, moves: savingsMoves }), [transactions, fixedExpenses, installments, savingsMoves]);
  const summary = periodSummary(period, data);
  const totals = sheetTotals(summary);
  const accumulated = useMemo(() => accumulatedSavings(period, settings.financeCutDay, data, today), [period, settings.financeCutDay, data, today]);

  const statuses = fixedStatuses(fixedExpenses, transactions, period, today);
  const expenseRec = statuses.filter((s) => s.fixed.kind === 'expense');
  const incomeRec = statuses.filter((s) => s.fixed.kind === 'income');
  const msiCharges = installmentCharges(installments, period.start, period.end);
  const variables = transactions.filter((t) => t.kind === 'expense' && !t.fixedId && inRange(t.date, period.start, period.end)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const extraIncome = transactions.filter((t) => t.kind === 'income' && !t.fixedId && inRange(t.date, period.start, period.end)).sort((a, b) => a.date.localeCompare(b.date));
  const statements = statementsForPeriod(cards, period, { tx: transactions, fixed: fixedExpenses, installments });
  const cashInPeriod = variables.filter((t) => !t.cardId).reduce((n, t) => n + t.amount, 0);
  const activeMsi = installments.map((i) => installmentStatus(i, today)).filter((s) => s.remaining > 0 || inRange(s.lastDate, period.start, period.end));

  const catName = (id: string | null) => (id ? finCategoryById.get(id)?.name ?? '' : '');
  const cardName = (id: string | null) => (id ? cardById.get(id)?.name ?? '' : 'Efectivo');

  const register = async (fixedId: string, due: string, label: string) => {
    try {
      const t = await repo.payFixed(fixedId, period, inRange(today, period.start, period.end) && due <= today ? today : due);
      toast({ message: `${label}: registrado`, action: { label: 'Deshacer', run: () => void repo.deleteTransaction(t.id) } });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    }
  };

  // Guía de gasto
  const guide = useMemo(() => {
    const spent = new Map<string, number>();
    for (const t of variables) spent.set(t.categoryId ?? '__none', (spent.get(t.categoryId ?? '__none') ?? 0) + t.amount);
    return finCategories
      .filter((c) => c.kind === 'expense' && (spent.has(c.id) || (c.budget > 0 && !c.archived)))
      .map((c) => ({ c, spent: spent.get(c.id) ?? 0 }))
      .sort((a, b) => b.c.budget - a.c.budget || b.spent - a.spent);
  }, [variables, finCategories]);

  const recurringTotal = expenseRec.reduce((n, s) => n + (s.paid?.amount ?? s.fixed.amount), 0) + msiCharges.reduce((n, c) => n + c.amount, 0);
  const incomeTotal = incomeRec.reduce((n, s) => n + (s.paid?.amount ?? s.fixed.amount), 0) + extraIncome.reduce((n, t) => n + t.amount, 0);

  return (
    <div className="fin-sheet">
      {/* 1. Calendarios + resumen */}
      <div className="sheet-top">
        <section className="sheet-box sheet-cal" aria-label="Calendario del periodo">
          {calendar}
        </section>
        <section className="sheet-box" aria-labelledby="sh-sum">
          <h2 id="sh-sum" className="sheet-title">
            Resumen del periodo
          </h2>
          <table className="sheet-table sheet-kv">
            <tbody>
              <tr>
                <th scope="row">Presupuesto (ingresos)</th>
                <td className="num">{money(totals.budget)}</td>
              </tr>
              {summary.incomeExpected > 0 && (
                <tr className="sub">
                  <th scope="row">· por recibir</th>
                  <td className="num">{money(summary.incomeExpected)}</td>
                </tr>
              )}
              <tr>
                <th scope="row">Gastos fijos</th>
                <td className="num">− {money(totals.fixed)}</td>
              </tr>
              <tr className="strong">
                <th scope="row">Presupuesto disponible</th>
                <td className="num">{money(totals.available)}</td>
              </tr>
              <tr>
                <th scope="row">Gastos variables</th>
                <td className="num">− {money(totals.variable)}</td>
              </tr>
              <tr className={`total${totals.savings < 0 ? ' is-negative' : ''}`}>
                <th scope="row">Ahorro del periodo</th>
                <td className="num">{money(totals.savings)}</td>
              </tr>
              <tr className={`strong${accumulated < 0 ? ' is-negative' : ''}`}>
                <th scope="row">Ahorro acumulado</th>
                <td className="num">{money(accumulated)}</td>
              </tr>
              {summary.saved !== 0 && (
                <tr className="sub">
                  <th scope="row">· enviado a apartados en el periodo</th>
                  <td className="num">{money(summary.saved)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </div>

      {/* 2. Cargos recurrentes + ingresos */}
      <div className="sheet-two">
        <section className="sheet-box" aria-labelledby="sh-rec">
          <h2 id="sh-rec" className="sheet-title">
            Cargos recurrentes
          </h2>
          <div className="sheet-scroll">
            <table className="sheet-table">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col" className="num">
                    Monto
                  </th>
                  <th scope="col">Concepto</th>
                  <th scope="col">TDC</th>
                  <th scope="col" aria-label="Registrado" />
                </tr>
              </thead>
              <tbody>
                {expenseRec.map((s) => (
                  <tr key={s.fixed.id} className={`is-${s.state} is-clickable`} title="Toca para editar" {...rowKeys(() => setEditFixed(s.fixed))}>
                    <td>{formatDayMonth(s.paid?.date ?? s.due)}</td>
                    <td className="num">
                      {s.paid ? (
                        <button type="button" className="cell-link" title="Editar el cargo de este periodo" aria-label={`Editar el cargo de ${s.fixed.name} de este periodo`} onClick={(e) => (stop(e), onEditTx(s.paid!))}>
                          {money(s.paid.amount)}
                        </button>
                      ) : (
                        money(s.fixed.amount)
                      )}
                    </td>
                    <td>{s.fixed.name}</td>
                    <td>{cardName(s.fixed.cardId)}</td>
                    <td className="cell-action" onClick={stop}>
                      {s.paid ? (
                        <button type="button" className="sheet-check is-on" aria-label={`${s.fixed.name}: registrado. Desmarcar`} onClick={() => void repo.deleteTransaction(s.paid!.id)}>
                          <Check size={13} strokeWidth={3} />
                        </button>
                      ) : (
                        <button type="button" className="sheet-check" aria-label={`Registrar ${s.fixed.name}`} title="Registrar el cargo" onClick={() => void register(s.fixed.id, s.due, s.fixed.name)} />
                      )}
                    </td>
                  </tr>
                ))}
                {msiCharges.map((c) => (
                  <tr key={`${c.installment.id}-${c.n}`} className="is-msi is-clickable" title="Toca para editar" {...rowKeys(() => setEditMsi(c.installment))}>
                    <td>{formatDayMonth(c.date)}</td>
                    <td className="num">{money(c.amount)}</td>
                    <td>
                      {c.installment.name} <span className="muted">({c.n} de {c.installment.months})</span>
                    </td>
                    <td>{cardName(c.installment.cardId)}</td>
                    <td />
                  </tr>
                ))}
                {expenseRec.length + msiCharges.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      Sin cargos en este periodo. Agrégalos en “Fijos y meses”.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td className="num">{money(recurringTotal)}</td>
                  <td colSpan={3} className="cell-actions">
                    <button type="button" className="btn btn-link btn-sm" onClick={() => addFixed('expense')}>
                      + Cargo
                    </button>
                    <button type="button" className="btn btn-link btn-sm" onClick={() => setEditMsi('new')}>
                      + Meses sin intereses
                    </button>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section className="sheet-box" aria-labelledby="sh-inc">
          <h2 id="sh-inc" className="sheet-title">
            Ingresos
          </h2>
          <div className="sheet-scroll">
            <table className="sheet-table">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col" className="num">
                    Monto
                  </th>
                  <th scope="col">Concepto</th>
                  <th scope="col" aria-label="Recibido" />
                </tr>
              </thead>
              <tbody>
                {incomeRec.map((s) => (
                  <tr key={s.fixed.id} className={`is-clickable${s.paid ? '' : ' is-expected'}`} title="Toca para editar" {...rowKeys(() => setEditFixed(s.fixed))}>
                    <td>{formatDayMonth(s.paid?.date ?? s.due)}</td>
                    <td className="num">
                      {s.paid ? (
                        <button type="button" className="cell-link" title="Editar lo recibido en este periodo" aria-label={`Editar lo recibido de ${s.fixed.name} en este periodo`} onClick={(e) => (stop(e), onEditTx(s.paid!))}>
                          {money(s.paid.amount)}
                        </button>
                      ) : (
                        money(s.fixed.amount)
                      )}
                    </td>
                    <td>
                      {s.fixed.name}
                      {!s.paid && <span className="muted"> · por recibir</span>}
                    </td>
                    <td className="cell-action" onClick={stop}>
                      {s.paid ? (
                        <button type="button" className="sheet-check is-on" aria-label={`${s.fixed.name}: recibido. Desmarcar`} onClick={() => void repo.deleteTransaction(s.paid!.id)}>
                          <Check size={13} strokeWidth={3} />
                        </button>
                      ) : (
                        <button type="button" className="sheet-check" aria-label={`Marcar ${s.fixed.name} como recibido`} title="Marcar recibido" onClick={() => void register(s.fixed.id, s.due, s.fixed.name)} />
                      )}
                    </td>
                  </tr>
                ))}
                {extraIncome.map((t) => (
                  <tr key={t.id} className="is-clickable" title="Toca para editar" {...rowKeys(() => onEditTx(t))}>
                    <td>{formatDayMonth(t.date)}</td>
                    <td className="num">{money(t.amount)}</td>
                    <td>{t.note || catName(t.categoryId) || 'Ingreso'}</td>
                    <td />
                  </tr>
                ))}
                {incomeRec.length + extraIncome.length === 0 && (
                  <tr>
                    <td colSpan={4} className="muted">
                      Sin ingresos. Agrega tu sueldo como ingreso fijo.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td className="num">{money(incomeTotal)}</td>
                  <td colSpan={2}>
                    <button type="button" className="btn btn-link btn-sm" onClick={() => onEditTx({ kind: 'income' })}>
                      + Ingreso extra
                    </button>
                    <button type="button" className="btn btn-link btn-sm" onClick={() => addFixed('income')}>
                      + Ingreso fijo
                    </button>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </div>

      {/* 3. Gastos variables */}
      <section className="sheet-box" aria-labelledby="sh-var">
        <h2 id="sh-var" className="sheet-title">
          Gastos variables
        </h2>
        <div className="sheet-scroll">
          <table className="sheet-table sheet-var">
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col" className="num">
                  Monto
                </th>
                <th scope="col">Categoría</th>
                <th scope="col">Concepto</th>
                <th scope="col">TDC</th>
              </tr>
            </thead>
            <tbody>
              {variables.map((t) => (
                <tr key={t.id} className="is-clickable" title="Toca para editar" {...rowKeys(() => onEditTx(t))}>
                  <td>{formatDayMonth(t.date)}</td>
                  <td className="num">{money(t.amount)}</td>
                  <td>
                    {t.categoryId && <span className="dot" style={{ background: finCategoryById.get(t.categoryId)?.color }} aria-hidden="true" />} {catName(t.categoryId)}
                  </td>
                  <td>{t.note}</td>
                  <td>{cardName(t.cardId)}</td>
                </tr>
              ))}
              <QuickRow period={period} />
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">{money(totals.variable)}</td>
                <td colSpan={3} className="muted small">
                  {variables.length} gasto{variables.length === 1 ? '' : 's'} · toca una fila para editarla o eliminarla
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* 4. Por tarjeta */}
      <section className="sheet-box" aria-labelledby="sh-cards">
        <div className="sheet-head">
          <h2 id="sh-cards" className="sheet-title">
            Por tarjeta
          </h2>
          <button type="button" className="btn btn-link btn-sm" onClick={onCards}>
            {cards.length ? 'Tarjetas' : 'Agregar tarjetas'}
          </button>
        </div>
        <div className="sheet-scroll">
          <table className="sheet-table">
            <thead>
              <tr>
                <th scope="col">TDC</th>
                <th scope="col" className="num">
                  Cargado en el periodo
                </th>
                <th scope="col">Corte</th>
                <th scope="col">Se paga antes del</th>
                <th scope="col" className="num">
                  Saldo actual
                </th>
                <th scope="col" className="num">
                  Disponible
                </th>
                <th scope="col" aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {statements.map((st) => {
                const bal = cardBalance(st.card, transactions, today);
                return (
                  <tr key={st.card.id} className="is-clickable" title="Toca para editar la tarjeta" {...rowKeys(() => setEditCard(st.card))}>
                    <td>
                      <span className="card-swatch" style={{ background: st.card.color }} aria-hidden="true" /> {st.card.name}
                    </td>
                    <td className="num">{money(st.total)}</td>
                    <td>{formatDayMonth(st.cut)}</td>
                    <td className={st.pay < today ? 'text-danger' : ''}>{formatDayMonthYear(st.pay)}</td>
                    <td className="num">
                      {bal ? (
                        <span title={`Capturado el ${formatDayMonth(bal.since)}${bal.charges ? ` + ${money(bal.charges)} de gastos registrados después` : ''}`}>{money(bal.estimated)}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className={`num${bal?.available !== null && bal?.available !== undefined && bal.available < 0 ? ' text-danger' : ''}`}>
                      {bal?.available !== null && bal?.available !== undefined ? money(bal.available) : <span className="muted">—</span>}
                    </td>
                    <td className="cell-actions" onClick={stop}>
                      <button type="button" className="btn btn-link btn-sm" aria-label={`${bal ? 'Actualizar' : 'Capturar'} saldo de ${st.card.name}`} onClick={() => setBalanceFor({ card: st.card, mode: 'set' })}>
                        {bal ? 'Saldo' : 'Capturar saldo'}
                      </button>
                      {bal && (
                        <button type="button" className="btn btn-link btn-sm" aria-label={`Registrar pago a ${st.card.name}`} onClick={() => setBalanceFor({ card: st.card, mode: 'pay' })}>
                          Pago
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {cashInPeriod > 0 && (
                <tr>
                  <td>Efectivo o débito</td>
                  <td className="num">{money(cashInPeriod)}</td>
                  <td colSpan={5} />
                </tr>
              )}
              {statements.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">
                    Agrega tus tarjetas (corte, pago y límite) para ver cuánto pagarás de cada una.
                  </td>
                </tr>
              )}
            </tbody>
            {statements.length > 1 && (
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td className="num">{money(statements.reduce((n, s) => n + s.total, 0))}</td>
                  <td colSpan={2} />
                  <td className="num">{money(statements.reduce((n, s) => n + (cardBalance(s.card, transactions, today)?.estimated ?? 0), 0))}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* 5. Meses sin intereses + guía */}
      <div className="sheet-two">
        <section className="sheet-box" aria-labelledby="sh-msi">
          <h2 id="sh-msi" className="sheet-title">
            Meses sin intereses
          </h2>
          <div className="sheet-scroll">
            <table className="sheet-table">
              <thead>
                <tr>
                  <th scope="col">Día</th>
                  <th scope="col" className="num">
                    Mensualidad
                  </th>
                  <th scope="col">Va en</th>
                  <th scope="col">Concepto</th>
                  <th scope="col">TDC</th>
                  <th scope="col" className="num">
                    Por pagar
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeMsi.map((m) => (
                  <tr key={m.installment.id} className="is-clickable" title="Toca para editar" {...rowKeys(() => setEditMsi(m.installment))}>
                    <td>{Number(m.installment.firstDate.slice(8, 10))}</td>
                    <td className="num">{money(m.installment.monthly)}</td>
                    <td>{m.label}</td>
                    <td>{m.installment.name}</td>
                    <td>{cardName(m.installment.cardId)}</td>
                    <td className="num">{money(m.remainingAmount)}</td>
                  </tr>
                ))}
                {activeMsi.length === 0 && (
                  <tr>
                    <td colSpan={6} className="muted">
                      Sin compras a meses vigentes.
                    </td>
                  </tr>
                )}
              </tbody>
              {activeMsi.length > 0 && (
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className="num">{money(activeMsi.reduce((n, m) => n + m.installment.monthly, 0))}</td>
                    <td colSpan={3} />
                    <td className="num">{money(activeMsi.reduce((n, m) => n + m.remainingAmount, 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        <section className="sheet-box" aria-labelledby="sh-guide">
          <div className="sheet-head">
            <h2 id="sh-guide" className="sheet-title">
              Guía de gasto
            </h2>
            <button type="button" className="btn btn-link btn-sm" onClick={onCategories}>
              Editar presupuesto
            </button>
          </div>
          <div className="sheet-scroll">
            <table className="sheet-table">
              <thead>
                <tr>
                  <th scope="col">Concepto</th>
                  <th scope="col" className="num">
                    Presupuesto
                  </th>
                  <th scope="col" className="num">
                    Gastado
                  </th>
                  <th scope="col" className="num">
                    Queda
                  </th>
                </tr>
              </thead>
              <tbody>
                {guide.map(({ c, spent }) => {
                  const left = c.budget - spent;
                  const near = c.budget > 0 && spent >= c.budget * 0.8 && spent <= c.budget;
                  return (
                    <tr key={c.id} className={`is-clickable${c.budget > 0 && left < 0 ? ' is-over' : near ? ' is-near' : ''}`} title="Toca para editar el presupuesto" {...rowKeys(onCategories)}>
                      <td>
                        <span className="dot" style={{ background: c.color }} aria-hidden="true" /> {c.name}
                      </td>
                      <td className="num">{c.budget ? money(c.budget) : <span className="muted">—</span>}</td>
                      <td className="num">{money(spent)}</td>
                      <td className="num">{c.budget ? money(left) : <span className="muted">—</span>}</td>
                    </tr>
                  );
                })}
                {guide.length === 0 && (
                  <tr>
                    <td colSpan={4} className="muted">
                      Define un presupuesto por categoría (gimnasio, café, salidas…).
                    </td>
                  </tr>
                )}
              </tbody>
              {guide.some((g) => g.c.budget > 0) && (
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className="num">{money(guide.reduce((n, g) => n + g.c.budget, 0))}</td>
                    <td className="num">{money(guide.reduce((n, g) => n + g.spent, 0))}</td>
                    <td className="num">{money(guide.reduce((n, g) => n + g.c.budget, 0) - guide.filter((g) => g.c.budget > 0).reduce((n, g) => n + g.spent, 0))}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      </div>

      <CardBalanceForm value={balanceFor} onClose={() => setBalanceFor(null)} />
      <FixedForm value={editFixed} newKind={newFixedKind} onClose={() => setEditFixed(null)} />
      <InstallmentForm value={editMsi} defaultDay={inRange(today, period.start, period.end) ? today : period.start} onClose={() => setEditMsi(null)} />
      <CardForm value={editCard} onClose={() => setEditCard(null)} />
    </div>
  );
}

/** Fila de captura rápida, como escribir en la siguiente fila del Excel. */
function QuickRow({ period }: { period: Period }) {
  const { finCategories, cards, settings } = useData();
  const { today } = useUI();
  const { toast } = useFeedback();
  const def = settings.defaultCardId && cards.some((c) => c.id === settings.defaultCardId && c.active) ? settings.defaultCardId : '';
  const [date, setDate] = useState(inRange(today, period.start, period.end) ? today : period.start);
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState('');
  const [note, setNote] = useState('');
  const [card, setCard] = useState<string>(def);
  const [touchedCard, setTouchedCard] = useState(false);
  const effectiveCard = touchedCard ? card : def;

  const submit = async (e: FormEvent | React.MouseEvent) => {
    e.preventDefault();
    const c = parseMoney(amount);
    if (c === null) {
      toast({ message: 'Escribe un monto válido, por ejemplo 250 o 1,250.50.', tone: 'error' });
      return;
    }
    try {
      await repo.addTransaction({ kind: 'expense', amount: c, date, categoryId: cat || null, note: note.trim(), cardId: effectiveCard || null });
      setAmount('');
      setNote('');
      (document.getElementById('quick-amount') as HTMLInputElement | null)?.focus();
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') void submit(e as unknown as FormEvent);
  };

  return (
    <tr className="quick-row">
      <td>
        <input type="date" aria-label="Día" value={date} onChange={(e) => setDate(e.target.value)} />
      </td>
      <td>
        <input id="quick-amount" className="num" inputMode="decimal" placeholder="Monto" aria-label="Monto" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={onKey} />
      </td>
      <td>
        <select aria-label="Categoría" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Categoría</option>
          {finCategories
            .filter((c) => c.kind === 'expense' && !c.archived)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      </td>
      <td>
        <input placeholder="Concepto" aria-label="Concepto" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} onKeyDown={onKey} />
      </td>
      <td className="quick-last">
        <select
          aria-label="Tarjeta"
          value={effectiveCard}
          onChange={(e) => {
            setCard(e.target.value);
            setTouchedCard(true);
          }}
        >
          <option value="">Efectivo</option>
          {cards
            .filter((c) => c.active)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
        <button type="button" className="btn btn-primary btn-sm" onClick={(e) => void submit(e)}>
          Agregar
        </button>
      </td>
    </tr>
  );
}
