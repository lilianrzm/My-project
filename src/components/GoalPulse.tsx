import { useMemo, type CSSProperties } from 'react';
import { ArrowRight, Plus, Target } from 'lucide-react';
import { useData } from '../state/data';
import { routeHref, useFeedback, useUI } from '../state/ui';
import * as repo from '../db/repo';
import type { Goal, ISODate } from '../domain/types';
import { PACE_RANK, goalDelta, goalPace, planningYear, type GoalPace } from '../domain/goals';
import { celebrate } from '../celebrate';
import { errorMessage } from '../hooks/useTaskActions';
import { PaceChip } from './GoalBits';

const fmt = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 1 });

function useActiveGoals() {
  const { goals, tasks } = useData();
  const { today } = useUI();
  return useMemo(
    () =>
      goals
        .filter((g) => g.status === 'active')
        .map((g) => ({ g, pace: goalPace(g, tasks, today) }))
        .sort((a, b) => PACE_RANK[a.pace.status] - PACE_RANK[b.pace.status] || a.g.order - b.g.order),
    [goals, tasks, today],
  );
}

/** Mi día: las metas que más te necesitan hoy, con una acción a la mano. */
export function GoalNudges() {
  const items = useActiveGoals();
  const { today } = useUI();
  const month = today.slice(5, 7);
  const year = planningYear(today);

  if (!items.length) {
    if (month !== '12' && month !== '01') return null;
    return (
      <section className="card goal-pulse goal-pulse-empty" aria-labelledby="gp-title">
        <h2 id="gp-title" className="card-title day-title">
          <Target size={18} aria-hidden="true" /> Para tus metas
        </h2>
        <p className="small muted">¿Ya escribiste lo que quieres lograr en {year}?</p>
        <a className="btn btn-primary btn-sm" href={routeHref({ name: 'year', id: String(year) })}>
          Planear mi {year} <ArrowRight size={14} aria-hidden="true" />
        </a>
      </section>
    );
  }

  const shown = items.filter((i) => i.pace.status !== 'notStarted').slice(0, 3);
  const waiting = items.length - items.filter((i) => i.pace.status !== 'notStarted').length;
  return (
    <section className="card goal-pulse" aria-labelledby="gp-title">
      <div className="day-head">
        <h2 id="gp-title" className="card-title day-title">
          <Target size={18} aria-hidden="true" /> Para tus metas
        </h2>
        <a className="btn btn-link btn-sm" href={routeHref({ name: 'year' })}>
          Mi año <ArrowRight size={14} aria-hidden="true" />
        </a>
      </div>
      {shown.length > 0 ? (
        <ul className="gp-list">
          {shown.map(({ g, pace }) => (
            <li key={g.id}>
              <GoalRow goal={g} pace={pace} />
            </li>
          ))}
        </ul>
      ) : null}
      {waiting > 0 && (
        <p className="small muted gp-waiting">
          {waiting === items.length ? 'Tus metas empiezan pronto. ' : ''}
          {waiting} meta{waiting === 1 ? '' : 's'} esperando su fecha de inicio.
        </p>
      )}
    </section>
  );
}

function GoalRow({ goal: g, pace }: { goal: Goal; pace: GoalPace }) {
  const { tasks } = useData();
  const { selectTask, openQuickAdd } = useUI();
  const { toast } = useFeedback();
  const next = useMemo(
    () =>
      g.kind === 'tasks'
        ? tasks
            .filter((t) => t.goalId === g.id && t.status === 'open')
            .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.order - b.order)[0]
        : undefined,
    [tasks, g.id, g.kind],
  );
  const plusOne = async () => {
    try {
      const { achieved } = await repo.updateGoal(g.id, { current: g.current + 1 });
      if (achieved) {
        celebrate({ amount: 'big' });
        toast({ message: `¡Meta lograda! ${g.title}`, tone: 'success', duration: 6000 });
      } else toast({ message: `${fmt(g.current + 1)} de ${fmt(g.target)}${g.unit ? ` ${g.unit}` : ''}`, tone: 'success' });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    }
  };
  return (
    <div className="gp-row" style={{ '--g': g.color } as CSSProperties}>
      <span className="gp-emoji" aria-hidden="true">
        {g.emoji}
      </span>
      <div className="gp-main">
        <a className="gp-title" href={routeHref({ name: 'goals' })}>
          {g.title}
        </a>
        <div className="gp-meta">
          <PaceChip pace={pace} />
          <span className="small muted">{pace.needLabel ?? pace.message}</span>
        </div>
        {g.kind === 'tasks' && !next && (
          <button type="button" className="gp-next small" onClick={() => openQuickAdd({ goalId: g.id, categoryId: g.categoryId })}>
            + Añadir el primer paso
          </button>
        )}
        {next && (
          <button type="button" className="gp-next small" onClick={() => selectTask(next.id)}>
            Siguiente paso: {next.title}
          </button>
        )}
      </div>
      {g.kind === 'count' && (
        <button type="button" className="btn btn-quiet btn-sm gp-plus" aria-label={`Sumar 1 a ${g.title}`} onClick={() => void plusOne()}>
          <Plus size={15} aria-hidden="true" /> 1
        </button>
      )}
    </div>
  );
}

/** Mi semana: cuánto avanzó cada meta y cómo va su ritmo. */
export function GoalWeek({ from, to }: { from: ISODate; to: ISODate }) {
  const items = useActiveGoals();
  const { tasks, goals } = useData();
  const achievedWeek = goals.filter((g) => g.status === 'achieved' && g.achievedAt && g.achievedAt.slice(0, 10) >= from && g.achievedAt.slice(0, 10) <= to);
  if (!items.some((i) => i.pace.status !== 'notStarted') && !achievedWeek.length) return null;
  return (
    <section className="section goal-week" aria-labelledby="gw-title">
      <div className="section-head">
        <h2 id="gw-title" className="section-title">
          Tus metas esta semana
        </h2>
        <a className="btn btn-link btn-sm" href={routeHref({ name: 'year' })}>
          Mi año <ArrowRight size={14} aria-hidden="true" />
        </a>
      </div>
      <ul className="gp-list">
        {achievedWeek.map((g) => (
          <li key={g.id} className="gw-row" style={{ '--g': g.color } as CSSProperties}>
            <span className="gp-emoji" aria-hidden="true">
              {g.emoji}
            </span>
            <div className="gp-main">
              <span className="gp-title">{g.title}</span>
              <span className="small gw-delta">¡La lograste esta semana!</span>
            </div>
          </li>
        ))}
        {items.filter((i) => i.pace.status !== 'notStarted').map(({ g, pace }) => {
          const d = goalDelta(g, tasks, from, to);
          const unit = g.kind === 'count' ? (g.unit ? ` ${g.unit}` : '') : d === 1 ? ' paso' : ' pasos';
          return (
            <li key={g.id} className="gw-row" style={{ '--g': g.color } as CSSProperties}>
              <span className="gp-emoji" aria-hidden="true">
                {g.emoji}
              </span>
              <div className="gp-main">
                <span className="gp-title">{g.title}</span>
                <div className="gp-meta">
                  <PaceChip pace={pace} />
                  <span className="small muted">
                    {g.kind === 'check' ? pace.message : d > 0 ? `+${fmt(d)}${unit} esta semana` : 'Sin avance esta semana'}
                    {pace.needLabel && pace.status === 'behind' ? ` · para llegar: ${pace.needLabel}` : ''}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
