export const prerender = false;

import { PROJECTS } from '@/data/projects';

/**
 * A year of commits, week by week, for every public repo the project network names.
 * GitHub's stats/commit_activity: 52 weekly totals, oldest first. GitHub computes these
 * lazily and answers 202 while it does; those repos read null until a later request.
 * Private repos are left out entirely. Cached in memory for 6h per repo.
 */
const USER = 'c2keesey';
const TTL = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; weeks: number[] | null; private: boolean }>();

async function one(repo: string, headers: Record<string, string>) {
  const hit = cache.get(repo);
  if (hit && Date.now() - hit.at < TTL && hit.weeks) return hit;
  const meta = await fetch(`https://api.github.com/repos/${USER}/${repo}`, { headers, signal: AbortSignal.timeout(4000) }).catch(() => null);
  if (!meta?.ok) return null;
  const isPrivate = Boolean(((await meta.json()) as { private?: boolean }).private);
  if (isPrivate) {
    const e = { at: Date.now(), weeks: null, private: true };
    cache.set(repo, e);
    return e;
  }
  const res = await fetch(`https://api.github.com/repos/${USER}/${repo}/stats/commit_activity`, { headers, signal: AbortSignal.timeout(5000) }).catch(() => null);
  let weeks: number[] | null = null;
  if (res?.status === 200) {
    const body = (await res.json()) as Array<{ total: number }>;
    if (Array.isArray(body) && body.length) weeks = body.map((w) => w.total);
  }
  const e = { at: Date.now(), weeks, private: false };
  if (weeks || !hit) cache.set(repo, e);
  return weeks ? e : hit?.weeks ? hit : e;
}

export async function GET() {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const repos = [...new Set(PROJECTS.flatMap((p) => (p.repo ? [p.repo] : [])))];
  const out: Record<string, number[] | null> = {};
  await Promise.race([
    Promise.all(
      repos.map(async (r) => {
        const e = await one(r, headers).catch(() => null);
        if (e && !e.private) out[r] = e.weeks;
      }),
    ),
    new Promise((r) => setTimeout(r, 6000)),
  ]);
  return new Response(JSON.stringify({ weeks: out }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
  });
}
