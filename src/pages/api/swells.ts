export const prerender = false;

import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DAY, HOUR, type Swell, type SwellsResponse } from '@/lib/swells';

/**
 * Chris's commits from the last two weeks, across every branch, as swells.
 *
 * The events feed stops at 300 events, about three days of his work, so this asks
 * GitHub's GraphQL API for each repo's history instead: two queries, about 20 of the
 * token's 5,000 hourly points. The answer is kept on disk, asked for again at most
 * every 20 minutes, and a visitor never waits for a refresh once there is one.
 *
 * Only repos he owns are read, so company commits are never fetched. Private repos
 * leave the server without a name, and their times are rounded to the hour.
 */
const OWNER = 'c2keesey';
const WINDOW = 14 * DAY;
const FRESH = 20 * 60_000;
const BACKOFF = 10 * 60_000;
const MAX_COMMITS = 10;
const MAX_GAP = 3 * HOUR;
/** Branches written by tools, not by him */
const TOOL_BRANCH = /^(__dolt|dependabot\/|gh-pages$)/;

const REPOS = `query($owner:String!){
  user(login:$owner){repositories(first:60,ownerAffiliations:OWNER,isFork:false,orderBy:{field:PUSHED_AT,direction:DESC}){
    nodes{id name pushedAt}}}}`;

const HISTORY = `query($ids:[ID!]!,$since:GitTimestamp!){
  nodes(ids:$ids){... on Repository{name isPrivate
    refs(refPrefix:"refs/heads/",first:100){nodes{name target{... on Commit{
      history(first:100,since:$since){nodes{authoredDate parents{totalCount}author{user{login}}}}}}}}}}}`;

interface RepoRow {
  id: string;
  name: string;
  pushedAt: string;
}
interface CommitRow {
  authoredDate: string;
  parents: { totalCount: number };
  author: { user: { login: string } | null } | null;
}
interface HistoryRow {
  name: string;
  isPrivate: boolean;
  refs: { nodes: { name: string; target: { history?: { nodes: CommitRow[] } } }[] };
}

async function graphql<T>(token: string, query: string, variables: object): Promise<T> {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { 'User-Agent': 'c2k.dev', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (!body.data || body.errors?.length) throw new Error(body.errors?.[0]?.message ?? 'no data');
  return body.data;
}

/** Commit times, oldest first. A rebased commit keeps its authored time, so it counts once. */
function commitTimes(repo: HistoryRow, since: number): number[] {
  const times = new Set<number>();
  for (const ref of repo.refs.nodes) {
    if (TOOL_BRANCH.test(ref.name)) continue;
    for (const c of ref.target.history?.nodes ?? []) {
      const at = Date.parse(c.authoredDate);
      if (c.parents.totalCount < 2 && c.author?.user?.login === OWNER && at >= since) times.add(at);
    }
  }
  return [...times].sort((a, b) => a - b);
}

/** Runs of work: a swell closes at 10 commits, or when the repo goes quiet for 3 hours. */
function toSwells(repo: HistoryRow, since: number): Swell[] {
  const swells: Swell[] = [];
  for (const at of commitTimes(repo, since)) {
    const last = swells.at(-1);
    if (last && last.commits < MAX_COMMITS && at - last.at < MAX_GAP) {
      last.at = at;
      last.commits++;
    } else {
      swells.push({ at, commits: 1, repo: repo.isPrivate ? null : repo.name });
    }
  }
  if (repo.isPrivate) for (const s of swells) s.at = Math.floor(s.at / HOUR) * HOUR;
  return swells;
}

async function read(token: string): Promise<Swell[]> {
  const since = Date.now() - WINDOW;
  const { user } = await graphql<{ user: { repositories: { nodes: RepoRow[] } } }>(token, REPOS, {
    owner: OWNER,
  });
  const ids = user.repositories.nodes
    .filter((r) => Date.parse(r.pushedAt) >= since && !/maia/i.test(r.name))
    .map((r) => r.id);
  if (ids.length === 0) return [];
  const { nodes } = await graphql<{ nodes: (HistoryRow | null)[] }>(token, HISTORY, {
    ids,
    since: new Date(since).toISOString(),
  });
  return nodes
    .flatMap((repo) => (repo ? toSwells(repo, since) : []))
    .sort((a, b) => b.at - a.at);
}

const FILE = join(tmpdir(), 'c2k-swells-horizon.json');
let cache: { at: number; swells: Swell[] } | null = null;
try {
  cache = JSON.parse(readFileSync(FILE, 'utf8'));
} catch {
  // Nothing saved yet
}
let failedAt = 0;
let inflight: Promise<void> | null = null;

function refresh(token: string) {
  inflight ??= read(token)
    .then((swells) => {
      cache = { at: Date.now(), swells };
      writeFileSync(FILE, JSON.stringify(cache));
    })
    .catch((error: Error) => {
      failedAt = Date.now();
      console.error(`swells: ${error.message}`);
    })
    .finally(() => (inflight = null));
  return inflight;
}

export async function GET() {
  const token = process.env.GITHUB_TOKEN;
  const stale = !cache || Date.now() - cache.at > FRESH;
  if (token && stale && Date.now() - failedAt > BACKOFF) {
    const pending = refresh(token);
    if (!cache) await pending;
  }
  if (!cache) return new Response(null, { status: 503 });
  return new Response(JSON.stringify({ swells: cache.swells } satisfies SwellsResponse), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
