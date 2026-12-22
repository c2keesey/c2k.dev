export const prerender = false;

/**
 * Pushes from the last 7 days, for "currently building", the swells and the seafloor's vents.
 *
 * Every GitHub answer is cached on disk (os.tmpdir()/c2k-activity.json), so a dev-server
 * restart doesn't spend the token again, and nothing fans out per request:
 * - the event list is refetched at most every 10 minutes;
 * - a push's commit count, a commit's message and parents never change: fetched once, ever,
 *   and at most COUNT_BUDGET new ones per refresh (the rest stay null until a later one);
 * - repo descriptions and visibility are kept for a day;
 * - after a failure nothing is retried for 5 minutes.
 * When GitHub can't be reached the last real answer is served (up to 6 hours old); with
 * none, a 503, so the page shows "--". Never an empty or invented week.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROJECTS } from '@/data/projects';

const GITHUB_USERNAME = 'c2keesey';

// Override URLs for private repos or repos with dedicated websites
const URL_OVERRIDES: Record<string, string> = {
  'maia-analytics': 'https://maia-analytics.com',
};

// Repos that should never show commit messages publicly
const HIDE_COMMITS: Set<string> = new Set(['maia-analytics']);

// What may leave the server (ship blocker c2-qm5pc):
// - a private repo's name only when projects.ts already names it in public; every other
//   private repo is reported as "private", with no description, message or link;
// - nothing that sizes company work: a repo outside my own account (MAIA's org) is
//   always "private", and each of its pushes is reported as one commit whatever it
//   carried. (Reporting null instead would mark exactly which pushes are the company's.)
const NAMED = new Set(PROJECTS.map((p) => p.repo).filter((r): r is string => !!r));
const isCompany = (full: string) => full.split('/')[0].toLowerCase() !== GITHUB_USERNAME.toLowerCase();

const FRESH = 10 * 60_000;
const STALE_LIMIT = 6 * 3_600_000;
const BACKOFF = 5 * 60_000;
const REPO_TTL = 24 * 3_600_000;
const COUNT_BUDGET = 25;

interface GHEvent {
  type: string;
  repo: { name: string };
  created_at: string;
  payload?: { head?: string; before?: string; ref?: string; push_id?: number };
}

interface Store {
  lastGood: { at: number; body: unknown } | null;
  failedAt: number;
  /** push key → commits it carried (null = GitHub couldn't say) */
  counts: Record<string, number | null>;
  /** sha → first line of the message, and its parents */
  commits: Record<string, { message: string; parents: string[] }>;
  /** full repo name → description and visibility */
  repos: Record<string, { at: number; description: string | null; private: boolean } | null>;
}

// v3: the cached answer is already scrubbed; an older file's unscrubbed answer is never served
const DISK = join(tmpdir(), 'c2k-activity-v3.json');
const store: Store = (() => {
  const read = (file: string, keepAnswer: boolean): Store | null => {
    try {
      const s = JSON.parse(readFileSync(file, 'utf8')) as Store;
      return { lastGood: keepAnswer ? s.lastGood ?? null : null, failedAt: 0, counts: s.counts ?? {}, commits: s.commits ?? {}, repos: s.repos ?? {} };
    } catch {
      return null;
    }
  };
  // the older file's counts and repo details are still good (and save GitHub calls); its answer isn't
  return read(DISK, true) ?? read(join(tmpdir(), 'c2k-activity-v2.json'), false) ?? read(join(tmpdir(), 'c2k-activity.json'), false) ?? { lastGood: null, failedAt: 0, counts: {}, commits: {}, repos: {} };
})();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      writeFileSync(DISK, JSON.stringify(store));
    } catch {
      /* best effort */
    }
  }, 500);
}

const ZERO = /^0+$/;

async function gh<T>(url: string, headers: Record<string, string>, ms = 4000): Promise<T | null> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(ms) }).catch(() => null);
  if (!res) return null;
  if (res.status === 403 || res.status === 429) throw new Error('rate limited');
  if (!res.ok) return null;
  return (await res.json()) as T;
}

// ── commit counts per push ──
// GitHub stopped sending commit counts in PushEvent payloads, so each push is counted
// from the repo itself: compare before...head, or, when the push rewrote history, the
// commits on head since the previous push to the same ref. Unknown stays null.
async function countCommits(e: GHEvent, prevAt: string | undefined, headers: Record<string, string>): Promise<number | null> {
  const p = e.payload ?? {};
  if (!p.head) return null;
  const r = e.repo.name;
  if (p.before && !ZERO.test(p.before)) {
    const body = await gh<{ total_commits?: number }>(`https://api.github.com/repos/${r}/compare/${p.before}...${p.head}`, headers);
    if (typeof body?.total_commits === 'number') return body.total_commits;
  }
  if (!prevAt) return null;
  const list = await gh<unknown[]>(`https://api.github.com/repos/${r}/commits?sha=${p.head}&since=${encodeURIComponent(prevAt)}&per_page=100`, headers);
  return Array.isArray(list) && list.length > 0 ? list.length : null;
}

const pushKey = (e: GHEvent) => String(e.payload?.push_id ?? `${e.repo.name}@${e.payload?.head}`);

async function countAll(pushes: GHEvent[], all: GHEvent[], headers: Record<string, string>) {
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
  const todo = pushes.filter((e) => !(pushKey(e) in store.counts)).slice(0, COUNT_BUDGET);
  for (const e of todo) {
    store.counts[pushKey(e)] = await countCommits(e, prevOf(e), headers);
  }
  if (todo.length) persist();
  return (e: GHEvent) => store.counts[pushKey(e)] ?? null;
}

/** The newest message that isn't a merge: merges name branches, not work. */
async function workMessage(full: string, sha: string | undefined, headers: Record<string, string>): Promise<string> {
  for (let hop = 0; sha && hop < 4; hop++) {
    let c = store.commits[sha];
    if (!c) {
      const body = await gh<{ commit: { message: string }; parents: { sha: string }[] }>(`https://api.github.com/repos/${full}/commits/${sha}`, headers, 3000);
      if (!body) return '';
      c = { message: body.commit.message.split('\n')[0], parents: body.parents.map((p) => p.sha) };
      store.commits[sha] = c;
      persist();
    }
    if (c.parents.length < 2 && !/^Merge (branch|remote-tracking|pull request)/.test(c.message)) return c.message;
    // a merge: follow the branch that was merged in
    sha = c.parents[1] ?? c.parents[0];
  }
  return '';
}

async function repoInfo(full: string, headers: Record<string, string>) {
  const hit = store.repos[full];
  if (hit && Date.now() - hit.at < REPO_TTL) return hit;
  const body = await gh<{ description: string | null; private?: boolean }>(`https://api.github.com/repos/${full}`, headers, 3000);
  if (!body) return hit ?? null;
  const info = { at: Date.now(), description: body.description, private: body.private ?? false };
  store.repos[full] = info;
  persist();
  return info;
}

let inflight: Promise<Response> | null = null;

export async function GET() {
  const now = Date.now();
  if (store.lastGood && now - store.lastGood.at < FRESH) return json(store.lastGood.body);
  if (now - store.failedAt < BACKOFF) return fallback();
  inflight ??= refresh().finally(() => {
    inflight = null;
  });
  return (await inflight).clone();
}

function fallback() {
  if (store.lastGood && Date.now() - store.lastGood.at < STALE_LIMIT) return json(store.lastGood.body);
  return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
}

async function refresh(): Promise<Response> {
  try {
    const headers: Record<string, string> = { 'User-Agent': 'c2k.dev' };
    const token = process.env.GITHUB_TOKEN;
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;

    // The events list, paged until it reaches the start of the 7-day window
    const events: GHEvent[] = [];
    for (let page = 1; page <= 10; page++) {
      const batch = await gh<GHEvent[]>(`https://api.github.com/users/${GITHUB_USERNAME}/events?per_page=100&page=${page}`, headers, 5000);
      if (!batch) {
        if (page === 1) throw new Error('events unavailable');
        break;
      }
      if (batch.length === 0) break;
      events.push(...batch);
      if (new Date(batch[batch.length - 1].created_at).getTime() < cutoff) break;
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
      const daysAgo = Math.floor((todayStart - dayStart) / 86_400_000);
      pushesByDay[6 - Math.min(daysAgo, 6)]++;
    }

    // one row per repo pushed this week, newest push first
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
      if (push) repoNames.push({ fullName: push.repo.name, name: push.repo.name.replace(`${GITHUB_USERNAME}/`, ''), head: push.payload?.head, pushedAt: push.created_at });
    }

    const repos = [];
    const company = new Set<string>();
    for (const r of repoNames) {
      const info = await repoInfo(r.fullName, headers);
      const isPrivate = info?.private ?? true; // unknown visibility stays unnamed
      const org = isCompany(r.fullName);
      if (org) company.add(r.name);
      const unnamed = org || (isPrivate && !NAMED.has(r.name));
      const hide = isPrivate || org || HIDE_COMMITS.has(r.name);
      const lastCommit = hide ? '' : await workMessage(r.fullName, r.head, headers);
      repos.push({
        key: r.name,
        name: unnamed ? 'private' : r.name,
        url: unnamed || isPrivate ? '#' : URL_OVERRIDES[r.name] ?? `https://github.com/${r.fullName}`,
        description: isPrivate || org ? '' : info?.description ?? '',
        lastCommit,
        pushedAt: r.pushedAt,
        private: isPrivate || org,
      });
    }

    // Every push in the window, newest first, for the swells. Unnamed repos ride in as
    // "private"; company pushes all count as one commit, so they can't be sized or told apart.
    const byKey = new Map(repos.map((r) => [r.key, r]));
    const pushEvents = events.filter((e) => e.type === 'PushEvent' && new Date(e.created_at).getTime() >= cutoff).slice(0, 300);
    const countable = pushEvents.filter((e) => !isCompany(e.repo.name));
    const commitsOf = token ? await countAll(countable, events, headers) : () => null;
    const pushes = pushEvents.map((e) => {
      const r = byKey.get(e.repo.name.split('/').pop()!);
      const org = isCompany(e.repo.name);
      return { repo: r?.name ?? 'private', at: e.created_at, private: r?.private ?? true, commits: org ? 1 : commitsOf(e) };
    });

    const body = { repos: repos.map(({ key: _key, ...r }) => r), totalPushes, pushesByDay, pushes };
    store.lastGood = { at: Date.now(), body };
    persist();
    return json(body);
  } catch {
    store.failedAt = Date.now();
    return fallback();
  }
}

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
