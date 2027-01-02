import { readField, type Field } from '@/components/chart/field';
import type { Frame } from '@/components/chart/frame';
import { CALM } from '@/components/chart/ripple';
import { POINTS, traceLines, type Line } from '@/components/chart/trace';
import type { CanvasView } from '@/hooks/use-canvas';
import { TRAVEL, type Swell } from '@/lib/voyage';
import { FALL, type Voyage } from './c2k-voyage';

// The water of the home page, drawn small. The lines are found by the page's own sums
// (`traceLines`), in the field the page has already solved for today's swell. All that is
// added is the wave being followed: it gathers on a line of its own, then leaves for the map.

export const INK_NAMES = ['swell-far', 'swell-mid', 'swell-near', 'foam', 'crest'] as const;
type Inks = Record<(typeof INK_NAMES)[number], string>;

/** The part of the map on the card, in tens of meters: all of its width, and as far in as the Bay */
export const SPAN = 5600;
/** It is traced at this size whatever size it is drawn, since `traceLines` counts in pixels */
const SIZE = 1000;
const CELL = 9;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Places {
  /** Where the commits come down, and the map, in the canvas */
  gather: Box;
  map: Box;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The page's field with fewer points, over the part of the map that is on the card */
export function shrink(field: Field, frame: Frame): Field {
  const scale = SPAN / SIZE / frame.scale;
  const cols = Math.ceil(SIZE / CELL) + 3;
  const data = new Float32Array(cols * cols * 4);
  for (let r = 0; r < cols; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c - 1) * CELL * scale;
      const y = (r - 1) * CELL * scale;
      const [time, depth, grad] = readField(field, x, y);
      const near =
        (Math.round((y - field.origin) / field.cell) * field.cols +
          Math.round((x - field.origin) / field.cell)) * 4;
      data.set([time, depth, grad * scale, field.data[near + 3] || 1], (r * cols + c) * 4);
    }
  }
  return { cell: CELL, origin: -CELL, cols, rows: cols, data };
}

type Rgb = [number, number, number];
const parse = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/** The sunset a swell goes through on its way in, as in the page's shader */
function sunset(inks: Inks) {
  const [far, mid, near] = [inks['swell-far'], inks['swell-mid'], inks['swell-near']].map(parse);
  return (t: number) => {
    const [a, b, u] = t < 0.6 ? [far, mid, smooth(t / 0.6)] : [mid, near, smooth((t - 0.6) / 0.4)];
    return a.map((c, i) => Math.round(mix(c, b[i], u))).join(',');
  };
}

/** What the canvas needs to know that changes while it is running */
export interface Sea {
  field: Field | null;
  /** Oldest first */
  swells: Swell[];
  period: number;
}

/** How thick a wave of this many commits is, px */
const thickness = (commits: number) => 1.1 + 3.4 * ((commits - 1) / 9);

/** Points in one stroke. Its look changes along a line, and a stroke has only one. */
const RUN = 2;

export function sea(view: CanvasView, voyage: () => Voyage, state: () => Sea, places: () => Places, still: boolean) {
  const { ctx } = view;
  let clock = 0;
  let color = sunset({ 'swell-far': '#000000', 'swell-mid': '#000000', 'swell-near': '#000000', foam: '', crest: '' });
  let inked: Inks | null = null;
  const sheet = document.createElement('canvas').getContext('2d')!;
  /** The followed wave's line, in as many pieces as the coast leaves of it */
  let mine: Line[] = [];
  let last: object | null = null;
  /** Where it has been over the shallows */
  let beach: (readonly [number, number])[] = [];
  let odd = false;
  /** The line as it was last seen on the map, for a moment when there is none */
  const held = new Float32Array(POINTS * 2);

  const stroke = (points: Float32Array, from: number, to: number) => {
    ctx.beginPath();
    ctx.moveTo(points[from * 2], points[from * 2 + 1]);
    for (let k = from + 1; k <= to; k++) ctx.lineTo(points[k * 2], points[k * 2 + 1]);
    ctx.stroke();
  };

  return (seconds: number, inks: Inks) => {
    const trip = voyage();
    const { field, swells, period } = state();
    if (view.w === 0) return;
    if (inks !== inked) color = sunset((inked = inks));
    if (!still) clock += seconds;
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';

    const { gather, map } = places();
    const k = map.w / SIZE;
    const hero = trip.current;
    const now = trip.now;

    /** How much the edge of the map lets through */
    const edge = (x: number, y: number) =>
      smooth(Math.min(x, SIZE - x) / 90) * smooth(Math.min(y + 20, SIZE - y) / 70);

    // The rest of the sea is drawn on a sheet of its own, every other frame. It moves slowly,
    // and the page behind the card has water to draw as well.
    odd = !odd;
    if (field && (odd || hero !== last)) {
      last = hero;
      mine = [];
      const all = hero.yours ? [...swells.filter((s) => s.at < hero.at), hero] : swells;
      const followed = (now - hero.at) / TRAVEL;
      const lines = traceLines(
        { field, clear: [], period, swells: all, now, clock, ripple: CALM },
        { x: 0, y: 0, w: SIZE, h: SIZE },
      );
      const sharp = ctx.getTransform().a;
      const wide = Math.round(map.w * sharp);
      if (sheet.canvas.width !== wide) sheet.canvas.width = sheet.canvas.height = wide;
      sheet.setTransform(1, 0, 0, 1, 0, 0);
      sheet.clearRect(0, 0, wide, wide);
      sheet.scale(wide / SIZE, wide / SIZE);
      for (const line of lines) {
        const { points, look, time, weight, repo } = line;
        if (time === followed && repo === hero.repo) {
          mine.push(line);
          continue;
        }
        let strength = 0;
        for (let i = 1; i < look.length; i += 2) strength += look[i] / POINTS;
        sheet.strokeStyle = `rgb(${color(clamp(time))})`;
        sheet.globalAlpha = Math.min(1, strength * 0.38);
        sheet.lineWidth = (0.6 + 0.5 * weight) / k;
        sheet.beginPath();
        for (let i = 0; i < points.length; i += 2) sheet.lineTo(points[i], points[i + 1]);
        sheet.stroke();
      }
      fadeEdges(sheet);
    }
    if (field) {
      ctx.globalAlpha = trip.light;
      ctx.drawImage(sheet.canvas, map.x, map.y, map.w, map.w);
      ctx.globalAlpha = 1;
    }

    // ── The one being followed ──
    const landed = trip.drops.filter((at) => trip.at > at + FALL).length;
    const wide = still ? thickness(hero.commits) : trip.drops.reduce(
      (sum, at, i) => sum + smooth((trip.at - at - FALL) / 0.3) * (i ? thickness(i + 1) - thickness(i) : thickness(1)), 0,
    );
    const level = gather.y + gather.h - 14;
    /** Where commit `i` comes down */
    const spot = (i: number) => gather.x + gather.w * (0.5 + 0.42 * Math.sin(i * 2.4 + 0.4));
    const swell = (x: number) => {
      let y = Math.sin(x * 0.045 - clock * 1.7) * 1.6 + Math.sin(x * 0.021 + clock * 1.1) * 1.2;
      if (still) return y;
      trip.drops.forEach((at, i) => {
        const age = trip.at - at - FALL;
        if (age < 0 || age > 2) return;
        const off = Math.abs(x - spot(i));
        y += 7 * Math.exp(-age * 2.6 - Math.abs(off - age * 90) / 26) * Math.cos(off * 0.12 - age * 11);
      });
      return y;
    };

    // Longest first: that is the piece it flies to, and the others come up where they are
    mine.sort((a, b) => length(b) - length(a));
    const [main] = mine;
    const flying = trip.sailed >= 0 && main !== undefined;
    const path = new Float32Array(POINTS * 2);
    const back = flying && main.points[0] > main.points[POINTS * 2 - 2];
    if (flying) {
      for (let i = 0; i < POINTS; i++) {
        const from = (back ? POINTS - 1 - i : i) * 2;
        held[i * 2] = map.x + main.points[from] * k;
        held[i * 2 + 1] = map.y + main.points[from + 1] * k;
      }
    }
    const arrived = trip.sailed < 0 ? 0 : still ? 1 : trip.sailed / 1.6;
    for (let i = 0; i < POINTS; i++) {
      const u = i / (POINTS - 1);
      const x = gather.x + gather.w * u;
      const y = level + swell(x);
      // The end nearest the map goes first
      const go = flying ? smooth(arrived * 1.5 - u * 0.5) : 0;
      path[i * 2] = mix(x, held[i * 2], go);
      const air = Math.sin(go * Math.PI);
      path[i * 2 + 1] = mix(y, held[i * 2 + 1], go) - air * (22 + 12 * Math.sin(u * 7 - arrived * 6));
    }

    const t = clamp((now - hero.at) / TRAVEL);
    const ink = `rgb(${color(t)})`;
    ctx.strokeStyle = ink;
    const settle = smooth(arrived);
    const draw = (points: Float32Array, line: Line | undefined, turned: boolean, share: number) => {
      for (let i = 0; i < POINTS - 1; i += RUN) {
        const m = Math.min(i + 1, POINTS - 1);
        const from = turned ? POINTS - 1 - m : m;
        const there = line
          ? Math.min(1, line.look[from * 2 + 1] * 1.9) * edge(line.points[from * 2], line.points[from * 2 + 1])
          : 0;
        // Loose ends of the line it gathers on taper off
        const here = trip.drops.length && trip.at > FALL ? smooth(Math.min(m, POINTS - 1 - m) / 12) : 0;
        const alpha = mix(here, there, share) * trip.light;
        if (alpha < 0.02) continue;
        const w = Math.max(0.9, wide * mix(1, 0.8, share));
        ctx.globalAlpha = alpha * 0.16;
        ctx.lineWidth = w + 7;
        stroke(points, i, Math.min(i + RUN, POINTS - 1));
        ctx.globalAlpha = alpha;
        ctx.lineWidth = w;
        stroke(points, i, Math.min(i + RUN, POINTS - 1));
        // Light along its back, to tell it from the others
        ctx.strokeStyle = `rgba(${inks.crest}, 0.6)`;
        ctx.lineWidth = w * 0.3;
        stroke(points, i, Math.min(i + RUN, POINTS - 1));
        ctx.strokeStyle = ink;
      }
    };
    // In the end the coast has it, and there is no line to go back to
    const gathering = trip.sailed < 0 ? landed > 0 || still : t < 0.3;
    if (gathering || flying) draw(path, main, back, flying ? settle : 0);
    for (const line of mine.slice(1)) {
      const points = line.points.map((v, i) => v * k + (i % 2 ? map.y : map.x));
      ctx.globalAlpha = settle;
      if (settle > 0.5) draw(points, line, false, 1);
    }

    // White water, where the line was last over the shallows. It goes on after the line is gone.
    const late = (now - hero.at) / TRAVEL;
    if (late < 0.9) beach = [];
    else if (field) {
      const shallow = mine.flatMap(({ points }) =>
        Array.from({ length: POINTS }, (_, i) => [points[i * 2], points[i * 2 + 1]] as const).filter(
          ([x, y]) => depthAt(field, x, y) < 12,
        ),
      );
      if (shallow.length) beach = shallow;
      const surf = smooth((late - 0.92) / 0.04) * (1 - smooth((late - 1.03) / 0.06)) * trip.light;
      ctx.fillStyle = `rgb(${inks.foam})`;
      beach.forEach(([x, y], i) => {
        for (let n = 0; n < 3; n++) {
          const seed = Math.sin(i * 12.9 + n * 78.2) * 43758.5;
          const toss = (seed - Math.floor(seed) + clock * 0.8) % 1;
          ctx.globalAlpha = surf * (1 - toss) * edge(x, y);
          ctx.beginPath();
          ctx.arc(map.x + x * k + Math.sin(seed) * 5, map.y + y * k + 3 - toss * 8, 1.4 - toss * 0.8, 0, 7);
          ctx.fill();
        }
      });
    }

    // The commits on their way down
    if (!still && trip.sailed < 0) {
      ctx.fillStyle = ink;
      trip.drops.forEach((at, i) => {
        const fall = (trip.at - at) / FALL;
        if (fall < 0 || fall >= 1) return;
        const y = mix(gather.y + 4, level, fall * fall);
        ctx.globalAlpha = clamp(fall * 4);
        ctx.beginPath();
        ctx.arc(spot(i), y, 3.2, 0, 7);
        ctx.fill();
        ctx.globalAlpha *= 0.25;
        ctx.fillRect(spot(i) - 0.75, y - 16 * fall, 1.5, 16 * fall);
      });
    }
    ctx.globalAlpha = 1;
  };
}

/** Lets what is on the sheet run out before it gets to the edge */
function fadeEdges(sheet: CanvasRenderingContext2D) {
  sheet.globalCompositeOperation = 'destination-out';
  sheet.globalAlpha = 1;
  for (const [x, y, depth] of [[0, 0, 90], [SIZE, 0, -90], [0, 1, 50], [0, SIZE, -70]]) {
    const across = y === 0;
    const g = across
      ? sheet.createLinearGradient(x, 0, x + depth, 0)
      : sheet.createLinearGradient(0, y, 0, y + depth);
    g.addColorStop(0, '#000');
    g.addColorStop(1, 'transparent');
    sheet.fillStyle = g;
    if (across) sheet.fillRect(Math.min(x, x + depth), 0, 90, SIZE);
    else sheet.fillRect(0, Math.min(y, y + depth), SIZE, Math.abs(depth));
  }
  sheet.globalCompositeOperation = 'source-over';
}

function length({ points }: Line) {
  let sum = 0;
  for (let i = 2; i < points.length; i += 2) {
    sum += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  }
  return sum;
}

const depthAt = ({ cell, origin, cols, data }: Field, x: number, y: number) =>
  data[(Math.round((y - origin) / cell) * cols + Math.round((x - origin) / cell)) * 4 + 1];
