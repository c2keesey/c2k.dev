/**
 * Every GitHub call the site makes goes through here.
 *
 * - On disk (.cache/github, or $GH_CACHE_DIR): answers survive dev-server restarts and deploys.
 * - Long TTLs per kind of answer; immutable answers (a push's commit count, a commit by
 *   sha) are kept for good.
 * - Stale answers are revalidated with If-None-Match. GitHub doesn't count a 304 against
 *   the rate limit, so an unchanged answer costs nothing.
 * - One request in flight per URL, however many page requests ask for it.
 * - The rate limit is respected across restarts: when GitHub says the budget is spent (or
 *   nearly spent), no call is made until its reset time. Callers then get the last good
 *   answer, or null, and the page reads "--".
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = process.env.GH_CACHE_DIR ?? join(process.cwd(), '.cache', 'github');
const API = 'https://api.github.com';
/** stop well short of zero: other things share the token (300 of 5000; 5 of an unauthenticated 60) */
const reserveFor = (limit: number) => (limit >= 1000 ? 300 : 5);

interface Entry {
  at: number;
  status: number;
  etag?: string;
  body: unknown;
}

const mem = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown | null>>();
let blockedUntil = 0;
let dirReady: Promise<unknown> | null = null;

const file = (key: string) => join(DIR, `${key}.json`);
const keyOf = (url: string) => createHash('sha1').update(url).digest('hex');

async function ensureDir() {
  dirReady ??= mkdir(DIR, { recursive: true }).catch(() => {});
  await dirReady;
}

async function load(key: string): Promise<Entry | null> {
  const hit = mem.get(key);
  if (hit) return hit;
  try {
    const e = JSON.parse(await readFile(file(key), 'utf8')) as Entry;
    mem.set(key, e);
    return e;
  } catch {
    return null;
  }
}

async function save(key: string, e: Entry) {
  mem.set(key, e);
  await ensureDir();
  const tmp = `${file(key)}.${process.pid}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(e));
    await rename(tmp, file(key));
  } catch {
    /* a cache that can't write still serves from memory */
  }
}

async function loadBlock() {
  if (blockedUntil) return;
  const e = await load('rate-limit');
  blockedUntil = (e?.body as { until?: number } | undefined)?.until ?? 1;
}

async function block(until: number) {
  blockedUntil = Math.max(blockedUntil, until);
  await save('rate-limit', { at: Date.now(), status: 0, body: { until: blockedUntil } });
}

/** true while GitHub has said no (or nearly no): nothing new will be fetched */
export async function githubBlocked() {
  await loadBlock();
  return Date.now() < blockedUntil;
}

export interface GhOptions {
  /** how long an answer is good for, ms; Infinity for immutable answers */
  ttl: number;
}

/**
 * GET a GitHub API path ("/repos/o/r/…"). Returns the parsed body, the last good body
 * when GitHub can't be asked, or null when there has never been an answer.
 * Non-200 answers (404, 202 "computing") are returned as null and cached briefly.
 */
export async function gh<T = unknown>(path: string, { ttl }: GhOptions): Promise<T | null> {
  const url = `${API}${path}`;
  const key = keyOf(url);
  const cached = await load(key);
  const good = cached && cached.status === 200 ? (cached.body as T) : null;
  const age = cached ? Date.now() - cached.at : Infinity;
  const life = cached && cached.status !== 200 ? Math.min(ttl, cached.status === 202 ? 60_000 : 30 * 60_000) : ttl;
  if (cached && age < life) return good;
  if (await githubBlocked()) return good;

  const running = inflight.get(key);
  if (running) return running as Promise<T | null>;
  const p = (async () => {
    const headers: Record<string, string> = { 'User-Agent': 'c2k.dev', Accept: 'application/vnd.github+json' };
    const token = process.env.GITHUB_TOKEN;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cached?.etag && cached.status === 200) headers['If-None-Match'] = cached.etag;
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
      const remaining = Number(res.headers.get('x-ratelimit-remaining'));
      const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      if (res.status === 403 || res.status === 429) {
        if (remaining === 0 || res.status === 429) await block(reset || Date.now() + 15 * 60_000);
        return good;
      }
      const limit = Number(res.headers.get('x-ratelimit-limit')) || 60;
      if (Number.isFinite(remaining) && remaining < reserveFor(limit) && reset) await block(reset);
      if (res.status === 304 && cached) {
        await save(key, { ...cached, at: Date.now() });
        return good;
      }
      if (res.status !== 200) {
        await save(key, { at: Date.now(), status: res.status, body: null });
        return good;
      }
      const body = (await res.json()) as T;
      await save(key, { at: Date.now(), status: 200, etag: res.headers.get('etag') ?? undefined, body });
      return body;
    } catch {
      return good;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

/** A computed answer kept on disk under a name (e.g. the whole /api/activity response). */
export async function readComputed<T>(name: string): Promise<{ at: number; value: T } | null> {
  const e = await load(`computed-${name}`);
  return e ? { at: e.at, value: e.body as T } : null;
}
export async function writeComputed<T>(name: string, value: T) {
  await save(`computed-${name}`, { at: Date.now(), status: 200, body: value });
}
