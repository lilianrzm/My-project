import { useMemo } from 'react';
import type { Goal, Habit, HabitLog, ISODate, Task } from '../domain/types';
import { diffDays, formatDayMonth } from '../domain/dates';
import { PACE_LABEL, goalCoach, goalSeries, habitRecent, type GoalPace } from '../domain/goals';

/** Etiqueta del ritmo: “Vas a tiempo”, “Necesita un empujón”… */
export function PaceChip({ pace }: { pace: GoalPace }) {
  return <span className={`pace-chip pace-${pace.status}`}>{PACE_LABEL[pace.status]}</span>;
}

/** Barra de avance con una marca de dónde deberías ir hoy. */
export function PaceBar({ pace, label }: { pace: GoalPace; label: string }) {
  return (
    <div className="pace-bar" role="img" aria-label={pace.expectedPct !== null ? `${label}: llevas ${pace.actualPct} %, hoy deberías ir en ${pace.expectedPct} %` : `${label}: llevas ${pace.actualPct} %`}>
      <span className="pace-fill" style={{ width: `${pace.actualPct}%` }} />
      {pace.expectedPct !== null && <span className="pace-mark" style={{ left: `${pace.expectedPct}%` }} title={`Hoy deberías ir en ${pace.expectedPct} %`} />}
    </div>
  );
}

/** Gráfica: tu avance real contra el ritmo que necesitas. */
export function GoalChart({ goal, tasks, pace, today }: { goal: Goal; tasks: Task[]; pace: GoalPace; today: ISODate }) {
  const points = useMemo(() => goalSeries(goal, tasks), [goal, tasks]);
  const start = pace.start;
  const lastDate = points.at(-1)?.date ?? today;
  const end = goal.dueDate && goal.dueDate > start ? goal.dueDate : lastDate > today ? lastDate : today;
  const span = Math.max(1, diffDays(end, start));
  const W = 320;
  const H = 120;
  const P = { l: 6, r: 6, t: 10, b: 22 };
  const x = (d: ISODate) => P.l + (Math.min(span, Math.max(0, diffDays(d, start))) / span) * (W - P.l - P.r);
  const y = (pct: number) => P.t + (1 - Math.min(100, Math.max(0, pct)) / 100) * (H - P.t - P.b);

  let path = '';
  if (points.length) {
    const visible = points.filter((p) => p.date <= end);
    const first = visible[0] ?? points[0];
    path = `M${x(first.date < start ? start : first.date)},${y(first.pct)}`;
    for (const p of visible.slice(1)) path += ` H${x(p.date)} V${y(p.pct)}`;
    path += ` H${x(today < end ? today : end)}`;
  }
  const todayIn = today >= start && today <= end;
  const summary = pace.expectedPct !== null ? `Llevas ${pace.actualPct} %. Para ir a tiempo, hoy deberías llevar ${pace.expectedPct} %.` : `Llevas ${pace.actualPct} %.`;

  return (
    <figure className="goal-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Tu avance en ${goal.title}. ${summary}`}>
        <line className="gc-grid" x1={P.l} x2={W - P.r} y1={y(100)} y2={y(100)} />
        <line className="gc-grid" x1={P.l} x2={W - P.r} y1={y(50)} y2={y(50)} />
        <line className="gc-base" x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} />
        {goal.dueDate && <line className="gc-ideal" x1={x(start)} y1={y(0)} x2={x(goal.dueDate)} y2={y(100)} />}
        {todayIn && <line className="gc-today" x1={x(today)} x2={x(today)} y1={P.t - 4} y2={y(0)} />}
        {path && <path className="gc-real" d={path} />}
        {points.length > 0 && <circle className="gc-dot" cx={x(today < end ? today : end)} cy={y(points.at(-1)!.pct)} r="3.5" />}
        <text className="gc-label" x={P.l} y={H - 6}>
          {formatDayMonth(start)}
        </text>
        <text className="gc-label" x={W - P.r} y={H - 6} textAnchor="end">
          {formatDayMonth(end)}
        </text>
      </svg>
      <figcaption className="gc-legend small muted">
        <span>
          <i className="gc-key gc-key-real" aria-hidden="true" /> Tu avance
        </span>
        {goal.dueDate && (
          <span>
            <i className="gc-key gc-key-ideal" aria-hidden="true" /> El ritmo para llegar
          </span>
        )}
      </figcaption>
    </figure>
  );
}

/** Lo que le falta a una meta para ser fuerte (porqué, medida, fecha, hábito). */
export function CoachHint({ goal, tasks, habits, today }: { goal: Goal; tasks: Task[]; habits: Habit[]; today: ISODate }) {
  if (goal.status !== 'active') return null;
  const missing = goalCoach(goal, tasks, habits, today).filter((c) => !c.ok);
  if (!missing.length) return null;
  const list = missing.map((m) => m.missing);
  const text = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} y ${list.at(-1)}`;
  return <p className="coach-hint small">Para que se cumpla, dale {text}.</p>;
}

/** Hábitos que te acercan a una meta, con cuántos días los hiciste esta semana. */
export function LinkedHabits({ goal, habits, logs, today }: { goal: Goal; habits: Habit[]; logs: HabitLog[]; today: ISODate }) {
  const linked = habits.filter((h) => !h.archived && h.goalId === goal.id);
  if (!linked.length) return null;
  return (
    <ul className="linked-habits" aria-label={`Hábitos de ${goal.title}`}>
      {linked.map((h) => (
        <li key={h.id}>
          <span aria-hidden="true">{h.emoji}</span> {h.title} <span className="muted">· {habitRecent(h.id, logs, today)}/7 días</span>
        </li>
      ))}
    </ul>
  );
}
