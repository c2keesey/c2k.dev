import * as React from 'react';

/**
 * Poll a JSON endpoint. Returns the last good payload, the time it arrived,
 * and whether the most recent attempt failed. Data never fakes itself:
 * until the first response, `data` is null and UI should show "--".
 */
/**
 * One poller per URL for the whole page. Islands are separate React roots but share this
 * module, so the home board, the ocean and the chart all read the same /api/activity
 * response instead of each fetching it.
 */
type Entry = { data: unknown; syncedAt: number | null; failed: boolean; subs: Set<() => void>; timer: number; interval: number };
const pollers = new Map<string, Entry>();

function subscribe(url: string, intervalMs: number, cb: () => void) {
  let e = pollers.get(url);
  if (!e) {
    const entry: Entry = { data: null, syncedAt: null, failed: false, subs: new Set(), timer: 0, interval: intervalMs };
    const pull = async () => {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        // endpoints say {status:'unavailable'} when their source can't answer: keep the
        // last good reading (or none) and report the failure, never treat it as data
        if (body && typeof body === 'object' && (body as { status?: string }).status === 'unavailable') throw new Error('unavailable');
        entry.data = body;
        entry.syncedAt = Date.now();
        entry.failed = false;
      } catch {
        entry.failed = true;
      }
      entry.subs.forEach((s) => s());
    };
    pull();
    entry.timer = window.setInterval(pull, intervalMs);
    pollers.set(url, entry);
    e = entry;
  }
  e.subs.add(cb);
  return () => {
    e!.subs.delete(cb);
    if (e!.subs.size === 0) {
      clearInterval(e!.timer);
      pollers.delete(url);
    }
  };
}

export function useLive<T>(url: string, intervalMs = 30_000) {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!url) return; // pass '' to switch polling off
    return subscribe(url, intervalMs, force);
  }, [url, intervalMs]);
  const e = url ? pollers.get(url) : undefined;
  return { data: (e?.data ?? null) as T | null, syncedAt: e?.syncedAt ?? null, failed: e?.failed ?? false };
}

/** Re-render every `ms` so relative times stay true. */
export function useNow(ms = 1000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
