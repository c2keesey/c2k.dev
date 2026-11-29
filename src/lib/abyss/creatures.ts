/**
 * The living forms. Each route's projects take one shape in the water, drawn as light:
 *
 *   core → medusa · config → nautilus · claude → siphonophore
 *   automation → comb jelly · software → radiolarian · hardware → coral
 *
 * Everything a form does is a reading. Its pulse is the project's real heartbeat
 * (2s / 5s / 8s), its brightness is how much was pushed this week, its trailing length
 * (tentacles, chain, branches) is how many of the last 52 weeks saw commits, its size says
 * project or small build, and its status changes how it lives: standby is dim and hollow,
 * deploying flickers while it forms, offline has no light at all.
 *
 * In bright shallow water bioluminescence can't be seen, so the same forms draw as ink.
 */
import type { Route } from '@/components/system';
import type { RGB } from './color';

export type Mode = 'glow' | 'ink';

export interface Look {
  route: Route;
  rgb: RGB; // 0..1
  /** 0..1 overall light */
  I: number;
  /** heartbeat envelope now, 0..1 (sharp rise, slow fall) */
  beat: number;
  /** seconds */
  t: number;
  scale: number;
  /** 0..1: share of the last year with commits (trailing length) */
  reach: number;
  seed: number;
  hollow: boolean;
  /** iridescence partners for comb rows */
  alt: RGB[];
}

const TAU = Math.PI * 2;

/* ───────────── glow sprites ───────────── */

const sprites = new Map<string, HTMLCanvasElement>();
function sprite(rgb: RGB) {
  const r = Math.round(rgb[0] * 255), g = Math.round(rgb[1] * 255), b = Math.round(rgb[2] * 255);
  const key = `${r},${g},${b}`;
  let s = sprites.get(key);
  if (!s) {
    s = document.createElement('canvas');
    s.width = s.height = 64;
    const x = s.getContext('2d')!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
    gr.addColorStop(0.18, `rgba(${r},${g},${b},0.55)`);
    gr.addColorStop(0.5, `rgba(${r},${g},${b},0.14)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    if (sprites.size > 64) sprites.clear();
    sprites.set(key, s);
  }
  return s;
}

export function glow(c: CanvasRenderingContext2D, x: number, y: number, rad: number, rgb: RGB, a: number) {
  if (a <= 0.004 || rad < 0.5) return;
  c.globalAlpha = Math.min(1, a * 1.25);
  c.drawImage(sprite(rgb), x - rad, y - rad, rad * 2, rad * 2);
  c.globalAlpha = 1;
}

export const rgba = (c: RGB, a: number) =>
  `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/* ───────────── forms ───────────── */

type Draw = (c: CanvasRenderingContext2D, x: number, y: number, L: Look, m: Mode) => void;

/** stroke a polyline whose alpha fades from a0 to a1 along its length */
function trail(c: CanvasRenderingContext2D, pts: number[], rgb: RGB, a0: number, a1: number, w: number) {
  if (pts.length < 4) return;
  const n = pts.length / 2;
  const g = c.createLinearGradient(pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]);
  g.addColorStop(0, rgba(rgb, a0));
  g.addColorStop(1, rgba(rgb, a1));
  c.strokeStyle = g;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 1; i < n; i++) c.lineTo(pts[i * 2], pts[i * 2 + 1]);
  c.stroke();
}

const medusa: Draw = (c, x, y, L, m) => {
  const s = L.scale;
  const R = 30 * s;
  const glowMode = m === 'glow';
  const I = L.I;
  const bw = R * (1 - 0.15 * L.beat);
  const bh = R * 0.8 * (1 + 0.12 * L.beat);
  const yy = y - bh * 0.2;
  if (glowMode) glow(c, x, yy - bh * 0.35, R * 3.4, L.rgb, 0.32 * I);

  // tentacles first, so the bell sits over them
  const n = Math.round(8 + 12 * L.reach);
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    const x0 = x - bw * 0.9 + bw * 1.8 * f;
    const len = R * (1.4 + 2.6 * L.reach) * (0.7 + 0.3 * hash(L.seed + i));
    const pts: number[] = [];
    for (let k = 0; k <= 14; k++) {
      const q = k / 14;
      pts.push(x0 + (x0 - x) * 0.12 * q * (1 - L.beat) + Math.sin(L.t * 1.1 + i * 0.9 + q * 5) * (1.5 + 8 * q) * s, yy + 3 * s + len * q);
    }
    trail(c, pts, L.rgb, (glowMode ? 0.55 : 0.5) * I, 0, glowMode ? 0.9 : 0.8);
  }
  // oral arms
  for (let i = 0; i < 4; i++) {
    const pts: number[] = [];
    const x0 = x + (i - 1.5) * bw * 0.16;
    for (let k = 0; k <= 10; k++) {
      const q = k / 10;
      pts.push(x0 + Math.sin(L.t * 0.8 + i * 1.7 + q * 4) * (2 + 5 * q) * s, yy + 2 * s + R * 1.3 * q);
    }
    trail(c, pts, L.rgb, 0.5 * I, 0.02, 2.2 * s);
  }

  // the bell
  c.beginPath();
  for (let i = 0; i <= 28; i++) {
    const a = Math.PI + (Math.PI * i) / 28;
    const px = x + Math.cos(a) * bw;
    const py = yy + Math.sin(a) * bh * (1 + 0.15 * Math.sin(a * 2 + Math.PI));
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  for (let i = 0; i <= 24; i++) {
    const f = i / 24;
    c.lineTo(x + bw - 2 * bw * f, yy + 3.2 * s * Math.abs(Math.sin(f * Math.PI * 8)));
  }
  c.closePath();
  if (!L.hollow) {
    const g = c.createRadialGradient(x, yy - bh * 0.7, 0, x, yy - bh * 0.4, bw * 1.3);
    g.addColorStop(0, rgba(L.rgb, (glowMode ? 0.34 : 0.22) * I));
    g.addColorStop(1, rgba(L.rgb, (glowMode ? 0.05 : 0.04) * I));
    c.fillStyle = g;
    c.fill();
  }
  c.strokeStyle = rgba(L.rgb, (glowMode ? 0.85 : 0.9) * I);
  c.lineWidth = 1.2;
  c.stroke();

  // radial canals and the four gonads
  c.lineWidth = 0.8;
  c.strokeStyle = rgba(L.rgb, 0.4 * I);
  c.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 4;
    c.moveTo(x, yy - bh * 0.15);
    c.lineTo(x + Math.cos(a) * bw * 0.95, yy + Math.sin(a) * bh * 0.95);
    c.moveTo(x + Math.cos(a) * bw * 0.45 + 5 * s, yy + Math.sin(a) * bh * 0.45);
    c.arc(x + Math.cos(a) * bw * 0.45, yy + Math.sin(a) * bh * 0.45, 5 * s, 0, TAU);
  }
  c.stroke();

  // lights travelling round the rim
  for (let i = 0; i < 14; i++) {
    const f = i / 13;
    const px = x - bw + 2 * bw * f;
    const b = 0.5 + 0.5 * Math.sin(L.t * 2.4 - i * 0.7);
    if (glowMode) glow(c, px, yy + 1.5 * s, 5 * s, L.rgb, 0.9 * I * b);
    else {
      c.fillStyle = rgba(L.rgb, 0.8 * I * b);
      c.fillRect(px - 1, yy, 2, 2);
    }
  }
};

const nautilus: Draw = (c, x, y, L, m) => {
  const s = L.scale;
  const R = 41 * s;
  const glowMode = m === 'glow';
  const I = L.I;
  const b = 0.18;
  const tMax = 3.25 * Math.PI;
  const a = R / Math.exp(b * tMax);
  const rot = L.t * 0.05 + L.seed;
  const P = (th: number): [number, number] => {
    const r = a * Math.exp(b * th);
    return [x + Math.cos(th + rot) * r, y + Math.sin(th + rot) * r * 0.92];
  };
  if (glowMode) glow(c, x, y, R * 3, L.rgb, 0.3 * I);

  // tentacles reaching from the aperture
  const [ax, ay] = P(tMax);
  const [bx, by] = P(tMax - TAU);
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const dir = Math.atan2(my - y, mx - x) + 0.9;
  const nt = Math.round(10 + 14 * L.reach);
  for (let i = 0; i < nt; i++) {
    const spread = (i / (nt - 1) - 0.5) * 1.3;
    const len = R * (0.45 + 0.55 * L.reach) * (0.7 + 0.3 * hash(i + L.seed));
    const pts: number[] = [];
    for (let k = 0; k <= 8; k++) {
      const q = k / 8;
      const ang = dir + spread + Math.sin(L.t * 1.3 + i + q * 3) * 0.25 * q;
      pts.push(mx + Math.cos(ang) * len * q, my + Math.sin(ang) * len * q);
    }
    trail(c, pts, L.rgb, 0.5 * I, 0, 0.8);
  }

  // shell: the spiral, its chambers, the aperture
  if (!L.hollow) {
    c.beginPath();
    for (let th = tMax - TAU; th <= tMax; th += 0.12) {
      const [px, py] = P(th);
      th === tMax - TAU ? c.moveTo(px, py) : c.lineTo(px, py);
    }
    for (let th = tMax; th >= tMax - TAU; th -= 0.12) {
      const [px, py] = P(th - TAU);
      c.lineTo(px, py);
    }
    c.closePath();
    c.fillStyle = rgba(L.rgb, (glowMode ? 0.1 : 0.08) * I);
    c.fill();
  }
  c.strokeStyle = rgba(L.rgb, 0.85 * I);
  c.lineWidth = 1.2;
  c.beginPath();
  for (let th = 0.4; th <= tMax; th += 0.08) {
    const [px, py] = P(th);
    th === 0.4 ? c.moveTo(px, py) : c.lineTo(px, py);
  }
  c.lineTo(bx, by);
  c.stroke();
  c.lineWidth = 0.8;
  c.strokeStyle = rgba(L.rgb, 0.45 * I);
  c.beginPath();
  for (let k = 1; k < 16; k++) {
    const th = tMax - (TAU * k) / 15;
    const [p1x, p1y] = P(th);
    const [p2x, p2y] = P(th - TAU);
    const [cx, cy] = P(th - TAU * 0.5);
    c.moveTo(p1x, p1y);
    c.quadraticCurveTo((p1x + p2x) / 2 + (cx - (p1x + p2x) / 2) * 0.15, (p1y + p2y) / 2 + (cy - (p1y + p2y) / 2) * 0.15, p2x, p2y);
  }
  c.stroke();

  // a light running the siphuncle, outward, once per heartbeat
  const ph = L.beat;
  for (let k = 0; k < 3; k++) {
    const th = 0.6 + (tMax - 0.6) * ((1 - ph + k * 0.08) % 1);
    const [px, py] = P(th - Math.PI * 0.35);
    if (glowMode) glow(c, px, py, 7 * s, L.rgb, 0.9 * I * (1 - k * 0.3));
    else {
      c.fillStyle = rgba(L.rgb, 0.8 * I);
      c.fillRect(px - 1.5, py - 1.5, 3, 3);
    }
  }
};

const siphonophore: Draw = (c, x, y, L, m) => {
  const s = L.scale;
  const glowMode = m === 'glow';
  const I = L.I;
  const R = 30 * s;
  const len = R * (2.4 + 3.6 * L.reach);
  const top = y - R * 0.9;
  const N = 30;
  const pts: number[] = [];
  for (let k = 0; k <= N; k++) {
    const q = k / N;
    pts.push(x + Math.sin(L.t * 0.6 + q * 4.5 + L.seed) * 9 * s * q + Math.sin(L.t * 1.3 + q * 9) * 2 * s * q, top + len * q);
  }
  if (glowMode) glow(c, x, top + len * 0.3, R * 2.6, L.rgb, 0.22 * I);
  trail(c, pts, L.rgb, 0.9 * I, 0.2 * I, 1.4);
  // swimming bells at the top
  for (let k = 0; k < 3; k++) {
    const by = top - 6 * s - k * 9 * s;
    const bw = (8 - k * 1) * s * (1 - 0.18 * L.beat);
    c.beginPath();
    c.ellipse(x + Math.sin(L.t + k) * s, by, bw, 5.5 * s, 0, 0, TAU);
    if (!L.hollow) {
      c.fillStyle = rgba(L.rgb, 0.16 * I);
      c.fill();
    }
    c.strokeStyle = rgba(L.rgb, 0.85 * I);
    c.lineWidth = 1;
    c.stroke();
  }
  if (glowMode) glow(c, x, top - 14 * s, 10 * s, L.rgb, 0.6 * I);
  // the colony: zooids with dangling tentacles, and a light passing down the stem
  const wave = L.beat;
  for (let k = 2; k <= N; k += 2) {
    const q = k / N;
    const px = pts[k * 2], py = pts[k * 2 + 1];
    const near = Math.exp(-((q - (1 - wave)) ** 2) / 0.006);
    const side = k % 4 === 0 ? 1 : -1;
    const tl = (5 + 9 * hash(k + L.seed)) * s;
    c.strokeStyle = rgba(L.rgb, (0.35 + 0.4 * near) * I * (1 - q * 0.5));
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(px, py);
    c.quadraticCurveTo(px + side * 5 * s, py + tl * 0.5, px + side * (3 + Math.sin(L.t * 2 + k) * 2) * s, py + tl);
    c.stroke();
    if (glowMode) glow(c, px, py, (3.5 + 3 * near) * s, L.rgb, (0.5 + 0.5 * near) * I);
    else {
      c.fillStyle = rgba(L.rgb, (0.55 + 0.45 * near) * I);
      c.beginPath();
      c.arc(px, py, 1.4 * s + near, 0, TAU);
      c.fill();
    }
  }
};

const combJelly: Draw = (c, x, y, L, m) => {
  const s = L.scale;
  const glowMode = m === 'glow';
  const I = L.I;
  const R = 32 * s;
  const rx = R * 0.62, ry = R;
  if (glowMode) glow(c, x, y, R * 2.8, L.rgb, 0.25 * I);
  // two long tentacles with side filaments
  for (const side of [-1, 1]) {
    const pts: number[] = [];
    const len = R * (1.6 + 2.6 * L.reach);
    for (let k = 0; k <= 16; k++) {
      const q = k / 16;
      pts.push(x + side * rx * 0.35 + side * Math.sin(L.t * 0.9 + q * 6 + side) * 10 * s * q, y + ry * 0.25 + len * q);
    }
    trail(c, pts, L.rgb, 0.45 * I, 0, 0.8);
    c.strokeStyle = rgba(L.rgb, 0.22 * I);
    c.lineWidth = 0.6;
    c.beginPath();
    for (let k = 3; k <= 16; k += 2) {
      const px = pts[k * 2], py = pts[k * 2 + 1];
      c.moveTo(px, py);
      c.lineTo(px + side * 5 * s, py + 4 * s);
    }
    c.stroke();
  }
  // body
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const v = (i / 40) * TAU;
    const px = x + Math.sin(v) * rx * (1 - 0.12 * Math.cos(v));
    const py = y - Math.cos(v) * ry;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
  if (!L.hollow) {
    c.fillStyle = rgba(L.rgb, (glowMode ? 0.08 : 0.07) * I);
    c.fill();
  }
  c.strokeStyle = rgba(L.rgb, 0.7 * I);
  c.lineWidth = 1;
  c.stroke();
  // eight comb rows, turning; the plates beat in a wave that runs down each row,
  // flashing through the sunset as they diffract
  const spin = L.t * 0.35 + L.seed;
  const cycle = L.beat;
  for (let i = 0; i < 8; i++) {
    const ph = spin + (i * Math.PI) / 4;
    const front = Math.cos(ph);
    if (front < -0.15) continue;
    const vis = 0.35 + 0.65 * Math.max(0, front);
    for (let j = 0; j < 10; j++) {
      const v = 0.22 * Math.PI + (j / 9) * 0.62 * Math.PI;
      const px = x + Math.sin(v) * rx * Math.sin(ph) * 0.96;
      const py = y - Math.cos(v) * ry * 0.96;
      const wave = Math.exp(-(((j / 9) - cycle) ** 2) / 0.02);
      const col = L.alt[(i + j + Math.floor(L.t * 3)) % L.alt.length];
      const a = (0.25 + 0.75 * wave) * vis * I;
      if (glowMode) glow(c, px, py, (3.2 + 4.5 * wave) * s, wave > 0.3 ? col : L.rgb, a * 1.2);
      else {
        c.fillStyle = rgba(wave > 0.3 ? col : L.rgb, a);
        c.fillRect(px - 1.2, py - 0.6, 2.4, 1.2);
      }
    }
  }
};

const radiolarian: Draw = (c, x, y, L, m) => {
  const s = L.scale;
  const glowMode = m === 'glow';
  const I = L.I;
  const R = 24 * s;
  const rot = L.t * 0.12 * (L.seed % 2 ? 1 : -1) + L.seed;
  if (glowMode) glow(c, x, y, R * 2.6, L.rgb, 0.26 * I);
  const sp = Math.round(12 + 12 * L.reach);
  c.lineWidth = 0.8;
  for (let i = 0; i < sp; i++) {
    const a = rot + (i / sp) * TAU;
    const l = R * (1.05 + 0.35 * hash(i + L.seed) + 0.25 * L.reach);
    const x0 = x + Math.cos(a) * R * 0.72, y0 = y + Math.sin(a) * R * 0.72;
    const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l;
    c.strokeStyle = rgba(L.rgb, 0.55 * I);
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
    const tw = 0.5 + 0.5 * Math.sin(L.t * 1.7 + i * 2.1);
    if (glowMode) glow(c, x1, y1, 4 * s, L.rgb, 0.7 * I * tw);
  }
  // lattice: an octagon and the star inside it, counter-turning
  const ring = (n: number, r: number, ro: number, step: number) => {
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = ro + ((i * step) % n) * (TAU / n);
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.stroke();
  };
  c.strokeStyle = rgba(L.rgb, 0.85 * I);
  c.lineWidth = 1.1;
  ring(8, R * 0.72, rot, 1);
  c.lineWidth = 0.7;
  c.strokeStyle = rgba(L.rgb, 0.45 * I);
  ring(8, R * 0.72, rot, 3);
  c.beginPath();
  c.arc(x, y, R * 0.36 * (1 + 0.08 * L.beat), 0, TAU);
  if (!L.hollow) {
    c.fillStyle = rgba(L.rgb, 0.12 * I);
    c.fill();
  }
  c.stroke();
  if (glowMode) glow(c, x, y, R * (0.6 + 0.5 * L.beat), L.rgb, 0.9 * I);
  else {
    c.fillStyle = rgba(L.rgb, 0.6 * I);
    c.beginPath();
    c.arc(x, y, 3 * s, 0, TAU);
    c.fill();
  }
};

const branches = new Map<number, number[][]>();
function coralOf(seed: number, reach: number) {
  const key = seed * 100 + Math.round(reach * 4);
  let b = branches.get(key);
  if (b) return b;
  b = [];
  const depth = 4 + Math.round(reach * 2);
  const grow = (x: number, y: number, a: number, l: number, d: number, k: number) => {
    const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l;
    b!.push([x, y, x1, y1, d]);
    if (d >= depth) return;
    const spread = 0.32 + 0.3 * hash(k * 7 + seed);
    grow(x1, y1, a - spread, l * (0.7 + 0.12 * hash(k + seed)), d + 1, k * 2 + 1);
    if (hash(k * 3 + seed) > 0.12) grow(x1, y1, a + spread, l * (0.7 + 0.12 * hash(k * 5 + seed)), d + 1, k * 2 + 2);
  };
  grow(0, 0, -Math.PI / 2, 18, 0, 1);
  branches.set(key, b);
  return b;
}

const coral: Draw = (c, x, y, L, m) => {
  const s = L.scale;
  const glowMode = m === 'glow';
  const I = L.I;
  const segs = coralOf(L.seed, L.reach);
  const by = y + 34 * s; // the holdfast; the fan rises above it
  if (glowMode) glow(c, x, y, 70 * s, L.rgb, 0.2 * I);
  for (const [x0, y0, x1, y1, d] of segs) {
    const sw = Math.sin(L.t * 0.5 + d * 0.6) * 0.012 * d;
    const X0 = x + (x0 + y0 * sw) * s, Y0 = by + y0 * s;
    const X1 = x + (x1 + y1 * sw) * s, Y1 = by + y1 * s;
    c.strokeStyle = rgba(L.rgb, (0.75 - d * 0.08) * I);
    c.lineWidth = Math.max(0.6, (2.4 - d * 0.35) * s);
    c.beginPath();
    c.moveTo(X0, Y0);
    c.lineTo(X1, Y1);
    c.stroke();
    // polyps along the outer branches, blinking with the heartbeat
    if (d >= 3) {
      const b = Math.max(0, Math.sin(L.t * 0.7 + x1 * 0.3 + y1 * 0.2)) * (0.4 + 0.6 * L.beat);
      if (glowMode) glow(c, X1, Y1, (3 + 3 * b) * s, L.rgb, (0.35 + 0.65 * b) * I);
      else {
        c.fillStyle = rgba(L.rgb, (0.5 + 0.5 * b) * I);
        c.fillRect(X1 - 1, Y1 - 1, 2, 2);
      }
    }
  }
};

export const FORM_DRAW: Record<Route, Draw> = {
  core: medusa,
  config: nautilus,
  claude: siphonophore,
  automation: combJelly,
  software: radiolarian,
  hardware: coral,
};

/** roughly how far each form reaches from its centre, for hit areas and culling */
export function extent(route: Route, scale: number, reach: number) {
  const base = { core: 34, config: 46, claude: 30, automation: 34, software: 30, hardware: 50 }[route] * scale;
  const down = { core: 30 * (1.4 + 2.6 * reach) + 10, config: 40, claude: 30 * (2.4 + 3.6 * reach), automation: 32 * (1.8 + 2.6 * reach), software: 34, hardware: 40 }[route] * scale;
  return { r: base, up: base, down };
}

/** the heartbeat: a quick swell of light, then a slow fade, once per period */
export function heartbeat(t: number, period: number, phase: number) {
  const p = ((t + phase) / period) % 1;
  return p < 0.12 ? p / 0.12 : Math.exp(-(p - 0.12) * 4.5);
}
