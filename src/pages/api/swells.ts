import { readSurf, type Surf } from '@/lib/surf';
import { readSwells } from '@/lib/swells';
import type { Swell } from '@/lib/voyage';

export const prerender = false;

export interface SwellReport {
  /** Commits. Null when GitHub has not answered yet. */
  swells: Swell[] | null;
  /** The real sea */
  surf: Surf;
}

export async function GET() {
  const [swells, surf] = await Promise.all([readSwells(), readSurf()]);
  return new Response(JSON.stringify({ swells, surf } satisfies SwellReport), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': swells ? 'public, max-age=300' : 'no-store',
    },
  });
}
