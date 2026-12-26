export type PanelId = '/' | '/projects' | '/about' | '/lab';

export interface PanelSpec {
  /** Doubles as the URL path */
  id: PanelId;
  label: string;
  /** Label in the mobile tab bar */
  tab: string;
}

const PANELS: PanelSpec[] = [
  { id: '/', label: 'Home', tab: 'Home' },
  { id: '/projects', label: 'Projects', tab: 'Systems' },
  { id: '/about', label: 'About', tab: 'About' },
  { id: '/lab', label: 'Lab', tab: 'Lab' },
];

/** About and Lab exist only on the private staging and feature builds. */
export function visiblePanels(isPrivate: boolean): PanelSpec[] {
  return isPrivate ? PANELS : PANELS.slice(0, 2);
}

export function panelIndex(panels: PanelSpec[], path: string): number {
  return Math.max(
    0,
    panels.findIndex((p) => (p.id === '/' ? path === '/' || path === '' : path.startsWith(p.id))),
  );
}
