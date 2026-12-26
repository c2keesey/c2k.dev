import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface OnlineStatus {
  status: 'online';
  overall: 'green' | 'yellow' | 'red';
  cpu: number | null;
  memory: number | null;
  uptime: string | null;
  services: { running: number; total: number };
  system: { running: number; total: number };
  crons: { ok: number; error: number; total: number };
}

export interface Activity {
  repos: { name: string; url: string; description: string; lastCommit: string; pushedAt: string }[];
  private?: { repos: number; pushes: number };
  totalPushes?: number;
  pushesByDay?: number[];
}

/** `offline`: the site answered but the box did not. `lost`: the site did not answer. */
type Link = 'connecting' | 'online' | 'offline' | 'lost';

interface SiteData {
  link: Link;
  status: OnlineStatus | null;
  /** Counts answers, so a reading can replay its decode when nothing changed */
  readings: number;
  /** When /api/status last answered */
  lastSync: number | null;
  /** A question to /api/status is out */
  asking: boolean;
  /** How long the last answer took, in milliseconds */
  roundTrip: number | null;
  /** When the next one goes out on its own */
  nextPoll: number | null;
  /** Ask now instead, and restart the wait */
  refresh: () => void;
  /** undefined while loading, null if it failed */
  activity: Activity | null | undefined;
}

const INITIAL: SiteData = {
  link: 'connecting',
  status: null,
  readings: 0,
  lastSync: null,
  asking: false,
  roundTrip: null,
  nextPoll: null,
  refresh: () => {},
  activity: undefined,
};

const SiteDataContext = createContext<SiteData>(INITIAL);

export const useSiteData = () => useContext(SiteDataContext);

const STATUS_INTERVAL = 30_000;
const STATUS_TIMEOUT = 10_000;

export function SiteDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(INITIAL);

  useEffect(() => {
    let live = true;
    const update = (patch: (d: SiteData) => Partial<SiteData>) => {
      if (live) setData((d) => ({ ...d, ...patch(d) }));
    };

    let timer: ReturnType<typeof setTimeout>;
    let asking = false;

    async function pollStatus() {
      if (asking || !live) return;
      asking = true;
      clearTimeout(timer);
      update(() => ({ asking }));
      const sent = performance.now();
      try {
        const res = await fetch('/api/status', { signal: AbortSignal.timeout(STATUS_TIMEOUT) });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const body = (await res.json()) as OnlineStatus | { status: 'offline' };
        const roundTrip = Math.round(performance.now() - sent);
        update((d) =>
          body.status === 'online'
            ? { link: 'online', status: body, readings: d.readings + 1, lastSync: Date.now(), roundTrip }
            : { link: 'offline', status: null, lastSync: Date.now(), roundTrip },
        );
      } catch {
        update(() => ({ link: 'lost', status: null }));
      }
      asking = false;
      if (!live) return;
      timer = setTimeout(pollStatus, STATUS_INTERVAL);
      update(() => ({ asking, nextPoll: Date.now() + STATUS_INTERVAL }));
    }

    update(() => ({ refresh: pollStatus }));
    pollStatus();

    fetch('/api/activity')
      .then((r) => r.json())
      .then((activity: Activity) => update(() => ({ activity })))
      .catch(() => update(() => ({ activity: null })));

    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  return <SiteDataContext.Provider value={data}>{children}</SiteDataContext.Provider>;
}
