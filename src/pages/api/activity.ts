export const prerender = false;

/**
 * The last seven days of pushes: which repos moved, their latest real commit message,
 * and every push with the commits it carried (the home page's swells).
 *
 * Every GitHub call goes through the disk cache in src/lib/gh-cache.ts, and the whole
 * answer is computed at most every ten minutes, in the background, whoever asks: a page
 * view never fans out into GitHub requests. When GitHub can't be asked (rate limit,
 * outage) the last computed answer is served; with none at all, { status: 'unavailable' },
 * which the page shows as "--". An empty week is a claim, and a failed request can't make it.
 */
import { gh, readComputed, writeComputed } from '@/lib/gh-cache';

const GITHUB_USERNAME = 'c2keesey';
const REFRESH = 10 * 60_000;
const DAY = 86_400_000;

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
interface GHRepo {
  description: string | null;
  private?: boolean;
}
interface GHCommit {
  commit: { message: string };
  parents?: unknown[];
}

const ZERO = /^0+$/;
const short = (full: string) => (full.includes('/') ? full.split('/').pop()! : full);

/** Commits a push carried. A push never changes, so its answer is kept for good. */
async function countCommits(e: GHEvent, prevAt: string | undefined): Promise<number | null> {
  const p = e.payload ?? {};
  if (!p.head) return null;
  const r = e.repo.name;
  if (p.before && !ZERO.test(p.before)) {
    const body = await gh<{ total_commits?: number }>(`/repos/${r}/compare/${p.before}...${p.head}`, { ttl: Infinity });
    if (typeof body?.total_commits === 'number') return body.total_commits;
  }
  if (!prevAt) return null;
  const list = await gh<unknown[]>(`/repos/${r}/commits?sha=${p.head}&since=${encodeURIComponent(prevAt)}&per_page=100`, { ttl: Infinity });
  return Array.isArray(list) && list.length > 0 ? list.length : null;
}

/** The newest commit at `head` that isn't a merge: what was actually worked on. */
async function latestMessage(full: string, head: string | undefined): Promise<string> {
  if (!head) return '';
  const list = await gh<GHCommit[]>(`/repos/${full}/commits?sha=${head}&per_page=20`, { ttl: Infinity });
  const real = list?.find((c) => (c.parents?.length ?? 1) < 2 && !/^Merge (remote-tracking )?(branch|pull request|tag)/.test(c.commit.message));
  return real?.commit.message.split('\n')[0] ?? '';
}

async function compute() {
  const cutoff = Date.now() - 7 * DAY;
  const events: GHEvent[] = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await gh<GHEvent[]>(`/users/${GITHUB_USERNAME}/events?per_page=100&page=${page}`, { ttl: REFRESH });
    if (!batch) {
      if (page === 1) return null; // GitHub can't be asked: no answer, not an empty one
      break;
    }
    if (batch.length === 0) break;
    events.push(...batch);
    if (new Date(batch[batch.length - 1].created_at).getTime() < cutoff) break;
  }

  // pushes per day, [6 days ago … today]
  let totalPushes = 0;
  const pushesByDay = [0, 0, 0, 0, 0, 0, 0];
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const inWindow = events.filter((e) => e.type === 'PushEvent' && new Date(e.created_at).getTime() >= cutoff);
  for (const e of inWindow) {
    totalPushes++;
    const d = new Date(e.created_at);
    const daysAgo = Math.floor((todayStart - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / DAY);
    pushesByDay[6 - Math.min(daysAgo, 6)]++;
  }

  // one row per repo that moved, newest push first
  const seen = new Set<string>();
  const repoNames: Array<{ fullName: string; name: string; head?: string; pushedAt: string }> = [];
  for (const e of inWindow) {
    const name = short(e.repo.name);
    if (seen.has(name)) continue;
    seen.add(name);
    repoNames.push({ fullName: e.repo.name, name, head: e.payload?.head, pushedAt: e.created_at });
  }
  if (repoNames.length === 0) {
    const push = events.find((e) => e.type === 'PushEvent');
    if (push) repoNames.push({ fullName: push.repo.name, name: short(push.repo.name), head: push.payload?.head, pushedAt: push.created_at });
  }

  const repos = [];
  for (const r of repoNames) {
    const meta = await gh<GHRepo>(`/repos/${r.fullName}`, { ttl: DAY });
    const isPrivate = meta?.private ?? true; // unknown visibility stays private
    const hide = isPrivate || HIDE_COMMITS.has(r.name);
    repos.push({
      name: r.name,
      url: URL_OVERRIDES[r.name] ?? (isPrivate ? '#' : `https://github.com/${r.fullName}`),
      description: meta?.description ?? '',
      lastCommit: hide ? '' : await latestMessage(r.fullName, r.head),
      pushedAt: r.pushedAt,
      private: isPrivate,
    });
  }

  // every push in the window, with what it carried; counted a few at a time, kept for good
  const privateRepos = new Set(repos.filter((r) => r.private).map((r) => r.name));
  const prevOf = (e: GHEvent) => {
    const t = Date.parse(e.created_at);
    let best: string | undefined;
    for (const o of events) {
      if (o.type !== 'PushEvent' || o === e || o.repo.name !== e.repo.name || o.payload?.ref !== e.payload?.ref) continue;
      const ot = Date.parse(o.created_at);
      if (ot < t && (!best || ot > Date.parse(best))) best = o.created_at;
    }
    return best;
  };
  const list = inWindow.slice(0, 300);
  const counts = new Array<number | null>(list.length).fill(null);
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const k = i++;
      counts[k] = await countCommits(list[k], prevOf(list[k])).catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const pushes = list.map((e, k) => {
    const name = short(e.repo.name);
    return { repo: name, at: e.created_at, private: privateRepos.has(name) || !seen.has(name), commits: counts[k] };
  });

  return { repos, totalPushes, pushesByDay, pushes };
}

let running: Promise<unknown> | null = null;
function refresh() {
  running ??= compute()
    .then(async (v) => {
      if (v) await writeComputed('activity', v);
      return v;
    })
    .catch(() => null)
    .finally(() => (running = null));
  return running;
}

export async function GET() {
  const last = await readComputed<unknown>('activity');
  if (last && Date.now() - last.at < REFRESH) return json(last.value);
  // stale or missing: refresh in the background; serve what we have meanwhile
  const p = refresh();
  if (last) return json(last.value);
  const fresh = await Promise.race([p, new Promise((r) => setTimeout(() => r(null), 9000))]);
  return json(fresh ?? { status: 'unavailable' });
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
