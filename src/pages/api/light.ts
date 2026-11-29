export const prerender = false;

import { PROJECTS } from '@/data/projects';

/**
 * How much light each project gives off: GitHub's weekly commit counts for the last
 * 52 weeks, per project with a repo in projects.ts. The night sea turns these into each
 * star's magnitude. Keyed by project id, never by repo, so no repo name leaves here that
 * projects.ts doesn't already publish.
 *
 * GitHub computes these stats lazily (202 while it works), so a repo that isn't ready
 * yet reads null and is asked again on the next request. Ready answers are cached 6h.
 */
const OWNER = 'c2keesey';
const TTL = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; weeks: number[] | null }>();

async function weeksFor(repo: string, headers: Record<string, string>): Promise<number[] | null> {
  const hit = cache.get(repo);
  if (hit && Date.now() - hit.at < (hit.weeks ? TTL : 60_000)) return hit.weeks;
  let weeks: number[] | null = null;
  try {
    const res = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/stats/commit_activity`, {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 200) {
      const body = (await res.json()) as Array<{ total: number }>;
      if (Array.isArray(body) && body.length) weeks = body.map((w) => w.total);
    }
  } catch {
    /* unknown stays unknown */
  }
  // keep a stale good answer over a fresh failure
  if (!weeks && hit?.weeks) return hit.weeks;
  cache.set(repo, { at: Date.now(), weeks });
  return weeks;
}

export async function GET() {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const withRepo = PROJECTS.filter((p) => p.repo);
  const rows = await Promise.all(withRepo.map(async (p) => [p.id, await weeksFor(p.repo!, headers)] as const));
  const projects: Record<string, { weeks: number[] | null }> = {};
  for (const [id, weeks] of rows) projects[id] = { weeks };
  return new Response(JSON.stringify({ at: Date.now(), projects }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
  });
}
