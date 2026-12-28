import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Plus, Sparkles, Sun } from 'lucide-react';
import { useData } from '../state/data';
import { routeHref, useUI } from '../state/ui';
import { formatLong, greeting } from '../domain/dates';
import { completedOn, isForToday, isOverdue, sortTasks } from '../domain/selectors';
import { isScheduled } from '../domain/personal';
import { useTaskActions } from '../hooks/useTaskActions';
import { TaskList } from '../components/TaskList';
import { EmptyState } from '../components/ui';
import { JournalCard } from '../components/Journal';
import { HabitCheck } from './Habits';
import { GoalNudges } from '../components/GoalPulse';

const SUBTITLES = [
  '¡Hoy puede ser un gran día!',
  'Un paso a la vez, a tu ritmo.',
  'Haz espacio para lo que te importa.',
  'Pequeños pasos, grandes logros.',
  'Hoy también cuenta.',
  'Celebra cada avance, por pequeño que sea.',
];

const SHOWN = 8;

/** Mi día: solo lo de hoy. Saludo, pendientes, hábitos y ánimo. */
export function Dashboard() {
  const { tasks, settings, habits, habitLogs, visionBoards, visionItems } = useData();
  const { today, openQuickAdd } = useUI();
  const actions = useTaskActions();
  const [quick, setQuick] = useState('');
  const quickRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => {
    const todays = sortTasks(tasks.filter((t) => isForToday(t, today)), 'due');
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
    return { text: SUBTITLES[Number(today.slice(8, 10)) % SUBTITLES.length], mine: false };
  }, [visionBoards, visionItems, today]);

  const name = settings.userName.trim();
  const g = greeting();
  const pending = stats.todays.length;
  const done = stats.doneToday.length;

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
      <header className="hero">
        <p className="eyebrow">{formatLong(today)}</p>
        <h1 className="display hero-title" tabIndex={-1} data-page-title>
          {g.text}
          {name ? `, ${name}` : ''}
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

      <section className="card day-block" aria-labelledby="dash-today">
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
                <span className="text-danger">
                  {stats.overdue.length} de días anteriores
                </span>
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

      <section className="card day-block" aria-labelledby="dash-habits">
        <div className="day-head">
          <h2 id="dash-habits" className="card-title day-title">
            <Sparkles size={18} aria-hidden="true" /> Mis hábitos
          </h2>
          {habitsToday.length > 0 && (
            <p className="day-meta muted small">
              {habitsToday.filter((h) => habitDoneToday.has(h.id)).length} de {habitsToday.length}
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
  );
}
