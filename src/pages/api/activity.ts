export const prerender = false;

const GITHUB_USERNAME = 'c2keesey';

// Override URLs for private repos or repos with dedicated websites
const URL_OVERRIDES: Record<string, string> = {
  'maia-analytics': 'https://maia-analytics.com',
};

// Repos that should never show commit messages publicly
const HIDE_COMMITS: Set<string> = new Set(['maia-analytics']);

interface GHEvent {
  type: string;
  repo: { name: string };
  created_at: string;
  payload?: { head?: string; before?: string; ref?: string; push_id?: number };
}

// ── commit counts per push ──
// GitHub stopped sending commit counts in PushEvent payloads, so each push is
// counted from the repo itself: compare before...head, or, when the push
// rewrote history (no common ancestor), the commits on head since the previous
// push to the same ref. A push is immutable, so its count is cached for good.
// Unknown stays null: the page never guesses.
const countCache = new Map<string, number | null>();
const ZERO = /^0+$/;

async function countCommits(
  e: GHEvent,
  prevAt: string | undefined,
  headers: Record<string, string>,
): Promise<number | null> {
  const p = e.payload ?? {};
  if (!p.head) return null;
  const r = e.repo.name;
  if (p.before && !ZERO.test(p.before)) {
    const res = await fetch(`https://api.github.com/repos/${r}/compare/${p.before}...${p.head}`, {
      headers,
      signal: AbortSignal.timeout(4000),
    }).catch(() => null);
    if (res?.ok) {
      const body = (await res.json()) as { total_commits?: number };
      if (typeof body.total_commits === 'number') return body.total_commits;
    }
  }
  if (!prevAt) return null;
  const res = await fetch(
    `https://api.github.com/repos/${r}/commits?sha=${p.head}&since=${encodeURIComponent(prevAt)}&per_page=100`,
    { headers, signal: AbortSignal.timeout(4000) },
  ).catch(() => null);
  if (!res?.ok) return null;
  const list = (await res.json()) as unknown[];
  return Array.isArray(list) && list.length > 0 ? list.length : null;
}

/** Counts for every push, with a time budget: anything still fetching finishes into the cache for the next request. */
async function countAll(pushes: GHEvent[], all: GHEvent[], headers: Record<string, string>, budgetMs = 4500) {
  const key = (e: GHEvent) => String(e.payload?.push_id ?? `${e.repo.name}@${e.payload?.head}`);
  const prevOf = (e: GHEvent) => {
    const t = Date.parse(e.created_at);
    let best: string | undefined;
    for (const o of all) {
      if (o.type !== 'PushEvent' || o === e) continue;
      if (o.repo.name !== e.repo.name || o.payload?.ref !== e.payload?.ref) continue;
      const ot = Date.parse(o.created_at);
      if (ot < t && (!best || ot > Date.parse(best))) best = o.created_at;
    }
    return best;
  };
  const todo = pushes.filter((e) => !countCache.has(key(e)));
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const e = todo[i++];
      const n = await countCommits(e, prevOf(e), headers).catch(() => null);
      countCache.set(key(e), n);
    }
  };
  const run = Promise.all(Array.from({ length: 8 }, worker));
  await Promise.race([run, new Promise((r) => setTimeout(r, budgetMs))]);
  return (e: GHEvent) => countCache.get(key(e)) ?? null;
}

interface GHRepo {
  description: string | null;
}

// The last good answer, kept so a burst of visitors (or GitHub's rate limit) never turns
// into a page that says nothing was pushed. Fresh for 2 minutes; served stale on failure.
let cache: { at: number; body: unknown } | null = null;
const FRESH = 2 * 60_000;

export async function GET() {
  if (cache && Date.now() - cache.at < FRESH) return json(cache.body);
  const res = await build();
  if (res) {
    cache = { at: Date.now(), body: res };
    return json(res);
  }
  if (cache) return json(cache.body);
  return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
}

async function build() {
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
      if (!res.ok) {
        // the first page failing means we know nothing, not that nothing happened
        if (page === 1) return null;
        break;
      }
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

    // If nothing in 24h, fall back to most recent push
    if (repoNames.length === 0) {
      const push = events.find(e => e.type === 'PushEvent');
      if (push) {
        const name = push.repo.name.replace(`${GITHUB_USERNAME}/`, '');
        repoNames.push({ fullName: push.repo.name, name, head: push.payload?.head, pushedAt: push.created_at });
      }
    }

    // Fetch repo descriptions and last commit messages in parallel
    const repos = await Promise.all(repoNames.map(async (r) => {
      const [repoRes, commitRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${r.fullName}`, { headers, signal: AbortSignal.timeout(3000) }).catch(() => null),
        r.head ? fetch(`https://api.github.com/repos/${r.fullName}/commits/${r.head}`, { headers, signal: AbortSignal.timeout(3000) }).catch(() => null) : null,
      ]);

      const repoData = repoRes?.ok ? await repoRes.json() as GHRepo : null;
      const commitData = commitRes?.ok ? await commitRes.json() as { commit: { message: string } } : null;
      const lastCommit = commitData?.commit?.message?.split('\n')[0] ?? '';

      const isPrivate = (repoData as { private?: boolean } | null)?.private ?? false;
      const hideCommit = isPrivate || HIDE_COMMITS.has(r.name);
      return {
        name: r.name,
        url: URL_OVERRIDES[r.name] ?? (isPrivate ? '#' : `https://github.com/${r.fullName}`),
        description: repoData?.description ?? '',
        lastCommit: hideCommit ? '' : lastCommit,
        pushedAt: r.pushedAt,
        private: isPrivate,
      };
    }));

    // Every push in the window, newest first, for the home page's swells.
    // Private repos are marked so the page can leave their names off.
    const privateRepos = new Set(repos.filter((r) => r.private).map((r) => r.name));
    const pushEvents = events
      .filter((e) => e.type === 'PushEvent' && new Date(e.created_at).getTime() >= cutoff)
      .slice(0, 300);
    // Counting needs a token: unauthenticated, GitHub allows 60 calls an hour.
    const commitsOf = token ? await countAll(pushEvents, events, headers) : () => null;
    const pushes = pushEvents.map((e) => {
      const name = e.repo.name.includes('/') ? e.repo.name.split('/').pop()! : e.repo.name;
      return {
        repo: name,
        at: e.created_at,
        private: privateRepos.has(name) || !seen.has(name),
        commits: commitsOf(e),
      };
    });

    return { repos, totalPushes, pushesByDay, pushes };
  } catch {
    return null;
  }
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
