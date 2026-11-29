/**
 * Shared live data for the almanac's islands: each endpoint is fetched once and polled,
 * whichever island asks first. Nothing here invents a value: until a response arrives,
 * a reading is null and the UI shows "--".
 */
import * as React from 'react';
import type { Activity } from '@/lib/live';
import type { TideData } from '@/lib/ocean';
import type { RhythmResponse } from '@/pages/api/rhythm';

type Entry<T> = { data: T | null; at: number | null; failed: boolean; subs: Set<() => void>; started: boolean };
const store = new Map<string, Entry<unknown>>();

function entry<T>(url: string): Entry<T> {
  let e = store.get(url) as Entry<T> | undefined;
  if (!e) {
    e = { data: null, at: null, failed: false, subs: new Set(), started: false };
    store.set(url, e as Entry<unknown>);
  }
  return e;
}

function start<T>(url: string, every: number) {
  const e = entry<T>(url);
  if (e.started) return;
  e.started = true;
  const pull = async () => {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      e.data = (await res.json()) as T;
      e.at = Date.now();
      e.failed = false;
    } catch {
      e.failed = true;
    }
    e.subs.forEach((f) => f());
  };
  pull();
  window.setInterval(pull, every);
}

export function getLive<T>(url: string, every: number) {
  if (typeof window !== 'undefined') start<T>(url, every);
  return entry<T>(url);
}

export function useShared<T>(url: string, every: number) {
  const e = getLive<T>(url, every);
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const rendered = e.data;
  React.useEffect(() => {
    e.subs.add(force);
    // the data may have landed between this render and subscribing: catch up
    if (e.data !== rendered) force();
    return () => void e.subs.delete(force);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e]);
  return { data: e.data, syncedAt: e.at, failed: e.failed };
}

export const TIDE = ['/api/tide', 30 * 60_000] as const;
export const ACTIVITY = ['/api/activity', 5 * 60_000] as const;
export const RHYTHM = ['/api/rhythm', 60 * 60_000] as const;

export const useTide = () => {
  const r = useShared<TideData | { status: string }>(...TIDE);
  return r.data && 'extremes' in r.data ? r.data : null;
};
export const useActivity = () => useShared<Activity>(...ACTIVITY).data;
export const useRhythm = () => {
  const r = useShared<RhythmResponse | { status: string }>(...RHYTHM);
  return r.data && 'projects' in r.data ? r.data : null;
};
