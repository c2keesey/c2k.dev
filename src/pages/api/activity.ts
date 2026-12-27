import { cached } from '@/lib/cached';
import { isCompany } from '@/lib/company';

export const prerender = false;

const GITHUB_USERNAME = 'c2keesey';

interface GHEvent {
  type: string;
  repo: { name: string };
  created_at: string;
  payload?: { head?: string; ref?: string };
}

interface GHRepo {
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  fork: boolean;
  archived: boolean;
  pushed_at: string;
}

interface GHCommit {
  commit: { message: string };
}

interface PublicRepo {
  fullName: string;
  name: string;
  description: string;
  head?: string;
  pushedAt: string;
}

const MAX_REPOS = 4;

/** Personal and company repos, without the refs an issue tracker keeps its data on. */
function isOwnWork(e: GHEvent) {
  const [owner] = e.repo.name.split('/');
  return (owner === GITHUB_USERNAME || isCompany(owner)) && !e.payload?.ref?.includes('__dolt');
}

async function readActivity() {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev' };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

  // Paginate events API (up to 10 pages, 100 per page) to cover the full 7-day window
  const events: GHEvent[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      `https://api.github.com/users/${GITHUB_USERNAME}/events?per_page=100&page=${page}`,
      { signal: AbortSignal.timeout(5000), headers }
    );
    if (!res.ok) {
      if (page === 1) throw new Error(`GitHub ${res.status}`);
      break;
    }
    const batch = await res.json() as GHEvent[];
    if (batch.length === 0) break;
    events.push(...batch.filter(isOwnWork));
    // Stop if we've reached events older than our cutoff
    const oldest = new Date(batch[batch.length - 1].created_at).getTime();
    if (oldest < cutoff) break;
  }

  // Compute activity metrics: count pushes per day (GitHub Events API doesn't expose commit counts)
  let totalPushes = 0;
  const pushesByDay = [0, 0, 0, 0, 0, 0, 0]; // [6 days ago ... today]
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  for (const e of events) {
    if (e.type !== 'PushEvent') continue;
    const ts = new Date(e.created_at).getTime();
    if (ts < cutoff) continue;
    totalPushes++;
    const evtDate = new Date(e.created_at);
    const evtDayStart = new Date(evtDate.getFullYear(), evtDate.getMonth(), evtDate.getDate()).getTime();
    const daysAgo = Math.floor((todayStart - evtDayStart) / (24 * 60 * 60 * 1000));
    const idx = 6 - Math.min(daysAgo, 6);
    pushesByDay[idx]++;
  }

  // Collect unique repos from push events in last week
  // Company pushes are only ever counted; their repos are not looked up
  let companyPushes = 0;
  let companyPushedAt = '';
  const seen = new Set<string>();
  const repoNames: Array<{ fullName: string; name: string; head?: string; pushedAt: string }> = [];

  for (const e of events) {
    if (e.type !== 'PushEvent') continue;
    if (new Date(e.created_at).getTime() < cutoff) continue;
    if (isCompany(e.repo.name)) {
      companyPushes++;
      if (e.created_at > companyPushedAt) companyPushedAt = e.created_at;
      continue;
    }

    const name = e.repo.name.includes('/') ? e.repo.name.split('/').pop()! : e.repo.name;
    if (seen.has(name)) continue;
    seen.add(name);
    repoNames.push({ fullName: e.repo.name, name, head: e.payload?.head, pushedAt: e.created_at });
  }

  // Classify each pushed repo. A failed lookup counts as private: the events
  // feed is authenticated and includes private repos, so never name a repo we
  // could not confirm is public.
  const pushCount = new Map<string, number>();
  for (const e of events) {
    if (e.type !== 'PushEvent' || new Date(e.created_at).getTime() < cutoff) continue;
    pushCount.set(e.repo.name, (pushCount.get(e.repo.name) ?? 0) + 1);
  }

  const classified = await Promise.all(repoNames.map(async (r) => {
    const repoRes = await fetch(`https://api.github.com/repos/${r.fullName}`, { headers, signal: AbortSignal.timeout(3000) }).catch(() => null);
    const repoData = repoRes?.ok ? await repoRes.json() as GHRepo : null;
    return { ...r, repoData };
  }));

  const publicRepos = new Map<string, PublicRepo>();
  let privateRepos = 0;
  let privatePushes = 0;
  for (const r of classified) {
    if (r.repoData?.private !== false) {
      privateRepos++;
      privatePushes += pushCount.get(r.fullName) ?? 0;
      continue;
    }
    if (r.repoData.fork || isCompany(r.repoData.description)) continue;
    publicRepos.set(r.name, { fullName: r.fullName, name: r.name, description: r.repoData.description ?? '', head: r.head, pushedAt: r.pushedAt });
  }

  // The events feed misses some pushes, so also take public repos by pushed_at.
  const listRes = await fetch(
    `https://api.github.com/users/${GITHUB_USERNAME}/repos?type=owner&sort=pushed&per_page=30`,
    { headers, signal: AbortSignal.timeout(5000) }
  ).catch(() => null);
  const listed = listRes?.ok ? (await listRes.json() as GHRepo[]).filter((r) => r.private === false && !r.fork && !r.archived && !isCompany(r.name, r.description)) : [];
  for (const r of listed) {
    if (publicRepos.has(r.name)) continue;
    if (new Date(r.pushed_at).getTime() >= cutoff) {
      publicRepos.set(r.name, { fullName: r.full_name, name: r.name, description: r.description ?? '', pushedAt: r.pushed_at });
    }
  }

  // Quiet public week: show the most recent public repo rather than nothing.
  if (publicRepos.size === 0 && listed.length > 0) {
    const r = listed[0];
    publicRepos.set(r.name, { fullName: r.full_name, name: r.name, description: r.description ?? '', pushedAt: r.pushed_at });
  }

  const chosen = [...publicRepos.values()]
    .sort((a, b) => b.pushedAt.localeCompare(a.pushedAt))
    .slice(0, MAX_REPOS);

  const repos = await Promise.all(chosen.map(async (r) => {
    const commitUrl = r.head
      ? `https://api.github.com/repos/${r.fullName}/commits/${r.head}`
      : `https://api.github.com/repos/${r.fullName}/commits?per_page=1`;
    const commitRes = await fetch(commitUrl, { headers, signal: AbortSignal.timeout(3000) }).catch(() => null);
    const raw = commitRes?.ok ? await commitRes.json() as GHCommit | GHCommit[] : null;
    const commit = Array.isArray(raw) ? raw[0] : raw;
    return {
      name: r.name,
      url: `https://github.com/${r.fullName}`,
      description: r.description,
      lastCommit: commit?.commit?.message?.split('\n')[0] ?? '',
      pushedAt: r.pushedAt,
    };
  }));

  return {
    repos,
    company: { pushes: companyPushes, pushedAt: companyPushedAt },
    private: { repos: privateRepos, pushes: privatePushes },
    totalPushes,
    pushesByDay,
  };
}

const NOTHING: Awaited<ReturnType<typeof readActivity>> = {
  repos: [],
  company: { pushes: 0, pushedAt: '' },
  private: { repos: 0, pushes: 0 },
  totalPushes: 0,
  pushesByDay: [0, 0, 0, 0, 0, 0, 0],
};

// One reading is some twenty requests, so everyone shares it
const activity = cached('activity-v2', { ttl: 10 * 60_000 }, readActivity);

export async function GET() {
  const answer = await activity();
  return new Response(JSON.stringify(answer?.value ?? NOTHING), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': answer ? 'public, max-age=300' : 'no-store',
    },
  });
}
