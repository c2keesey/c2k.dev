import type { CanvasView } from '@/hooks/use-canvas';
import {
  FOLDER_IDS,
  FOLDER_NAMES,
  GATE,
  MORNINGS,
  nearest,
  type FolderId,
  type Song,
} from './spotify-macro-library';
import type { SorterLoop } from './spotify-macro-loop';

// The library as a living culture, after Culture, spotify-macro's own picture
// of itself. A dot is a song, a disc is a playlist, and the membrane round a
// folder's playlists is the sorter's gate: a song that scores high enough goes
// through it, and one that falls short stops outside, further out the lower it
// scored.

export type Inks = Record<FolderId | 'ink' | 'ground', string>;

/** The colors live in CSS, so they follow the theme. */
export function readInks(el: HTMLElement): Inks {
  const css = getComputedStyle(el);
  return Object.fromEntries(
    [...FOLDER_IDS, 'ink', 'ground'].map((id) => [id, css.getPropertyValue(`--${id}`).trim()]),
  ) as Inks;
}

interface Point {
  x: number;
  y: number;
}
interface Blob extends Point {
  r: number;
}
interface Disc extends Blob {
  /** Songs it starts with, and whose color each one takes */
  dots: FolderId[];
}
interface Colony extends Point {
  id: FolderId;
  /** The first disc is the sorter's own playlist; the rest are picked by hand */
  discs: Disc[];
}

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Rays the outline is traced along */
const RAYS = 80;
/** How far the membrane stands off its discs, then the rings outside it */
const MEMBRANE = 5;
const RINGS = [21, 15, 10];
/** How far a held song stops outside the membrane, per point under the gate */
const SHORTFALL = 110;

const SIZES: Record<FolderId, number[]> = {
  night: [34, 62, 40, 26],
  dance: [40, 70, 44, 30],
  guitars: [30, 58, 34],
  outdoors: [36, 52, 40, 24],
  focus: [30, 60, 36],
};

type Place = [x: number, y: number];
interface Layout {
  folders: Record<FolderId, Place>;
  stage: Place;
  new: Place;
}
const WIDE: Layout = {
  folders: {
    night: [0.13, 0.69],
    dance: [0.27, 0.29],
    guitars: [0.5, 0.25],
    outdoors: [0.73, 0.29],
    focus: [0.87, 0.69],
  },
  stage: [0.5, 0.63],
  new: [0.5, 0.865],
};
const NARROW: Layout = {
  folders: {
    night: [0.17, 0.66],
    dance: [0.18, 0.22],
    guitars: [0.5, 0.19],
    outdoors: [0.82, 0.22],
    focus: [0.83, 0.66],
  },
  stage: [0.5, 0.53],
  new: [0.5, 0.86],
};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Point, b: Point, t: number): Point => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
});
const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${alpha})`;
/** The same number every time, for the same seed */
const chance = (seed: number) => {
  const v = Math.sin(seed * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

/** Where song `i` sits in its disc: from the middle outward, in the order it was added. */
function seat(disc: Point, i: number, spacing: number): Point {
  const r = spacing * Math.sqrt(i + 0.5);
  return { x: disc.x + r * Math.cos(i * GOLDEN), y: disc.y + r * Math.sin(i * GOLDEN) };
}

/** Signed distance to discs that flow together where they are close. */
function distance(blobs: Blob[], x: number, y: number, soft: number) {
  let sum = 0;
  for (const b of blobs) sum += Math.exp(-(Math.hypot(x - b.x, y - b.y) - b.r) / soft);
  return -soft * Math.log(sum);
}

export function culture(view: CanvasView, loop: SorterLoop, still: boolean) {
  const { ctx } = view;
  let size = '';
  let u = 1;
  let layout = WIDE;
  let colonies: Colony[] = [];
  let time = 0;

  const at = ([x, y]: Place): Point => ({ x: x * view.w, y: y * view.h });

  /** Discs drift to the middle of their folder and push each other apart. */
  const settle = (colony: Colony) => {
    for (const disc of colony.discs) {
      disc.x += (colony.x - disc.x) * 0.04;
      disc.y += (colony.y - disc.y) * 0.04;
    }
    colony.discs.forEach((a, i) => {
      for (const b of colony.discs.slice(i + 1)) {
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const apart = Math.hypot(dx, dy) || 1;
        const push = (a.r + b.r + 2 * u - apart) / 2;
        if (push <= 0) continue;
        a.x -= (dx / apart) * push;
        a.y -= (dy / apart) * push;
        b.x += (dx / apart) * push;
        b.y += (dy / apart) * push;
      }
    });
  };

  const discIndex = (byHand: boolean) => (byHand ? 1 : 0);
  const added = (folder: FolderId, disc: number) =>
    loop.filed.filter((f) => f.folder === folder && discIndex(f.byHand) === disc);
  const spacing = () => 3 * u;
  const radius = (songs: number) => spacing() * Math.sqrt(songs) + 2.5 * u;

  const build = () => {
    const wide = view.w / view.h > 1.5;
    layout = wide ? WIDE : NARROW;
    u = wide ? Math.min(view.w / 584, view.h / 300) * 0.93 : Math.min(view.w / 330, view.h / 290) * 0.72;
    colonies = FOLDER_IDS.map((id, c) => {
      const middle = at(layout.folders[id]);
      const colony: Colony = {
        id,
        ...middle,
        discs: SIZES[id].map((songs, i) => {
          const angle = (i / SIZES[id].length) * TAU + c * 1.3;
          return {
            x: middle.x + Math.cos(angle) * 24 * u,
            y: middle.y + Math.sin(angle) * 24 * u,
            r: radius(songs),
            dots: Array(songs).fill(id),
          };
        }),
      };
      for (let i = 0; i < 200; i++) settle(colony);
      return colony;
    });
    // A song that also lives in the next folder over sits on the side facing
    // it, in that folder's color
    colonies.forEach((colony, c) => {
      for (const next of [colonies[c - 1], colonies[c + 1]]) {
        if (!next) continue;
        colony.discs.forEach((disc, d) => {
          const facing = Math.atan2(next.y - disc.y, next.x - disc.x);
          disc.dots.forEach((_, i) => {
            if (i < disc.dots.length * 0.45) return;
            const off = Math.cos(i * GOLDEN - facing);
            if (off > 0.8 && chance(c * 97 + d * 31 + i) < 0.6) disc.dots[i] = next.id;
          });
        });
      }
    });
  };

  /**
   * The outline a given distance off the discs, as one radius per ray. The walk
   * starts outside and steps in, so each outline can start from the one before.
   */
  const outline = (colony: Colony, blobs: Blob[], off: number, from: number[]) =>
    from.map((start, i) => {
      const angle = (i / RAYS) * TAU;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      let r = start;
      for (let n = 0; n < 7; n++) {
        const left = distance(blobs, colony.x + cos * r, colony.y + sin * r, 7 * u) - off;
        r -= left;
        if (Math.abs(left) < 0.2) break;
      }
      return r;
    });

  const trace = (colony: Colony, radii: number[]) => {
    const point = (i: number): Point => {
      const angle = ((i % RAYS) / RAYS) * TAU;
      const r = radii[i % RAYS];
      return { x: colony.x + Math.cos(angle) * r, y: colony.y + Math.sin(angle) * r };
    };
    ctx.beginPath();
    const start = between(point(0), point(1), 0.5);
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i <= RAYS; i++) {
      const p = point(i);
      const mid = between(p, point(i + 1), 0.5);
      ctx.quadraticCurveTo(p.x, p.y, mid.x, mid.y);
    }
    ctx.closePath();
  };

  /** Where the line from a folder's middle to `p` leaves its membrane, plus `off`. */
  const doorway = (colony: Colony, p: Point, off = 0): Point => {
    const angle = Math.atan2(p.y - colony.y, p.x - colony.x);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    let r = 100 * u;
    for (let n = 0; n < 9; n++) {
      const left =
        distance(colony.discs, colony.x + cos * r, colony.y + sin * r, 7 * u) - MEMBRANE * u;
      r -= left;
    }
    return { x: colony.x + cos * (r + off), y: colony.y + sin * (r + off) };
  };

  const dot = (p: Point, r: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const ring = (p: Point, r: number, stroke: string, width = 1) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const text = (label: string, p: Point, fill: string, ground: string, px = 10) => {
    ctx.font = `600 ${px}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ground;
    ctx.lineWidth = 4;
    ctx.strokeText(label, p.x, p.y);
    ctx.fillStyle = fill;
    ctx.fillText(label, p.x, p.y);
  };

  const colonyOf = (id: FolderId) => colonies.find((c) => c.id === id)!;
  const heldSpot = (song: Song, stage: Point) => {
    const id = nearest(song.scores);
    return doorway(colonyOf(id), stage, (GATE - song.scores[id]) * SHORTFALL * u);
  };

  /** A song on its way into a folder, and how far through the membrane it is. */
  const inbound = (id: FolderId, from: Point, byHand: boolean, progress: number) => {
    const colony = colonyOf(id);
    const d = discIndex(byHand);
    const disc = colony.discs[d];
    const seatAt = seat(disc, disc.dots.length + added(id, d).length, spacing());
    const door = doorway(colony, from);
    const p =
      progress < 0.45
        ? between(from, door, ease(progress / 0.45))
        : between(door, seatAt, ease((progress - 0.45) / 0.4));
    return { id, p, through: clamp((progress - 0.4) / 0.2), landed: clamp((progress - 0.85) / 0.15) };
  };

  return (dt: number, inks: Inks) => {
    if (view.w === 0) return;
    if (size !== `${view.w}x${view.h}`) {
      size = `${view.w}x${view.h}`;
      build();
    }
    if (!still) time += dt;

    const { step } = loop;
    const { kind, song, index } = step;
    // With reduced motion every step shows its ending
    const progress = still ? 1 : loop.progress;
    const seconds = still ? step.seconds : loop.at;
    const stage = at(layout.stage);
    const pool = at(layout.new);
    const ground = rgba(inks.ground, 0.85);

    // A folder only shifts to make room for a disc that is growing
    for (const colony of colonies) {
      let growing = false;
      colony.discs.forEach((disc, d) => {
        const target = radius(disc.dots.length + added(colony.id, d).length);
        if (Math.abs(target - disc.r) < 0.02) return;
        growing = true;
        disc.r = still ? target : mix(disc.r, target, 0.08);
      });
      if (growing) for (let i = 0; i < (still ? 60 : 1); i++) settle(colony);
    }

    const origin = kind === 'hand' ? heldSpot(song, stage) : stage;
    const travelling =
      kind === 'settle' || kind === 'hand'
        ? step.into.map((id) => inbound(id, origin, kind === 'hand', progress))
        : [];

    ctx.clearRect(0, 0, view.w, view.h);

    // Threads join neighbours that share songs
    ctx.lineWidth = 0.8;
    colonies.slice(1).forEach((b, i) => {
      const a = colonies[i];
      const paint = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      paint.addColorStop(0, rgba(inks[a.id], 0.4));
      paint.addColorStop(1, rgba(inks[b.id], 0.4));
      ctx.strokeStyle = paint;
      for (const side of [-4, -1, 2, 5]) {
        ctx.beginPath();
        ctx.moveTo(a.x + side * u, a.y + side * u);
        ctx.lineTo(b.x + side * u, b.y - side * u);
        ctx.stroke();
      }
    });

    colonies.forEach((colony, c) => {
      const ink = inks[colony.id];
      const guest = travelling.find((t) => t.id === colony.id);

      // The membrane reaches out for a song it is letting in
      const blobs: Blob[] = colony.discs.map((disc, d) => ({
        x: disc.x + Math.sin(time * 0.7 + c * 2 + d * 1.7) * 1.1 * u,
        y: disc.y + Math.cos(time * 0.6 + c + d * 2.3) * 1.1 * u,
        r: disc.r,
      }));
      if (guest) {
        const gap = distance(colony.discs, guest.p.x, guest.p.y, 7 * u) - MEMBRANE * u;
        const reach = clamp(1 - gap / (13 * u));
        if (reach > 0) blobs.push({ ...guest.p, r: mix(-12, 3, reach) * u });
      }

      let radii = Array<number>(RAYS).fill(105 * u);
      RINGS.forEach((off, i) => {
        radii = outline(colony, blobs, off * u, radii);
        trace(colony, radii);
        ctx.strokeStyle = rgba(ink, 0.1 + i * 0.09);
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
      radii = outline(colony, blobs, MEMBRANE * u, radii);
      trace(colony, radii);
      const body = ctx.createRadialGradient(colony.x, colony.y, 0, colony.x, colony.y, 58 * u);
      body.addColorStop(0, rgba(ink, 0.05));
      body.addColorStop(1, rgba(ink, 0.24));
      // Opaque ground first, so the threads stop at the membrane
      ctx.fillStyle = rgba(inks.ground, 1);
      ctx.fill();
      ctx.fillStyle = body;
      ctx.fill();
      const opening = guest ? Math.sin(guest.through * Math.PI) : 0;
      ctx.strokeStyle = rgba(ink, 0.8 + opening * 0.2);
      ctx.lineWidth = (1.5 + opening * 1.5) * u;
      ctx.stroke();

      const songs = new Map<FolderId, Point[]>(FOLDER_IDS.map((id) => [id, []]));
      colony.discs.forEach((disc, d) => {
        const middle = blobs[d];
        dot(middle, disc.r, rgba(ink, 0.1));
        ring(middle, disc.r, rgba(ink, 0.35), 0.7);
        const colors = [...disc.dots, ...added(colony.id, d).map((f) => f.also ?? colony.id)];
        colors.forEach((id, i) => songs.get(id)!.push(seat(middle, i, spacing())));
      });
      for (const [id, points] of songs) {
        if (points.length === 0) continue;
        ctx.beginPath();
        for (const p of points) {
          ctx.moveTo(p.x + 1.15 * u, p.y);
          ctx.arc(p.x, p.y, 1.15 * u, 0, TAU);
        }
        ctx.fillStyle = rgba(inks[id], 0.85);
        ctx.fill();
      }
      text(FOLDER_NAMES[colony.id], colony, rgba(ink, 1), ground, view.w > 450 ? 11 : 10);
    });

    // New: what is still waiting to be sorted. A held song leaves its trace.
    const poolSize = 17 * u;
    ring(pool, poolSize, rgba(inks.ink, 0.3));
    dot(pool, poolSize, rgba(inks.ink, 0.04));
    for (let i = 0; i < MORNINGS[0].length; i++) {
      const spot = seat(pool, i, 6.5 * u);
      if (kind === 'arrive') {
        const t = ease((progress * step.seconds - i * 0.3) / 1.1);
        dot(between({ x: pool.x, y: view.h + 6 }, spot, t), 2.2 * u, rgba(inks.ink, 0.9 * t));
      } else if (i > index || (i === index && kind === 'listen' && progress === 0)) {
        dot(spot, 2.2 * u, rgba(inks.ink, 0.9));
      } else if (i === index && kind === 'settle' && step.into.length === 0) {
        ring(spot, 2.2 * u, rgba(inks.ink, 0.5), 0.8);
      }
    }
    text('New', { x: pool.x + poolSize + 16, y: pool.y }, rgba(inks.ink, 0.7), ground);

    // Each folder's pull on the song
    if (kind === 'score' || kind === 'settle') {
      FOLDER_IDS.forEach((id, i) => {
        const score = song.scores[id];
        const passes = score >= GATE;
        const grown = kind === 'score' ? ease((progress * 2.6 - i * 0.12) / 0.9) : 1;
        const fade = kind === 'score' ? 1 : 1 - ease(progress / (passes ? 0.7 : 0.35));
        if (fade <= 0) return;
        const end = between(stage, doorway(colonyOf(id), stage), grown);
        ctx.beginPath();
        ctx.moveTo(stage.x, stage.y);
        ctx.lineTo(end.x, end.y);
        ctx.lineCap = 'round';
        ctx.lineWidth = (0.6 + score * score * 3.2) * u;
        ctx.strokeStyle = rgba(inks[id], (0.2 + score * 0.7) * fade);
        ctx.stroke();
      });
    }

    // Thirty seconds of the song, played round it like a clock
    if (kind === 'listen' || (kind === 'score' && progress < 0.3)) {
      const from = seat(pool, index, 6.5 * u);
      const rise = ease(seconds / 0.7);
      const middle = kind === 'listen' ? between(from, stage, rise) : stage;
      const heard = kind === 'listen' ? clamp((seconds - 0.7) / 2.1) : 1;
      const alpha = kind === 'listen' ? rise : 1 - progress / 0.3;
      const bars = 48;
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.4 * u;
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * TAU - Math.PI / 2;
        const loud = 0.25 + 0.75 * chance(song.title.length * 13 + i) * Math.abs(Math.sin(i * 0.4 + 1));
        const lit = i / bars < heard;
        const [inner, outer] = [11 * u, (11 + loud * 13 * (lit ? 1 : 0.35)) * u];
        ctx.beginPath();
        ctx.moveTo(middle.x + Math.cos(angle) * inner, middle.y + Math.sin(angle) * inner);
        ctx.lineTo(middle.x + Math.cos(angle) * outer, middle.y + Math.sin(angle) * outer);
        ctx.strokeStyle = rgba(inks.ink, (lit ? 0.85 : 0.22) * alpha);
        ctx.stroke();
      }
      dot(middle, 3.4 * u, rgba(inks.ink, 1));
    } else if (kind === 'score') {
      dot(stage, 3.4 * u, rgba(inks.ink, 1));
    }

    // Under the gate everywhere: it stops outside the folder it came closest to
    if (kind === 'settle' && step.into.length === 0) {
      const id = nearest(song.scores);
      const p = between(stage, heldSpot(song, stage), ease(progress / 0.5));
      const closed = ease((progress - 0.4) / 0.2);
      dot(p, 3.4 * u, rgba(inks.ink, 1 - closed));
      ring(p, 3.4 * u, rgba(inks[id], closed), 1.4 * u);
      if (closed > 0) {
        const label = song.scores[id].toFixed(2).slice(1);
        text(label, { x: p.x, y: p.y + 13 }, rgba(inks.ink, 0.8 * closed), ground);
      }
    }

    for (const { id, p, through, landed } of travelling) {
      dot(p, 3.4 * u * 2.4, rgba(inks[id], 0.25 * through * (1 - landed)));
      dot(p, mix(3.4, 1.6, landed) * u, rgba(inks.ink, 1));
      dot(p, mix(3.4, 1.6, landed) * u, rgba(inks[id], through));
      if (kind === 'hand') ring(p, 7.5 * u, rgba(inks.ink, 0.8 * (1 - landed)), 1);
      if (landed > 0) ring(p, (3 + landed * 13) * u, rgba(inks[id], 0.8 * (1 - landed)));
    }
  };
}
