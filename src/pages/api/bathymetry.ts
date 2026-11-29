export const prerender = false;

/**
 * The survey behind the seafloor: weekly commit counts for every public repo that a
 * project in src/data/projects.ts names, from GitHub's stats/commit_activity (the last
 * 52 weeks, oldest first). Private repos are skipped without naming them: their
 * seamounts stay "unsurveyed" on the chart.
 *
 * GitHub computes these stats lazily and answers 202 while it works, so each repo is
 * retried a few times, and whatever we got is cached for 6 hours, on disk as well. A
 * survey that fails isn't retried for 15 minutes. Stale beats nothing;
 * nothing beats invented.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROJECTS } from '@/data/projects';

const OWNER = 'c2keesey';
const TTL = 6 * 60 * 60 * 1000;

export interface Survey {
  /** repo name -> 52 weekly commit totals, oldest first */
  weeks: Record<string, number[]>;
  /** unix ms of the first week in each series */
  from: number | null;
  surveyedAt: number;
}

// kept on disk too, so a restart doesn't mean an unsurveyed chart while GitHub recomputes
const DISK = join(tmpdir(), 'c2k-bathymetry.json');
let cache: { at: number; body: Survey } | null = (() => {
  try {
    const body = JSON.parse(readFileSync(DISK, 'utf8')) as Survey;
    return Object.keys(body.weeks ?? {}).length ? { at: body.surveyedAt, body } : null;
  } catch {
    return null;
  }
})();
let inflight: Promise<Survey> | null = null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function survey(): Promise<Survey> {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const repos = [...new Set(PROJECTS.map((p) => p.repo).filter((r): r is string => !!r))];
  const weeks: Record<string, number[]> = { ...(cache?.body.weeks ?? {}) };
  let from: number | null = cache?.body.from ?? null;

  await Promise.all(
    repos.map(async (repo) => {
      const meta = await fetch(`https://api.github.com/repos/${OWNER}/${repo}`, { headers, signal: AbortSignal.timeout(4000) }).catch(() => null);
      if (!meta?.ok) return; // missing or not ours to show
      const info = (await meta.json()) as { private?: boolean };
      if (info.private) {
        delete weeks[repo];
        return;
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        const res = await fetch(`https://api.github.com/repos/${OWNER}/${repo}/stats/commit_activity`, { headers, signal: AbortSignal.timeout(5000) }).catch(() => null);
        if (!res) return;
        if (res.status === 202) {
          await sleep(1200 * (attempt + 1));
          continue;
        }
        if (!res.ok) return;
        const body = (await res.json()) as Array<{ total: number; week: number }>;
        if (!Array.isArray(body) || body.length === 0) return;
        weeks[repo] = body.map((w) => w.total);
        from = body[0].week * 1000;
        return;
      }
    }),
  );
  return { weeks, from, surveyedAt: Date.now() };
}

let attemptedAt = 0;
const RETRY = 15 * 60_000;

export async function GET() {
  if (cache && Date.now() - cache.at < TTL) return respond(cache.body);
  // a survey that came back empty (rate limit, outage) isn't retried for a while
  if (Date.now() - attemptedAt < RETRY && !inflight) {
    if (cache) return respond(cache.body);
    return new Response(JSON.stringify({ weeks: {}, from: null, surveyedAt: Date.now() }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
  attemptedAt = Date.now();
  inflight ??= survey()
    .then((body) => {
      if (Object.keys(body.weeks).length) {
        cache = { at: Date.now(), body };
        try {
          writeFileSync(DISK, JSON.stringify(body));
        } catch {
          /* best effort */
        }
      }
      return body;
    })
    .finally(() => {
      inflight = null;
    });
  try {
    return respond(await inflight);
  } catch {
    if (cache) return respond(cache.body);
    return new Response(JSON.stringify({ weeks: {}, from: null, surveyedAt: Date.now() }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

function respond(body: Survey) {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' } });
}
