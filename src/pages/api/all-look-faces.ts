import { GAME, type Face } from '@/components/showcases/all-look-game';
import { cached } from '@/lib/cached';

export const prerender = false;

// The game lets only c2k.page read its faces from a browser, so a preview of the site has to ask
// through its own server.
const faces = cached('all-look-faces', { ttl: 24 * 60 * 60_000, retry: 60_000 }, async () => {
  const res = await fetch(`${GAME}/faces.json`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as Face[];
});

export async function GET() {
  const answer = await faces();
  return new Response(JSON.stringify(answer?.value ?? null), {
    status: answer ? 200 : 503,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': answer ? 'public, max-age=3600' : 'no-store',
    },
  });
}
