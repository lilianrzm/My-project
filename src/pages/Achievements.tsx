import { useMemo, useState, type CSSProperties } from 'react';
import { CheckCircle2, Flame, Heart, Sparkles, Trophy } from 'lucide-react';
import { useData } from '../state/data';
import { routeHref, useUI } from '../state/ui';
import { addDays, formatLong, formatRelative, startOfMonth, startOfWeek } from '../domain/dates';
import { localDateOf } from '../domain/selectors';
import { activeDays, dayStreak, personalStats, type PersonalStats } from '../domain/personal';
import { MOODS } from '../domain/types';
import { PageHeader, Section } from '../components/ui';
import { JournalCard } from '../components/Journal';

type Range = 'week' | 'month' | 'year';
const RANGE_LABEL: Record<Range, string> = { week: 'Esta semana', month: 'Este mes', year: 'Este año' };

interface Moment {
  key: string;
  date: string;
  at: string;
  emoji: string;
  text: string;
  kind: 'task' | 'goal' | 'proud';
  color?: string;
}

/** Mis logros: lo que has conseguido, cómo te has sentido y por qué das gracias. */
export function AchievementsPage() {
  const { tasks, habits, habitLogs, goals, journal, categoryById, settings } = useData();
  const { today, selectTask } = useUI();
  const [range, setRange] = useState<Range>('week');

  const from = range === 'week' ? startOfWeek(today, settings.weekStart) : range === 'month' ? startOfMonth(today) : `${today.slice(0, 4)}-01-01`;
  const inRange = (d: string | null) => !!d && d >= from && d <= today;

  const data = useMemo(() => {
    const doneTasks = tasks.filter((t) => t.status === 'completed' && t.completedAt && inRange(localDateOf(t.completedAt)));
    const habitDone = habitLogs.filter((l) => inRange(l.date)).length;
    const goalsAchieved = goals.filter((g) => g.status === 'achieved' && g.achievedAt && inRange(localDateOf(g.achievedAt)));
    const streak = dayStreak(activeDays(tasks, habitLogs), today);

    // Por área
    const byArea = new Map<string, number>();
    for (const t of doneTasks) byArea.set(t.categoryId ?? '__none', (byArea.get(t.categoryId ?? '__none') ?? 0) + 1);
    const areas = [...byArea.entries()]
      .map(([id, n]) => {
        const c = id === '__none' ? undefined : categoryById.get(id);
        return { id, n, label: c ? c.name : 'Sin área', color: c?.color ?? 'var(--surface-3)' };
      })
      .sort((a, b) => b.n - a.n);

    // Momentos
    const moments: Moment[] = [
      ...goalsAchieved.map((g) => ({ key: `g${g.id}`, date: localDateOf(g.achievedAt!), at: g.achievedAt!, emoji: '', text: `Meta lograda: ${g.title}`, kind: 'goal' as const, color: g.color })),
      ...journal.filter((j) => j.proud && inRange(j.date)).map((j) => ({ key: `p${j.date}`, date: j.date, at: `${j.date}T23:59`, emoji: '', text: j.proud, kind: 'proud' as const })),
      ...doneTasks.map((t) => {
        const c = t.categoryId ? categoryById.get(t.categoryId) : undefined;
        return { key: `t${t.id}`, date: localDateOf(t.completedAt!), at: t.completedAt!, emoji: '', text: t.title, kind: 'task' as const, color: c?.color };
      }),
    ].sort((a, b) => b.at.localeCompare(a.at));

    const moodDays = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29)).map((d) => ({ d, mood: journal.find((j) => j.date === d)?.mood ?? null }));
    const gratitude = journal.filter((j) => j.gratitude).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

    const stats = personalStats({ tasks, habits, habitLogs, journal }, from, today, today);
    return { doneTasks, habitDone, goalsAchieved, streak, areas, moments, moodDays, gratitude, stats };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, habits, habitLogs, goals, journal, categoryById, today, from]);

  const max = Math.max(1, ...data.areas.map((a) => a.n));
  const grouped = useMemo(() => {
    const m = new Map<string, Moment[]>();
    for (const x of data.moments.slice(0, 80)) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    return [...m.entries()];
  }, [data.moments]);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Celebra tu camino"
        title="Mis logros"
        subtitle="Todo lo que has hecho por ti, en un solo lugar."
        actions={
          <div className="segmented" role="radiogroup" aria-label="Periodo">
            {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={range === r} className={`seg${range === r ? ' is-on' : ''}`} onClick={() => setRange(r)}>
                {RANGE_LABEL[r]}
              </button>
            ))}
          </div>
        }
      />

      <div className="win-stats">
        <div className="win win-tasks">
          <CheckCircle2 size={20} aria-hidden="true" />
          <span className="win-num">{data.doneTasks.length}</span>
          <span className="win-label">{data.doneTasks.length === 1 ? 'cosa terminada' : 'cosas terminadas'}</span>
        </div>
        <div className="win win-habits">
          <Sparkles size={20} aria-hidden="true" />
          <span className="win-num">{data.habitDone}</span>
          <span className="win-label">hábitos cumplidos</span>
        </div>
        <div className="win win-goals">
          <Trophy size={20} aria-hidden="true" />
          <span className="win-num">{data.goalsAchieved.length}</span>
          <span className="win-label">metas logradas</span>
        </div>
        <div className="win win-streak">
          <Flame size={20} aria-hidden="true" />
          <span className="win-num">{data.streak}</span>
          <span className="win-label">{data.streak === 1 ? 'día de racha' : 'días de racha'}</span>
        </div>
      </div>

      <div className="ach-grid">
        <section className="card" aria-labelledby="ach-areas">
          <h2 id="ach-areas" className="card-title">
            Por área de tu vida
          </h2>
          {data.areas.length === 0 ? (
            <p className="muted small">Cuando completes tareas aparecerán aquí, con el color de cada área.</p>
          ) : (
            <ul className="area-bars">
              {data.areas.map((a) => (
                <li key={a.id}>
                  <span className="area-bar-label">{a.label}</span>
                  <span className="area-bar-track" aria-hidden="true">
                    <span className="area-bar-fill" style={{ width: `${(a.n / max) * 100}%`, background: a.color }} />
                  </span>
                  <span className="area-bar-n">{a.n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="ach-mood">
          <h2 id="ach-mood" className="card-title">
            <Heart size={18} aria-hidden="true" /> Tu ánimo · 30 días
          </h2>
          <div className="mood-strip" role="list" aria-label="Ánimo de los últimos 30 días">
            {data.moodDays.map(({ d, mood }) => {
              const m = MOODS.find((x) => x.value === mood);
              return (
                <span key={d} role="listitem" className={`mood-day${m ? '' : ' is-empty'}${d === today ? ' is-today' : ''}`} title={`${formatLong(d)}: ${m?.label ?? 'sin registro'}`}>
                  {m ? m.emoji : '·'}
                  <span className="sr-only">
                    {formatLong(d)}: {m?.label ?? 'sin registro'}
                  </span>
                </span>
              );
            })}
          </div>
          {data.gratitude.length > 0 && (
            <>
              <h3 className="group-title">Gracias por…</h3>
              <ul className="gratitude-list">
                {data.gratitude.map((j) => (
                  <li key={j.date}>
                    <span className="small muted">{formatRelative(j.date, today)}</span> {j.gratitude}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="ach-numbers">
        <div className="card-head">
          <h2 id="ach-numbers" className="card-title">
            Tus números · {RANGE_LABEL[range].toLowerCase()}
          </h2>
          <a className="btn btn-link btn-sm" href={routeHref({ name: 'completed' })}>
            Todo lo que he terminado
          </a>
        </div>
        <StatsList stats={data.stats} />
      </section>

      <JournalCard date={today} />

      <Section title={`Momentos · ${RANGE_LABEL[range].toLowerCase()}`} count={data.moments.length}>
        {grouped.length === 0 ? (
          <p className="muted small pad">Aquí aparecerán tus tareas completadas, metas logradas y tus logros del día. ¡El primero está a un toque!</p>
        ) : (
          <ol className="moments">
            {grouped.map(([d, list]) => (
              <li key={d}>
                <p className="moment-day">{formatRelative(d, today)}</p>
                <ul>
                  {list.map((m) => (
                    <li key={m.key} className={`moment moment-${m.kind}`} style={{ '--m': m.color } as CSSProperties}>
                      <span className="moment-dot" aria-hidden="true" />
                      {m.kind === 'task' ? (
                        <button type="button" className="moment-text link-like" onClick={() => selectTask(m.key.slice(1))}>
                          {m.text}
                        </button>
                      ) : (
                        <span className="moment-text">{m.text}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

const PLURAL_DAY: Record<string, string> = { sábado: 'sábados', domingo: 'domingos' };

/** Lista breve de estadísticas personales; solo muestra lo que tiene datos. */
export function StatsList({ stats }: { stats: PersonalStats }) {
  const items: [string, string][] = [];
  if (stats.onTimePct !== null) items.push(['A tiempo', `${stats.onTimePct}% de lo que tenía fecha lo terminaste en o antes del día`]);
  if (stats.avgDays !== null) items.push(['De anotarlo a terminarlo', stats.avgDays < 0.5 ? 'casi siempre el mismo día' : `${stats.avgDays.toLocaleString('es-MX')} ${stats.avgDays === 1 ? 'día' : 'días'} en promedio`]);
  if (stats.bestWeekday) items.push(['Tu día con más avance', `los ${PLURAL_DAY[stats.bestWeekday] ?? stats.bestWeekday}`]);
  if (stats.habitPct !== null) items.push(['Hábitos', `${stats.habitsDone} ${stats.habitsDone === 1 ? 'vez' : 'veces'} · ${stats.habitPct}% de los días que tocaban`]);
  if (stats.topHabit) items.push(['Tu hábito más constante', `${stats.topHabit.habit.emoji ? `${stats.topHabit.habit.emoji} ` : ''}${stats.topHabit.habit.title} · ${stats.topHabit.pct}%`]);
  if (stats.moodAvg !== null) {
    const m = MOODS.find((x) => x.value === Math.round(stats.moodAvg!));
    items.push(['Tu ánimo', `${m ? `${m.emoji} ` : ''}${stats.moodAvg.toLocaleString('es-MX')} de 5 · ${stats.moodDays} ${stats.moodDays === 1 ? 'día registrado' : 'días registrados'}`]);
  }
  if (!items.length) return <p className="muted small pad">Tus números aparecerán conforme termines cosas, marques hábitos y registres cómo te sientes.</p>;
  return (
    <dl className="my-numbers">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
