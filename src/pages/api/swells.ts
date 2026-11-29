export const prerender = false;

import { SWELL_REPOS } from '@/data/swells';

/**
 * A year of commits per project, for the swell field: GitHub's stats/commit_activity
 * (52 weeks × 7 days, default branch) for every project with a public repo.
 *
 * GitHub computes these stats lazily and answers 202 while it does; a repo still
 * computing is reported as `pending` and fetched again on the next request. Results are
 * cached in memory for 6 hours. Private repos are never asked for: their history stays off
 * the page.
 */
const TTL = 6 * 60 * 60 * 1000;
const OWNER = 'c2keesey';

interface Week {
  /** unix seconds, start of the week (Sunday 00:00 UTC) */
  week: number;
  days: number[];
  total: number;
}

const cache = new Map<string, { at: number; weeks: Week[] }>();
let inflight: Promise<void> | null = null;

async function fetchRepo(repo: string, headers: Record<string, string>): Promise<Week[] | 'pending' | null> {
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/stats/commit_activity`, {
    headers,
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!res) return null;
  if (res.status === 202) return 'pending';
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as Week[] | null;
  return Array.isArray(body) && body.length ? body : null;
}

async function refresh(headers: Record<string, string>) {
  const stale = Object.values(SWELL_REPOS).filter((r) => {
    const c = cache.get(r);
    return !c || Date.now() - c.at > TTL;
  });
  await Promise.all(
    stale.map(async (repo) => {
      let r = await fetchRepo(repo, headers);
      if (r === 'pending') {
        // GitHub usually finishes within a second or two
        await new Promise((ok) => setTimeout(ok, 1500));
        r = await fetchRepo(repo, headers);
      }
      if (Array.isArray(r)) cache.set(repo, { at: Date.now(), weeks: r });
    }),
  );
}

export async function GET() {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;

  inflight ??= refresh(headers).finally(() => (inflight = null));
  await Promise.race([inflight, new Promise((ok) => setTimeout(ok, 7000))]);

  const projects: Record<string, { weekStart: number; days: number[] } | 'pending'> = {};
  let weekStart = 0;
  for (const [id, repo] of Object.entries(SWELL_REPOS)) {
    const c = cache.get(repo);
    if (!c) {
      projects[id] = 'pending';
      continue;
    }
    weekStart = Math.max(weekStart, c.weeks[0].week);
    projects[id] = { weekStart: c.weeks[0].week, days: c.weeks.flatMap((w) => w.days) };
  }
  const pending = Object.values(projects).some((p) => p === 'pending');
  return new Response(JSON.stringify({ generatedAt: Date.now(), projects }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': pending ? 'no-store' : 'public, max-age=1800' },
  });
}
