import { cached } from './cached';
import { COMPANY, isCompany } from './company';
import { DAY, TRAVEL, type Swell } from './voyage';

/** Far enough back that the sea is already full a week ago */
const WINDOW = 2 * TRAVEL + DAY;
const MAX_COMMITS = 10;
const SITTING = 1.5 * 3_600_000;

interface RepoCommits {
  pushedAt: string;
  /** What the page may call it: a public repo's name, the company, or null */
  label: string | null;
  /** ms. A rebase keeps this time, so a commit on several branches counts once. */
  commits: number[];
}

/** By GitHub's opaque id, so no private name is written to disk */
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

const REPOS = `fragment R on RepositoryConnection {
  nodes { id name description isPrivate pushedAt owner { login } }
}
{
  viewer {
    id
    own: repositories(first: 60, ownerAffiliations: OWNER, isFork: false, orderBy: {field: PUSHED_AT, direction: DESC}) { ...R }
    orgs: repositories(first: 60, affiliations: ORGANIZATION_MEMBER, ownerAffiliations: ORGANIZATION_MEMBER, isFork: false, orderBy: {field: PUSHED_AT, direction: DESC}) { ...R }
  }
}`;

const HISTORY = `fragment H on Commit {
  history(first: 100, since: $since, author: $author) {
    pageInfo { hasNextPage endCursor }
    nodes { authoredDate parents { totalCount } author { user { id } } }
  }
}
query($id: ID!, $since: GitTimestamp!, $author: CommitAuthor) {
  node(id: $id) { ... on Repository {
    main: defaultBranchRef { target { ...H } }
    refs(refPrefix: "refs/heads/", first: 50, orderBy: {field: TAG_COMMIT_DATE, direction: DESC}) {
      nodes { name target { ...H } }
    }
  } }
}`;

const MORE = `query($id: ID!, $since: GitTimestamp!, $author: CommitAuthor, $after: String!) {
  node(id: $id) { ... on Repository {
    main: defaultBranchRef { target { ... on Commit {
      history(first: 100, since: $since, author: $author, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { authoredDate parents { totalCount } author { user { id } } }
      }
    } } }
  } }
}`;

interface Repo {
  id: string;
  name: string;
  description: string | null;
  isPrivate: boolean;
  pushedAt: string;
  owner: { login: string };
}
interface History {
  pageInfo: { hasNextPage: boolean; endCursor: string };
  nodes: {
    authoredDate: string;
    parents: { totalCount: number };
    author: { user: { id: string } | null } | null;
  }[];
}
interface Ref {
  name?: string;
  target: { history?: History };
}

/**
 * Commits on any branch, each counted once. Merges are not work. With an `author`, only
 * that person's: a company repo has other people in it.
 */
async function readRepo(id: string, since: string, author?: string): Promise<number[]> {
  const commits = new Set<number>();
  const keep = (history?: History) => {
    for (const c of history?.nodes ?? []) {
      if (c.parents.totalCount > 1 || (author && c.author?.user?.id !== author)) continue;
      commits.add(Date.parse(c.authoredDate));
    }
  };
  const vars = { id, since, author: author ? { id: author } : null };
  const { node } = await graphql<{
    node: { main: Ref | null; refs: { nodes: Ref[] } };
  }>(HISTORY, vars);
  for (const ref of node.refs.nodes) {
    // Issue-tracker data travels on its own refs
    if (!ref.name?.startsWith('__dolt')) keep(ref.target.history);
  }
  let page = node.main?.target.history;
  keep(page);
  for (let i = 0; page?.pageInfo.hasNextPage && i < 5; i++) {
    const next = await graphql<{ node: { main: Ref } }>(MORE, {
      ...vars,
      after: page.pageInfo.endCursor,
    });
    page = next.node.main.target.history;
    keep(page);
  }
  return [...commits];
}

// A refresh is one request, plus one for each repo pushed since the last one
const readCommits = cached<Commits>('commits-v2', { ttl: 20 * 60_000 }, async (previous) => {
  const cutoff = Date.now() - WINDOW;
  const since = new Date(cutoff).toISOString();
  const { viewer } = await graphql<{
    viewer: { id: string; own: { nodes: Repo[] }; orgs: { nodes: Repo[] } };
  }>(REPOS, {});

  // Of the organizations, only the company's repos count
  const repos = [
    ...viewer.own.nodes,
    ...viewer.orgs.nodes.filter((r) => isCompany(r.owner.login)),
  ].filter((r) => Date.parse(r.pushedAt) >= cutoff);

  const read = await Promise.all(
    repos.map(async ({ id, name, description, owner, pushedAt, isPrivate }) => {
      const company = isCompany(owner.login, name, description);
      const label = company ? COMPANY : isPrivate ? null : name;
      const before = previous?.[id];
      const commits =
        before?.pushedAt === pushedAt
          ? before.commits
          : await readRepo(id, since, company ? viewer.id : undefined);
      return [id, { pushedAt, label, commits }] as const;
    }),
  );
  return Object.fromEntries(read);
});

/** Commits close together become one swell, up to ten to a swell. Oldest first. */
function group(commits: Commits): Swell[] {
  const cutoff = Date.now() - WINDOW;
  const byLabel = new Map<string | null, number[]>();
  for (const { label, commits: all } of Object.values(commits)) {
    const times = all.filter((t) => t > cutoff && t <= Date.now());
    byLabel.set(label, [...(byLabel.get(label) ?? []), ...times]);
  }
  const swells: Swell[] = [];
  for (const [repo, times] of byLabel) {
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
