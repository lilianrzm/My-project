import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useData } from '../../state/data';
import { useFeedback, useUI } from '../../state/ui';
import * as repo from '../../db/repo';
import type { Card, FinanceCategory, FixedExpense, Installment, MoneyKind, SavingsGoal, Transaction } from '../../domain/types';
import { SWATCHES } from '../../domain/types';
import { cardBalance, money, parseMoney } from '../../domain/finance';
import { errorMessage } from '../../hooks/useTaskActions';
import { Modal } from '../../components/ui';
import { ColorPicker } from '../Projects';

/* Formularios de Finanzas: movimientos, categorías, ahorros, recurrentes, meses sin intereses y tarjetas. */

export function MoneyInput({ id, value, onChange, autoFocus = false, big = false }: { id?: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; big?: boolean }) {
  return (
    <div className={`money-input${big ? ' is-big' : ''}`}>
      <span aria-hidden="true">$</span>
      <input id={id} inputMode="decimal" autoComplete="off" placeholder="0.00" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export const centsToInput = (c: number) => (c ? (c / 100).toFixed(2) : '');

/** Selector de tarjeta: efectivo/débito o una de tus tarjetas. */
export function CardChips({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { cards } = useData();
  const active = cards.filter((c) => c.active || c.id === value);
  return (
    <div className="area-chips" role="radiogroup" aria-label="Forma de pago">
      <button type="button" role="radio" aria-checked={value === null} className={`area-chip${value === null ? ' is-on' : ''}`} onClick={() => onChange(null)}>
        Efectivo o débito
      </button>
      {active.map((c) => (
        <button
          key={c.id}
          type="button"
          role="radio"
          aria-checked={value === c.id}
          className={`area-chip${value === c.id ? ' is-on' : ''}`}
          style={{ '--area': c.color } as CSSProperties}
          onClick={() => onChange(c.id)}
        >
          <span className="card-swatch" style={{ background: c.color }} aria-hidden="true" /> {c.name}
        </button>
      ))}
    </div>
  );
}

export function TransactionForm({ value, defaultDay, onClose }: { value: Transaction | { kind: MoneyKind } | null; defaultDay: string; onClose: () => void }) {
  const { finCategories, settings, cards } = useData();
  const { toast } = useFeedback();
  const editing = value && 'id' in value ? value : null;
  const [kind, setKind] = useState<MoneyKind>('expense');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(defaultDay);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [cardId, setCardId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!value) return;
    setKind(value.kind);
    const def = settings.defaultCardId && cards.some((c) => c.id === settings.defaultCardId && c.active) ? settings.defaultCardId : null;
    setCardId(editing ? editing.cardId : value.kind === 'expense' ? def : null);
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
      const card = kind === 'expense' ? cardId : null;
      if (editing) await repo.updateTransaction(editing.id, { kind, amount: cents, date, categoryId, note: note.trim(), cardId: card });
      else await repo.addTransaction({ kind, amount: cents, date, categoryId, note: note.trim(), cardId: card });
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
        {kind === 'expense' && (
          <fieldset className="field">
            <legend className="field-label">¿Con qué pagaste?</legend>
            <CardChips value={cardId} onChange={setCardId} />
          </fieldset>
        )}
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Fecha</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Concepto (opcional)</span>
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

export function CategoryEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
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
  const { confirm } = useFeedback();
  const remove = async () => {
    const ok = await confirm({ title: `Eliminar “${cat.name}”`, message: 'Tus movimientos con esta categoría se conservan, pero quedarán sin categoría.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (ok) await repo.deleteFinanceCategory(cat.id).catch((e) => onError(errorMessage(e)));
  };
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
      <button type="button" className="btn btn-link btn-sm text-danger" aria-label={`Eliminar ${cat.name}`} onClick={() => void remove()}>
        Eliminar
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

export function SavingsForm({ value, onClose }: { value: SavingsGoal | 'new' | null; onClose: () => void }) {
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

export function SavingsMoveForm({ value, defaultDay, onClose }: { value: { goal: SavingsGoal; dir: 1 | -1 } | null; defaultDay: string; onClose: () => void }) {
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

export function FixedForm({ value, newKind = 'expense', onClose }: { value: FixedExpense | 'new' | null; newKind?: MoneyKind; onClose: () => void }) {
  const { finCategories } = useData();
  const { toast, confirm } = useFeedback();
  const f = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('1');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [kind, setKind] = useState<MoneyKind>('expense');
  const [cardId, setCardId] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setKind(f?.kind ?? newKind);
    setCardId(f?.cardId ?? null);
    setName(f?.name ?? '');
    setAmount(f ? centsToInput(f.amount) : '');
    setDay(String(f?.day ?? 1));
    setCategoryId(f?.categoryId ?? ((f?.kind ?? newKind) === 'income' ? 'fin-sueldo' : 'fin-servicios'));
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
      await repo.saveFixed({ ...(f ?? {}), name: name.trim(), amount: c, day: d, categoryId, active, kind, cardId: kind === 'expense' ? cardId : null });
      toast({ message: f ? 'Guardado' : kind === 'income' ? 'Ingreso fijo agregado' : 'Cargo recurrente agregado', tone: 'success' });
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
    <Modal open={!!value} onClose={onClose} title={f ? 'Editar recurrente' : kind === 'income' ? 'Nuevo ingreso fijo' : 'Nuevo cargo recurrente'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="segmented" role="radiogroup" aria-label="Tipo">
          {(['expense', 'income'] as MoneyKind[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className={`seg${kind === k ? ' is-on' : ''}`}
              onClick={() => {
                setKind(k);
                setCategoryId(k === 'income' ? 'fin-sueldo' : 'fin-servicios');
              }}
            >
              {k === 'expense' ? 'Cargo recurrente' : 'Ingreso fijo'}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field-label">Nombre</span>
          <input
            autoFocus
            value={name}
            maxLength={120}
            placeholder={kind === 'income' ? 'Ej. Sueldo, Quincena' : 'Ej. Spotify, Telcel, Renta'}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Monto mensual</span>
            <MoneyInput value={amount} onChange={setAmount} />
          </label>
          <label className="field">
            <span className="field-label">{kind === 'income' ? 'Día en que lo recibes' : 'Día del cargo'}</span>
            <input inputMode="numeric" value={day} maxLength={2} onChange={(e) => setDay(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Categoría</span>
          <select value={categoryId ?? ''} onChange={(e) => setCategoryId(e.target.value || null)}>
            <option value="">Sin categoría</option>
            {finCategories
              .filter((c) => c.kind === kind && (!c.archived || c.id === categoryId))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        {kind === 'expense' && (
          <fieldset className="field">
            <legend className="field-label">¿A qué tarjeta se carga?</legend>
            <CardChips value={cardId} onChange={setCardId} />
          </fieldset>
        )}
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          Activo (pausar si ya no aplica)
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


/* ------------------------------------------------------------------ */
/* Compras a meses                                                      */
/* ------------------------------------------------------------------ */

export function InstallmentForm({ value, defaultDay, onClose }: { value: Installment | 'new' | null; defaultDay: string; onClose: () => void }) {
  const { finCategories, settings, cards } = useData();
  const { toast, confirm } = useFeedback();
  const i = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'monthly' | 'total'>('monthly');
  const [amount, setAmount] = useState('');
  const [months, setMonths] = useState('12');
  const [firstDate, setFirstDate] = useState(defaultDay);
  const [paidAlready, setPaidAlready] = useState('');
  const [cardId, setCardId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setName(i?.name ?? '');
    setMode('monthly');
    setAmount(i ? centsToInput(i.monthly) : '');
    setMonths(String(i?.months ?? 12));
    setFirstDate(i?.firstDate ?? defaultDay);
    setPaidAlready('');
    const def = settings.defaultCardId && cards.some((c) => c.id === settings.defaultCardId) ? settings.defaultCardId : null;
    setCardId(i ? i.cardId : def);
    setCategoryId(i?.categoryId ?? null);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const n = Number(months);
  const c = parseMoney(amount);
  const monthly = c === null || !n ? null : mode === 'monthly' ? c : Math.round(c / n);

  const submit = async () => {
    if (!name.trim()) return setError('Ponle nombre, por ejemplo “iPhone”.');
    if (!Number.isInteger(n) || n < 1 || n > 120) return setError('El número de meses debe estar entre 1 y 120.');
    if (monthly === null) return setError('Escribe un monto válido.');
    if (!firstDate) return setError('Indica la fecha del primer cargo.');
    // Si ya llevas pagos (como “13 de 24” en tu Excel), se calcula la fecha del primer cargo
    let first = firstDate;
    const already = Number(paidAlready || 0);
    if (!i && already > 0) {
      if (!Number.isInteger(already) || already >= n) return setError('Las mensualidades ya pagadas deben ser menos que el total.');
      const [y, m, d] = firstDate.split('-').map(Number);
      const t = y * 12 + (m - 1) - already;
      const yy = Math.floor(t / 12);
      const mm = (t % 12) + 1;
      const dim = new Date(yy, mm, 0).getDate();
      first = `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`;
    }
    try {
      await repo.saveInstallment({ ...(i ?? {}), name: name.trim(), monthly, months: n, firstDate: first, cardId, categoryId });
      toast({ message: i ? 'Compra a meses actualizada' : 'Compra a meses agregada', tone: 'success' });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const remove = async () => {
    if (!i) return;
    const ok = await confirm({ title: `Eliminar “${i.name}”`, message: 'Dejará de contar en tus periodos y en la proyección.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    const d = await repo.deleteInstallment(i.id);
    onClose();
    if (d) toast({ message: 'Compra a meses eliminada', action: { label: 'Deshacer', run: () => repo.restoreInstallment(d) } });
  };
  return (
    <Modal open={!!value} onClose={onClose} title={i ? 'Editar compra a meses' : 'Nueva compra a meses'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">¿Qué compraste?</span>
          <input autoFocus value={name} maxLength={120} placeholder="Ej. iPhone, Liverpool" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="segmented" role="radiogroup" aria-label="Monto">
          <button type="button" role="radio" aria-checked={mode === 'monthly'} className={`seg${mode === 'monthly' ? ' is-on' : ''}`} onClick={() => setMode('monthly')}>
            Sé la mensualidad
          </button>
          <button type="button" role="radio" aria-checked={mode === 'total'} className={`seg${mode === 'total' ? ' is-on' : ''}`} onClick={() => setMode('total')}>
            Sé el total
          </button>
        </div>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">{mode === 'monthly' ? 'Mensualidad' : 'Total de la compra'}</span>
            <MoneyInput value={amount} onChange={setAmount} />
          </label>
          <label className="field">
            <span className="field-label">Número de meses</span>
            <input inputMode="numeric" value={months} maxLength={3} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        {monthly !== null && n > 0 && (
          <p className="hint">
            {n} mensualidades de {money(monthly)} · total {money(monthly * n)}
          </p>
        )}
        <div className="field-grid">
          <label className="field">
            <span className="field-label">{!i && paidAlready ? 'Fecha del próximo cargo' : 'Fecha del primer cargo'}</span>
            <input type="date" value={firstDate} onChange={(e) => setFirstDate(e.target.value)} />
          </label>
          {!i && (
            <label className="field">
              <span className="field-label">¿Cuántas ya pagaste? (opcional)</span>
              <input inputMode="numeric" value={paidAlready} maxLength={3} placeholder="0" onChange={(e) => setPaidAlready(e.target.value.replace(/\D/g, ''))} />
            </label>
          )}
        </div>
        <fieldset className="field">
          <legend className="field-label">Tarjeta</legend>
          <CardChips value={cardId} onChange={setCardId} />
        </fieldset>
        <label className="field">
          <span className="field-label">Categoría (opcional)</span>
          <select value={categoryId ?? ''} onChange={(e) => setCategoryId(e.target.value || null)}>
            <option value="">Sin categoría</option>
            {finCategories
              .filter((x) => x.kind === 'expense' && (!x.archived || x.id === categoryId))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="row-end">
          {i && (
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

/* ------------------------------------------------------------------ */
/* Tarjetas y día de corte de los periodos                              */
/* ------------------------------------------------------------------ */

export function CardsManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cards, settings } = useData();
  const { toast, confirm } = useFeedback();
  const [editing, setEditing] = useState<Card | 'new' | null>(null);
  const [balanceFor, setBalanceFor] = useState<{ card: Card; mode: 'set' | 'pay' } | null>(null);
  const [cut, setCut] = useState(String(settings.financeCutDay));
  useEffect(() => setCut(String(settings.financeCutDay)), [settings.financeCutDay]);

  const saveCut = async () => {
    const n = Number(cut);
    if (!Number.isInteger(n) || n < 1 || n > 28) {
      toast({ message: 'El día de corte de tus periodos debe estar entre 1 y 28.', tone: 'error' });
      setCut(String(settings.financeCutDay));
      return;
    }
    await repo.saveSettings({ financeCutDay: n });
  };

  const remove = async (c: Card) => {
    const ok = await confirm({ title: `Eliminar “${c.name}”`, message: 'Tus gastos, cargos y compras a meses con esta tarjeta se conservan, pero quedarán sin tarjeta.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (ok) await repo.deleteCard(c.id).catch((e) => toast({ message: errorMessage(e), tone: 'error' }));
  };

  return (
    <Modal open={open} onClose={onClose} title="Tarjetas y periodos">
      <div className="form">
        <label className="field">
          <span className="field-label">Tus periodos empiezan el día</span>
          <div className="inline-gap">
            <input className="input-num" inputMode="numeric" value={cut} maxLength={2} onChange={(e) => setCut(e.target.value.replace(/\D/g, ''))} onBlur={() => void saveCut()} />
            <span className="muted small">de cada mes (normalmente, el corte de tu tarjeta principal). Con 1, los periodos son meses calendario.</span>
          </div>
        </label>
        <ul className="manage-list">
          {cards.map((c) => (
            <li key={c.id} className={`manage-item${c.active ? '' : ' is-archived'}`}>
              <span className="card-swatch card-swatch-lg" style={{ background: c.color }} aria-hidden="true" />
              <span className="manage-name">
                {c.name}
                <span className="muted small">
                  {' '}
                  · corte el {c.cutDay} · pago el {c.payDay}
                  {settings.defaultCardId === c.id ? ' · predeterminada' : ''}
                </span>
                <CardBalanceLine card={c} />
              </span>
              <div className="manage-actions">
                <button type="button" className="btn btn-link btn-sm" onClick={() => setBalanceFor({ card: c, mode: 'set' })}>
                  {c.balance === null ? 'Capturar saldo' : 'Actualizar saldo'}
                </button>
                {c.balance !== null && (
                  <button type="button" className="btn btn-link btn-sm" onClick={() => setBalanceFor({ card: c, mode: 'pay' })}>
                    Registrar pago
                  </button>
                )}
                {settings.defaultCardId !== c.id && c.active && (
                  <button type="button" className="btn btn-link btn-sm" onClick={() => void repo.saveSettings({ defaultCardId: c.id })}>
                    Usar por defecto
                  </button>
                )}
                <button type="button" className="btn btn-link btn-sm" onClick={() => setEditing(c)}>
                  Editar
                </button>
                <button type="button" className="btn btn-link btn-sm text-danger" onClick={() => void remove(c)}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
        {cards.length === 0 && <p className="muted small">Agrega tus tarjetas con su día de corte y de pago para ver cuánto pagarás en cada estado de cuenta.</p>}
        <div className="row-end">
          <button type="button" className="btn btn-quiet" onClick={() => setEditing('new')}>
            <Plus size={16} aria-hidden="true" /> Nueva tarjeta
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
      <CardForm value={editing} onClose={() => setEditing(null)} />
      <CardBalanceForm value={balanceFor} onClose={() => setBalanceFor(null)} />
    </Modal>
  );
}

export function CardForm({ value, onClose }: { value: Card | 'new' | null; onClose: () => void }) {
  const { cards } = useData();
  const { toast } = useFeedback();
  const c = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [cutDay, setCutDay] = useState('11');
  const [payDay, setPayDay] = useState('1');
  const [color, setColor] = useState(SWATCHES[5].value);
  const [active, setActive] = useState(true);
  const [limit, setLimit] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!value) return;
    setName(c?.name ?? '');
    setCutDay(String(c?.cutDay ?? 11));
    setPayDay(String(c?.payDay ?? 1));
    setColor(c?.color ?? SWATCHES[(cards.length * 2 + 5) % SWATCHES.length].value);
    setActive(c?.active ?? true);
    setLimit(c?.creditLimit ? centsToInput(c.creditLimit) : '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const submit = async () => {
    if (!name.trim()) return setError('Ponle un nombre, por ejemplo “Classica 788”.');
    const cd = Number(cutDay);
    const pd = Number(payDay);
    if (!Number.isInteger(cd) || cd < 1 || cd > 31 || !Number.isInteger(pd) || pd < 1 || pd > 31) return setError('Los días deben estar entre 1 y 31.');
    const lim = limit.trim() ? parseMoney(limit) : 0;
    if (lim === null) return setError('Escribe un límite de crédito válido o déjalo vacío.');
    try {
      await repo.saveCard({ ...(c ?? {}), name: name.trim(), cutDay: cd, payDay: pd, color, active, creditLimit: lim });
      toast({ message: c ? 'Tarjeta actualizada' : 'Tarjeta agregada', tone: 'success' });
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <Modal open={!!value} onClose={onClose} title={c ? 'Editar tarjeta' : 'Nueva tarjeta'} size="sm">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">Nombre</span>
          <input autoFocus value={name} maxLength={60} placeholder="Ej. Classica 788, AMEX" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field-grid">
          <label className="field">
            <span className="field-label">Día de corte</span>
            <input inputMode="numeric" value={cutDay} maxLength={2} onChange={(e) => setCutDay(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className="field">
            <span className="field-label">Día límite de pago</span>
            <input inputMode="numeric" value={payDay} maxLength={2} onChange={(e) => setPayDay(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        <p className="hint">Si el día de pago es menor que el de corte, se entiende que cae en el mes siguiente al corte.</p>
        <label className="field">
          <span className="field-label">Límite de crédito (opcional)</span>
          <MoneyInput value={limit} onChange={setLimit} />
        </label>
        <fieldset className="field">
          <legend className="field-label">Color</legend>
          <ColorPicker value={color} onChange={setColor} />
        </fieldset>
        <label className="switch">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          Activa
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
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}


function CardBalanceLine({ card }: { card: Card }) {
  const { transactions } = useData();
  const { today } = useUI();
  const b = cardBalance(card, transactions, today);
  if (!b && !card.creditLimit) return null;
  return (
    <span className="card-balance-line small">
      {b ? <>Saldo {money(b.estimated)}</> : <span className="muted">Sin saldo capturado</span>}
      {card.creditLimit > 0 && <> · límite {money(card.creditLimit)}</>}
      {b && b.available !== null && <> · disponible <strong className={b.available < 0 ? 'text-danger' : ''}>{money(b.available)}</strong></>}
    </span>
  );
}

export function CardBalanceForm({ value, onClose }: { value: { card: Card; mode: 'set' | 'pay' } | null; onClose: () => void }) {
  const { today } = useUI();
  const { toast } = useFeedback();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const open = !!value;
  const key = value ? `${value.card.id}${value.mode}` : '';
  const [lastKey, setLastKey] = useState('');
  if (key && key !== lastKey) {
    setLastKey(key);
    setAmount('');
    setDate(today);
    setError('');
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value) return;
    const isZero = amount.trim() === '0' || amount.trim() === '0.00';
    const c = isZero ? 0 : parseMoney(amount);
    if (c === null) return setError('Escribe un monto válido.');
    try {
      if (value.mode === 'set') {
        await repo.setCardBalance(value.card.id, c, date);
        toast({ message: `Saldo de ${value.card.name} actualizado: ${money(c)}`, tone: 'success' });
      } else {
        const next = await repo.registerCardPayment(value.card.id, c, date);
        toast({ message: `Pago de ${money(c)} registrado · nuevo saldo ${money(next)}`, tone: 'success' });
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={value ? (value.mode === 'set' ? `Saldo de ${value.card.name}` : `Pago a ${value.card.name}`) : ''} size="sm">
      <form className="form" onSubmit={(e) => void submit(e)}>
        <p className="hint">
          {value?.mode === 'set'
            ? 'Escribe lo que debes según tu banco hoy (o a la fecha indicada). Los gastos que registres con esta tarjeta después se irán sumando.'
            : 'El pago reduce el saldo de la tarjeta. No cuenta como gasto: tus compras ya se contaron al registrarlas.'}
        </p>
        <label className="field">
          <span className="field-label">{value?.mode === 'set' ? 'Saldo actual' : 'Monto del pago'}</span>
          <MoneyInput value={amount} onChange={(v) => (setAmount(v), setError(''))} autoFocus big />
        </label>
        <label className="field">
          <span className="field-label">Fecha</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

