import { PACE } from '@/components/chart/chart-state';
import { readTime } from '@/components/chart/field';
import { TRAVEL } from '@/lib/voyage';
import { clamp, createScene, mix, painter, pull, smooth, stopwatch, type Opening, type Water } from '../opening';
import { entriesOf, written } from './entries';
import type { Course, Order } from './paint';

/**
 * From a sea of type out to the map. One last swell takes C2K with it, the rows that are left
 * bend into the map's own swell lines, each now saying which commits it is, and the camera pulls
 * back until they are too small to read and are the lines.
 */

/** When things happen, ms from the start */
const CLEAR = [0, 820];
const STEER = [420, 1250];
const PULL = [960, 3300];
const NAME = 2350;
/** How far out type is still type, and from where it is a line */
const TYPE = [4.2, 1.9];

/** How close it starts, and how many lines there should be in view */
const CLOSEST = [8, 9, 10, 11, 12];
const LINES = 11;
/** Places along a line, px on the map */
const APART = 5;

/** The stretch of water to start on: how far down the window, and how close */
function findWater({ port, field }: Water, ages: number[], w: number, h: number) {
  let best = { y: 0.25 * h, zoom: CLOSEST[0] };
  let least = Infinity;
  for (let y = 0.05 * h; y < 0.55 * h; y += 4) {
    for (const zoom of CLOSEST) {
      const x = port.scrollLeft + w / 2;
      const top = readTime(field, x, port.scrollTop + y - y / zoom);
      const bottom = readTime(field, x, port.scrollTop + y + (h - y) / zoom);
      const seen = ages.filter((t) => t > top && t < bottom).sort((a, b) => a - b);
      const edges = [top, ...seen, bottom].map((t) => (t - top) / (bottom - top));
      const uneven = edges.slice(1).reduce((sum, t, i) => sum + (t - edges[i]) ** 2, 0);
      const cost = Math.abs(seen.length - LINES) * 0.06 + uneven;
      if (cost < least) [best, least] = [{ y, zoom }, cost];
    }
  }
  return best;
}

/** The map's lines across the window, as places the type can go to */
function chart({ port, field }: Water, ages: number[]): Omit<Course, 'lines' | 'texts'> & { ids: number[]; ages: number[] } {
  const { scrollLeft: left, scrollTop: top, clientWidth: w, clientHeight: h } = port;
  const from = left - 3 * APART;
  const steps = Math.ceil(w / APART) + 7;
  const order = ages.map((t, i) => ({ t, i })).filter(({ t }) => t > -0.02 && t < 1.3).sort((a, b) => a.t - b.t);
  const down = new Float32Array(order.length * steps * 2).fill(-1000);
  // How fast they are going, shares of the trip in a second
  const rate = (PACE * 1000) / TRAVEL;
  const seen = new Set<number>();
  const STEP = 3;
  for (let s = 0; s < steps; s++) {
    const x = from + s * APART;
    let n = 0;
    let t0 = readTime(field, x, top - 60);
    while (n < order.length && order[n].t < t0) n++;
    for (let y = top - 60 + STEP; y < top + h + 60 && n < order.length; y += STEP) {
      const t1 = readTime(field, x, y);
      // Up against the land the time jumps, and there is no line to follow
      const steep = t1 - t0 > 0.02;
      while (n < order.length && order[n].t <= t1) {
        if (!steep) {
          const at = 2 * (n * steps + s);
          down[at] = y - STEP * (1 - (order[n].t - t0) / Math.max(1e-6, t1 - t0));
          down[at + 1] = (rate * STEP) / Math.max(1e-6, t1 - t0);
          seen.add(n);
        }
        n++;
      }
      t0 = Math.max(t0, t1);
    }
  }
  const kept = [...seen].sort((a, b) => a - b);
  const only = new Float32Array(kept.length * steps * 2);
  kept.forEach((n, i) => only.set(down.subarray(n * steps * 2, (n + 1) * steps * 2), i * steps * 2));
  return { count: kept.length, steps, from, apart: APART, down: only, ids: kept.map((n) => order[n].i), ages: kept.map((n) => order[n].t) };
}

export function createPrint(el: HTMLElement, water: Water, reveal: () => void): Opening {
  const { port, swells, lines } = water;
  const { clientWidth: w, clientHeight: h, scrollLeft: left, scrollTop: top } = port;
  const box = el.getBoundingClientRect();
  const corner = port.getBoundingClientRect();
  const ages = lines();
  const spot = findWater(water, ages, w, h);
  const [x, y] = [left + w / 2, top + spot.y];
  const { ids, ages: along, ...course } = chart(water, ages);

  // ── Which row of type goes to which line ──
  const narrow = Math.min(box.width, box.height) < 500; // as in paint.ts
  const tall = narrow ? 13.4 : 16.6;
  const taken = new Set<number>();
  const info = new Float32Array(Math.max(1, ids.length) * 4);
  const middle = Math.round((x - course.from) / APART);
  ids.forEach((id, i) => {
    const there = corner.y + spot.y + (course.down[2 * (i * course.steps + middle)] - y) * spot.zoom;
    let row = -1;
    if (there > -3 * tall && there < box.height + 3 * tall) {
      const near = clamp(there / box.height) * (Math.ceil(box.height / tall) - 1);
      for (let off = 0; off < 9 && row < 0; off++)
        for (const r of [Math.round(near) + off, Math.round(near) - off]) if (row < 0 && r >= 0 && r < 128 && !taken.has(r)) row = r;
      taken.add(row);
    }
    info.set([row, i, (swells[id].commits - 1) / 9, along[i]], i * 4);
  });
  const tell = (order: Order) => painter()?.postMessage(order);
  tell({ entries: entriesOf(swells.filter((s) => s.at <= Date.now())) });
  tell({
    course: { ...course, lines: info, texts: ids.map((id) => written(swells[id])) },
    x, y, zoom: spot.zoom, left: left - corner.x, top: top - corner.y,
  });

  const scene = createScene(el, port, reveal);
  const clock = stopwatch();
  return {
    stop: scene.end,
    step() {
      const ms = clock();
      scene.uncover();
      const out = pull(clamp((ms - PULL[0]) / (PULL[1] - PULL[0])));
      const zoom = Math.exp(Math.log(spot.zoom) * (1 - out));
      const far = smooth(Math.log(TYPE[0]), Math.log(TYPE[1]), Math.log(zoom));
      tell({
        ms, zoom,
        clear: clamp((ms - CLEAR[0]) / (CLEAR[1] - CLEAR[0])),
        steer: clamp((ms - STEER[0]) / (STEER[1] - STEER[0])),
        fade: 1 - far,
      });
      scene.move(x, y, zoom);
      if (ms > NAME) scene.show();
      if (out === 1) {
        scene.end();
        return null;
      }
      return {
        x, y, zoom, close: 0, shown: mix(0, 1, smooth(0, 0.8, far)),
        pane: { x: left - corner.x, y: top - corner.y, w: box.width, h: box.height },
      };
    },
  };
}
