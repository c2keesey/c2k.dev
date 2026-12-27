export type PanelId = '/' | '/about' | '/lab';

export interface PanelSpec {
  /** Doubles as the URL path */
  id: PanelId;
  label: string;
  /** Label in the mobile tab bar */
  tab: string;
}

const PANELS: PanelSpec[] = [
  { id: '/', label: 'Home', tab: 'Home' },
  { id: '/about', label: 'About', tab: 'About' },
  { id: '/lab', label: 'Lab', tab: 'Lab' },
];

/** About and Lab exist only on the private staging and feature builds. */
export function visiblePanels(isPrivate: boolean): PanelSpec[] {
  return isPrivate ? PANELS : PANELS.slice(0, 1);
}

/** Home answers for every path that is not another panel's, the project web's included. */
export function panelIndex(panels: PanelSpec[], path: string): number {
  return Math.max(0, panels.findIndex((p) => p.id !== '/' && path.startsWith(p.id)));
}
