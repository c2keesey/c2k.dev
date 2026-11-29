export const prerender = false;

import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { swellRepos } from '@/data/swells';
import { gh, ghHeaders, githubBlocked, store } from '@/lib/gh-cache';

/**
 * A year of commits per project, for the swell field, counted across every branch.
 *
 * Much of the work lands on branches that never reach the default one, so each repo is
 * read as: its default branch's commits since the window opened, plus whatever each other
 * branch has that the default doesn't (one compare call per branch). Commits are kept by
 * SHA, so a commit on several branches counts once, and merge commits are skipped. Only
 * the dates are kept; no message, author or branch name ever leaves this file.
 *
 * Everything is cached on disk: a branch is read again only when its head moves, and a
 * repo at most every six hours. GitHub's budget is shared, so when it's spent nobody asks
 * until it resets, and the page keeps the last reading. A repo that hasn't been read yet
 * reports `pending`; the page shows it as "--" until it arrives.
 *
 * Which repos: public ones mapped in src/data/swells.ts, and private ones only for
 * projects src/data/projects.ts already names in public, mapped through the server's
 * SWELL_PRIVATE_REPOS setting so their names stay out of this public source. Counts
 * only. MAIA's company repo is never read.
 */
const TTL = 6 * 60 * 60 * 1000;
const OWNER = 'c2keesey';
const DAY = 86_400_000;

interface RepoState {
  at: number;
  since: number;
  defaultBranch: string;
  heads: Record<string, string>;
  /** sha → author time (ms) */
  commits: Record<string, number>;
}

const states = store<RepoState>('branch-commits');

/** Sunday 00:00 UTC, 51 weeks before this week's: the same 52-week window GitHub's stats use */
function windowStart(now = Date.now()) {
  const d = new Date(now);
  const sunday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - d.getUTCDay());
  return sunday - 51 * 7 * DAY;
}

type GhCommit = { sha: string; parents?: unknown[]; commit?: { author?: { date?: string } } };

function keep(state: RepoState, list: GhCommit[]) {
  for (const c of list) {
    if ((c.parents?.length ?? 1) > 1) continue; // merges aren't work
    const t = Date.parse(c.commit?.author?.date ?? '');
    if (Number.isFinite(t) && t >= state.since) state.commits[c.sha] = t;
  }
}

async function readRepo(repo: string, headers: Record<string, string>): Promise<RepoState | null> {
  const base = `https://api.github.com/repos/${OWNER}/${repo}`;
  const since = windowStart();
  const prev = states.get(repo);
  const state: RepoState =
    prev && prev.since === since
      ? { ...prev, heads: { ...prev.heads }, commits: { ...prev.commits } }
      : { at: 0, since, defaultBranch: prev?.defaultBranch ?? '', heads: {}, commits: {} };
  for (const [sha, t] of Object.entries(state.commits)) if (t < since) delete state.commits[sha];

  if (!state.defaultBranch) {
    const res = await gh(base, headers);
    if (!res?.ok) return null;
    state.defaultBranch = ((await res.json()) as { default_branch?: string }).default_branch ?? 'main';
  }

  const branches: { name: string; sha: string }[] = [];
  for (let page = 1; page <= 5; page++) {
    const res = await gh(`${base}/branches?per_page=100&page=${page}`, headers);
    if (!res?.ok) return null;
    const list = (await res.json()) as { name: string; commit: { sha: string } }[];
    branches.push(...list.map((b) => ({ name: b.name, sha: b.commit.sha })));
    if (list.length < 100) break;
  }

  const def = branches.find((b) => b.name === state.defaultBranch);
  if (def && state.heads[def.name] !== def.sha) {
    for (let page = 1; page <= 20; page++) {
      const res = await gh(`${base}/commits?sha=${encodeURIComponent(def.name)}&since=${new Date(since).toISOString()}&per_page=100&page=${page}`, headers);
      if (!res?.ok) return null;
      const list = (await res.json()) as GhCommit[];
      keep(state, list);
      if (list.length < 100) break;
    }
    state.heads[def.name] = def.sha;
  }
  for (const b of branches) {
    if (b.name === state.defaultBranch || state.heads[b.name] === b.sha) continue;
    const res = await gh(`${base}/compare/${encodeURIComponent(state.defaultBranch)}...${b.sha}?per_page=250`, headers, 8000);
    if (!res) return null;
    if (res.ok) keep(state, ((await res.json()) as { commits?: GhCommit[] }).commits ?? []);
    state.heads[b.name] = b.sha;
  }
  // branches that are gone keep their commits (the work happened) but stop being watched
  for (const name of Object.keys(state.heads)) if (!branches.some((b) => b.name === name)) delete state.heads[name];
  state.at = Date.now();
  states.set(repo, state);
  return state;
}

/* ── fallback: GitHub's own weekly stats (default branch only), for a repo not read yet ── */
interface Week {
  week: number;
  days: number[];
}
const legacy = new Map<string, Week[]>();
try {
  const saved = JSON.parse(readFileSync(join(tmpdir(), 'c2k-swells-cache.json'), 'utf8')) as Record<string, { weeks: Week[] }>;
  for (const [repo, v] of Object.entries(saved)) if (Array.isArray(v?.weeks)) legacy.set(repo, v.weeks);
} catch {
  /* none saved */
}

let inflight: Promise<void> | null = null;
let lastAttempt = 0;
async function refresh() {
  if (githubBlocked() || Date.now() - lastAttempt < 5 * 60_000) return;
  lastAttempt = Date.now();
  const headers = ghHeaders();
  const stale = Object.values(swellRepos()).filter((r) => {
    const s = states.get(r);
    return !s || Date.now() - s.at > TTL || s.since !== windowStart();
  });
  // a few repos at a time: the budget is shared
  let i = 0;
  const worker = async () => {
    while (i < stale.length && !githubBlocked()) await readRepo(stale[i++], headers).catch(() => null);
  };
  await Promise.all(Array.from({ length: 3 }, worker));
}

export async function GET() {
  inflight ??= refresh().finally(() => (inflight = null));
  await Promise.race([inflight, new Promise((ok) => setTimeout(ok, 6000))]);

  const since = windowStart();
  const projects: Record<string, { weekStart: number; days: number[]; scope: 'all-branches' | 'default-branch' } | 'pending'> = {};
  for (const [id, repo] of Object.entries(swellRepos())) {
    const s = states.get(repo);
    if (s) {
      const days = new Array(364).fill(0);
      for (const t of Object.values(s.commits)) {
        const d = Math.floor((t - s.since) / DAY);
        if (d >= 0 && d < 364) days[d]++;
      }
      projects[id] = { weekStart: s.since / 1000, days, scope: 'all-branches' };
      continue;
    }
    const w = legacy.get(repo);
    if (w && Math.abs(w[0].week * 1000 - since) < 8 * DAY) projects[id] = { weekStart: w[0].week, days: w.flatMap((x) => x.days), scope: 'default-branch' };
    else projects[id] = 'pending';
  }
  const pending = Object.values(projects).some((p) => p === 'pending');
  return new Response(JSON.stringify({ generatedAt: Date.now(), projects }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': pending ? 'no-store' : 'public, max-age=900' },
  });
}
