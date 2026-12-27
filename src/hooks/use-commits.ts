import { useEffect, useState } from 'react';

import type { CommitsResponse } from '@/pages/api/commits';

export type { CommitsResponse };

const INTERVAL = 5 * 60_000;

/** The past week of commits. Undefined while loading, null if there is no reading. */
export function useCommits(): CommitsResponse | null | undefined {
  const [commits, setCommits] = useState<CommitsResponse | null>();

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch('/api/commits')
        .then((r) => (r.ok ? (r.json() as Promise<CommitsResponse>) : null))
        .catch(() => null)
        // A reading that fails later leaves the last one up
        .then((next) => live && setCommits((last) => next ?? last ?? null));
    load();
    const timer = setInterval(load, INTERVAL);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  return commits;
}
