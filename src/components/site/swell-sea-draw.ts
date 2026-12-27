import { sunPosition } from '@/lib/sun';
import { DAY, TRAVEL, type Swell } from '@/lib/swells';

/**
 * The view from the beach, drawn flat: a dusk sky, the horizon, and a line on the water
 * for every swell. A swell leaves the horizon when its commits are made and takes seven
 * days to come in. The ones that arrived in the last 24 hours break on the shore, one
 * after another.
 *
 * Everything here is a function of a clock, so the same code draws now, the roll-in when
 * the page opens, and the replay of the week.
 */

type RGB = [number, number, number];

interface Palette {
  /** Sky from the top of the page down to the horizon */
  bg: RGB;
  dusk: RGB;
  rose: RGB;
  ember: RGB;
  sun: RGB;
  /** Swell lines away from the light */
  line: RGB;
  /** Swell lines under the light */
  lit: RGB;
  foam: RGB;
  /** Outlines on the foam */
  edge: RGB;
  stars: boolean;
  /** Glow strength at night and at sunset */
  glow: [number, number];
}

const DARK: Palette = {
  bg: [10, 10, 11],
  dusk: [88, 40, 150],
  rose: [217, 70, 160],
  ember: [249, 115, 22],
  sun: [255, 176, 102],
  line: [176, 158, 214],
  lit: [255, 158, 92],
  foam: [232, 218, 244],
  edge: [246, 240, 250],
  stars: true,
  glow: [0.5, 1],
};

const WARM: Palette = {
  bg: [250, 247, 244],
  dusk: [196, 160, 226],
  rose: [244, 150, 170],
  ember: [251, 146, 60],
  sun: [240, 100, 30],
  line: [104, 66, 140],
  lit: [222, 84, 20],
  foam: [255, 255, 255],
  edge: [138, 104, 168],
  stars: false,
  glow: [0.55, 0.95],
};

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const rgba = ([r, g, b]: RGB, a: number) =>
  `rgba(${r | 0},${g | 0},${b | 0},${clamp(a).toFixed(3)})`;

/** A steady random number in 0..1 for a swell, so it keeps its shape between frames */
function hash(n: number, salt: number) {
  const s = Math.sin((n % 1e7) * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export interface SeaFrame {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Where the horizon sits, px from the top */
  horizon: number;
  /** Ambient seconds: drives the bob of the water and the shore break */
  t: number;
  /** The moment being shown, ms */
  clock: number;
  swells: Swell[];
  /** On the shore now, oldest first */
  breakers: Breaker[];
  warm: boolean;
  /** The swell under the pointer */
  picked: Swell | null;
  still: boolean;
}

/** The line where a swell turns seven days old and starts to break */
const breakLine = (h: number) => h - Math.min(104, h * 0.14);

/** How far down the water a swell of this age is, px */
function depthY(f: Pick<SeaFrame, 'h' | 'horizon'>, progress: number) {
  return f.horizon + 3 + (breakLine(f.h) - f.horizon - 3) * progress ** 1.12;
}

export const dayY = (f: Pick<SeaFrame, 'h' | 'horizon'>, day: number) =>
  depthY(f, (day * DAY) / TRAVEL);

/** Shared by neighbouring lines, so they rise and fall together and never tangle */
function bob(x: number, w: number, d: number, t: number) {
  const s = 0.22 + d;
  const u = (x - w / 2) / s;
  return (
    (0.5 + 6.5 * d ** 1.3) *
    (0.55 * Math.sin(u * 0.0062 + t * 0.42 + d * 9) +
      0.3 * Math.sin(u * 0.0137 - t * 0.3 + d * 17 + 1.3) +
      0.15 * Math.sin(u * 0.031 + t * 0.7 + d * 29))
  );
}

/** 0 for a swell of 1 commit, 1 for a swell of 10 */
const weight = (commits: number) => (clamp(commits, 1, 10) - 1) / 9;

function swellY(f: SeaFrame, s: Swell, x: number) {
  const d = clamp((f.clock - s.at) / TRAVEL);
  return depthY(f, d) + bob(x, f.w, d, f.t);
}

/** The swell whose line runs closest to a point, if one is within reach */
export function pickSwell(f: SeaFrame, x: number, y: number, reach: number): Swell | null {
  let best: Swell | null = null;
  let distance = reach;
  for (const s of f.swells) {
    const age = f.clock - s.at;
    if (age < 0 || age > TRAVEL) continue;
    const off = Math.abs(swellY(f, s, x) - y);
    if (off < distance) {
      distance = off;
      best = s;
    }
  }
  return best;
}

// ── Sky ──

interface Light {
  x: number;
  /** Height of the sun above the horizon, px; negative once it has set */
  up: number;
  /** The disc shows only when the sun is low. Higher up it would sit behind the text. */
  disc: number;
  glow: number;
  dark: number;
}

/** Looking south-west, so the sunset stays in frame from December to June */
function lightAt(f: SeaFrame, p: Palette): Light {
  const { alt, az, setAz } = sunPosition(f.clock);
  const place = (bearing: number) => f.w * (0.58 + (bearing - 241) / 165);
  // Once the sun is down, or before it swings into view, the glow keeps to where it sets
  const near = smooth(150, 200, az) * smooth(-14, -2, alt) * (1 - smooth(14, 26, alt));
  const x = place(setAz) + (place(az) - place(setAz)) * near;
  const atSunset = Math.exp(-((alt + 0.5) ** 2) / (2 * 7 ** 2)) * smooth(170, 215, az);
  return {
    x,
    up: (alt * f.w) / 165,
    disc: near * (1 - smooth(8, 14, alt)),
    glow: p.glow[0] + (p.glow[1] - p.glow[0]) * atSunset,
    dark: smooth(-3, -14, alt),
  };
}

const STARS = Array.from({ length: 150 }, (_, i) => ({
  x: hash(i, 1),
  y: hash(i, 2),
  a: 0.15 + hash(i, 3) * 0.5,
  r: hash(i, 4) < 0.1 ? 1.5 : 1,
  speed: 0.3 + hash(i, 5),
  phase: hash(i, 6) * 6.28,
}));

function drawSky(f: SeaFrame, p: Palette, light: Light) {
  const { ctx, w, horizon } = f;
  const { x, glow } = light;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, rgba(p.dusk, 0));
  sky.addColorStop(0.45, rgba(p.dusk, 0.1 * glow));
  sky.addColorStop(1, rgba(mix(p.dusk, p.rose, 0.3), 0.34 * glow));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, horizon);
  ctx.clip();
  const pool = (color: RGB, alpha: number, rx: number, ry: number) => {
    ctx.save();
    ctx.translate(x, horizon);
    ctx.scale(rx / ry, 1);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.35, rgba(color, alpha * 0.55));
    g.addColorStop(0.7, rgba(color, alpha * 0.14));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-ry, -ry, ry * 2, ry);
    ctx.restore();
  };
  const reach = Math.max(w, 700);
  pool(p.rose, 0.34 * glow, reach * 0.62, horizon * 0.95);
  pool(p.ember, 0.5 * glow, reach * 0.42, horizon * 0.5);
  pool(p.sun, 0.42 * glow, reach * 0.24, horizon * 0.17);

  if (p.stars && light.dark > 0) {
    for (const s of STARS) {
      const y = s.y * horizon * 0.92;
      const twinkle = f.still ? 1 : 0.7 + 0.3 * Math.sin(f.t * s.speed + s.phase);
      const low = 1 - 0.85 * (s.y * 0.92) ** 2;
      ctx.fillStyle = rgba(p.foam, s.a * light.dark * twinkle * low);
      ctx.fillRect(s.x * w, y, s.r, s.r);
    }
  }

  const r = clamp(w * 0.016, 13, 22);
  if (light.disc > 0 && light.up > -r) {
    ctx.fillStyle = rgba(p.sun, 0.9 * light.disc);
    ctx.beginPath();
    ctx.arc(x, horizon - light.up, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ── Water ──

/** Colour across a line: the light of the sky lies on the water under it and spreads
 *  as it comes in. */
function lineFill(f: SeaFrame, p: Palette, light: Light, d: number, alpha: number) {
  const half = f.w * (0.16 + 0.34 * d);
  const g = f.ctx.createLinearGradient(light.x - half, 0, light.x + half, 0);
  const lit = light.glow * (1 - 0.45 * d);
  const edge = mix(p.line, p.rose, 0.25 * (1 - d));
  g.addColorStop(0, rgba(edge, alpha));
  g.addColorStop(0.5, rgba(mix(edge, p.lit, lit), alpha + (1 - alpha) * 0.55 * lit));
  g.addColorStop(1, rgba(edge, alpha));
  return g;
}

/** A brush stroke across the water: thick where the swell stands up, a hair elsewhere */
function drawSwell(f: SeaFrame, p: Palette, light: Light, s: Swell, age: number) {
  const { ctx, w, t } = f;
  const d = age / TRAVEL;
  const big = weight(s.commits);
  const near = 0.3 + 0.7 * d;
  const full = (0.9 + 6.6 * big) * near;
  const hair = 0.35 + 0.35 * d;
  const seed = s.at / 60_000 + s.commits;
  const a = hash(seed, 1) * 6.28;
  const b = hash(seed, 2) * 6.28;
  const step = w < 700 ? 8 : 10;
  const base = depthY(f, d);

  const top: number[] = [];
  const thick: number[] = [];
  for (let x = -step; x <= w + step; x += step) {
    const u = (x - w / 2) / (0.35 + d);
    const body =
      0.5 +
      0.32 * Math.sin(u * 0.0046 + a + t * 0.07) +
      0.18 * Math.sin(u * 0.0113 + b - t * 0.05);
    top.push(base + bob(x, w, d, t));
    thick.push(hair + full * clamp(body) ** 1.5);
  }

  const chosen = f.picked === s;
  const dim = f.picked && !chosen ? 0.4 : 1;
  const fresh = smooth(0, 0.01, d);
  const alpha = (0.26 + 0.3 * d + 0.24 * big) * fresh * dim;
  ctx.fillStyle = chosen ? rgba(p.lit, 1) : lineFill(f, p, light, d, alpha);
  ctx.beginPath();
  for (let i = 0; i < top.length; i++) ctx.lineTo((i - 1) * step, top[i]);
  for (let i = top.length - 1; i >= 0; i--) {
    ctx.lineTo((i - 1) * step, top[i] + thick[i] + (chosen ? 0.8 : 0));
  }
  ctx.fill();
}

/** Hairlines of water between the swells. They carry no data and stay faint. */
function drawWater(f: SeaFrame, p: Palette, light: Light) {
  const { ctx, w } = f;
  const step = w < 700 ? 10 : 14;
  ctx.lineWidth = 1;
  for (let k = 0; k <= 26; k++) {
    const d = (k / 26) ** 1.5;
    ctx.strokeStyle = lineFill(f, p, light, d, 0.05 + 0.04 * d);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    const y = depthY(f, d);
    for (let x = -step; x <= w + step; x += step) ctx.lineTo(x, y + bob(x, w, d, f.t));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ── Shore ──

/** Seconds from standing up to the last of the foam draining away */
export const BREAK = 12;

export interface Breaker {
  swell: Swell;
  /** Seconds since it stood up */
  time: number;
}

/** Swells that came in over the last 24 hours, in the order they landed */
export function landing(swells: Swell[], clock: number): Swell[] {
  return swells
    .filter((s) => clock - s.at >= TRAVEL && clock - s.at < TRAVEL + DAY)
    .sort((a, b) => a.at - b.at);
}

/** The edge of the last wash: always there, even when nothing is landing */
function drawSwash(f: SeaFrame, p: Palette) {
  const { ctx, w, h, t } = f;
  const y0 = breakLine(h) + (h - breakLine(h)) * 0.5 + (f.still ? 0 : 5 * Math.sin(t * 0.57));
  ctx.strokeStyle = rgba(p.edge, 0.16);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -10; x <= w + 10; x += 10) ctx.lineTo(x, y0 + lace(x, 0.4, t * 0.1, 5));
  ctx.stroke();
}

/** Scallops: the edge of a sheet of water on sand */
function lace(x: number, seed: number, t: number, size: number) {
  const a = Math.abs(Math.sin(x * 0.011 + seed * 9 + t));
  const b = Math.abs(Math.sin(x * 0.027 + seed * 23 - t));
  return size * (0.8 - a * 1.1 - b * 0.5);
}

/** Billows along the top of whitewater */
function billow(x: number, seed: number, t: number) {
  return (
    0.5 * Math.abs(Math.sin(x * 0.043 + seed * 11 + t * 0.9)) +
    0.32 * Math.abs(Math.sin(x * 0.091 + seed * 5 - t * 1.3)) +
    0.18 * Math.abs(Math.sin(x * 0.19 + seed * 17 + t * 1.9))
  );
}

/**
 * One swell coming ashore. It stands up in two or three peaks; each breaks at its middle
 * and peels both ways; the whitewater rolls in, runs up the sand and leaves lines of foam.
 */
function drawBreaker(f: SeaFrame, p: Palette, light: Light, s: Swell, time: number) {
  const { ctx, w, h, t } = f;
  const big = weight(s.commits);
  const seed = s.at / 60_000 + s.commits;
  const rise = smooth(0, 3.6, time);
  const roll = smooth(3.4, 8, time);
  const line = breakLine(h);
  const beach = h - line;
  const y0 = line + 10 * rise + beach * 0.34 * roll;
  const tall = (20 + 34 * big) * Math.min(1, h / 700) * rise;
  const step = 5;

  const count = w < 700 ? 2 : 3;
  const peaks = Array.from({ length: count }, (_, i) => ({
    x: w * ((i + 0.2 + 0.6 * hash(seed, 10 + i)) / count),
    half: Math.max(110, w * (0.1 + 0.07 * hash(seed, 20 + i))),
    start: 3 + 1.1 * hash(seed, 30 + i),
  }));

  const n = Math.ceil(w / step) + 3;
  const foot = new Float32Array(n);
  const crest = new Float32Array(n);
  const white = new Float32Array(n);
  const settle = 1 - smooth(5.6, 8.6, time);
  for (let i = 0; i < n; i++) {
    const x = (i - 1) * step;
    let lift = 0.14;
    let foam = 0;
    for (const peak of peaks) {
      const off = Math.abs(x - peak.x);
      lift = Math.max(lift, Math.exp(-((off / peak.half) ** 2) * 1.6));
      const reach = Math.max(0, time - peak.start) * w * (w < 700 ? 0.17 : 0.1);
      foam = Math.max(foam, smooth(0, 34, reach - off));
    }
    foot[i] = y0 + bob(x, w, 1, t) * 0.5;
    crest[i] = foot[i] - tall * lift * (1 - 0.62 * foam) * settle;
    white[i] = foam;
  }
  const trace = (edge: (i: number) => number) => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) ctx.lineTo((i - 1) * step, edge(i));
  };
  const close = (edge: (i: number) => number) => {
    for (let i = n - 1; i >= 0; i--) ctx.lineTo((i - 1) * step, edge(i));
    ctx.fill();
  };

  const face = 1 - smooth(6, 7.8, time);
  if (face > 0) {
    // It stands in front of the water behind it
    ctx.fillStyle = rgba(p.bg, rise * face);
    trace((i) => crest[i]);
    close((i) => foot[i] + 2);

    // Light comes through the top of the face
    const g = ctx.createLinearGradient(0, y0 - tall, 0, y0 + 3);
    g.addColorStop(0, rgba(mix(p.rose, p.lit, 0.7 * light.glow), 0.62 * rise * face));
    g.addColorStop(0.45, rgba(mix(p.dusk, p.rose, 0.45), 0.42 * rise * face));
    g.addColorStop(1, rgba(p.dusk, 0.06));
    ctx.fillStyle = g;
    trace((i) => crest[i]);
    close((i) => foot[i] + 2);

    // Lines of water drawn up it
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(p.line, 0.3 * rise * face);
    for (const level of [0.32, 0.6, 0.84]) {
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) {
        const height = foot[i] - crest[i];
        if (height * level < 4 || white[i] > 0.3) pen = false;
        else if (pen) ctx.lineTo((i - 1) * step, crest[i] + height * level);
        else {
          ctx.moveTo((i - 1) * step, crest[i] + height * level);
          pen = true;
        }
      }
      ctx.stroke();
    }

    // The lip
    ctx.fillStyle = lineFill(f, p, light, 1, 0.92 * rise * face);
    trace((i) => crest[i]);
    close((i) => crest[i] + 0.8 + (1 + 3.2 * big) * ((foot[i] - crest[i]) / (tall + 1)));
  }

  const fade = 1 - smooth(7.4, 9.4, time);
  if (time > 3 && fade > 0) {
    const puff = (5 + 9 * big) * (1 - 0.3 * roll);
    // It starts at the lip and falls to the foot as the break passes
    const top = (i: number) =>
      crest[i] + 1 - puff * white[i] * (0.35 + billow((i - 1) * step, hash(seed, 40), t));
    const fall = (i: number) => top(i) + (foot[i] + 3 - top(i)) * white[i] ** 1.5;
    const g = ctx.createLinearGradient(0, y0 - tall * 0.6 - puff, 0, y0 + 5);
    g.addColorStop(0, rgba(p.foam, (f.warm ? 0.95 : 0.6) * fade));
    g.addColorStop(1, rgba(p.foam, 0.1 * fade));
    ctx.fillStyle = g;
    trace(top);
    close(fall);

    // Its outline, and one more inside it
    for (const [inset, alpha, width] of [
      [0, 0.8, 1.2],
      [0.45, 0.4, 0.9],
      [0.8, 0.22, 0.8],
    ]) {
      ctx.strokeStyle = rgba(p.edge, alpha * fade);
      ctx.lineWidth = width;
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) {
        const y = top(i) + (fall(i) - top(i)) * inset;
        if (white[i] < 0.15) pen = false;
        else if (pen) ctx.lineTo((i - 1) * step, y);
        else {
          ctx.moveTo((i - 1) * step, y);
          pen = true;
        }
      }
      ctx.stroke();
    }
  }

  if (time > 6.2) {
    const up = smooth(6.2, 9.6, time);
    const drain = smooth(9.4, BREAK, time);
    const reach = y0 + 4 + up * (h - y0) * (0.3 + 0.45 * big) - drain * 8;
    const left = smooth(6.2, 7.4, time) * (1 - drain);
    const edge = (x: number, back: number) =>
      reach -
      back * (reach - y0) * up +
      lace(x, hash(seed, 60 + back), t * 0.06, (4 + 6 * big) * (1 - back * 0.5)) * up;

    const sheet = ctx.createLinearGradient(0, y0, 0, reach + 8);
    sheet.addColorStop(0, rgba(p.foam, 0));
    sheet.addColorStop(1, rgba(p.foam, 0.12 * left));
    ctx.fillStyle = sheet;
    ctx.beginPath();
    ctx.moveTo(w + 10, y0);
    ctx.lineTo(-10, y0);
    for (let x = -10; x <= w + 10; x += 6) ctx.lineTo(x, edge(x, 0));
    ctx.fill();
    for (const [back, alpha, width] of [
      [0, 0.75, 1 + 1.2 * big],
      [0.4, 0.34, 0.9],
      [0.75, 0.2, 0.8],
    ]) {
      ctx.strokeStyle = rgba(p.edge, alpha * left);
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let x = -10; x <= w + 10; x += 6) ctx.lineTo(x, edge(x, back));
      ctx.stroke();
    }
  }
}

export function drawSea(f: SeaFrame) {
  const { ctx, w, h, horizon } = f;
  const p = f.warm ? WARM : DARK;
  const light = lightAt(f, p);
  ctx.clearRect(0, 0, w, h);
  drawSky(f, p, light);

  // The sky's colour lies on the water just past the horizon
  const sheen = ctx.createLinearGradient(0, horizon, 0, horizon + (h - horizon) * 0.45);
  sheen.addColorStop(0, rgba(mix(p.dusk, p.rose, 0.4), 0.2 * light.glow));
  sheen.addColorStop(1, rgba(p.dusk, 0));
  ctx.fillStyle = sheen;
  ctx.fillRect(0, horizon, w, h - horizon);

  drawWater(f, p, light);
  ctx.fillStyle = lineFill(f, p, light, 0, 0.35);
  ctx.fillRect(0, horizon, w, 1);

  // Farthest first
  for (const s of f.swells) {
    const age = f.clock - s.at;
    if (age >= 0 && age <= TRAVEL) drawSwell(f, p, light, s, age);
  }

  drawSwash(f, p);
  for (const { swell, time } of f.breakers) drawBreaker(f, p, light, swell, time);
}
