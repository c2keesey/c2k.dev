/**
 * The seafloor's data model: what each seamount is built from, where it sits in each
 * mode, and how each cable runs. Pure functions; the engine uploads the results.
 *
 * Encodings (every one from a real source):
 * - pedestal: a project is a seamount, a small build a knoll; the base is as broad as the
 *   project has connections (EDGES), because a hub carries more cable landings.
 * - the cone on top is built from GitHub's weekly commits for the last 52 weeks (public
 *   repos only). Each ring outward is one week older; the summit stands as high as the
 *   year's commits (log scale). A busy week is a steep band, a quiet stretch a terrace.
 * - no commits in the last 8 weeks: the summit is planed flat, a guyot (which is what
 *   an extinct seamount is).
 * - no public data at all: "unsurveyed". Only the pedestal is drawn, its contours dotted,
 *   and its sounding reads "--".
 * - vents: plume particles, one per commit pushed to the repo in the last 7 days.
 * - summit light: the status heartbeat (2s active, 5s periodic, 8s dormant, unlit none).
 */
import { EDGES, EDGES_BY_NODE, PROJECTS, type Project } from '@/data/projects';
import type { ActivityPush } from '@/lib/live';
import { ROUTE_ORDER } from '@/data/projects';
import { PATH_SAMPLES } from './glsl';

export type Pt = { x: number; y: number };

export interface Survey {
  weeks: Record<string, number[]>;
  from: number | null;
  surveyedAt: number;
}

export interface Mount {
  id: string;
  project: Project;
  radius: number;
  pedestal: number;
  data: number;
  guyot: number;
  surveyed: boolean;
  route: number;
  /** commits in the last 52 weeks, null when unsurveyed */
  commits: number | null;
  /** commits pushed in the last 7 days (from /api/activity), null when the project has no repo */
  week: number | null;
  /** 64 samples, summit (0) to rim (63), 0..1 */
  profile: Float32Array;
  /** chart light period, seconds; 0 = unlit */
  period: number;
  /** fraction of the radius where the cone meets the pedestal: where cables land */
  foot: number;
  /** pushed this week: an open crater at the summit, venting */
  caldera: number;
}

const ROUTE_INDEX: Record<string, number> = { core: 0, hardware: 1, software: 2, claude: 3, config: 4, automation: 5 };
export const ROUTE_KEYS = ['core', 'hardware', 'software', 'claude', 'config', 'automation'] as const;
export const STATUS_KEYS = ['online', 'deploying', 'standby', 'advisory', 'offline'] as const;
const PERIOD = { active: 2, periodic: 5, dormant: 8, none: 0 } as const;

export function buildMounts(survey: Survey | null, pushes: ActivityPush[] | null, scale = 1): Mount[] {
  return PROJECTS.map((p) => {
    const degree = EDGES_BY_NODE[p.id].length;
    const sat = p.kind === 'satellite';
    const radius = ((sat ? 92 : 140) + degree * 9) * scale;
    const pedestal = sat ? 40 : 78;
    const weeks = p.repo ? survey?.weeks[p.repo] : undefined;
    const surveyed = !!weeks && weeks.length > 0;
    const total = surveyed ? weeks!.reduce((a, b) => a + b, 0) : null;
    const profile = new Float32Array(64);
    let data = 0;
    let guyot = 0;
    if (surveyed && total! > 0) {
      // log, and gentle: a 1,000-commit year stands about twice as tall as a 40-commit one
      data = 17 * Math.log2(1 + total!);
      // ring k (k = 0 at the rim, oldest week) adds its week's commits as you climb inward
      const w = weeks!;
      const n = w.length;
      const cum = new Float32Array(n + 1); // cum[j] = commits in weeks j..n-1 (newer than and including j)
      for (let j = n - 1; j >= 0; j--) cum[j] = cum[j + 1] + w[j];
      for (let s = 0; s < 64; s++) {
        const u = s / 63; // 0 summit .. 1 rim
        // rings get wider toward the summit so a recent week is not a needle
        const pos = (1 - Math.pow(u, 0.85)) * n; // weeks below this radius
        const j = Math.min(n, Math.max(0, pos));
        const j0 = Math.floor(j);
        const f = j - j0;
        // height = commits in weeks older than the ring we're on: rim 0, summit total
        const below = total! - cum[Math.min(n, j0)];
        const next = total! - cum[Math.min(n, j0 + 1)];
        profile[s] = (below + (next - below) * f) / total!;
      }
      // soften the steps so a busy week reads as a steep slope, never a sheer wall (no drums)
      for (let pass = 0; pass < 5; pass++) {
        const sm = profile.slice();
        for (let s = 1; s < 63; s++) sm[s] = (profile[s - 1] + 2 * profile[s] + profile[s + 1]) / 4;
        sm[0] = (2 * profile[0] + profile[1]) / 3;
        profile.set(sm);
      }
      const recent = w.slice(-8).reduce((a, b) => a + b, 0);
      guyot = recent === 0 ? 1 : 0;
    } else if (surveyed) {
      guyot = 1; // surveyed and silent for a year: an extinct seamount
    }
    const week = p.repo ? (pushes ? pushes.filter((x) => x.repo === p.repo).reduce((a, x) => a + (x.commits ?? 1), 0) : null) : null;
    // where the commit-built cone gives way to the pedestal: cables land there, at the foot
    let edge = 0;
    for (let s = 0; s < 64; s++) if (profile[s] > 0.04) edge = s / 63;
    const foot = Math.min(0.9, Math.max(0.42, edge + 0.1));
    return {
      foot,
      caldera: week && week > 0 && data > 0 ? 1 : 0,
      id: p.id,
      project: p,
      radius,
      pedestal,
      data,
      guyot,
      surveyed,
      route: ROUTE_INDEX[p.route],
      commits: total,
      week,
      profile,
      period: PERIOD[p.activity],
    };
  });
}

/* ───────────── noise (shared by the GPU texture and the CPU mirror) ───────────── */

export const NOISE_N = 256;
export function makeNoise(): Uint8Array {
  const N = NOISE_N;
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // tileable value noise, four octaves
  const out = new Float32Array(N * N);
  for (const [cells, amp] of [[8, 0.5], [16, 0.25], [32, 0.15], [64, 0.1]] as const) {
    const g = Array.from({ length: cells * cells }, rnd);
    const at = (x: number, y: number) => g[((y + cells) % cells) * cells + ((x + cells) % cells)];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells, fy = (y / N) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const sx = fx - x0, sy = fy - y0;
        const ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy);
        const v = at(x0, y0) * (1 - ux) * (1 - uy) + at(x0 + 1, y0) * ux * (1 - uy) + at(x0, y0 + 1) * (1 - ux) * uy + at(x0 + 1, y0 + 1) * ux * uy;
        out[y * N + x] += v * amp;
      }
    }
  }
  const bytes = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const v = Math.round(Math.min(1, Math.max(0, out[i])) * 255);
    bytes[i * 4] = bytes[i * 4 + 1] = bytes[i * 4 + 2] = v;
    bytes[i * 4 + 3] = 255;
  }
  return bytes;
}

function sampleNoise(noise: Uint8Array, u: number, v: number) {
  const N = NOISE_N;
  // matches GL_LINEAR + REPEAT with texel centres at (i + .5) / N
  const x = u * N - 0.5, y = v * N - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const at = (i: number, j: number) => noise[((((j % N) + N) % N) * N + (((i % N) + N) % N)) * 4] / 255;
  return at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
}

/** CPU mirror of `seabed()` in glsl.ts */
export function seabedCpu(noise: Uint8Array, mounts: Mount[], pos: Pt[], x: number, z: number) {
  let h =
    (sampleNoise(noise, x / 1700, z / 1700) - 0.5) * 60 +
    (sampleNoise(noise, x / 5200 + 0.37, z / 5200 + 0.37) - 0.5) * 110 +
    (sampleNoise(noise, x / 520 + 0.71, z / 520 + 0.71) - 0.5) * 12;
  mounts.forEach((m, i) => {
    const u = Math.hypot(x - pos[i].x, z - pos[i].y) / m.radius;
    if (u >= 1) return;
    const bell = Math.pow(Math.max(0, 1 - u * u), 2.2);
    const mesa = smoothstep(1, 0.45, u) * (0.94 + 0.06 * (1 - u));
    const s = u * 63;
    const k = Math.floor(s);
    const prof = m.profile[k] + (m.profile[Math.min(63, k + 1)] - m.profile[k]) * (s - k);
    h += m.pedestal * (bell + (mesa - bell) * m.guyot) + m.data * prof;
    h -= m.caldera * (m.data + m.pedestal) * 0.14 * (1 - smoothstep(0, 0.13, u));
  });
  return h;
}

export function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/* ───────────── layouts ───────────── */

function hash(s: string, k: number) {
  let h = 2166136261 ^ k;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Where each seamount sits on the open seafloor: the network's own layout, loosened
 * (spread in depth for the oblique view, nudged off the lattice) so the same places read
 * as a natural chart rather than a grid. Same neighbours, same relationships.
 */
export function oceanLayout(graph: Pt[], portrait: boolean): Pt[] {
  return PROJECTS.map((p, i) => {
    const g = graph[i];
    const jx = (hash(p.id, 1) - 0.5) * (portrait ? 40 : 110);
    const jz = (hash(p.id, 2) - 0.5) * (portrait ? 60 : 90);
    return portrait ? { x: g.x * 1.05 + jx, y: g.y * 1.0 + jz } : { x: g.x * 1.1 + jx, y: g.y * 1.55 + jz };
  });
}

/** Sample a polyline into n points evenly spaced along its length. */
export function resample(pts: Pt[], n: number): Pt[] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    seg.push(l);
    total += l;
  }
  const out: Pt[] = [];
  let k = 0;
  let acc = 0;
  for (let s = 0; s < n; s++) {
    const d = (s / (n - 1)) * total;
    while (k < seg.length - 1 && acc + seg[k] < d) acc += seg[k++];
    const f = seg[k] ? (d - acc) / seg[k] : 0;
    out.push({ x: pts[k].x + (pts[k + 1].x - pts[k].x) * f, y: pts[k].y + (pts[k + 1].y - pts[k].y) * f });
  }
  return out;
}

/** The metro route's corners, with each corner rounded into a quarter arc (as the SVG draws it). */
export function roundCorners(pts: Pt[], r = 16): Pt[] {
  if (pts.length < 3) return pts;
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1], c = pts[i], n = pts[i + 1];
    const inLen = Math.abs(c.x - p.x) + Math.abs(c.y - p.y);
    const outLen = Math.abs(n.x - c.x) + Math.abs(n.y - c.y);
    const rr = Math.min(r, inLen / 2, outLen / 2);
    const a = { x: c.x - Math.sign(c.x - p.x) * rr, y: c.y - Math.sign(c.y - p.y) * rr };
    const b = { x: c.x + Math.sign(n.x - c.x) * rr, y: c.y + Math.sign(n.y - c.y) * rr };
    // quadratic bezier a → c → b, like the SVG's Q command
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      out.push({ x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Each cable as offsets from the straight line between its two summits, in both forms:
 * the ocean form is a slack curve that lies on the seabed; the graph form is the metro
 * route. Packed for the GPU as PATH_SAMPLES x EDGES RGBA floats.
 */
export function cablePaths(ocean: Pt[], graph: Pt[], routes: Pt[][] | null, landing: number[] = []): Float32Array {
  const idx: Record<string, number> = Object.fromEntries(PROJECTS.map((p, i) => [p.id, i]));
  const n = PATH_SAMPLES;
  const data = new Float32Array(n * EDGES.length * 4);
  EDGES.forEach((e, k) => {
    const ia = idx[e.from], ib = idx[e.to];
    const A = ocean[ia], B = ocean[ib];
    const dx = B.x - A.x, dz = B.y - A.y;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    // slack: a cable laid by a ship bows to one side, more on long runs
    const bow = (hash(e.from + e.to, 3) - 0.5) * 2 * Math.min(140, len * 0.22);
    // on the seabed a cable lands at the foot of each seamount, not on its summit
    const ra = Math.min(landing[ia] ?? 0, len * 0.38);
    const rb = Math.min(landing[ib] ?? 0, len * 0.38);
    const ux = dx / len, uz = dz / len;
    const wig = (hash(e.to + e.from, 4) - 0.5) * Math.min(40, len * 0.06);
    const GA = graph[ia], GB = graph[ib];
    const route = routes?.[k] ? resample(roundCorners(routes[k]), n) : null;
    for (let s = 0; s < n; s++) {
      const t = s / (n - 1);
      const b = Math.sin(Math.PI * t) * bow + Math.sin(Math.PI * 2 * t) * wig;
      const o = (k * n + s) * 4;
      const land = ra * (1 - t) - rb * t;
      data[o] = nx * b + ux * land;
      data[o + 1] = nz * b + uz * land;
      if (route) {
        data[o + 2] = route[s].x - (GA.x + (GB.x - GA.x) * t);
        data[o + 3] = route[s].y - (GA.y + (GB.y - GA.y) * t);
      }
    }
  });
  return data;
}

export const ROUTE_LIST = ROUTE_ORDER;
