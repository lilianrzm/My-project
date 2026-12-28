import { useMemo } from 'react';
import { useData } from '../state/data';
import { useUI } from '../state/ui';
import { addDays, formatDayMonth, startOfWeek } from '../domain/dates';
import { isOverdue, localDateOf, sortTasks } from '../domain/selectors';
import { activeDays, dayStreak, personalStats } from '../domain/personal';
import { MOODS } from '../domain/types';
import { TaskList } from '../components/TaskList';
import { PageHeader, Section } from '../components/ui';
import { JournalCard } from '../components/Journal';
import { StatsList } from './Achievements';
import { GoalWeek } from '../components/GoalPulse';

/** Mi semana: mirar con cariño lo que pasó y decidir qué quieres para la próxima. */
export function ReviewPage() {
  const { tasks, habits, habitLogs, journal, settings } = useData();
  const { today } = useUI();

  const data = useMemo(() => {
    const weekStart = startOfWeek(today, settings.weekStart);
    const weekEnd = addDays(weekStart, 6);
    const nextStart = addDays(weekEnd, 1);
    const nextEnd = addDays(nextStart, 6);

    const completedWeek = tasks
      .filter((t) => t.status === 'completed' && t.completedAt && localDateOf(t.completedAt) >= weekStart && localDateOf(t.completedAt) <= weekEnd)
      .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
    const overdue = sortTasks(tasks.filter((t) => isOverdue(t, today)), 'due');
    const upcoming = sortTasks(
      tasks.filter((t) => t.status === 'open' && t.dueDate && t.dueDate > today && t.dueDate <= addDays(today, 7)),
      'due',
    );
    const priorities = sortTasks(
      tasks.filter((t) => t.status === 'open' && t.priority >= 2 && (!t.dueDate || (t.dueDate >= nextStart && t.dueDate <= nextEnd))),
      'priority',
    );
    const stats = personalStats({ tasks, habits, habitLogs, journal }, weekStart, weekEnd, today);
    const streak = dayStreak(activeDays(tasks, habitLogs), today);
    return { weekStart, weekEnd, nextStart, completedWeek, overdue, upcoming, priorities, stats, streak };
  }, [tasks, habits, habitLogs, journal, today, settings.weekStart]);

  const mood = data.stats.moodAvg !== null ? MOODS.find((m) => m.value === Math.round(data.stats.moodAvg!)) : null;
  const name = settings.userName?.trim();

  return (
    <div className="page">
      <PageHeader
        eyebrow={`Del ${formatDayMonth(data.weekStart)} al ${formatDayMonth(data.weekEnd)}`}
        title="Mi semana"
        subtitle={`${name ? `${name}, mira` : 'Mira'} tu semana con cariño: lo que lograste, cómo te sentiste y qué quieres para la próxima.`}
      />

      <div className="review-stats">
        <div className="stat">
          <span className="stat-num">{data.completedWeek.length}</span>
          <span className="stat-label">{data.completedWeek.length === 1 ? 'cosa terminada' : 'cosas terminadas'}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{data.stats.habitPct !== null ? `${data.stats.habitPct}%` : '—'}</span>
          <span className="stat-label">de tus hábitos cumplidos</span>
        </div>
        <div className="stat">
          <span className="stat-num">{mood ? mood.emoji : '—'}</span>
          <span className="stat-label">{mood ? `ánimo promedio · ${mood.label.toLowerCase()}` : 'ánimo: aún sin registrar'}</span>
        </div>
        <div className="stat">
          <span className="stat-num">{data.streak}</span>
          <span className="stat-label">{data.streak === 1 ? 'día seguido' : 'días seguidos'}</span>
        </div>
      </div>

      <Section title="Lo que lograste" count={data.completedWeek.length}>
        {data.completedWeek.length ? (
          <TaskList tasks={data.completedWeek.slice(0, 20)} label="Lo que lograste esta semana" />
        ) : (
          <p className="muted small pad">Todavía nada terminado esta semana, y está bien. Cada pequeño paso cuenta.</p>
        )}
      </Section>

      <GoalWeek from={data.weekStart} to={data.weekEnd} />

      <Section title="Tus números de la semana">
        <StatsList stats={data.stats} />
      </Section>

      <Section title="Lo que se quedó pendiente" count={data.overdue.length}>
        {data.overdue.length ? (
          <>
            <p className="hint pad-x">Sin culpas: muévelo a otro día, hazlo o suéltalo si ya no te importa.</p>
            <TaskList tasks={data.overdue} label="Lo que se quedó pendiente" />
          </>
        ) : (
          <p className="muted small pad">Nada atrasado. Vas a tu ritmo.</p>
        )}
      </Section>

      <Section title="Lo que viene" count={data.upcoming.length}>
        {data.upcoming.length ? <TaskList tasks={data.upcoming} label="Lo que viene" /> : <p className="muted small pad">Los próximos 7 días están libres.</p>}
      </Section>

      <Section title={`Lo importante para la semana del ${formatDayMonth(data.nextStart)}`} count={data.priorities.length}>
        {data.priorities.length ? (
          <TaskList tasks={data.priorities} label="Lo importante para la próxima semana" />
        ) : (
          <p className="muted small pad">Marca algo como importante (prioridad media o alta) y aparecerá aquí.</p>
        )}
      </Section>

      <JournalCard date={today} />
    </div>
  );
}
