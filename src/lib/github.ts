/**
 * Every GitHub call the site makes goes through here, cached on disk so it survives
 * server restarts, with long TTLs (immutable things, like a commit or a push's count,
 * forever). When GitHub says the rate limit is spent, nothing more is sent until it
 * resets: callers get the last good answer, or null, and the page shows "--".
 *
 * Server-only. The cache lives in .cache/github (gitignored).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = path.join(process.cwd(), '.cache', 'github');
const LIMIT_FILE = path.join(DIR, '_ratelimit.json');
fs.mkdirSync(DIR, { recursive: true });

export const FOREVER = Number.POSITIVE_INFINITY;

export interface GhResult<T> {
  /** HTTP status of the answer we're giving: 200, 404, 202 (stats still computing), or 0 (couldn't ask) */
  status: number;
  body: T | null;
  /** served from an expired cache entry because GitHub couldn't be asked */
  stale?: boolean;
}

type Entry = { at: number; status: number; body: unknown };

const file = (key: string) => path.join(DIR, crypto.createHash('sha1').update(key).digest('hex') + '.json');
function readEntry(key: string): Entry | null {
  try {
    return JSON.parse(fs.readFileSync(file(key), 'utf8')) as Entry;
  } catch {
    return null;
  }
}
function writeEntry(key: string, e: Entry) {
  try {
    const f = file(key);
    fs.writeFileSync(f + '.tmp', JSON.stringify(e));
    fs.renameSync(f + '.tmp', f);
  } catch {
    /* a cache that can't write is just a slower cache */
  }
}

let blockedUntil = (() => {
  try {
    return (JSON.parse(fs.readFileSync(LIMIT_FILE, 'utf8')) as { until: number }).until;
  } catch {
    return 0;
  }
})();
export const rateLimited = () => Date.now() < blockedUntil;

const inflight = new Map<string, Promise<GhResult<unknown>>>();

/**
 * GET a GitHub API path (e.g. "/repos/o/r"), cached for `ttl` ms. 404s are cached too
 * (a missing repo stays missing for the TTL). 202s are never cached.
 */
export function gh<T>(apiPath: string, ttl: number): Promise<GhResult<T>> {
  const cached = readEntry(apiPath);
  if (cached && Date.now() - cached.at < ttl) return Promise.resolve({ status: cached.status, body: cached.body as T });
  const stale = (): GhResult<T> => (cached ? { status: cached.status, body: cached.body as T, stale: true } : { status: 0, body: null });
  if (rateLimited()) return Promise.resolve(stale());
  let p = inflight.get(apiPath) as Promise<GhResult<T>> | undefined;
  if (p) return p;
  p = (async (): Promise<GhResult<T>> => {
    const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com${apiPath}`, { headers, signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (!res) return stale();
    if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
      const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      blockedUntil = Number.isFinite(reset) && reset > Date.now() ? reset : Date.now() + 15 * 60_000;
      try {
        fs.writeFileSync(LIMIT_FILE, JSON.stringify({ until: blockedUntil }));
      } catch {
        /* ignore */
      }
      return stale();
    }
    if (res.status === 202) return { status: 202, body: null };
    if (res.status === 404) {
      writeEntry(apiPath, { at: Date.now(), status: 404, body: null });
      return { status: 404, body: null };
    }
    if (!res.ok) return stale();
    const body = (await res.json()) as T;
    writeEntry(apiPath, { at: Date.now(), status: 200, body });
    return { status: 200, body };
  })().finally(() => inflight.delete(apiPath));
  inflight.set(apiPath, p as Promise<GhResult<unknown>>);
  return p;
}

/** A whole computed response, cached on disk: fresh for `ttl`, served stale when a rebuild fails. */
export async function cachedResponse<T>(
  key: string,
  ttl: number,
  build: () => Promise<T | null>,
  /** a partly-known answer: kept only briefly, and never in place of a complete one */
  partial?: { is: (body: T) => boolean; ttl: number },
): Promise<{ body: T | null; stale: boolean }> {
  const k = `response:${key}`;
  const cached = readEntry(k);
  const cachedPartial = cached && partial ? partial.is(cached.body as T) : false;
  if (cached && Date.now() - cached.at < (cachedPartial ? partial!.ttl : ttl)) return { body: cached.body as T, stale: false };
  let p = inflight.get(k) as Promise<GhResult<T>> | undefined;
  if (!p) {
    p = build()
      .then((body): GhResult<T> => {
        if (body != null && partial?.is(body) && cached && !cachedPartial) {
          // keep the complete answer we have; try again after the short TTL
          writeEntry(k, { ...cached, at: Date.now() - ttl + partial.ttl });
          return { status: 200, body: cached.body as T };
        }
        if (body != null) writeEntry(k, { at: Date.now(), status: 200, body });
        return { status: body != null ? 200 : 0, body };
      })
      .catch((): GhResult<T> => ({ status: 0, body: null }))
      .finally(() => inflight.delete(k));
    inflight.set(k, p as Promise<GhResult<unknown>>);
  }
  const r = await p;
  if (r.body != null) return { body: r.body, stale: false };
  return { body: (cached?.body as T) ?? null, stale: true };
}
