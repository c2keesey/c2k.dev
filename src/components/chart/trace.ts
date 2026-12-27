import { TRAVEL, type Swell } from '@/lib/voyage';
import { readTime, type Field } from './field';
import type { Rect } from './frame';
import { parting, type Knot, type Ripple } from './knot';

/** Every traced line has this many points, evenly spaced along it */
export const POINTS = 96;

/** Shorter pieces, and swells already through the Gate, are left to fade with the water */
const SHORTEST = 90;
const LAST = 1.06;

/** One unbroken piece of a swell line, just as the water is drawing it */
export interface Line {
  /** x, y for each point, in page pixels */
  points: Float32Array;
  /** Half its width and its strength, for each point */
  look: Float32Array;
  /** How far in it is: 0 at the page's edge, 1 at Ocean Beach */
  time: number;
  /** 0 for one commit, 1 for ten */
  weight: number;
  repo: string | null;
}

export interface Water {
  field: Field;
  /** What the lines keep out of */
  clear: Rect[];
  period: number;
  swells: Swell[];
  now: number;
  /** Seconds, for the drift */
  clock: number;
  knot: Knot;
  ripple: Ripple;
}

const ramp = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The swell lines as points instead of pixels. The shader only ever asks each pixel how
 * long the swell took to reach it, so a line that is going to move has to be found first:
 * walk the grid for each swell's own travel time, then join up the pieces.
 */
export function traceLines(water: Water, view: Rect): Line[] {
  const { field, swells, now, clock, period, clear, knot, ripple } = water;
  const { cell, origin, data } = field;
  const c0 = Math.max(0, Math.floor((view.x - origin) / cell) - 6);
  const r0 = Math.max(0, Math.floor((view.y - origin) / cell) - 6);
  const cols = Math.min(field.cols, Math.ceil((view.x + view.w - origin) / cell) + 6) - c0;
  const rows = Math.min(field.rows, Math.ceil((view.y + view.h - origin) / cell) + 6) - r0;
  if (cols < 3 || rows < 3) return [];

  // Travel time as drawn: parted around the mark, and drifting
  const time = new Float32Array(cols * rows);
  const middle = readTime(field, knot.x, knot.y);
  const drift = (x: number, y: number) =>
    Math.sin(x * 0.013 + y * 0.021 + clock * 0.5) + Math.sin(y * 0.034 - x * 0.008 - clock * 0.37);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const from = ((r + r0) * field.cols + c + c0) * 4;
      const x = origin + (c + c0) * cell;
      const y = origin + (r + r0) * cell;
      if (data[from + 1] < 0.2) {
        time[r * cols + c] = NaN; // land
        continue;
      }
      const [dx, dy] = [x - knot.x, y - knot.y];
      const k = parting(knot, ripple, dx, dy);
      const t = readTime(field, knot.x + dx * k, knot.y + dy * k);
      // Dead still inside the mark, so lines run round its edge and never through it
      const calm = (dx / knot.rx) ** 2 + (dy / knot.ry) ** 2 < 1;
      time[r * cols + c] = calm ? middle : t + drift(x, y) * 0.55 * data[from + 2];
    }
  }

  // Swells are oldest first, so their times run high to low
  const times = swells.map((s) => (now - s.at) / TRAVEL);
  let first = times.findIndex((t) => t < LAST);
  if (first < 0) first = times.length;
  let last = times.length - 1;
  while (last >= 0 && times[last] < -0.03) last--;

  // Where each line crosses the grid, joined to its neighbours along the line
  const seen = new Map<number, number>();
  const px: number[] = [];
  const py: number[] = [];
  const link: number[] = [];
  const own: number[] = [];
  const visit = (s: number, edge: number, x: number, y: number) => {
    const key = s * cols * rows * 2 + edge;
    let i = seen.get(key);
    if (i === undefined) {
      i = px.length;
      seen.set(key, i);
      px.push(x);
      py.push(y);
      link.push(-1, -1);
      own.push(s);
    }
    return i;
  };
  const join = (a: number, b: number) => {
    link[a * 2 + (link[a * 2] < 0 ? 0 : 1)] = b;
    link[b * 2 + (link[b * 2] < 0 ? 0 : 1)] = a;
  };
  const cut: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i = r * cols + c;
      const nw = time[i];
      const ne = time[i + 1];
      const sw = time[i + cols];
      const se = time[i + cols + 1];
      const lo = Math.min(nw, ne, sw, se);
      const hi = Math.max(nw, ne, sw, se);
      if (!(hi < 9)) continue; // land at a corner
      for (let s = lastAbove(times, lo, first, last); s >= first && times[s] < hi; s--) {
        const t = times[s];
        const x = origin + (c + c0) * cell;
        const y = origin + (r + r0) * cell;
        cut.length = 0;
        if (nw < t !== ne < t) cut.push(visit(s, i * 2, x + (cell * (t - nw)) / (ne - nw), y));
        if (nw < t !== sw < t) cut.push(visit(s, i * 2 + 1, x, y + (cell * (t - nw)) / (sw - nw)));
        if (ne < t !== se < t) cut.push(visit(s, i * 2 + 3, x + cell, y + (cell * (t - ne)) / (se - ne)));
        if (sw < t !== se < t) cut.push(visit(s, (i + cols) * 2, x + (cell * (t - sw)) / (se - sw), y + cell));
        for (let k = 0; k + 1 < cut.length; k += 2) join(cut[k], cut[k + 1]);
      }
    }
  }

  const lines: Line[] = [];
  const done = new Uint8Array(px.length);
  const walk = (start: number) => {
    const chain = [start];
    done[start] = 1;
    for (let at = start; ; ) {
      const next = [link[at * 2], link[at * 2 + 1]].find((n) => n >= 0 && !done[n]);
      if (next === undefined) break;
      done[next] = 1;
      chain.push(next);
      at = next;
    }
    const run = [0];
    for (let i = 1; i < chain.length; i++) {
      run.push(run[i - 1] + Math.hypot(px[chain[i]] - px[chain[i - 1]], py[chain[i]] - py[chain[i - 1]]));
    }
    const length = run[run.length - 1];
    if (length < SHORTEST) return;

    const s = own[start];
    const swell = swells[s];
    const t = times[s];
    const weight = (swell.commits - 1) / 9;
    const points = new Float32Array(POINTS * 2);
    const look = new Float32Array(POINTS * 2);
    // Same sums as the shader, so nothing changes when these take over
    const gap = Math.min(
      s > 0 ? times[s - 1] - t : 1,
      s < times.length - 1 ? t - times[s + 1] : 1,
    );
    const reach = ramp(-0.03, 0.05, t) * (1 - ramp(1, 1.22, t));
    for (let k = 0, at = 0; k < POINTS; k++) {
      const goal = (length * k) / (POINTS - 1);
      while (at < chain.length - 2 && run[at + 1] < goal) at++;
      const u = Math.min(1, (goal - run[at]) / Math.max(1e-6, run[at + 1] - run[at]));
      const x = px[chain[at]] + (px[chain[at + 1]] - px[chain[at]]) * u;
      const y = py[chain[at]] + (py[chain[at + 1]] - py[chain[at]]) * u;
      points[k * 2] = x;
      points[k * 2 + 1] = y;

      const i = (Math.round((y - origin) / cell) * field.cols + Math.round((x - origin) / cell)) * 4;
      const stand = (0.62 + 0.38 * ramp(0.1, 0.8, t)) * (data[i + 3] || 1);
      look[k * 2] = Math.min(
        (0.3 + 1.35 * weight) * stand,
        Math.max(0.3 + 0.35 * weight, (gap / Math.max(1e-5, data[i + 2])) * 0.5 - 0.5),
      );
      let quiet = ramp(1, 1.06, Math.hypot((x - knot.x) / knot.rx, (y - knot.y) / knot.ry));
      for (const b of clear) {
        const away = Math.hypot(Math.max(b.x - x, x - b.x - b.w, 0), Math.max(b.y - y, y - b.y - b.h, 0));
        quiet = Math.min(quiet, 0.12 + 0.88 * ramp(0, 64, away));
      }
      const beat = (0.5 + 0.5 * Math.cos(2 * Math.PI * (clock / period - t * 3.2) + drift(x, y) * 0.25)) ** 3;
      look[k * 2 + 1] = Math.min(1, (0.42 + 0.58 * weight) * (0.74 + 0.38 * beat)) * reach * quiet;
    }
    lines.push({ points, look, time: t, weight, repo: swell.repo });
  };
  for (let i = 0; i < px.length; i++) if (!done[i] && link[i * 2 + 1] < 0) walk(i);
  for (let i = 0; i < px.length; i++) if (!done[i]) walk(i);
  return lines;
}

/** Index of the last of `times`, which run high to low, that is above `t` */
function lastAbove(times: number[], t: number, first: number, last: number): number {
  let lo = first;
  let hi = last + 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] > t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
