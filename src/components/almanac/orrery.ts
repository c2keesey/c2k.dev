/**
 * The orrery's geometry: where each project orbits, how fast, and where it starts.
 *
 * Encodings (all from real data, see docs in the almanac's key):
 * - ring: how busy the project is. Its rhythm is the mean gap between days with commits
 *   (public commit_activity: the last 12 weeks, or the year if it's been quiet lately).
 *   A working day every day sits on the inside; one a year sits near the rim.
 * - period: Kepler's third law on that ring (T ∝ r^1.5), so busy projects orbit fast and
 *   close, dormant ones drift slowly on the outer rings.
 * - starting angle: how far through its rhythm the project is right now (days since its
 *   last working day ÷ its rhythm), clockwise from the "now" meridian at the top.
 * - no commits in a year: the dormant belt, further out the longer since the last push.
 * - no public history at all: placed by the activity class projects.ts gives it, on a
 *   dashed ring, and every reading says "--".
 */
import { PROJECTS, type Project } from '@/data/projects';
import type { Rhythm, RhythmResponse } from '@/pages/api/rhythm';
import type { ActivityPush } from '@/lib/live';

export type Charted = 'commits' | 'dormant' | 'uncharted';

export interface Body {
  id: string;
  project: Project;
  charted: Charted;
  /** 0 innermost … 1 outermost of the orbit zone */
  norm: number;
  /** display seconds per revolution */
  period: number;
  /** radians, clockwise from the top */
  theta0: number;
  rhythm: Rhythm | null;
  /** mean days between working days, when there's history */
  intervalDays: number | null;
  /** which window the interval came from */
  window: '7d' | '12w' | '52w' | null;
  /** distinct days with a push in the last 7 days (all branches, from /api/activity) */
  pushDays7: number | null;
  activeDays12: number | null;
  activeDays52: number | null;
  commits12: number | null;
  commits52: number | null;
  /** ms epoch of the last working day (or last push for dormant repos) */
  lastActive: number | null;
  /** weekly commits, oldest first (52) */
  weeks: number[] | null;
}

const DAY = 86_400_000;
const LOG364 = Math.log(364);

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** the display period of the innermost possible orbit; everything else follows Kepler */
export const T0 = 34;
export const ZONE = { inner: 0.17, outer: 0.8 };

export function bodies(rhythm: RhythmResponse | null, pushes: ActivityPush[] | null, now: number): Body[] {
  const out = PROJECTS.map((p): Body => {
    const r = rhythm?.projects[p.id] ?? null;
    const mine = p.repo && pushes ? pushes.filter((x) => x.repo === p.repo && now - Date.parse(x.at) < 7 * DAY) : [];
    const pushDays7 = mine.length ? new Set(mine.map((x) => x.at.slice(0, 10))).size : null;
    const lastPush = mine.length ? Math.max(...mine.map((x) => Date.parse(x.at))) : null;
    const base = { id: p.id, project: p, rhythm: r, weeks: null, intervalDays: null, window: null, activeDays12: null, activeDays52: null, commits12: null, commits52: null, lastActive: lastPush, pushDays7 } as Body;
    // pushes this week (any branch) outrank the default branch's history for "busy now"
    const pushInterval = pushDays7 ? 7 / pushDays7 : null;
    const place = (interval: number) => 0.03 + 0.72 * Math.min(1, Math.log(Math.max(1, interval)) / LOG364);
    const phase = (since: number, interval: number) => 2 * Math.PI * ((since / interval) % 1);
    if (r && r.days.length) {
      const days = r.days;
      const recent = days.slice(-84);
      const a12 = recent.filter((n) => n > 0).length;
      const a52 = r.activeDays;
      const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7).reduce((a, b) => a + b, 0));
      const last = Math.max(r.lastActive ? Date.parse(r.lastActive) : 0, lastPush ?? 0) || null;
      const common = { ...base, weeks, activeDays12: a12, activeDays52: a52, commits12: recent.reduce((a, b) => a + b, 0), commits52: r.commits, lastActive: last };
      if (a52 > 0 || pushInterval) {
        // quiet lately? fall back to the year, at a penalty, so it sits further out
        const hist = a12 > 0 ? 84 / a12 : a52 > 0 ? (364 / a52) * 1.6 : Infinity;
        const interval = Math.min(hist, pushInterval ?? Infinity);
        const shown = pushInterval && pushInterval <= hist ? pushInterval : a12 > 0 ? 84 / a12 : 364 / a52;
        const since = last != null ? Math.max(0, (now - last) / DAY) : 0;
        return { ...common, charted: 'commits', norm: place(interval), period: 0, theta0: phase(since, interval), intervalDays: shown, window: pushInterval && pushInterval <= hist ? '7d' : a12 > 0 ? '12w' : '52w' };
      }
      // public, but no commits in a year: the dormant belt, by years since the last push
      const pushed = r.pushedAt ? Date.parse(r.pushedAt) : null;
      const yrs = pushed != null ? (now - pushed) / (365.25 * DAY) : 3;
      // no rhythm to phase by, so a dormant body starts wherever its name puts it
      return { ...common, charted: 'dormant', norm: 0.82 + 0.17 * Math.min(1, Math.log1p(yrs) / Math.log1p(6)), period: 0, theta0: 2 * Math.PI * hash(p.id + 'θ'), lastActive: pushed };
    }
    if (pushInterval) {
      // a private repo that projects.ts names: only this week's pushes are known
      const since = lastPush != null ? Math.max(0, (now - lastPush) / DAY) : 0;
      return { ...base, charted: 'commits', norm: place(pushInterval), period: 0, theta0: phase(since, pushInterval), intervalDays: pushInterval, window: '7d' };
    }
    // no public history: placed by the activity class it's listed with
    const cls = p.activity === 'active' ? 0.12 : p.activity === 'periodic' ? 0.44 : 0.86;
    return { ...base, charted: 'uncharted', norm: cls + 0.1 * hash(p.id), period: 0, theta0: 2 * Math.PI * hash(p.id + 'θ') };
  });

  // keep rings apart: walk outward, pushing each at least a gap beyond the last
  const GAP = 0.034;
  const sorted = [...out].sort((a, b) => a.norm - b.norm);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].norm < sorted[i - 1].norm + GAP) sorted[i].norm = sorted[i - 1].norm + GAP;
  }
  const max = sorted[sorted.length - 1].norm;
  if (max > 1) {
    const min = sorted[0].norm;
    for (const b of sorted) b.norm = min + ((b.norm - min) / (max - min)) * (1 - min);
  }
  for (const b of out) {
    const rr = ZONE.inner + b.norm * (ZONE.outer - ZONE.inner);
    b.period = T0 * (rr / ZONE.inner) ** 1.5;
  }
  return out;
}

/** radius (px) of a body's ring for an orrery of radius R */
export const ringRadius = (b: Body, R: number) => R * (ZONE.inner + b.norm * (ZONE.outer - ZONE.inner));

/** polar → screen, θ clockwise from the top */
export const polar = (cx: number, cy: number, r: number, th: number) => ({ x: cx + r * Math.sin(th), y: cy - r * Math.cos(th) });
