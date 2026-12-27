import { readBuoy, type Buoy } from '@/lib/buoy';
import { readSwells } from '@/lib/swells';
import type { Swell } from '@/lib/voyage';

export const prerender = false;

export interface SwellReport {
  /** Null when GitHub has not answered yet */
  swells: Swell[] | null;
  /** Null when the buoy is silent */
  buoy: Buoy | null;
}

export async function GET() {
  const [swells, buoy] = await Promise.all([readSwells(), readBuoy()]);
  return new Response(JSON.stringify({ swells, buoy } satisfies SwellReport), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': swells ? 'public, max-age=300' : 'no-store',
    },
  });
}
