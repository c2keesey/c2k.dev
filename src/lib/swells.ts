import { cached } from './cached';
import { DAY, TRAVEL, type Swell } from './voyage';

/** Far enough back that the sea is already full a week ago */
const WINDOW = 2 * TRAVEL + DAY;
const MAX_COMMITS = 10;
const SITTING = 1.5 * 3_600_000;

const OWNER = 'c2keesey';

interface RepoCommits {
  pushedAt: string;
  private: boolean;
  /** ms. A rebase keeps this time, so a commit on several branches counts once. */
  commits: number[];
}

type Commits = Record<string, RepoCommits>;

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('no GITHUB_TOKEN');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'node' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = res.ok ? await res.json() : null;
  if (!body?.data) throw new Error(`GitHub ${res.status} ${body?.errors?.[0]?.type ?? ''}`);
  return body.data;
}

const REPOS = `query($owner: String!) {
  user(login: $owner) {
    repositories(first: 60, ownerAffiliations: OWNER, isFork: false, orderBy: {field: PUSHED_AT, direction: DESC}) {
      nodes { name description isPrivate pushedAt }
    }
  }
}`;

const HISTORY = `fragment H on Commit {
  history(first: 100, since: $since) {
    pageInfo { hasNextPage endCursor }
    nodes { authoredDate parents { totalCount } }
  }
}
query($owner: String!, $name: String!, $since: GitTimestamp!) {
  repository(owner: $owner, name: $name) {
    main: defaultBranchRef { target { ...H } }
    refs(refPrefix: "refs/heads/", first: 50, orderBy: {field: TAG_COMMIT_DATE, direction: DESC}) {
      nodes { name target { ...H } }
    }
  }
}`;

const MORE = `query($owner: String!, $name: String!, $since: GitTimestamp!, $after: String!) {
  repository(owner: $owner, name: $name) {
    main: defaultBranchRef { target { ... on Commit {
      history(first: 100, since: $since, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { authoredDate parents { totalCount } }
      }
    } } }
  }
}`;

interface History {
  pageInfo: { hasNextPage: boolean; endCursor: string };
  nodes: { authoredDate: string; parents: { totalCount: number } }[];
}
interface Ref {
  name?: string;
  target: { history?: History };
}

/** Commits on any branch, each counted once. Merges are not work. */
async function readRepo(name: string, since: string): Promise<number[]> {
  const commits = new Set<number>();
  const keep = (history?: History) => {
    for (const c of history?.nodes ?? []) {
      if (c.parents.totalCount < 2) commits.add(Date.parse(c.authoredDate));
    }
  };
  const vars = { owner: OWNER, name, since };
  const { repository } = await graphql<{
    repository: { main: Ref | null; refs: { nodes: Ref[] } };
  }>(HISTORY, vars);
  for (const ref of repository.refs.nodes) {
    // Issue-tracker data travels on its own refs
    if (!ref.name?.startsWith('__dolt')) keep(ref.target.history);
  }
  let page = repository.main?.target.history;
  keep(page);
  for (let i = 0; page?.pageInfo.hasNextPage && i < 5; i++) {
    const next = await graphql<{ repository: { main: Ref } }>(MORE, {
      ...vars,
      after: page.pageInfo.endCursor,
    });
    page = next.repository.main.target.history;
    keep(page);
  }
  return [...commits];
}

/** Personal repos only: MAIA's work belongs to the company and is never read. */
const isMaia = (r: { name: string; description: string | null }) =>
  /maia/i.test(`${r.name} ${r.description ?? ''}`);

// A refresh is one request, plus one for each repo pushed since the last one
const readCommits = cached<Commits>('commits', { ttl: 20 * 60_000 }, async (previous) => {
  const cutoff = Date.now() - WINDOW;
  const { user } = await graphql<{
    user: {
      repositories: {
        nodes: { name: string; description: string | null; isPrivate: boolean; pushedAt: string }[];
      };
    };
  }>(REPOS, { owner: OWNER });

  const recent = user.repositories.nodes.filter(
    (r) => Date.parse(r.pushedAt) >= cutoff && !isMaia(r),
  );
  const since = new Date(cutoff).toISOString();
  const read = await Promise.all(
    recent.map(async ({ name, pushedAt, isPrivate }) => {
      const before = previous?.[name];
      const commits =
        before?.pushedAt === pushedAt ? before.commits : await readRepo(name, since);
      return [name, { pushedAt, private: isPrivate, commits }] as const;
    }),
  );
  return Object.fromEntries(read);
});

/** Commits close together become one swell, up to ten to a swell. Oldest first. */
function group(commits: Commits): Swell[] {
  const cutoff = Date.now() - WINDOW;
  const byName = new Map<string | null, number[]>();
  for (const [name, repo] of Object.entries(commits)) {
    const key = repo.private ? null : name;
    const times = repo.commits.filter((t) => t > cutoff && t <= Date.now());
    byName.set(key, [...(byName.get(key) ?? []), ...times]);
  }
  const swells: Swell[] = [];
  for (const [repo, times] of byName) {
    let open: Swell | null = null;
    for (const t of times.sort((a, b) => a - b)) {
      if (open && open.commits < MAX_COMMITS && t - open.at < SITTING) {
        open.at = t;
        open.commits++;
      } else {
        open = { from: t, at: t, commits: 1, repo };
        swells.push(open);
      }
    }
  }
  return swells.sort((a, b) => a.at - b.at);
}

export async function readSwells(): Promise<Swell[] | null> {
  const answer = await readCommits();
  return answer && group(answer.value);
}
