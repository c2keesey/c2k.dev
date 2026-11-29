/**
 * Turning a year of commits into swells.
 *
 * Every number here comes from GitHub (via /api/swells and /api/activity). Nothing is
 * filled in: a project without public history has `days: null` and reads "--".
 */
import { PROJECTS, type Project } from '@/data/projects';
import { NO_HISTORY, type SwellsResponse } from '@/data/swells';
import type { Activity } from '@/lib/live';

export const DAY = 86_400_000;

export interface Train {
  project: Project;
  /** commits per day, oldest first, or null when there is no public history */
  days: number[] | null;
  /** ms of days[0] */
  start: number;
  /** smoothed, √-scaled crest height per day, 0..1 on the field's shared scale */
  env: Float32Array | null;
  /** weekly totals, oldest first */
  weeks: number[] | null;
  total: number | null;
  peak: { start: number; count: number } | null;
  last28: number | null;
  activeDays: number | null;
  /** the strongest repeating rhythm in days, from autocorrelation; null when there isn't one */
  period: number | null;
  /** recency-weighted commits, for depth order */
  energy: number;
  pushes7d: number | null;
  commits7d: number | null;
  lastPush: string | null;
  why: string | null;
  pending: boolean;
}

export interface Field {
  trains: Train[]; // depth order: [0] nearest
  start: number;
  end: number;
  /** commits in one week that make a whitecap */
  whitecap: number;
  /** commits a day at the top of the shared scale */
  scaleMax: number;
  totalCommits: number;
  /** the rhythm of all the work together, in days; null when there isn't one */
  period: number | null;
  /** every counted repo was read across all its branches (not just the default) */
  allBranches: boolean;
}

/** gaussian, σ ≈ 3 days: a week of work reads as one swell, not seven spikes */
const SMOOTH = (() => {
  const k = Array.from({ length: 19 }, (_, i) => Math.exp(-((i - 9) ** 2) / (2 * 3 ** 2)));
  const s = k.reduce((a, b) => a + b, 0);
  return k.map((v) => v / s);
})();
const R = (SMOOTH.length - 1) / 2;

function autocorrPeriod(x: number[]): number | null {
  const active = x.filter((v) => v > 0).length;
  if (active < 10) return null;
  const n = x.length;
  const mean = x.reduce((a, b) => a + b, 0) / n;
  const d = x.map((v) => v - mean);
  const v0 = d.reduce((a, b) => a + b * b, 0);
  if (!v0) return null;
  const r: number[] = [];
  for (let k = 0; k <= 45; k++) {
    let s = 0;
    for (let i = 0; i + k < n; i++) s += d[i] * d[i + k];
    r.push(s / v0);
  }
  let best: number | null = null;
  for (let k = 3; k < 45; k++) {
    if (r[k] > r[k - 1] && r[k] >= r[k + 1] && r[k] > 0.18 && (best === null || r[k] > r[best])) best = k;
  }
  return best;
}

export function buildField(swells: SwellsResponse | null, activity: Activity | null): Field {
  const pushes = activity?.pushes ?? [];
  const lastPushOf = (repo?: string) => {
    if (!repo) return null;
    const r = activity?.repos.find((x) => x.name === repo);
    return r?.pushedAt ?? null;
  };

  // the common window: GitHub's 52 weeks
  let start = Infinity;
  for (const p of Object.values(swells?.projects ?? {})) if (p !== 'pending') start = Math.min(start, p.weekStart * 1000);
  if (!Number.isFinite(start)) start = Date.now() - 364 * DAY;
  start = Math.floor(start / DAY) * DAY;
  const end = start + 364 * DAY;

  const raw = PROJECTS.map((project) => {
    const s = swells?.projects[project.id];
    const days = s && s !== 'pending' ? s.days.slice(0, 364) : null;
    return { project, days, pending: s === 'pending' };
  });

  // shared scale: √ of smoothed commits a day
  let scaleMax = 1;
  const smoothed = raw.map(({ days }) => {
    if (!days) return null;
    const out = new Float32Array(days.length);
    for (let i = 0; i < days.length; i++) {
      let v = 0;
      for (let k = -R; k <= R; k++) v += (days[i + k] ?? 0) * SMOOTH[k + R];
      out[i] = v;
      scaleMax = Math.max(scaleMax, v);
    }
    return out;
  });

  const allWeeks: number[] = [];
  const trains: Train[] = raw.map(({ project, days, pending }, idx) => {
    const repo = project.repo;
    const myPushes = repo ? pushes.filter((p) => p.repo === repo) : [];
    const pushes7d = repo && activity ? myPushes.length : null;
    const commits7d = repo && activity && myPushes.every((p) => p.commits != null) ? myPushes.reduce((a, p) => a + (p.commits ?? 0), 0) : null;
    const base = { project, start, pushes7d, commits7d, lastPush: lastPushOf(repo), pending, why: days ? null : NO_HISTORY[project.id] ?? (pending ? 'counting' : 'no repo') };
    if (!days) {
      return { ...base, days: null, env: null, weeks: null, total: null, peak: null, last28: null, activeDays: null, period: null, energy: -1 };
    }
    const sm = smoothed[idx]!;
    const env = new Float32Array(sm.length);
    for (let i = 0; i < sm.length; i++) env[i] = Math.sqrt(sm[i] / scaleMax);
    const weeks: number[] = [];
    for (let w = 0; w < 52; w++) weeks.push(days.slice(w * 7, w * 7 + 7).reduce((a, b) => a + b, 0));
    weeks.forEach((w) => w > 0 && allWeeks.push(w));
    let peakW = 0;
    weeks.forEach((w, i) => w > weeks[peakW] && (peakW = i));
    const total = days.reduce((a, b) => a + b, 0);
    let energy = 0;
    days.forEach((v, i) => (energy += v * Math.pow(0.5, (days.length - 1 - i) / 56)));
    return {
      ...base,
      days,
      env,
      weeks,
      total,
      peak: total ? { start: start + peakW * 7 * DAY, count: weeks[peakW] } : null,
      last28: days.slice(-28).reduce((a, b) => a + b, 0),
      activeDays: days.filter((d) => d > 0).length,
      period: autocorrPeriod(days),
      energy,
    };
  });

  allWeeks.sort((a, b) => a - b);
  const p90 = allWeeks.length ? allWeeks[Math.floor(allWeeks.length * 0.9)] : 0;
  const whitecap = Math.max(10, p90);

  // depth: the freshest swells nearest; quiet water further out; unmeasured furthest
  trains.sort((a, b) => b.energy - a.energy || (b.total ?? -1) - (a.total ?? -1) || (a.project.kind === b.project.kind ? 0 : a.project.kind === 'project' ? -1 : 1));
  const totalCommits = trains.reduce((a, t) => a + (t.total ?? 0), 0);
  const sum = new Array(364).fill(0);
  for (const t of trains) t.days?.forEach((v, i) => (sum[i] += v));
  const scopes = Object.values(swells?.projects ?? {}).filter((p) => p !== 'pending') as { scope?: string }[];
  const allBranches = scopes.length > 0 && scopes.every((p) => p.scope === 'all-branches');
  return { trains, start, end, whitecap, scaleMax, totalCommits, period: totalCommits ? autocorrPeriod(sum) : null, allBranches };
}

/** commits a day at a given √-scaled height (inverse of env) */
export const heightToCommits = (h: number, scaleMax: number) => h * h * scaleMax;

export const fmtDate = (t: number, withYear = false) =>
  new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'America/Los_Angeles' });
