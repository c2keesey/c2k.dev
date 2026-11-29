export const prerender = false;

/**
 * Star and fork counts for the public repos a showcase links to, through the disk cache,
 * so the browser never calls GitHub itself. Only repos named here can be asked about.
 */
import { gh } from '@/lib/gh-cache';

const ALLOWED = new Set(['urob-zmk-config-corne']);

export async function GET({ url }: { url: URL }) {
  const repo = url.searchParams.get('repo') ?? '';
  if (!ALLOWED.has(repo)) return new Response(JSON.stringify({ status: 'unknown repo' }), { headers: { 'Content-Type': 'application/json' } });
  const body = await gh<{ stargazers_count?: number; forks_count?: number }>(`/repos/c2keesey/${repo}`, { ttl: 24 * 60 * 60 * 1000 });
  const out = body ? { stars: body.stargazers_count ?? null, forks: body.forks_count ?? null } : { status: 'unavailable' };
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
}
