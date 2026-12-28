import type { Route, RouteName } from '../state/ui';

/** Las cuatro secciones del menú. Cada una agrupa varias pantallas, que se muestran como pestañas. */
export type SectionId = 'day' | 'tasks' | 'me' | 'money';

export interface SectionTab {
  name: RouteName;
  label: string;
}

export interface Section {
  id: SectionId;
  label: string;
  home: RouteName;
  /** Pestañas visibles arriba de la pantalla (vacío si la sección es una sola pantalla). */
  tabs: SectionTab[];
  /** Otras pantallas que pertenecen a la sección sin tener pestaña propia. */
  also: RouteName[];
}

export const SECTIONS: Section[] = [
  { id: 'day', label: 'Mi día', home: 'dashboard', tabs: [], also: ['today'] },
  {
    id: 'tasks',
    label: 'Pendientes',
    home: 'inbox',
    tabs: [
      { name: 'inbox', label: 'Ideas sueltas' },
      { name: 'upcoming', label: 'Lo que viene' },
      { name: 'projects', label: 'Proyectos' },
      { name: 'calendar', label: 'Calendario' },
    ],
    also: ['project'],
  },
  {
    id: 'me',
    label: 'Yo',
    home: 'year',
    tabs: [
      { name: 'year', label: 'Mi año' },
      { name: 'habits', label: 'Hábitos' },
      { name: 'goals', label: 'Metas' },
      { name: 'vision', label: 'Mi visión' },
      { name: 'achievements', label: 'Logros' },
      { name: 'review', label: 'Mi semana' },
    ],
    also: ['completed'],
  },
  { id: 'money', label: 'Mi dinero', home: 'finances', tabs: [], also: [] },
];

export function sectionOf(route: Route): Section | null {
  return SECTIONS.find((s) => s.home === route.name || s.tabs.some((t) => t.name === route.name) || s.also.includes(route.name)) ?? null;
}

/** La pestaña que corresponde a la pantalla actual (un proyecto cae en “Proyectos”). */
export function activeTab(route: Route): RouteName {
  if (route.name === 'project') return 'projects';
  if (route.name === 'completed') return 'achievements';
  return route.name;
}
