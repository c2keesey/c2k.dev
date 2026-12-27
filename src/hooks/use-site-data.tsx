import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface OnlineStatus {
  status: 'online';
  overall: 'green' | 'yellow' | 'red';
  cpu: number | null;
  memory: number | null;
  uptime: string | null;
  services: { running: number; total: number };
  crons: { ok: number; error: number; total: number };
}

export interface Activity {
  repos: { name: string; url: string; description: string; lastCommit: string; pushedAt: string }[];
  /** Pushes to MAIA's repos, counted together */
  company?: { pushes: number; pushedAt: string };
  private?: { repos: number; pushes: number };
  totalPushes?: number;
  pushesByDay?: number[];
}

/** `offline`: the site answered but Agent Console's readings have stopped. `lost`: the site did not answer. */
type Link = 'connecting' | 'online' | 'offline' | 'lost';

interface SiteData {
  link: Link;
  status: OnlineStatus | null;
  /** Counts answers, so a reading can replay its decode when nothing changed */
  readings: number;
  /** When /api/status last answered */
  lastSync: number | null;
  /** undefined while loading, null if it failed */
  activity: Activity | null | undefined;
}

const INITIAL: SiteData = {
  link: 'connecting',
  status: null,
  readings: 0,
  lastSync: null,
  activity: undefined,
};

const SiteDataContext = createContext<SiteData>(INITIAL);

export const useSiteData = () => useContext(SiteDataContext);

const STATUS_INTERVAL = 30_000;

export function SiteDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(INITIAL);

  useEffect(() => {
    let live = true;
    const update = (patch: (d: SiteData) => Partial<SiteData>) => {
      if (live) setData((d) => ({ ...d, ...patch(d) }));
    };

    async function pollStatus() {
      try {
        const res = await fetch('/api/status');
        if (!res.ok) throw new Error(`status ${res.status}`);
        const body = (await res.json()) as OnlineStatus | { status: 'offline' };
        update((d) =>
          body.status === 'online'
            ? { link: 'online', status: body, readings: d.readings + 1, lastSync: Date.now() }
            : { link: 'offline', status: null, lastSync: Date.now() },
        );
      } catch {
        update(() => ({ link: 'lost', status: null }));
      }
    }

    pollStatus();
    const timer = setInterval(pollStatus, STATUS_INTERVAL);

    fetch('/api/activity')
      .then((r) => r.json())
      .then((activity: Activity) => update(() => ({ activity })))
      .catch(() => update(() => ({ activity: null })));

    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  return <SiteDataContext.Provider value={data}>{children}</SiteDataContext.Provider>;
}
