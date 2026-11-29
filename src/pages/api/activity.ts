export const prerender = false;

import { FOREVER, gh, rateLimited } from '@/lib/gh-cache';

const GITHUB_USERNAME = 'c2keesey';

// Override URLs for private repos or repos with dedicated websites
const URL_OVERRIDES: Record<string, string> = {
  'maia-analytics': 'https://maia-analytics.com',
};

// Repos that should never show commit messages publicly
const HIDE_COMMITS: Set<string> = new Set(['maia-analytics']);

const MIN = 60_000;
const HOUR = 60 * MIN;

interface GHEvent {
  type: string;
  repo: { name: string };
  created_at: string;
  payload?: { head?: string; before?: string; ref?: string; push_id?: number };
}
interface GHCommit { sha: string; parents?: unknown[]; commit: { message: string } }

/*
 * Every GitHub call goes through the on-disk cache in lib/gh-cache: the event feed for
 * five minutes, repo metadata for a day, and anything addressed by a commit SHA (a
 * compare, a commit, the commits behind a head) forever, since those never change. So a
 * request costs at most a page or two of events plus whatever pushes are new since the
 * last one; nothing fans out per visitor.
 */

/** Commits a push carried: compare before...head, or, when the push rewrote history,
 * the commits on head since the previous push to the same ref. Unknown stays null. */
async function countCommits(e: GHEvent, prevAt: string | undefined): Promise<number | null> {
  const p = e.payload ?? {};
  if (!p.head) return null;
  const r = e.repo.name;
  if (p.before && !/^0+$/.test(p.before)) {
    const res = await gh<{ total_commits?: number }>(`https://api.github.com/repos/${r}/compare/${p.before}...${p.head}`, FOREVER, 4000);
    if (res?.status === 200 && typeof res.body?.total_commits === 'number') return res.body.total_commits;
  }
  if (!prevAt) return null;
  const res = await gh<unknown[]>(`https://api.github.com/repos/${r}/commits?sha=${p.head}&since=${encodeURIComponent(prevAt)}&per_page=100`, FOREVER, 4000);
  return res?.status === 200 && Array.isArray(res.body) && res.body.length > 0 ? res.body.length : null;
}

/** The newest commit on a head that isn't a merge: "currently building" says what was built. */
async function lastWork(fullName: string, head: string): Promise<string> {
  const one = await gh<GHCommit>(`https://api.github.com/repos/${fullName}/commits/${head}`, FOREVER, 3000);
  if (one?.status === 200 && one.body && (one.body.parents?.length ?? 1) <= 1) return one.body.commit.message.split('\n')[0];
  const list = await gh<GHCommit[]>(`https://api.github.com/repos/${fullName}/commits?sha=${head}&per_page=10`, FOREVER, 3000);
  const c = Array.isArray(list?.body) ? list!.body.find((x) => (x.parents?.length ?? 1) <= 1 && !/^Merge /.test(x.commit.message)) : undefined;
  return c ? c.commit.message.split('\n')[0] : '';
}

export async function GET() {
  const cutoff = Date.now() - 7 * 24 * HOUR;

  // the feed, newest first; stop once a page reaches past the window
  const events: GHEvent[] = [];
  let fresh = false;
  for (let page = 1; page <= 10; page++) {
    const res = await gh<GHEvent[]>(`https://api.github.com/users/${GITHUB_USERNAME}/events?per_page=100&page=${page}`, 5 * MIN);
    if (!res || res.status !== 200 || !Array.isArray(res.body)) break;
    if (page === 1) fresh = true;
    const batch = res.body;
    if (batch.length === 0) break;
    events.push(...batch);
    if (Date.parse(batch[batch.length - 1].created_at) < cutoff) break;
  }
  // nothing at all from GitHub (rate limit spent, network down, never cached): say so,
  // rather than claim a quiet week
  if (!fresh) {
    // (200 with an explicit status, so a browser console doesn't log a fault for a known state)
    return new Response(JSON.stringify({ status: 'unavailable', rateLimited: rateLimited() }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  }

  const pushEvents = events.filter((e) => e.type === 'PushEvent' && Date.parse(e.created_at) >= cutoff);

  const pushesByDay = [0, 0, 0, 0, 0, 0, 0]; // [6 days ago ... today]
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const e of pushEvents) {
    const d = new Date(e.created_at);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    pushesByDay[6 - Math.min(Math.floor((todayStart - dayStart) / (24 * HOUR)), 6)]++;
  }

  // one entry per repo pushed this week (or the most recent push, if the week was quiet)
  const seen = new Set<string>();
  const repoNames: Array<{ fullName: string; name: string; head?: string; pushedAt: string }> = [];
  for (const e of pushEvents) {
    const name = e.repo.name.split('/').pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    repoNames.push({ fullName: e.repo.name, name, head: e.payload?.head, pushedAt: e.created_at });
  }
  if (repoNames.length === 0) {
    const push = events.find((e) => e.type === 'PushEvent');
    if (push) repoNames.push({ fullName: push.repo.name, name: push.repo.name.split('/').pop()!, head: push.payload?.head, pushedAt: push.created_at });
  }

  const repos = await Promise.all(
    repoNames.map(async (r) => {
      const meta = await gh<{ description: string | null; private?: boolean }>(`https://api.github.com/repos/${r.fullName}`, 24 * HOUR, 3000);
      const isPrivate = meta?.status === 200 ? Boolean(meta.body?.private) : true; // unknown → treat as private
      const hide = isPrivate || HIDE_COMMITS.has(r.name);
      return {
        name: r.name,
        url: URL_OVERRIDES[r.name] ?? (isPrivate ? '#' : `https://github.com/${r.fullName}`),
        description: meta?.status === 200 ? meta.body?.description ?? '' : '',
        lastCommit: hide || !r.head ? '' : await lastWork(r.fullName, r.head).catch(() => ''),
        pushedAt: r.pushedAt,
        private: isPrivate,
      };
    }),
  );

  // commit counts: cached forever per push, so only new pushes cost anything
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
  const list = pushEvents.slice(0, 300);
  const counts = new Map<GHEvent, number | null>();
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const e = list[i++];
      counts.set(e, await countCommits(e, prevOf(e)).catch(() => null));
    }
  };
  await Promise.race([Promise.all(Array.from({ length: 6 }, worker)), new Promise((r) => setTimeout(r, 4500))]);

  const pushes = list.map((e) => {
    const name = e.repo.name.split('/').pop()!;
    return { repo: name, at: e.created_at, private: privateRepos.has(name) || !seen.has(name), commits: counts.get(e) ?? null };
  });

  return new Response(JSON.stringify({ repos, totalPushes: pushEvents.length, pushesByDay, pushes }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
