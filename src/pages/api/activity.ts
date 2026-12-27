export const prerender = false;

const GITHUB_USERNAME = 'c2keesey';

interface GHEvent {
  type: string;
  repo: { name: string };
  created_at: string;
  payload?: { head?: string };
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

/** Every answer costs about a dozen GitHub calls, so visitors share one for 10 minutes. */
const FRESH = 10 * 60_000;
let answer: { at: number; body: Promise<Answer> } | null = null;

interface Answer {
  repos: object[];
  private: { repos: number; pushes: number };
  totalPushes: number;
  pushesByDay: number[];
}

const NOTHING: Answer = { repos: [], private: { repos: 0, pushes: 0 }, totalPushes: 0, pushesByDay: [0, 0, 0, 0, 0, 0, 0] };

export async function GET() {
  if (!answer || Date.now() - answer.at > FRESH) answer = { at: Date.now(), body: read() };
  const body = await answer.body;
  // No repos means GitHub did not answer, so ask again next time
  if (body.repos.length === 0) answer = null;
  return json(body);
}

async function read(): Promise<Answer> {
  try {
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
      if (!res.ok) break;
      const batch = await res.json() as GHEvent[];
      if (batch.length === 0) break;
      events.push(...batch);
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
    const seen = new Set<string>();
    const repoNames: Array<{ fullName: string; name: string; head?: string; pushedAt: string }> = [];

    for (const e of events) {
      if (e.type !== 'PushEvent') continue;
      if (new Date(e.created_at).getTime() < cutoff) continue;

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
      if (r.repoData.fork) continue;
      publicRepos.set(r.name, { fullName: r.fullName, name: r.name, description: r.repoData.description ?? '', head: r.head, pushedAt: r.pushedAt });
    }

    // The events feed misses some pushes, so also take public repos by pushed_at.
    const listRes = await fetch(
      `https://api.github.com/users/${GITHUB_USERNAME}/repos?type=owner&sort=pushed&per_page=30`,
      { headers, signal: AbortSignal.timeout(5000) }
    ).catch(() => null);
    const listed = listRes?.ok ? (await listRes.json() as GHRepo[]).filter((r) => r.private === false && !r.fork && !r.archived) : [];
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

    const privateActivity = { repos: privateRepos, pushes: privatePushes };
    return { repos, private: privateActivity, totalPushes, pushesByDay };
  } catch {
    return NOTHING;
  }
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
