export const prerender = false;

/**
 * The last week of pushes: which repos, how many commits each push carried, and the
 * latest commit message for the public ones.
 *
 * Every GitHub call goes through src/lib/github.ts (disk-cached, rate-limit aware). The
 * whole answer is rebuilt at most every 10 minutes, whatever the traffic; immutable
 * things (a push's commit count, a commit's message) are fetched once, ever. If GitHub
 * can't be asked and nothing is cached, this answers 503 and the page shows "--": a
 * failed fetch is never reported as an empty week.
 */
import { cachedResponse, gh, FOREVER } from '@/lib/github';

const GITHUB_USERNAME = 'c2keesey';
const REBUILD = 10 * 60_000;
const EVENTS_TTL = 9 * 60_000;
const REPO_TTL = 24 * 3_600_000;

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
interface GHCommit {
  sha: string;
  commit: { message: string };
  parents?: unknown[];
}

const ZERO = /^0+$/;

/**
 * Commits a push carried. GitHub stopped sending counts in PushEvent payloads, so count
 * from the repo: compare before...head, or, when the push rewrote history, the commits on
 * head since the previous push to the same ref. A push is immutable, so both are cached
 * forever. Unknown stays null: the page never guesses.
 */
async function countCommits(e: GHEvent, prevAt: string | undefined): Promise<number | null> {
  const p = e.payload ?? {};
  if (!p.head) return null;
  const r = e.repo.name;
  if (p.before && !ZERO.test(p.before)) {
    const res = await gh<{ total_commits?: number }>(`/repos/${r}/compare/${p.before}...${p.head}`, FOREVER);
    if (typeof res.body?.total_commits === 'number') return res.body.total_commits;
  }
  if (!prevAt) return null;
  const res = await gh<unknown[]>(`/repos/${r}/commits?sha=${p.head}&since=${encodeURIComponent(prevAt)}&per_page=100`, FOREVER);
  return Array.isArray(res.body) && res.body.length > 0 ? res.body.length : null;
}

/** the newest commit on head that isn't a merge: "Merge branch …" says nothing about the work */
async function lastWorkCommit(repo: string, head: string): Promise<string> {
  const res = await gh<GHCommit[]>(`/repos/${repo}/commits?sha=${head}&per_page=10`, FOREVER);
  const list = Array.isArray(res.body) ? res.body : [];
  const c = list.find((x) => (x.parents?.length ?? 1) <= 1 && !/^Merge (branch|pull request|remote-tracking)/.test(x.commit.message));
  return c?.commit.message.split('\n')[0] ?? '';
}

async function build() {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

  // up to 10 pages of the public events feed, stopping at the start of the window
  const events: GHEvent[] = [];
  for (let page = 1; page <= 10; page++) {
    const res = await gh<GHEvent[]>(`/users/${GITHUB_USERNAME}/events?per_page=100&page=${page}`, EVENTS_TTL);
    if (!Array.isArray(res.body)) {
      // the first page failing means we know nothing, not that nothing happened
      if (page === 1) return null;
      break;
    }
    if (res.body.length === 0) break;
    events.push(...res.body);
    if (new Date(res.body[res.body.length - 1].created_at).getTime() < cutoff) break;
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
    const d = new Date(e.created_at);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    pushesByDay[6 - Math.min(Math.floor((todayStart - dayStart) / 86_400_000), 6)]++;
  }

  const seen = new Set<string>();
  const repoNames: Array<{ fullName: string; name: string; head?: string; pushedAt: string }> = [];
  for (const e of events) {
    if (e.type !== 'PushEvent' || new Date(e.created_at).getTime() < cutoff) continue;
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
      const meta = await gh<{ description: string | null; private?: boolean }>(`/repos/${r.fullName}`, REPO_TTL);
      const isPrivate = meta.body?.private ?? false;
      const hideCommit = isPrivate || HIDE_COMMITS.has(r.name) || !meta.body;
      const lastCommit = !hideCommit && r.head ? await lastWorkCommit(r.fullName, r.head) : '';
      return {
        name: r.name,
        url: URL_OVERRIDES[r.name] ?? (isPrivate ? '#' : `https://github.com/${r.fullName}`),
        description: meta.body?.description ?? '',
        lastCommit,
        pushedAt: r.pushedAt,
        private: isPrivate || !meta.body,
      };
    }),
  );

  const privateRepos = new Set(repos.filter((r) => r.private).map((r) => r.name));
  const pushEvents = events.filter((e) => e.type === 'PushEvent' && new Date(e.created_at).getTime() >= cutoff).slice(0, 300);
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
  // counts: at most 6 at a time; each is cached forever, so only new pushes cost a call
  const counts: (number | null)[] = new Array(pushEvents.length).fill(null);
  if (process.env.GITHUB_TOKEN) {
    let i = 0;
    const all = Promise.all(
      Array.from({ length: 6 }, async () => {
        while (i < pushEvents.length) {
          const k = i++;
          counts[k] = await countCommits(pushEvents[k], prevOf(pushEvents[k])).catch(() => null);
        }
      }),
    );
    // a first build after a quiet spell may have many to count: answer within 5s and let
    // the rest land in the disk cache for the next rebuild
    await Promise.race([all, new Promise((r) => setTimeout(r, 5000))]);
  }
  const pushes = pushEvents.map((e, k) => {
    const name = e.repo.name.split('/').pop()!;
    return { repo: name, at: e.created_at, private: privateRepos.has(name) || !seen.has(name), commits: counts[k] };
  });

  return { repos, totalPushes, pushesByDay, pushes: pushes.map((p, k) => ({ ...p, commits: counts[k] })) };
}

export async function GET() {
  const { body } = await cachedResponse('activity', REBUILD, build);
  if (!body) return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });
}
