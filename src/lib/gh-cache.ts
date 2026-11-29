/**
 * Server-side memory for GitHub answers, kept on disk (the OS temp dir) so a dev-server
 * or production restart doesn't spend the token's hourly budget again. The budget is
 * shared, so every caller also honours `githubBlocked()`: once GitHub says the limit is
 * spent, nobody asks again until it resets.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const stores = new Map<string, Map<string, unknown>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function file(name: string) {
  return join(tmpdir(), `c2k-gh-${name}.json`);
}

export function store<T>(name: string) {
  let m = stores.get(name) as Map<string, T> | undefined;
  if (!m) {
    m = new Map<string, T>();
    try {
      for (const [k, v] of Object.entries(JSON.parse(readFileSync(file(name), 'utf8')) as Record<string, T>)) m.set(k, v);
    } catch {
      /* nothing saved yet */
    }
    stores.set(name, m as Map<string, unknown>);
  }
  const map = m;
  return {
    get: (k: string) => map.get(k),
    has: (k: string) => map.has(k),
    set(k: string, v: T) {
      map.set(k, v);
      clearTimeout(timers.get(name));
      timers.set(
        name,
        setTimeout(() => {
          try {
            writeFileSync(file(name), JSON.stringify(Object.fromEntries(map)));
          } catch {
            /* read-only disk: memory only */
          }
        }, 500),
      );
    },
  };
}

let blockedUntil = 0;
/** true while GitHub has told us the hourly budget is spent */
export const githubBlocked = () => Date.now() < blockedUntil;

/** fetch from api.github.com, noting rate-limit exhaustion. Returns null on any failure. */
export async function gh(url: string, headers: Record<string, string>, timeout = 5000): Promise<Response | null> {
  if (githubBlocked()) return null;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) }).catch(() => null);
  if (res && (res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(res.headers.get('x-ratelimit-reset'));
    blockedUntil = Number.isFinite(reset) && reset > 0 ? reset * 1000 + 5000 : Date.now() + 15 * 60_000;
    return null;
  }
  return res;
}

export function ghHeaders() {
  const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}
