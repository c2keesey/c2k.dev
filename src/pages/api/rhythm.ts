export const prerender = false;

/**
 * The rhythm of work behind each project: GitHub's weekly commit_activity (52 weeks,
 * day by day, default branch). Public repos, plus private repos that projects.ts already
 * names publicly through its own `repo` field (e.g. Dotfiles): for those, commit COUNTS
 * only, never messages or names. MAIA is a company repo and is never read here.
 *
 * Keyed by project id, so the client never sees a repo name it didn't already have.
 * GitHub computes these stats lazily and answers 202 until they're ready; a project
 * still computing comes back as null and the next request picks it up.
 * Disk-cached through src/lib/github.ts: repo metadata 24h, stats 12h, the answer 6h.
 * A partly-known answer (some stats still computing) is cached like any other; the
 * unknown projects read "--" until the next rebuild.
 */
import { PROJECTS } from '@/data/projects';
import { cachedResponse, gh } from '@/lib/github';

const OWNER = 'c2keesey';

/** company work: stays off the almanac's rhythms until Chris decides otherwise */
const NEVER = new Set(['maia']);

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
  /** some public repos' stats were still being computed by GitHub */
  partial?: boolean;
}

const META_TTL = 24 * 3_600_000;
const STATS_TTL = 12 * 3_600_000;
const REBUILD = 6 * 3_600_000;

async function build(): Promise<RhythmResponse | null> {
  const targets = PROJECTS.flatMap((p) => {
    if (NEVER.has(p.id)) return [];
    const repo = EXTRA_REPOS[p.id] ?? p.repo;
    // a private repo may be counted only if projects.ts itself names it
    return repo ? [{ id: p.id, repo, named: p.repo === repo }] : [];
  });
  let pending = 0;
  const out: Record<string, Rhythm | null> = {};
  for (const { id, repo, named } of targets) {
    const meta = await gh<{ private?: boolean; pushed_at?: string }>(`/repos/${OWNER}/${repo}`, META_TTL);
    if (meta.status === 404) continue; // not ours, or gone: no public history
    if (!meta.body) {
      pending++; // rate-limited or down: we don't know yet
      out[id] = null;
      continue;
    }
    if (meta.body.private && !named) continue; // private repos are read only when projects.ts names them
    const stats = await gh<Array<{ week: number; total: number; days: number[] }>>(`/repos/${OWNER}/${repo}/stats/commit_activity`, STATS_TTL);
    if (!Array.isArray(stats.body)) {
      pending++; // 202: GitHub is still computing; the next rebuild picks it up
      out[id] = null;
      continue;
    }
    const pushedAt = meta.body.pushed_at ?? null;
    if (stats.body.length === 0) {
      out[id] = { days: [], start: 0, commits: 0, activeDays: 0, lastActive: pushedAt, pushedAt };
      continue;
    }
    const days = stats.body.flatMap((w) => w.days);
    const start = stats.body[0].week * 1000;
    let last = -1;
    days.forEach((n, i) => n > 0 && (last = i));
    out[id] = {
      days,
      start,
      commits: days.reduce((a, b) => a + b, 0),
      activeDays: days.filter((n) => n > 0).length,
      lastActive: last >= 0 ? new Date(start + last * 86_400_000).toISOString().slice(0, 10) : pushedAt,
      pushedAt,
    };
  }
  // nothing known at all: report a failure (the page shows "--"), not a year of nothing
  if (pending === targets.length) return null;
  return { generatedAt: Date.now(), projects: out, partial: pending > 0 };
}

export async function GET() {
  const { body } = await cachedResponse('rhythm', REBUILD, build, { is: (b) => !!b.partial, ttl: 3 * 60_000 });
  if (!body) return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' } });
}
