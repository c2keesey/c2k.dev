export const prerender = false;

/**
 * The rhythm of work behind each project: GitHub's weekly commit_activity (52 weeks,
 * day by day, default branch) for every project whose repo is PUBLIC. Private repos are
 * never asked for, so nothing here can leak a private name or its cadence.
 *
 * Keyed by project id, so the client never sees a repo name it didn't already have.
 * GitHub computes these stats lazily and answers 202 until they're ready; a project
 * still computing comes back as null and the next request picks it up.
 * Cached in memory for 6h (2 min while anything is still pending).
 */
import { PROJECTS } from '@/data/projects';

const OWNER = 'c2keesey';
const TTL = 6 * 3_600_000;
const TTL_PENDING = 2 * 60_000;

/** Public repos for projects that projects.ts doesn't give a `repo` (their hardware and site repos). */
const EXTRA_REPOS: Record<string, string> = {
  flux: 'Flux-Gauntlet',
  lightning: 'LightningCloud',
  alldifferent: 'All-look-different',
  corne: 'zmk-config-corne-2',
};

export interface Rhythm {
  /** commits per day, oldest first, 364 days ending this week's Saturday */
  days: number[];
  /** ms epoch of days[0] (a Sunday, UTC) */
  start: number;
  commits: number;
  activeDays: number;
  /** ISO date of the last day with a commit in the window, or of the last push if none */
  lastActive: string | null;
  /** last push to the repo at all (ISO), for dormant repos */
  pushedAt: string | null;
}

export interface RhythmResponse {
  generatedAt: number;
  /** project id → rhythm; null = public repo but stats not ready; absent = no public history */
  projects: Record<string, Rhythm | null>;
}

let cache: { at: number; ttl: number; body: string; partial?: boolean } | null = null;
let inflight: Promise<string> | null = null;

async function gh(path: string, headers: Record<string, string>) {
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(6000) }).catch(() => null);
  return res;
}

async function build(): Promise<{ body: string; pending: boolean }> {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const targets = PROJECTS.flatMap((p) => {
    const repo = EXTRA_REPOS[p.id] ?? p.repo;
    return repo ? [{ id: p.id, repo }] : [];
  });

  let pending = false;
  const out: Record<string, Rhythm | null> = {};
  await Promise.all(
    targets.map(async ({ id, repo }) => {
      const meta = await gh(`/repos/${OWNER}/${repo}`, headers);
      if (!meta?.ok) {
        if (meta?.status === 404) return; // not ours, or gone: no public history
        pending = true; // rate-limited or down: we don't know yet
        out[id] = null;
        return;
      }
      const info = (await meta.json()) as { private?: boolean; pushed_at?: string };
      if (info.private) return; // private repos are never read
      let stats = await gh(`/repos/${OWNER}/${repo}/stats/commit_activity`, headers);
      for (let k = 0; k < 3 && stats?.status === 202; k++) {
        await new Promise((r) => setTimeout(r, 1500));
        stats = await gh(`/repos/${OWNER}/${repo}/stats/commit_activity`, headers);
      }
      if (!stats?.ok || stats.status !== 200) {
        pending = true;
        out[id] = null;
        return;
      }
      const weeks = (await stats.json()) as Array<{ week: number; total: number; days: number[] }>;
      if (!Array.isArray(weeks) || weeks.length === 0) {
        // GitHub returns [] for an empty or still-computing repo; treat as no commits this year
        out[id] = { days: [], start: 0, commits: 0, activeDays: 0, lastActive: info.pushed_at ?? null, pushedAt: info.pushed_at ?? null };
        return;
      }
      const days = weeks.flatMap((w) => w.days);
      const start = weeks[0].week * 1000;
      let last = -1;
      days.forEach((n, i) => n > 0 && (last = i));
      out[id] = {
        days,
        start,
        commits: days.reduce((a, b) => a + b, 0),
        activeDays: days.filter((n) => n > 0).length,
        lastActive: last >= 0 ? new Date(start + last * 86_400_000).toISOString().slice(0, 10) : info.pushed_at ?? null,
        pushedAt: info.pushed_at ?? null,
      };
    }),
  );
  return { body: JSON.stringify({ generatedAt: Date.now(), projects: out } satisfies RhythmResponse), pending };
}

export async function GET() {
  if (cache && Date.now() - cache.at < cache.ttl) return respond(cache.body);
  try {
    inflight ??= build().then(({ body, pending }) => {
      // a partial answer never replaces a complete one; it just waits to be retried
      if (pending && cache && !cache.partial) {
        cache = { ...cache, at: Date.now(), ttl: TTL_PENDING };
        return cache.body;
      }
      cache = { at: Date.now(), ttl: pending ? TTL_PENDING : TTL, body, partial: pending };
      return body;
    }).finally(() => (inflight = null));
    return respond(await inflight);
  } catch {
    if (cache) return respond(cache.body);
    return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

function respond(body: string) {
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' } });
}
