import { codeToDepth, fromLatLon, sampleDepth, toGround, toPage, type Frame } from './frame';

/**
 * How long the swell takes to reach every point on the page.
 *
 * A wave slows down as the water gets shallow, so a front that starts out straight bends
 * around shoals and turns in to face the beach. Every swell line on the chart is one
 * contour of this field, which is solved from the real depths: the eikonal equation,
 * |∇T| = 1/c, with c the speed of a wave of the buoy's period in that depth.
 */
export interface Field {
  /** Grid spacing and the page position of its first point */
  cell: number;
  origin: number;
  cols: number;
  rows: number;
  /** Interleaved: travel time (0 at the page's edge, 1 at Ocean Beach), depth in meters,
      |∇T| per pixel, and how much taller the swell stands here than in deep water */
  data: Float32Array;
}

/** Room around the page for a straight front to form */
const MARGIN = 96;
const G = 9.81;

interface Speeds {
  phase: Float32Array;
  /** Height relative to deep water, from the slowing of the wave's energy */
  shoal: Float32Array;
}

/** Speed by depth code, from the dispersion relation ω² = gk tanh(kh) */
function speeds(period: number): Speeds {
  const w = (2 * Math.PI) / period;
  const deep = G / w;
  const phase = new Float32Array(256);
  const shoal = new Float32Array(256);
  for (let code = 0; code < 256; code++) {
    const h = Math.max(1.2, codeToDepth(code));
    let k = (w * w) / G;
    for (let i = 0; i < 40; i++) {
      const next = (w * w) / (G * Math.tanh(k * h));
      k = (k + next) / 2;
    }
    phase[code] = w / k;
    const group = 0.5 * (w / k) * (1 + (2 * k * h) / Math.sinh(Math.min(2 * k * h, 60)));
    shoal[code] = Math.sqrt(deep / 2 / group);
  }
  // Land: slow enough that nothing arrives through it
  phase[0] = 0.8;
  return { phase, shoal };
}

/** Points just off Ocean Beach, where a swell's seven days end */
const BEACH = [37.735, 37.745, 37.755, 37.765, 37.775].map((lat) => fromLatLon(lat, -122.516));

export function solveField(
  f: Frame,
  depths: Uint8Array,
  { from, period }: { from: number; period: number },
): Field {
  const cell = Math.max(3.5, Math.sqrt((f.w * f.h) / 150_000));
  const cols = Math.ceil((f.w + 2 * MARGIN) / cell) + 1;
  const rows = Math.ceil((f.h + 2 * MARGIN) / cell) + 1;
  const size = cols * rows;
  const { phase, shoal } = speeds(period);

  const slow = new Float32Array(size);
  const depth = new Float32Array(size);
  const code = new Float32Array(size);
  const metersPerCell = cell * f.scale * 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x = c * cell - MARGIN;
      const y = r * cell - MARGIN;
      const d = sampleDepth(depths, ...toGround(f, x, y));
      code[i] = d;
      depth[i] = codeToDepth(d);
      const lo = Math.floor(d);
      const u = d - lo;
      slow[i] = metersPerCell / (phase[lo] * (1 - u) + phase[Math.min(255, lo + 1)] * u);
    }
  }

  // The front enters as a straight line, from the west and whichever side it leans to
  const rad = (from * Math.PI) / 180;
  const [ax, ay] = toPage(f, 0, 0);
  const [bx, by] = toPage(f, -Math.sin(rad) * f.scale, -Math.cos(rad) * f.scale);
  const dx = bx - ax;
  const dy = by - ay;
  const T = new Float32Array(size).fill(1e9);
  const fixed = new Uint8Array(size);
  const deepSlow = metersPerCell / phase[255];
  const enter = (c: number, r: number) => {
    const i = r * cols + c;
    T[i] = (c * dx + r * dy) * deepSlow;
    fixed[i] = 1;
  };
  for (let r = 0; r < rows; r++) enter(0, r);
  // Along the top or the bottom only as far as the coast. The Bay reaches the edge of the map
  // too, and nothing comes in there.
  const edge = dy > 0.02 ? 0 : dy < -0.02 ? rows - 1 : null;
  if (edge !== null) for (let c = 1; c < cols && code[edge * cols + c] >= 1; c++) enter(c, edge);

  // Fast sweeping: pass over the grid from each corner until nothing changes
  for (let pass = 0; pass < 24; pass++) {
    const right = pass % 2 === 0;
    const down = pass % 4 < 2;
    let change = 0;
    for (let n = 0; n < rows; n++) {
      const r = down ? n : rows - 1 - n;
      for (let m = 0; m < cols; m++) {
        const c = right ? m : cols - 1 - m;
        const i = r * cols + c;
        if (fixed[i]) continue;
        const a = Math.min(c > 0 ? T[i - 1] : 1e9, c < cols - 1 ? T[i + 1] : 1e9);
        const b = Math.min(r > 0 ? T[i - cols] : 1e9, r < rows - 1 ? T[i + cols] : 1e9);
        const s = slow[i];
        const gap = Math.abs(a - b);
        const t = gap >= s ? Math.min(a, b) + s : (a + b + Math.sqrt(2 * s * s - gap * gap)) / 2;
        if (t < T[i]) {
          change = Math.max(change, T[i] - t);
          T[i] = t;
        }
      }
    }
    if (pass > 3 && change < 1e-3) break;
  }

  smooth(T, cols, rows, 3);

  // Seven days run from the first water on the page to the beach
  const at = (x: number, y: number) =>
    T[Math.round((y + MARGIN) / cell) * cols + Math.round((x + MARGIN) / cell)];
  let start = Infinity;
  for (let x = 0; x <= f.w; x += cell) start = Math.min(start, at(x, 0), at(x, f.h));
  for (let y = 0; y <= f.h; y += cell) start = Math.min(start, at(0, y), at(f.w, y));
  const shore = BEACH.reduce((sum, p) => sum + at(...toPage(f, ...(p as [number, number]))), 0);
  const span = shore / BEACH.length - start;

  const data = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) data[i * 4] = (T[i] - start) / span;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const gx = (T[i + (c < cols - 1 ? 1 : 0)] - T[i - (c > 0 ? 1 : 0)]) / 2;
      const gy = (T[i + (r < rows - 1 ? cols : 0)] - T[i - (r > 0 ? cols : 0)]) / 2;
      data[i * 4 + 1] = depth[i];
      data[i * 4 + 2] = Math.hypot(gx, gy) / cell / span;
      data[i * 4 + 3] = shoal[Math.round(code[i])];
    }
  }
  return { cell, origin: -MARGIN, cols, rows, data };
}

function smooth(T: Float32Array, cols: number, rows: number, passes: number) {
  const tmp = new Float32Array(T.length);
  for (let p = 0; p < passes; p++) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        tmp[i] = (T[c > 0 ? i - 1 : i] + 2 * T[i] + T[c < cols - 1 ? i + 1 : i]) / 4;
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        T[i] = (tmp[r > 0 ? i - cols : i] + 2 * tmp[i] + tmp[r < rows - 1 ? i + cols : i]) / 4;
      }
    }
  }
}

/** Travel time alone, for asking a great many points */
export function readTime({ cell, origin, cols, rows, data }: Field, x: number, y: number): number {
  const c = Math.max(0, Math.min(cols - 1.001, (x - origin) / cell));
  const r = Math.max(0, Math.min(rows - 1.001, (y - origin) / cell));
  const left = Math.floor(c);
  const top = Math.floor(r);
  const i = (top * cols + left) * 4;
  const u = c - left;
  const v = r - top;
  return (
    (data[i] * (1 - u) + data[i + 4] * u) * (1 - v) +
    (data[i + cols * 4] * (1 - u) + data[i + cols * 4 + 4] * u) * v
  );
}

/** Travel time, depth and |∇T| at a page position */
export function readField(field: Field, x: number, y: number): [number, number, number] {
  const { cell, origin, cols, rows, data } = field;
  const c = Math.max(0, Math.min(cols - 1.001, (x - origin) / cell));
  const r = Math.max(0, Math.min(rows - 1.001, (y - origin) / cell));
  const i = (Math.floor(r) * cols + Math.floor(c)) * 4;
  const u = c % 1;
  const v = r % 1;
  const mix = (k: number) =>
    (data[i + k] * (1 - u) + data[i + 4 + k] * u) * (1 - v) +
    (data[i + cols * 4 + k] * (1 - u) + data[i + cols * 4 + 4 + k] * u) * v;
  return [mix(0), mix(1), mix(2)];
}
