/**
 * Answers from other people's servers, kept in memory and on disk (the OS temp dir), so
 * a page load, a reload storm or a restart never spends the budget twice. One request is
 * in flight at a time, an old answer is served while a new one is fetched, and a failure
 * is not retried until `retry` has passed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MINUTE = 60_000;

interface Options {
  /** How long an answer counts as fresh */
  ttl: number;
  /** How long to leave the server alone after a failure */
  retry?: number;
  /** Longest a first request waits before answering with nothing */
  patience?: number;
}

export function cached<T>(
  name: string,
  { ttl, retry = 10 * MINUTE, patience = 8_000 }: Options,
  load: (previous: T | null) => Promise<T>,
): () => Promise<{ at: number; value: T } | null> {
  const file = join(tmpdir(), `c2k-chart-${name}.json`);
  let saved: { at: number; value: T } | null = null;
  let lastTry = 0;
  let inflight: Promise<void> | null = null;
  try {
    saved = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    // Nothing saved yet
  }

  async function refresh() {
    lastTry = Date.now();
    try {
      saved = { at: Date.now(), value: await load(saved?.value ?? null) };
      writeFileSync(file, JSON.stringify(saved), { mode: 0o600 });
    } catch (error) {
      console.error(`[${name}]`, error instanceof Error ? error.message : error);
    }
  }

  return async () => {
    const now = Date.now();
    const fresh = saved !== null && now - saved.at < ttl;
    if (!fresh && !inflight && now - lastTry > retry) {
      inflight = refresh().finally(() => (inflight = null));
    }
    if (!saved && inflight) {
      await Promise.race([inflight, new Promise((ok) => setTimeout(ok, patience))]);
    }
    return saved;
  };
}
