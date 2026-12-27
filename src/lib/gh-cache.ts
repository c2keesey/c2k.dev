// GitHub answers, kept in memory and on disk, so page loads and restarts don't
// spend the token's hourly budget. A stale answer is served while a fresh one is
// fetched, and a failed fetch keeps the last good answer.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface Entry {
  at: number;
  data: unknown;
}

const RETRY = 5 * 60_000;

const entries = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const failedAt = new Map<string, number>();

const file = (name: string) => join(tmpdir(), `c2k-ridges-${name}.json`);

function saved(name: string): Entry | undefined {
  if (!entries.has(name)) {
    try {
      entries.set(name, JSON.parse(readFileSync(file(name), 'utf8')) as Entry);
    } catch {
      // Nothing saved yet
    }
  }
  return entries.get(name);
}

/** The last answer, without fetching. */
export function lastAnswer<T>(name: string): T | undefined {
  return saved(name)?.data as T | undefined;
}

/** `load` must throw when it has no trustworthy answer: whatever it returns is kept. */
export async function cached<T>(name: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const entry = saved(name);
  if (entry && Date.now() - entry.at < ttl) return entry.data as T;

  if (!inflight.has(name) && Date.now() - (failedAt.get(name) ?? 0) > RETRY) {
    const run = load()
      .then((data) => {
        const next = { at: Date.now(), data };
        entries.set(name, next);
        try {
          writeFileSync(file(name), JSON.stringify(next), { mode: 0o600 });
        } catch {
          // Read-only disk: memory only
        }
        return data;
      })
      .catch((error: unknown) => {
        failedAt.set(name, Date.now());
        throw error;
      })
      .finally(() => inflight.delete(name));
    run.catch(() => {});
    inflight.set(name, run);
  }

  if (entry) return entry.data as T;
  const pending = inflight.get(name);
  if (!pending) throw new Error(`${name}: waiting to retry`);
  return pending as Promise<T>;
}
