import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight, Plus, Sparkles, Sun } from 'lucide-react';
import { useData } from '../state/data';
import { routeHref, useUI } from '../state/ui';
import { formatLong, greeting } from '../domain/dates';
import { completedOn, isForToday, isOverdue, sortTasks } from '../domain/selectors';
import { goalProgress, isScheduled } from '../domain/personal';
import { useTaskActions } from '../hooks/useTaskActions';
import { TaskList } from '../components/TaskList';
import { EmptyState } from '../components/ui';
import { JournalCard } from '../components/Journal';
import { HabitCheck } from './Habits';
import { GoalNudges } from '../components/GoalPulse';
import { StyleButton } from '../components/StyleSwitcher';

const SUBTITLES = [
  '¡Hoy puede ser un gran día!',
  'Un paso a la vez, a tu ritmo.',
  'Haz espacio para lo que te importa.',
  'Pequeños pasos, grandes logros.',
  'Hoy también cuenta.',
  'Celebra cada avance, por pequeño que sea.',
];

const SHOWN = 8;

/** Anillo de avance que se llena al aparecer. */
export function Ring({
  pct,
  size = 92,
  stroke = 9,
  tone,
  children,
  label,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  tone: string;
  children?: ReactNode;
  label: string;
}) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const off = len * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <span className={`ring ring-${tone}`} role="img" aria-label={label} style={{ width: size, height: size } as CSSProperties}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={`rg-${tone}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" className="ring-stop-a" />
            <stop offset="100%" className="ring-stop-b" />
          </linearGradient>
        </defs>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          fill="none"
          stroke={`url(#rg-${tone})`}
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={off}
          style={{ '--len': len } as CSSProperties}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="ring-center">{children}</span>
    </span>
  );
}

/** Mi día: solo lo de hoy. Saludo, pendientes, hábitos y ánimo. */
export function Dashboard() {
  const { tasks, settings, habits, habitLogs, visionBoards, visionItems, goals } = useData();
  const { today, openQuickAdd } = useUI();
  const actions = useTaskActions();
  const [quick, setQuick] = useState('');
  const quickRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => {
    const todays = sortTasks(
      tasks.filter((t) => isForToday(t, today)),
      'due',
    );
    const overdue = todays.filter((t) => isOverdue(t, today));
    const doneToday = tasks.filter((t) => completedOn(t, today));
    return { todays, overdue, doneToday };
  }, [tasks, today]);

  const habitsToday = habits.filter((h) => !h.archived && isScheduled(h, today));
  const habitDoneToday = useMemo(() => new Set(habitLogs.filter((l) => l.date === today).map((l) => l.habitId)), [habitLogs, today]);

  // Una frase de tus tableros de visión (cambia cada día); si no hay, una de las nuestras
  const phrase = useMemo(() => {
    const live = new Set(visionBoards.filter((b) => !b.archived).map((b) => b.id));
    const quotes = visionItems.filter((i) => i.kind === 'quote' && live.has(i.boardId) && i.text.trim()).map((i) => i.text.trim());
    const intentions = visionBoards.filter((b) => !b.archived && b.intention.trim()).map((b) => b.intention.trim());
    const pool = quotes.length ? quotes : intentions;
    const day = Number(today.replaceAll('-', ''));
    if (pool.length) return { text: pool[day % pool.length], mine: true };
    return {
      text: SUBTITLES[Number(today.slice(8, 10)) % SUBTITLES.length],
      mine: false,
    };
  }, [visionBoards, visionItems, today]);

  const goalAvg = useMemo(() => {
    const act = goals.filter((g) => g.status === 'active');
    if (!act.length) return null;
    return {
      pct: Math.round(act.reduce((a, g) => a + goalProgress(g, tasks).pct, 0) / act.length),
      n: act.length,
    };
  }, [goals, tasks]);

  const name = settings.userName.trim();
  const g = greeting();
  const pending = stats.todays.length;
  const done = stats.doneToday.length;
  const dayPct = pending + done ? Math.round((done / (pending + done)) * 100) : 0;
  const habitsDone = habitsToday.filter((h) => habitDoneToday.has(h.id)).length;
  const habitPct = habitsToday.length ? Math.round((habitsDone / habitsToday.length) * 100) : 0;

  const submitQuick = async () => {
    const t = quick.trim();
    if (!t) {
      openQuickAdd({ todayDate: today });
      return;
    }
    const created = await actions.create({ title: t, todayDate: today });
    if (created) setQuick('');
    quickRef.current?.focus();
  };

  return (
    <div className="page page-dashboard">
      <div className="day-grid stagger">
        <header className="hero dash-hero">
          <StyleButton className="icon-btn hero-style" />
          <p className="eyebrow">{formatLong(today)}</p>
          <h1 className="display hero-title" tabIndex={-1} data-page-title>
            {g.text}
            {name && (
            <>
              , <span className="hero-name">{name}</span>
            </>
          )}
          </h1>
          {phrase.mine ? (
            <a className="hero-sub hero-phrase" href={routeHref({ name: 'vision' })}>
              “{phrase.text}”
            </a>
          ) : (
            <p className="hero-sub">{phrase.text}</p>
          )}
          {!name && (
            <a className="hero-name-link small" href={routeHref({ name: 'settings' })}>
              ¿Cómo quieres que te llame?
            </a>
          )}
        </header>

        <section className="dash-pulse" aria-label="Tu avance de hoy">
          <a className="pulse-tile pulse-day" href={routeHref({ name: 'today' })}>
            <Ring pct={dayPct} tone="day" label={`Hoy: ${done} de ${pending + done} hechas`}>
              <b>{dayPct}%</b>
            </Ring>
            <span className="pulse-text">
              <span className="pulse-label">Hoy</span>
              <span className="pulse-value">
                {done}
                <small>/{pending + done}</small>
              </span>
              <span className="pulse-note">{pending === 0 ? (done ? '¡Todo listo!' : 'Día libre') : `${pending} por hacer`}</span>
            </span>
          </a>
          <a className="pulse-tile pulse-habits" href={routeHref({ name: 'habits' })}>
            <Ring pct={habitPct} tone="habits" label={`Hábitos: ${habitsDone} de ${habitsToday.length}`}>
              <b>{habitPct}%</b>
            </Ring>
            <span className="pulse-text">
              <span className="pulse-label">Hábitos</span>
              <span className="pulse-value">
                {habitsDone}
                <small>/{habitsToday.length}</small>
              </span>
              <span className="pulse-note">{habitsToday.length === 0 ? 'Hoy no toca' : habitsDone === habitsToday.length ? '¡Completos!' : 'Tú puedes'}</span>
            </span>
          </a>
          <a className="pulse-tile pulse-goals" href={routeHref({ name: goalAvg ? 'goals' : 'year' })}>
            <Ring pct={goalAvg?.pct ?? 0} tone="goals" label={goalAvg ? `Metas: ${goalAvg.pct} % en promedio` : 'Sin metas todavía'}>
              <b>{goalAvg ? `${goalAvg.pct}%` : '—'}</b>
            </Ring>
            <span className="pulse-text">
              <span className="pulse-label">Mis metas</span>
              <span className="pulse-value">{goalAvg ? `${goalAvg.pct}%` : '0'}</span>
              <span className="pulse-note">{goalAvg ? `${goalAvg.n} ${goalAvg.n === 1 ? 'meta activa' : 'metas activas'}` : 'Crea tu primera meta'}</span>
            </span>
          </a>
        </section>

        <section className="card day-block dash-today" aria-labelledby="dash-today">
          <div className="day-head">
            <h2 id="dash-today" className="card-title day-title">
              <Sun size={18} aria-hidden="true" /> Hoy
            </h2>
            <p className="day-meta muted small">
              {pending === 0 ? (done ? '¡Todo listo!' : 'Día despejado') : `${pending} por hacer`}
              {done > 0 && ` · ${done} ${done === 1 ? 'hecha' : 'hechas'}`}
              {stats.overdue.length > 0 && (
                <>
                  {' · '}
                  <span className="text-danger">{stats.overdue.length} de días anteriores</span>
                </>
              )}
            </p>
          </div>

          <TaskList
            tasks={stats.todays.slice(0, SHOWN)}
            label="Pendientes de hoy"
            empty={
              <EmptyState title={done ? '¡Lo lograste todo hoy!' : 'Un día despejado'}>
                {done ? 'Tómate un momento para disfrutarlo.' : 'Anota algo abajo o simplemente disfruta el espacio.'}
              </EmptyState>
            }
          />
          {pending > SHOWN && (
            <a className="more-link" href={routeHref({ name: 'today' })}>
              y {pending - SHOWN} más <ArrowRight size={14} aria-hidden="true" />
            </a>
          )}

          <form
            className="inline-add"
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuick();
            }}
          >
            <Plus size={18} aria-hidden="true" />
            <label htmlFor="dash-quick" className="sr-only">
              Anotar algo para hoy
            </label>
            <input
              id="dash-quick"
              ref={quickRef}
              placeholder="Anotar algo para hoy…"
              value={quick}
              maxLength={500}
              enterKeyHint="done"
              autoComplete="off"
              onChange={(e) => setQuick(e.target.value)}
            />
            {quick.trim() && (
              <button type="submit" className="btn btn-primary btn-sm">
                Añadir
              </button>
            )}
          </form>
        </section>

        <div className="dash-side">
          <section className="card day-block dash-habits" aria-labelledby="dash-habits">
            <div className="day-head">
              <h2 id="dash-habits" className="card-title day-title">
                <Sparkles size={18} aria-hidden="true" /> Mis hábitos
              </h2>
              {habitsToday.length > 0 && (
                <p className="day-meta muted small">
                  {habitsDone} de {habitsToday.length}
                </p>
              )}
            </div>
            {habitsToday.length === 0 ? (
              <p className="muted small">
                {habits.length ? 'Hoy no toca ningún hábito. ¡Descansa!' : <a href={routeHref({ name: 'habits' })}>Crea tu primer hábito</a>}
              </p>
            ) : (
              <div className="habit-strip">
                {habitsToday.map((h) => (
                  <div key={h.id} className="habit-strip-item">
                    <HabitCheck habit={h} date={today} done={habitDoneToday.has(h.id)} />
                    <span className="habit-strip-name">{h.title}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <GoalNudges />

          <JournalCard date={today} compact />
        </div>
      </div>
    </div>
  );
}
