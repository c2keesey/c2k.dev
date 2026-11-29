/**
 * Every GitHub API call the site makes goes through here.
 *
 * Answers are kept on disk (node_modules/.cache/c2k-github, so they survive dev-server
 * restarts and builds) with a TTL chosen by the caller: forever for things addressed by
 * a commit SHA, hours for repo metadata and weekly stats, minutes for the event feed.
 * When GitHub says the rate limit is spent, nothing more is sent until it resets; callers
 * get the last good answer if there is one, and null if there isn't, so pages show "--"
 * rather than an empty week.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'node_modules', '.cache', 'c2k-github');
const LIMIT_FILE = join(DIR, '_ratelimit.json');
try {
  mkdirSync(DIR, { recursive: true });
} catch {}

export const FOREVER = Number.POSITIVE_INFINITY;

interface Entry { at: number; status: number; body: unknown }

const mem = new Map<string, Entry>();
let limitedUntil = (() => {
  try {
    return (JSON.parse(readFileSync(LIMIT_FILE, 'utf8')) as { until: number }).until ?? 0;
  } catch {
    return 0;
  }
})();
const inflight = new Map<string, Promise<Entry | null>>();

const fileOf = (url: string) => join(DIR, `${createHash('sha1').update(url).digest('hex')}.json`);

function read(url: string): Entry | null {
  const m = mem.get(url);
  if (m) return m;
  const f = fileOf(url);
  if (!existsSync(f)) return null;
  try {
    const e = JSON.parse(readFileSync(f, 'utf8')) as Entry;
    mem.set(url, e);
    return e;
  } catch {
    return null;
  }
}

function write(url: string, e: Entry) {
  mem.set(url, e);
  try {
    writeFileSync(fileOf(url), JSON.stringify(e));
  } catch {}
}

export function rateLimited() {
  return Date.now() < limitedUntil;
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

/**
 * GET a GitHub API URL. Returns { status, body } (fresh or cached), or null when nothing
 * is known. A 202 (stats still computing) is not cached as an answer.
 */
export async function gh<T = unknown>(url: string, ttlMs: number, timeoutMs = 5000): Promise<{ status: number; body: T; stale: boolean } | null> {
  const hit = read(url);
  if (hit && Date.now() - hit.at < ttlMs) return { status: hit.status, body: hit.body as T, stale: false };
  if (rateLimited()) return hit ? { status: hit.status, body: hit.body as T, stale: true } : null;

  let p = inflight.get(url);
  if (!p) {
    p = (async () => {
      const res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
      if (!res) return null;
      if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
        const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
        limitedUntil = Number.isFinite(reset) && reset > Date.now() ? reset : Date.now() + 15 * 60_000;
        try {
          writeFileSync(LIMIT_FILE, JSON.stringify({ until: limitedUntil }));
        } catch {}
        return null;
      }
      if (res.status === 202) return null;
      const body = res.headers.get('content-type')?.includes('json') ? await res.json().catch(() => null) : null;
      const e: Entry = { at: Date.now(), status: res.status, body };
      // successes and definite answers (404) are kept; server hiccups are not
      if (res.ok || res.status === 404) write(url, e);
      return e;
    })().finally(() => inflight.delete(url));
    inflight.set(url, p);
  }
  const e = await p;
  if (e) return { status: e.status, body: e.body as T, stale: false };
  return hit ? { status: hit.status, body: hit.body as T, stale: true } : null;
}
