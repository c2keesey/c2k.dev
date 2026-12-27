import { cached } from '@/lib/cached';
import { COMPANY, isCompany } from '@/lib/company';
import { nameOf } from '@/lib/named';

export const prerender = false;

const USER = 'c2keesey';
const DAY = 24 * 60 * 60 * 1000;

interface GHEvent {
  type: string;
  repo: { name: string };
  created_at: string;
  payload?: { ref?: string };
}

interface GHRepo {
  name: string;
  description: string | null;
  private: boolean;
  fork: boolean;
  owner: { login: string };
}

async function github<T>(path: string, timeout = 5000): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com/${path}`, {
    signal: AbortSignal.timeout(timeout),
    headers: { 'User-Agent': 'c2k.dev', ...(token && { Authorization: `Bearer ${token}` }) },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json() as Promise<T>;
}

/** A week of pushes to personal and company repos, newest first */
async function readPushes(): Promise<GHEvent[]> {
  const cutoff = Date.now() - 7 * DAY;
  const pushes: GHEvent[] = [];
  for (let page = 1; page <= 10; page++) {
    let batch: GHEvent[];
    try {
      batch = await github<GHEvent[]>(`users/${USER}/events?per_page=100&page=${page}`);
    } catch (error) {
      if (page === 1) throw error;
      break;
    }
    pushes.push(...batch.filter((e) => {
      const [owner] = e.repo.name.split('/');
      return (
        e.type === 'PushEvent' &&
        Date.parse(e.created_at) >= cutoff &&
        (owner === USER || isCompany(e.repo.name)) &&
        // Issue-tracker data travels on its own refs
        !e.payload?.ref?.includes('__dolt')
      );
    }));
    if (batch.length === 0 || Date.parse(batch[batch.length - 1].created_at) < cutoff) break;
  }
  return pushes;
}

/** The newest push to something the page may name */
async function newest(pushes: GHEvent[]) {
  const seen = new Set<string>();
  for (const { repo, created_at: pushedAt } of pushes) {
    if (seen.has(repo.name)) continue;
    seen.add(repo.name);
    if (isCompany(repo.name)) return { name: COMPANY, pushedAt };
    // A failed lookup leaves a repo unnamed: this feed includes private ones
    const found = await github<GHRepo>(`repos/${repo.name}`, 3000).catch(() => null);
    if (!found || found.fork) continue;
    const { owner, name, description } = found;
    const shown = nameOf({ owner: owner.login, name, description, isPrivate: found.private !== false });
    if (shown) return { name: shown, pushedAt };
  }
  return null;
}

async function readActivity() {
  const pushes = await readPushes();
  const midnight = new Date().setHours(0, 0, 0, 0);
  const pushesByDay = [0, 0, 0, 0, 0, 0, 0]; // six days ago to today
  for (const e of pushes) {
    const ago = Math.ceil((midnight - Date.parse(e.created_at)) / DAY);
    pushesByDay[6 - Math.max(0, Math.min(6, ago))]++;
  }
  return { latest: await newest(pushes), totalPushes: pushes.length, pushesByDay };
}

const NOTHING: Awaited<ReturnType<typeof readActivity>> = {
  latest: null,
  totalPushes: 0,
  pushesByDay: [0, 0, 0, 0, 0, 0, 0],
};

// One reading is a dozen requests, so everyone shares it
const activity = cached('activity-v3', { ttl: 10 * 60_000 }, readActivity);

export async function GET() {
  const answer = await activity();
  return new Response(JSON.stringify(answer?.value ?? NOTHING), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': answer ? 'public, max-age=300' : 'no-store',
    },
  });
}
