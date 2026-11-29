export const prerender = false;

import { PROJECTS } from '@/data/projects';
import { gh, rateLimited } from '@/lib/gh-cache';

/**
 * A year of commits, week by week, for every public repo the project network names.
 * GitHub's stats/commit_activity: 52 weekly totals, oldest first. GitHub computes these
 * lazily and answers 202 while it does; those repos read null until a later request.
 * Private repos are left out entirely. Cached on disk (lib/gh-cache): metadata a day,
 * weekly stats twelve hours.
 */
const USER = 'c2keesey';
const HOUR = 3_600_000;

export async function GET() {
  const repos = [...new Set(PROJECTS.flatMap((p) => (p.repo ? [p.repo] : [])))];
  const out: Record<string, number[] | null> = {};
  await Promise.all(
    repos.map(async (r) => {
      const meta = await gh<{ private?: boolean }>(`https://api.github.com/repos/${USER}/${r}`, 24 * HOUR, 4000);
      if (meta?.status !== 200 || meta.body?.private !== false) return;
      const stats = await gh<Array<{ total: number }>>(`https://api.github.com/repos/${USER}/${r}/stats/commit_activity`, 12 * HOUR, 5000);
      out[r] = stats?.status === 200 && Array.isArray(stats.body) && stats.body.length ? stats.body.map((w) => w.total) : null;
    }),
  );
  if (Object.keys(out).length === 0 && rateLimited()) {
    return new Response(JSON.stringify({ status: 'unavailable', rateLimited: true }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }
  return new Response(JSON.stringify({ weeks: out }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' } });
}
