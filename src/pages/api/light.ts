export const prerender = false;

import { PROJECTS } from '@/data/projects';
import { gh } from '@/lib/gh-cache';

/**
 * How much light each project gives off: GitHub's weekly commit counts for the last
 * 52 weeks, per project with a repo in projects.ts. The night sea turns these into each
 * star's magnitude. Keyed by project id, never by repo, so no repo name leaves here that
 * projects.ts doesn't already publish.
 *
 * GitHub computes these stats lazily (202 while it works), so a repo that isn't ready
 * yet reads null and is asked again a minute later. Answers are kept on disk for 12h
 * (src/lib/gh-cache.ts); while the rate limit is spent, the last answer stands, or "--".
 */
const OWNER = 'c2keesey';
const TTL = 12 * 60 * 60 * 1000;

export async function GET() {
  const withRepo = PROJECTS.filter((p) => p.repo);
  const projects: Record<string, { weeks: number[] | null }> = {};
  // one at a time: these are cached on disk for 12h, so this only reaches GitHub twice a day
  for (const p of withRepo) {
    const body = await gh<Array<{ total: number }>>(`/repos/${OWNER}/${p.repo}/stats/commit_activity`, { ttl: TTL });
    projects[p.id] = { weeks: Array.isArray(body) && body.length ? body.map((w) => w.total) : null };
  }
  return new Response(JSON.stringify({ at: Date.now(), projects }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
  });
}
