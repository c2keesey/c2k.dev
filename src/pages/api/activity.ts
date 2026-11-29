export const prerender = false;

import { gh, ghHeaders, githubBlocked, store } from '@/lib/gh-cache';
import { PROJECTS } from '@/data/projects';

// repo names the site already shows in public; any other private repo is reported unnamed
const NAMED = new Set(PROJECTS.map((p) => p.repo).filter(Boolean) as string[]);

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
const countCache = store<number | null>('push-counts');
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
    const res = await gh(`https://api.github.com/repos/${r}/compare/${p.before}...${p.head}`, headers, 4000);
    if (res?.ok) {
      const body = (await res.json()) as { total_commits?: number };
      if (typeof body.total_commits === 'number') return body.total_commits;
    }
  }
  if (!prevAt) return null;
  const res = await gh(`https://api.github.com/repos/${r}/commits?sha=${p.head}&since=${encodeURIComponent(prevAt)}&per_page=100`, headers, 4000);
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
      // only a real count is remembered for good; a refusal is asked again next time
      if (n !== null || !githubBlocked()) countCache.set(key(e), n);
    }
  };
  const run = Promise.all(Array.from({ length: 8 }, worker));
  await Promise.race([run, new Promise((r) => setTimeout(r, budgetMs))]);
  return (e: GHEvent) => countCache.get(key(e)) ?? null;
}

/**
 * The whole reading is cached (memory and disk) and refreshed at most every ten
 * minutes, by one request at a time; visitors never fan out to GitHub. Per-repo details
 * are cached for a day, commit messages and counts forever (a pushed commit never
 * changes). If GitHub refuses, the last reading up to a day old is served; past that the
 * page gets a 503 and shows "--", never an empty week.
 */
const FRESH = 10 * 60_000;
const STALE_LIMIT = 24 * 60 * 60_000;
const snapshot = store<{ at: number; body: unknown }>('activity');
const repoMeta = store<{ at: number; private: boolean; description: string | null }>('repo-meta');
const commitMsg = store<string>('commit-messages');
let inflight: Promise<unknown | null> | null = null;

export async function GET() {
  const last = snapshot.get('last');
  if (last && Date.now() - last.at < FRESH) return json(last.body);
  inflight ??= read().finally(() => (inflight = null));
  const body = await inflight;
  if (body) return json(body);
  const stale = snapshot.get('last');
  if (stale && Date.now() - stale.at < STALE_LIMIT) return json(stale.body);
  return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
}

/** the newest commit on `head` that isn't a merge, first line only */
async function lastMessage(fullName: string, head: string, headers: Record<string, string>) {
  const k = `${fullName}@${head}`;
  if (commitMsg.has(k)) return commitMsg.get(k)!;
  const res = await gh(`https://api.github.com/repos/${fullName}/commits?sha=${head}&per_page=10`, headers, 3000);
  if (!res?.ok) return '';
  const list = (await res.json().catch(() => [])) as Array<{ parents?: unknown[]; commit?: { message?: string } }>;
  const c = list.find((x) => (x.parents?.length ?? 1) <= 1);
  const msg = c?.commit?.message?.split('\n')[0] ?? '';
  commitMsg.set(k, msg);
  return msg;
}

async function meta(fullName: string, headers: Record<string, string>) {
  const m = repoMeta.get(fullName);
  if (m && Date.now() - m.at < STALE_LIMIT) return m;
  const res = await gh(`https://api.github.com/repos/${fullName}`, headers, 3000);
  if (!res?.ok) return m ?? null;
  const d = (await res.json().catch(() => null)) as { private?: boolean; description?: string | null } | null;
  if (!d) return m ?? null;
  const v = { at: Date.now(), private: d.private ?? false, description: d.description ?? null };
  repoMeta.set(fullName, v);
  return v;
}

async function read(): Promise<unknown | null> {
  try {
    if (githubBlocked()) return null;
    const headers = ghHeaders();
    const token = process.env.GITHUB_TOKEN;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

    // Paginate events API (up to 10 pages, 100 per page) to cover the full 7-day window
    const events: GHEvent[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await gh(`https://api.github.com/users/${GITHUB_USERNAME}/events?per_page=100&page=${page}`, headers);
      // a failed first page means no reading at all, not a quiet week
      if (!res?.ok) {
        if (page === 1) return null;
        break;
      }
      const batch = (await res.json()) as GHEvent[];
      if (batch.length === 0) break;
      events.push(...batch);
      const oldest = new Date(batch[batch.length - 1].created_at).getTime();
      if (oldest < cutoff) break;
    }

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
      pushesByDay[6 - Math.min(daysAgo, 6)]++;
    }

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
    if (repoNames.length === 0) {
      const push = events.find((e) => e.type === 'PushEvent');
      if (push) {
        const name = push.repo.name.replace(`${GITHUB_USERNAME}/`, '');
        repoNames.push({ fullName: push.repo.name, name, head: push.payload?.head, pushedAt: push.created_at });
      }
    }

    const repos = await Promise.all(
      repoNames.map(async (r) => {
        const m = await meta(r.fullName, headers);
        // unknown visibility is treated as private: a name never leaks on a guess
        const isPrivate = m ? m.private : true;
        const hideCommit = isPrivate || HIDE_COMMITS.has(r.name);
        const lastCommit = !hideCommit && r.head ? await lastMessage(r.fullName, r.head, headers) : '';
        return {
          name: r.name,
          url: URL_OVERRIDES[r.name] ?? (isPrivate ? '#' : `https://github.com/${r.fullName}`),
          description: m?.description ?? '',
          lastCommit,
          pushedAt: r.pushedAt,
          private: isPrivate,
        };
      }),
    );

    const privateRepos = new Set(repos.filter((r) => r.private).map((r) => r.name));
    const pushEvents = events.filter((e) => e.type === 'PushEvent' && new Date(e.created_at).getTime() >= cutoff).slice(0, 300);
    const commitsOf = token ? await countAll(pushEvents, events, headers) : () => null;
    const pushes = pushEvents.map((e) => {
      const name = e.repo.name.includes('/') ? e.repo.name.split('/').pop()! : e.repo.name;
      return { repo: name, at: e.created_at, private: privateRepos.has(name) || !seen.has(name), commits: commitsOf(e) };
    });

    // private repos leave the server unnamed unless projects.ts already names them
    const hide = (name: string, priv: boolean) => (priv && !NAMED.has(name) ? 'private' : name);
    const body = {
      repos: repos.map((r) => ({ ...r, name: hide(r.name, r.private), description: r.private ? '' : r.description })),
      totalPushes,
      pushesByDay,
      pushes: pushes.map((p) => ({ ...p, repo: hide(p.repo, p.private) })),
    };
    snapshot.set('last', { at: Date.now(), body });
    return body;
  } catch {
    return null;
  }
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
