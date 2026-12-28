import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { formatDayMonthYear } from '../domain/dates';
import { ChevronLeft, ChevronRight, Plus, Sparkles, Target } from 'lucide-react';
import { useData } from '../state/data';
import { useFeedback, useUI } from '../state/ui';
import * as repo from '../db/repo';
import type { Goal } from '../domain/types';
import { PACE_LABEL, PACE_RANK, goalPace, goalsForYear, monthActivity, yearProgress, type PaceStatus } from '../domain/goals';
import { errorMessage } from '../hooks/useTaskActions';
import { GoalCard, GoalForm } from './Goals';

const MONTHS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Mi año: tu palabra, tus metas del año y si vas a tiempo con cada una. */
export function YearPage({ year }: { year: number }) {
  const { goals, tasks, habits, habitLogs, settings } = useData();
  const { today, navigate } = useUI();
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const thisYear = Number(today.slice(0, 4));
  const yp = yearProgress(year, today);

  const mine = useMemo(() => goalsForYear(goals, year), [goals, year]);
  const withPace = useMemo(
    () =>
      mine
        .map((g) => ({ g, pace: goalPace(g, tasks, today) }))
        .sort((a, b) => PACE_RANK[a.pace.status] - PACE_RANK[b.pace.status] || a.g.order - b.g.order),
    [mine, tasks, today],
  );
  const counts = useMemo(() => {
    const m = new Map<PaceStatus, number>();
    for (const { pace } of withPace) m.set(pace.status, (m.get(pace.status) ?? 0) + 1);
    return m;
  }, [withPace]);
  // Tus otras metas en camino: sin fecha o de un año anterior. Se pueden pasar a este año con un toque.
  const others = useMemo(
    () => (year >= thisYear ? goals.filter((g) => g.status === 'active' && !mine.includes(g) && ((!g.dueDate && !g.startDate) || (g.dueDate ?? g.startDate)!.slice(0, 4) < String(year))) : []),
    [goals, mine, year, thisYear],
  );
  const months = useMemo(() => monthActivity(year, mine, tasks, habits, habitLogs), [year, mine, tasks, habits, habitLogs]);
  const maxMonth = Math.max(1, ...months);
  const plan = settings.years[String(year)] ?? { word: '', intention: '' };

  const summary = (['done', 'ahead', 'ontrack', 'behind', 'overdue'] as PaceStatus[])
    .filter((s) => counts.get(s))
    .map((s) => `${counts.get(s)} ${s === 'done' ? (counts.get(s) === 1 ? 'lograda' : 'logradas') : PACE_LABEL[s].toLowerCase()}`)
    .join(' · ');

  return (
    <div className="page page-year">
      <header className="year-hero">
        <div className="year-switch">
          <button type="button" className="icon-btn" aria-label={`Ver ${year - 1}`} onClick={() => navigate({ name: 'year', id: String(year - 1) })}>
            <ChevronLeft size={20} />
          </button>
          <p className="eyebrow">Mi año</p>
          <button type="button" className="icon-btn" aria-label={`Ver ${year + 1}`} onClick={() => navigate({ name: 'year', id: String(year + 1) })}>
            <ChevronRight size={20} />
          </button>
        </div>
        <h1 className="display year-title" tabIndex={-1} data-page-title>
          {year}
        </h1>
        {yp.daysToStart > 0 ? (
          <p className="year-sub">
            Faltan {yp.daysToStart} día{yp.daysToStart === 1 ? '' : 's'} para empezar. Es el momento perfecto para planearlo.
          </p>
        ) : yp.daysLeft === 0 ? (
          <p className="year-sub">Este año ya terminó. Mira todo lo que avanzaste.</p>
        ) : (
          <>
            <p className="year-sub">
              Va el {yp.pct} % del año · quedan {yp.daysLeft} días
            </p>
            <div className="year-bar" role="img" aria-label={`Va el ${yp.pct} % del año`}>
              <span style={{ width: `${yp.pct}%` }} />
            </div>
          </>
        )}
      </header>

      <YearWord year={year} word={plan.word} intention={plan.intention} />

      <section className="year-goals" aria-labelledby="year-goals-title">
        <div className="section-head-row">
          <div>
            <h2 id="year-goals-title" className="section-title">
              Mis metas de {year}
            </h2>
            {summary && <p className="small muted year-summary">{summary}</p>}
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus size={17} aria-hidden="true" /> Meta para {year}
          </button>
        </div>

        {others.length > 0 && <OtherGoals goals={others} year={year} thisYear={thisYear} />}

        {mine.length === 0 ? (
          <div className="card year-start">
            <h3 className="card-title">
              <Target size={18} aria-hidden="true" /> Planea tu {year} en tres pasos
            </h3>
            <ol className="year-steps">
              <li>
                <strong>Elige tu palabra.</strong> Una sola, que te recuerde cómo quieres vivir este año.
              </li>
              <li>
                <strong>Escribe de 3 a 5 metas.</strong> Pocas y claras se cumplen; muchas se olvidan.
              </li>
              <li>
                <strong>Dale a cada una un porqué, un número o pasos, una fecha y un hábito.</strong> La app te dirá si vas a tiempo y cuánto necesitas por semana.
              </li>
            </ol>
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              <Plus size={17} aria-hidden="true" /> Escribir mi primera meta de {year}
            </button>
          </div>
        ) : (
          <ul className="goal-grid">
            {withPace.map(({ g }) => (
              <li key={g.id}>
                <GoalCard goal={g} onEdit={() => setEditing(g)} />
              </li>
            ))}
          </ul>
        )}

      </section>

      {mine.length > 0 && (year <= thisYear || months.some(Boolean)) && (
        <section className="card" aria-labelledby="year-months">
          <h2 id="year-months" className="card-title">
            <Sparkles size={18} aria-hidden="true" /> Tu constancia mes a mes
          </h2>
          <p className="small muted">Pasos terminados, avances registrados y hábitos ligados a tus metas.</p>
          <ol className="year-months">
            {months.map((n, i) => {
              const current = year === thisYear && Number(today.slice(5, 7)) - 1 === i;
              return (
                <li key={i} className={current ? 'is-current' : undefined}>
                  <span className="ym-bar" aria-hidden="true">
                    <span style={{ height: `${(n / maxMonth) * 100}%` }} />
                  </span>
                  <span className="ym-n">{n || ''}</span>
                  <span className="ym-m" aria-hidden="true">
                    {MONTHS[i]}
                  </span>
                  <span className="sr-only">
                    {MONTH_NAMES[i]}: {n} acciones
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <details className="card year-tips">
        <summary className="card-title">Cómo hacer que tus metas se cumplan</summary>
        <ul>
          <li>
            <strong>Pocas metas.</strong> De 3 a 5 por año. Lo demás puede esperar.
          </li>
          <li>
            <strong>Un porqué claro.</strong> En los días difíciles, tu porqué es lo que te mueve.
          </li>
          <li>
            <strong>Mídelas.</strong> Con un número (12 libros, $20,000) o con pasos. Lo que se mide, avanza.
          </li>
          <li>
            <strong>Un sistema diario.</strong> Liga un hábito a cada meta: las metas grandes se cumplen con hábitos pequeños.
          </li>
          <li>
            <strong>Revísalas cada semana.</strong> En “Mi semana” ves cuánto avanzaste y qué necesita un empujón.
          </li>
          <li>
            <strong>Sin culpa.</strong> Si te atrasas, ajusta la fecha o el número. Lo importante es seguir.
          </li>
        </ul>
      </details>

      <GoalForm
        goal={editing}
        onClose={() => setEditing(null)}
        defaults={{ dueDate: `${year}-12-31`, startDate: year > thisYear ? `${year}-01-01` : null }}
      />
    </div>
  );
}

/** Metas que ya tenías (sin fecha o de otro año): aparecen aquí para pasarlas a este año. */
function OtherGoals({ goals, year, thisYear }: { goals: Goal[]; year: number; thisYear: number }) {
  const { toast } = useFeedback();
  const move = async (list: Goal[]) => {
    const before = list.map((g) => ({ id: g.id, dueDate: g.dueDate, startDate: g.startDate }));
    try {
      for (const g of list) await repo.updateGoal(g.id, { dueDate: `${year}-12-31`, startDate: year > thisYear ? `${year}-01-01` : g.startDate });
      toast({
        message: list.length === 1 ? `“${list[0].title}” ahora es de tu ${year}` : `${list.length} metas ahora son de tu ${year}`,
        tone: 'success',
        action: { label: 'Deshacer', run: () => Promise.all(before.map((b) => repo.updateGoal(b.id, { dueDate: b.dueDate, startDate: b.startDate }))).then(() => undefined) },
      });
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
    }
  };
  return (
    <div className="card year-others">
      <div className="day-head">
        <h3 className="card-title">Tus metas que ya tenías</h3>
        {goals.length > 1 && (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => void move(goals)}>
            Pasar todas a {year}
          </button>
        )}
      </div>
      <p className="small muted">Pásalas a {year} para verlas aquí y saber si vas a tiempo. Quedan con fecha del 31 de diciembre; puedes cambiarla después.</p>
      <ul className="gp-list">
        {goals.map((g) => (
          <li key={g.id} className="gw-row" style={{ '--g': g.color } as CSSProperties}>
            <span className="gp-emoji" aria-hidden="true">
              {g.emoji}
            </span>
            <div className="gp-main">
              <span className="gp-title">{g.title}</span>
              <span className="small muted">{g.dueDate ? `Con fecha del ${formatDayMonthYear(g.dueDate)}` : 'Sin fecha'}</span>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void move([g])} aria-label={`Pasar ${g.title} a ${year}`}>
              Pasar a {year}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function YearWord({ year, word, intention }: { year: number; word: string; intention: string }) {
  const { toast } = useFeedback();
  const [w, setW] = useState(word);
  const [i, setI] = useState(intention);
  useEffect(() => setW(word), [word]);
  useEffect(() => setI(intention), [intention]);
  const save = () => {
    if (w.trim() === word && i.trim() === intention) return;
    repo.saveYearPlan(year, { word: w.trim(), intention: i.trim() }).catch((e) => toast({ message: errorMessage(e), tone: 'error' }));
  };
  return (
    <section className="card year-word" aria-label={`Tu palabra de ${year}`}>
      <label className="year-word-field">
        <span className="field-label">Mi palabra del año</span>
        <input
          className="year-word-input"
          value={w}
          maxLength={40}
          placeholder="Ej. Calma"
          onChange={(e) => setW(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      <label className="year-word-field">
        <span className="field-label">Cómo quiero sentirme este año</span>
        <textarea rows={2} value={i} maxLength={300} placeholder="Ej. Con energía, cerca de los míos y en paz con el dinero" onChange={(e) => setI(e.target.value)} onBlur={save} />
      </label>
    </section>
  );
}
