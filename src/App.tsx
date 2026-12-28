import { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { useData } from './state/data';
import { useUI } from './state/ui';
import { useShortcuts } from './hooks/useShortcuts';
import { BottomNav, SectionTabs, Sidebar } from './components/Navigation';
import { TaskDetailPanel } from './components/TaskDetail';
import { QuickAdd } from './components/QuickAdd';
import { ConfirmDialog, Toasts } from './components/ui';
import { PwaStatus } from './pwa/PwaStatus';
import { Dashboard } from './pages/Dashboard';
import { InboxPage, TodayPage, UpcomingPage } from './pages/Lists';
import { ProjectView, ProjectsPage } from './pages/Projects';
import { CalendarPage } from './pages/Calendar';
import { CompletedPage, SearchPage } from './pages/Completed';
import { ReviewPage } from './pages/Review';
import { SettingsPage } from './pages/Settings';
import { HabitsPage } from './pages/Habits';
import { GoalsPage } from './pages/Goals';
import { AchievementsPage } from './pages/Achievements';
import { FinancesPage } from './pages/Finances';
import { VisionPage } from './pages/Vision';
import { YearPage } from './pages/Year';
import { planningYear } from './domain/goals';
import { setCelebrations } from './celebrate';
import { applyAppearance, isPreviewing } from './theme';

function Page() {
  const { route, today } = useUI();
  switch (route.name) {
    case 'inbox':
      return <InboxPage />;
    case 'today':
      return <TodayPage />;
    case 'upcoming':
      return <UpcomingPage />;
    case 'projects':
      return <ProjectsPage />;
    case 'project':
      return <ProjectView key={route.id} id={route.id!} />;
    case 'calendar':
      return <CalendarPage />;
    case 'completed':
      return <CompletedPage />;
    case 'habits':
      return <HabitsPage />;
    case 'goals':
      return <GoalsPage />;
    case 'achievements':
      return <AchievementsPage />;
    case 'finances':
      return <FinancesPage />;
    case 'year': {
      const y = route.id ? Number(route.id) : planningYear(today);
      return <YearPage key={y} year={y} />;
    }
    case 'vision':
      return <VisionPage key={route.id ?? 'all'} boardId={route.id ?? null} />;
    case 'review':
      return <ReviewPage />;
    case 'search':
      return <SearchPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <Dashboard />;
  }
}

const TITLES: Record<string, string> = {
  dashboard: 'Mi día',
  inbox: 'Ideas sueltas',
  today: 'Hoy',
  upcoming: 'Lo que viene',
  projects: 'Proyectos',
  project: 'Proyecto',
  calendar: 'Calendario',
  completed: 'Lo que he terminado',
  habits: 'Hábitos',
  goals: 'Metas',
  achievements: 'Mis logros',
  finances: 'Mi dinero',
  vision: 'Mi visión',
  year: 'Mi año',
  review: 'Mi semana',
  search: 'Buscar',
  settings: 'Ajustes',
};

export function App() {
  const { ready, settings } = useData();
  const { route, openQuickAdd, selectedTaskId, today, detailExpanded } = useUI();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  useShortcuts();

  // Aplica la apariencia guardada (y la refleja para el arranque sin destellos)
  useEffect(() => {
    if (!isPreviewing()) applyAppearance(settings.appearance, true);
  }, [settings.appearance]);

  useEffect(() => setCelebrations(settings.celebrations), [settings.celebrations]);

  // Al cambiar de sección: volver arriba, actualizar el título y mover el foco al encabezado (lectores de pantalla)
  useEffect(() => {
    document.title = `${TITLES[route.name] ?? ''} · The Daily Edit`;
    mainRef.current?.scrollTo({ top: 0 });
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    requestAnimationFrame(() => mainRef.current?.querySelector<HTMLElement>('[data-page-title]')?.focus({ preventScroll: true }));
  }, [route.name, route.id]);

  const quickDefaults = () => {
    if (route.name === 'project' && route.id) return { projectId: route.id };
    if (route.name === 'today') return { todayDate: today };
    return {};
  };

  return (
    <div className={`app${selectedTaskId ? ' has-detail' : ''}${selectedTaskId && detailExpanded ? ' has-detail-expanded' : ''}`} data-density={settings.density}>
      <a className="skip-link" href="#main">
        Saltar al contenido
      </a>
      <Sidebar />
      <main id="main" className="main" ref={mainRef} tabIndex={-1}>
        <PwaStatus />
        {ready && <SectionTabs />}
        {ready ? <Page /> : <div className="loading" aria-busy="true" aria-label="Cargando" />}
      </main>
      <TaskDetailPanel />
      <BottomNav />
      <button type="button" className="fab" aria-label="Nueva tarea (N)" title="Nueva tarea (N)" onClick={() => openQuickAdd(quickDefaults())}>
        <Plus size={26} aria-hidden="true" />
      </button>
      <QuickAdd />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}
