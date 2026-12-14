import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Heart, ListTodo, MoreHorizontal, Plus, Search, Settings as SettingsIcon, Sun, Wallet } from 'lucide-react';
import { useData } from '../state/data';
import { routeHref, useUI, type Route, type RouteName } from '../state/ui';
import { isForToday, isInbox, isOverdue } from '../domain/selectors';
import { isScheduled } from '../domain/personal';
import { Logo } from './Logo';
import { Modal } from './ui';
import { SECTIONS, activeTab, sectionOf, type SectionId } from './sections';

interface NavItem {
  name: RouteName;
  section: SectionId;
  label: string;
  icon: ReactNode;
  count?: number;
  alert?: boolean;
}

const ICONS: Record<SectionId, ReactNode> = {
  day: <Sun size={19} />,
  tasks: <ListTodo size={19} />,
  me: <Heart size={19} />,
  money: <Wallet size={19} />,
};

function useCounts() {
  const { tasks, habits, habitLogs } = useData();
  const { today } = useUI();
  const habitsLeft = useMemo(() => {
    const done = new Set(habitLogs.filter((l) => l.date === today).map((l) => l.habitId));
    return habits.filter((h) => !h.archived && isScheduled(h, today) && !done.has(h.id)).length;
  }, [habits, habitLogs, today]);
  const counts = useMemo(() => {
    let inbox = 0;
    let todayCount = 0;
    let overdue = 0;
    for (const t of tasks) {
      if (t.status !== 'open') continue;
      if (isInbox(t)) inbox++;
      if (isForToday(t, today)) todayCount++;
      if (isOverdue(t, today)) overdue++;
    }
    return { inbox, todayCount, overdue };
  }, [tasks, today]);
  return { ...counts, habitsLeft };
}

function useNavItems(): NavItem[] {
  const c = useCounts();
  const count: Record<SectionId, number> = { day: c.todayCount, tasks: c.inbox, me: c.habitsLeft, money: 0 };
  return SECTIONS.map((s) => ({
    name: s.home,
    section: s.id,
    label: s.label,
    icon: ICONS[s.id],
    count: count[s.id],
    alert: s.id === 'day' && c.overdue > 0,
  }));
}

function isActive(route: Route, item: NavItem) {
  return sectionOf(route)?.id === item.section;
}

export function Sidebar() {
  const items = useNavItems();
  const { route, openQuickAdd } = useUI();

  return (
    <nav className="sidebar" aria-label="Navegación principal">
      <a className="brand" href={routeHref({ name: 'dashboard' })} aria-label="The Daily Edit, ir al inicio">
        <Logo size={30} />
        <span className="brand-name">The Daily Edit</span>
      </a>

      <a className={`search-link${route.name === 'search' ? ' is-active' : ''}`} href={routeHref({ name: 'search' })}>
        <Search size={16} aria-hidden="true" />
        <span>Buscar</span>
        <kbd aria-hidden="true">/</kbd>
      </a>

      <ul className="nav-list nav-sections">
        {items.map((it) => (
          <li key={it.section}>
            <NavLink item={it} active={isActive(route, it)} />
          </li>
        ))}
      </ul>

      <div className="sidebar-foot">
        <a
          href={routeHref({ name: 'settings' })}
          className={`nav-link nav-link-sub${route.name === 'settings' ? ' is-active' : ''}`}
          aria-current={route.name === 'settings' ? 'page' : undefined}
        >
          <SettingsIcon size={17} aria-hidden="true" />
          <span className="nav-label">Ajustes</span>
        </a>
        <button type="button" className="btn btn-primary btn-block sidebar-add" onClick={() => openQuickAdd()}>
          <Plus size={18} aria-hidden="true" /> Anotar algo
        </button>
      </div>
    </nav>
  );
}

/** Pestañas de la sección actual (p. ej. Pendientes: Ideas sueltas · Lo que viene · Proyectos · Calendario). */
export function SectionTabs() {
  const { route } = useUI();
  const c = useCounts();
  const section = sectionOf(route);
  const listRef = useRef<HTMLUListElement>(null);
  // En pantallas angostas, que la pestaña activa siempre quede a la vista
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [route.name]);
  if (!section || section.tabs.length === 0) return null;
  const current = activeTab(route);
  const tabCount: Partial<Record<RouteName, number>> = { inbox: c.inbox, habits: c.habitsLeft };
  return (
    <nav className="section-tabs" aria-label={section.label}>
      <ul ref={listRef}>
        {section.tabs.map((t) => {
          const on = current === t.name;
          return (
            <li key={t.name}>
              <a href={routeHref({ name: t.name })} className={`section-tab${on ? ' is-active' : ''}`} aria-current={on ? 'page' : undefined}>
                {t.label}
                {!!tabCount[t.name] && <span className="section-tab-count">{tabCount[t.name]}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <a href={routeHref({ name: item.name })} className={`nav-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
      <span aria-hidden="true">{item.icon}</span>
      <span className="nav-label">{item.label}</span>
      {!!item.count && (
        <span className={`nav-count${item.alert ? ' is-alert' : ''}`}>
          {item.count}
          {item.alert && <span className="sr-only"> (hay vencidas)</span>}
        </span>
      )}
    </a>
  );
}

/** Navegación compacta para pantallas estrechas. */
export function BottomNav() {
  const items = useNavItems();
  const { route } = useUI();
  const [more, setMore] = useState(false);

  return (
    <>
      <nav className="bottom-nav" aria-label="Navegación principal">
        {items.map((it) => {
          const act = isActive(route, it);
          return (
            <a key={it.section} href={routeHref({ name: it.name })} className={`bn-item${act ? ' is-active' : ''}`} aria-current={act ? 'page' : undefined}>
              <span className="bn-icon" aria-hidden="true">
                {it.icon}
                {!!it.count && <span className={`bn-badge${it.alert ? ' is-alert' : ''}`}>{it.count}</span>}
              </span>
              <span>{it.label}</span>
            </a>
          );
        })}
        <button type="button" className={`bn-item${route.name === 'settings' || route.name === 'search' ? ' is-active' : ''}`} onClick={() => setMore(true)} aria-haspopup="dialog">
          <span className="bn-icon" aria-hidden="true">
            <MoreHorizontal size={19} />
          </span>
          <span>Más</span>
        </button>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="Más" size="sm" className="sheet">
        <ul className="nav-list">
          <li>
            <a className="nav-link" href={routeHref({ name: 'search' })} onClick={() => setMore(false)}>
              <Search size={19} aria-hidden="true" />
              <span className="nav-label">Buscar</span>
            </a>
          </li>
          <li>
            <a className="nav-link" href={routeHref({ name: 'settings' })} onClick={() => setMore(false)}>
              <SettingsIcon size={19} aria-hidden="true" />
              <span className="nav-label">Ajustes</span>
            </a>
          </li>
        </ul>
      </Modal>
    </>
  );
}
