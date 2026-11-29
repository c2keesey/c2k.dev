/**
 * Moving between the shore (home) and the network, with no navbar.
 *
 * You head out by riding a swell (or crossing the horizon) and come back by heading
 * for the shore. Both are real page navigations; the motion is a cross-document view
 * transition (see the `vt-*` keyframes in app.css). The new page picks up where you
 * clicked from sessionStorage before its first paint (inline script in AppLayout), so
 * the zoom grows out of the exact point you left from.
 */
import { BASE } from './site';

export const VOYAGE_KEY = 'c2k-voyage';

export interface Voyage {
  kind: 'dive' | 'surface';
  x: number;
  y: number;
  /** project id to land on, for a dive */
  id?: string;
  t: number;
}

function go(v: Omit<Voyage, 't'>, href: string) {
  try {
    sessionStorage.setItem(VOYAGE_KEY, JSON.stringify({ ...v, t: Date.now() }));
  } catch {
    /* private mode: navigate without the motion */
  }
  location.href = href;
}

/** Head out to the network from a point on the water, optionally landing on a project. */
export function dive(x: number, y: number, id?: string) {
  go({ kind: 'dive', x, y, id }, id ? `${BASE}/projects#${encodeURIComponent(id)}` : `${BASE}/projects`);
}

/** Come back in to the shore. The home page's horizon sits at ~62% of the viewport. */
export function surface() {
  go({ kind: 'surface', x: window.innerWidth / 2, y: window.innerHeight * (window.innerWidth < 700 ? 0.66 : 0.62) }, `${BASE}/`);
}

/** The project a GitHub repo belongs to, if it has a station on the network. */
export function projectIdForRepo(repo: string, projects: { id: string; repo?: string }[]): string | undefined {
  return projects.find((p) => p.repo === repo)?.id;
}
