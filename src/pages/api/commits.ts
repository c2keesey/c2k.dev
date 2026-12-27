export const prerender = false;

import { cached, lastAnswer } from '@/lib/gh-cache';

/**
 * Every commit of the last eight days, across every branch, as a time and a repo.
 *
 * Private repos count but are never named. MAIA's work is left out entirely, and so
 * are forks, merges and commits by bots. A repo is read again only when it has been
 * pushed to, so a quiet hour costs one small query.
 */
const OWNER = 'c2keesey';
const TTL = 10 * 60_000;
const WINDOW = 8.2 * 24 * 60 * 60_000;
const PAGE = 100;
/** Leave this much of the token's hourly budget for everything else that uses it */
const RESERVE = 1000;

/** [minutes since the epoch, index into `names` or -1 for a private repo] */
export type CommitMark = [minute: number, name: number];
export interface CommitsResponse {
  names: string[];
  commits: CommitMark[];
}

interface Repo {
  name: string;
  isPrivate: boolean;
  isFork: boolean;
  pushedAt: string;
}
interface History {
  pageInfo: { hasNextPage: boolean; endCursor: string };
  nodes: {
    oid: string;
    authoredDate: string;
    parents: { totalCount: number };
    author: { user: { login: string } | null } | null;
  }[];
}
interface RepoCommits {
  pushedAt: string;
  /** Epoch seconds, one per commit */
  times: number[];
}
interface Reading {
  repos: Record<string, RepoCommits>;
  response: CommitsResponse;
}

async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { 'User-Agent': 'c2k.dev', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = res.ok ? ((await res.json()) as { data?: T; errors?: unknown }) : null;
  if (!body?.data || body.errors) throw new Error(`GitHub answered ${res.status}`);
  return body.data;
}

const HISTORY = `pageInfo { hasNextPage endCursor }
  nodes { oid authoredDate parents { totalCount } author { user { login } } }`;

async function readRepo(name: string, since: string): Promise<number[]> {
  const { repository } = await graphql<{
    repository: { refs: { nodes: { target: { oid: string; history?: History } }[] } };
  }>(
    `query ($owner: String!, $name: String!, $since: GitTimestamp!) {
      repository(owner: $owner, name: $name) {
        refs(refPrefix: "refs/heads/", first: 100) {
          nodes { target { oid ... on Commit { history(first: ${PAGE}, since: $since) { ${HISTORY} } } } }
        }
      }
    }`,
    { owner: OWNER, name, since },
  );

  // A rebased commit gets a new id but keeps the moment it was written, so the
  // moment is what makes a commit distinct.
  const times = new Set<number>();
  const keep = (history: History) => {
    for (const c of history.nodes) {
      if (c.parents.totalCount > 1 || c.author?.user?.login !== OWNER) continue;
      times.add(Math.floor(Date.parse(c.authoredDate) / 1000));
    }
  };

  for (const { target } of repository.refs.nodes) {
    let history = target.history;
    if (!history) continue;
    keep(history);
    for (let page = 1; page < 6 && history.pageInfo.hasNextPage; page++) {
      const more: { repository: { object: { history: History } } } = await graphql(
        `query ($owner: String!, $name: String!, $oid: GitObjectID!, $since: GitTimestamp!, $after: String!) {
          repository(owner: $owner, name: $name) {
            object(oid: $oid) { ... on Commit { history(first: ${PAGE}, since: $since, after: $after) { ${HISTORY} } } }
          }
        }`,
        { owner: OWNER, name, oid: target.oid, since, after: history.pageInfo.endCursor },
      );
      history = more.repository.object.history;
      keep(history);
    }
  }
  return [...times];
}

async function read(): Promise<Reading> {
  const cutoff = Date.now() - WINDOW;
  const { rateLimit, user } = await graphql<{
    rateLimit: { remaining: number };
    user: { repositories: { nodes: Repo[] } };
  }>(
    `query ($owner: String!) {
      rateLimit { remaining }
      user(login: $owner) {
        repositories(first: 60, ownerAffiliations: OWNER, orderBy: { field: PUSHED_AT, direction: DESC }) {
          nodes { name isPrivate isFork pushedAt }
        }
      }
    }`,
    { owner: OWNER },
  );
  if (rateLimit.remaining < RESERVE) throw new Error('GitHub budget is low');

  const before = lastAnswer<Reading>('commits')?.repos ?? {};
  const recent = user.repositories.nodes.filter(
    (r) => !r.isFork && !/maia/i.test(r.name) && Date.parse(r.pushedAt) >= cutoff,
  );
  const since = new Date(cutoff).toISOString();
  const repos: Record<string, RepoCommits> = {};
  const queue = [...recent];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let r = queue.shift(); r; r = queue.shift()) {
        const known = before[r.name];
        repos[r.name] =
          known?.pushedAt === r.pushedAt
            ? known
            : { pushedAt: r.pushedAt, times: await readRepo(r.name, since) };
      }
    }),
  );

  const names: string[] = [];
  const commits: CommitMark[] = [];
  for (const r of recent) {
    const times = repos[r.name].times.filter((t) => t * 1000 >= cutoff);
    if (times.length === 0) continue;
    const name = r.isPrivate ? -1 : names.push(r.name) - 1;
    for (const t of times) commits.push([Math.floor(t / 60), name]);
  }
  commits.sort((a, b) => b[0] - a[0]);
  return { repos, response: { names, commits } };
}

export async function GET() {
  try {
    const { response } = await cached('commits', TTL, read);
    return Response.json(response, { headers: { 'Cache-Control': 'public, max-age=120' } });
  } catch {
    return Response.json(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
