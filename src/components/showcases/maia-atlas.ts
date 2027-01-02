// The map in the MAIA card. It answers four questions about San Francisco with
// the answers maia-analytics.com keeps on its own home page: every figure, route
// and curb rule here is MAIA's, and the streets and neighborhood
// outlines under them are DataSF's (public domain).
//
// Positions are metres east and south of a point downtown. A scene types its
// question, flies the camera to the place, draws the streets, then the answer.

import type { CanvasView } from '@/hooks/use-canvas';
import { isWarmTheme } from '@/lib/theme';
import { stillness } from './demo-kit';
import type raw from './maia-atlas.json';

export type SceneId = 'rents' | 'walk' | 'parking' | 'playground';
type Raw = typeof raw;
type Pt = [number, number];

const TYPE_MS = 24;
const FLY_MS = 1200;
/** When the written answer resolves: as the picture finishes making its case */
const ANSWER_MS: Record<SceneId, number> = {
  rents: 2300,
  walk: 2900,
  parking: 1500,
  playground: 1500,
};
/** Every street is down by now: the farthest starts at 960 and takes 450 */
const STREETS_MS = 1450;
/** How long an answer stays up before the tour moves on */
const HOLD_MS = 9500;
/** The same, for an answer the visitor asked for */
const CHOSEN_MS = 20000;
/** The last answer fades out while the next question is typed */
const LEAVE_MS = 420;

export interface Question {
  id: SceneId;
  tab: string;
  text: string;
  answer: string;
  detail: string;
}

export const QUESTIONS: Question[] = [
  {
    id: 'rents',
    tab: 'Rents',
    text: 'What does a two-bedroom go for in SF?',
    answer: '$4,500 in the Outer Sunset, $6,350 in the Marina.',
    detail: 'Median asking rents from 383 listings, Jun 2024 to Aug 2026.',
  },
  {
    id: 'walk',
    tab: 'Walk',
    text: 'What’s the flattest walk from the Ferry Building to Coit Tower?',
    answer: 'It takes about 35 minutes.',
    detail: 'Via Washington, Columbus and Grant. 1.51 miles with 296 ft of climbing.',
  },
  {
    id: 'parking',
    tab: 'Parking',
    text: 'Where can I park for free near 24th and Valencia on Friday night?',
    answer: 'Two spots allow overnight parking.',
    detail: 'Free Friday 10 pm to Saturday 8 am. Check the posted signs.',
  },
  {
    id: 'playground',
    tab: 'Playground',
    text: 'Find a quiet playground near a café and a restroom.',
    answer: 'Try Rochambeau Playground.',
    detail: 'It’s by Lake Slow Street, 74 ft from a restroom and 950 ft from a café.',
  },
];

// ── Shape of the answers ──

/** Points stored as steps from the one before, after an optional class number. */
function unroll(steps: number[], from = 0, unit = 1): Pt[] {
  const out: Pt[] = [];
  let x = 0;
  let y = 0;
  for (let i = from; i < steps.length; i += 2) {
    x += steps[i];
    y += steps[i + 1];
    out.push([x * unit, y * unit]);
  }
  return out;
}

const distance = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A polyline that can be cut at a distance along it. */
interface Path {
  points: Pt[];
  /** Metres from the start to each point */
  along: number[];
  length: number;
}

function toPath(points: Pt[]): Path {
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    along.push(along[i - 1] + distance(points[i - 1], points[i]));
  }
  return { points, along, length: along[along.length - 1] };
}

function pointAt({ points, along }: Path, d: number): Pt {
  let i = 1;
  while (i < along.length - 1 && along[i] < d) i++;
  const span = along[i] - along[i - 1] || 1;
  const t = clamp((d - along[i - 1]) / span);
  const [a, b] = [points[i - 1], points[i]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

interface Street extends Path {
  /** 0 side street, 1 main street, 2 the slow street */
  kind: number;
  /** Metres from the scene's center, so streets spread outward as they draw */
  away: number;
}

function toStreets(rows: number[][], center: Pt): Street[] {
  return rows.map((row) => {
    const path = toPath(unroll(row, 1));
    return { ...path, kind: row[0], away: distance(path.points[0], center) };
  });
}

function decode(atlas: Raw) {
  const hoods = atlas.hoods.map((h) => ({
    ...h,
    at: [h.at[0] * 10, h.at[1] * 10] as Pt,
    outline: unroll(h.outline, 0, 10),
  }));
  const priced = hoods.filter((h) => h.rent > 0).sort((a, b) => a.rent - b.rent);
  const order = new Map(priced.map((h, i) => [h.name, i]));

  const land = new Path2D();
  for (const h of hoods) {
    h.outline.forEach(([x, y], i) => (i ? land.lineTo(x, y) : land.moveTo(x, y)));
    land.closePath();
  }

  const { walk, parking, playground } = {
    walk: atlas.route,
    parking: atlas.parking,
    playground: atlas.playground,
  };
  const legs = walk.segments.map((s) => ({ grade: s[0], ...toPath(unroll(s, 1)) }));

  return {
    hoods,
    order,
    land,
    tile: atlas.tile as Pt[],
    cols: atlas.cols,
    rows: atlas.rows,
    rentRange: [priced[0].rent, priced[priced.length - 1].rent] as Pt,
    walk: {
      ...walk,
      legs,
      length: legs.reduce((sum, leg) => sum + leg.length, 0),
      top: Math.max(...walk.profile),
      streets: toStreets(walk.streets, walk.center as Pt),
    },
    parking: { ...parking, streets: toStreets(parking.streets, parking.center as Pt) },
    playground: {
      ...playground,
      streets: toStreets(playground.streets, playground.center as Pt),
    },
  };
}
type Atlas = ReturnType<typeof decode>;
type Hood = Atlas['hoods'][number];

// ── Color ──

interface Palette {
  street: string;
  mainStreet: string;
  slowStreet: string;
  land: string;
  coast: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  panel: string;
  /** Low rent to high */
  ramp: Rgb[];
  /** Flat to very steep */
  grades: string[];
  curb: Record<string, string>;
}
type Rgb = [number, number, number];

const DARK: Palette = {
  street: 'rgba(103, 200, 210, 0.2)',
  mainStreet: 'rgba(103, 200, 210, 0.42)',
  slowStreet: 'rgba(163, 230, 53, 0.55)',
  land: 'rgba(103, 200, 210, 0.05)',
  coast: 'rgba(103, 200, 210, 0.26)',
  ink: 'rgba(255, 255, 255, 0.92)',
  muted: 'rgba(214, 240, 240, 0.62)',
  accent: 'rgb(163, 230, 53)',
  accentSoft: 'rgba(163, 230, 53, 0.16)',
  panel: 'rgba(1, 26, 30, 0.86)',
  ramp: [
    [11, 72, 80],
    [18, 118, 122],
    [54, 166, 146],
    [132, 204, 90],
    [206, 244, 96],
  ],
  grades: ['#a3e635', '#e2cf3a', '#f59e0b', '#f0705c'],
  curb: { f: 'rgba(163, 230, 53, 0.34)', s: '#f0705c', t: '#3b9ad9' },
};

const WARM: Palette = {
  street: 'rgba(11, 90, 96, 0.2)',
  mainStreet: 'rgba(11, 90, 96, 0.42)',
  slowStreet: 'rgba(77, 124, 15, 0.6)',
  land: 'rgba(11, 90, 96, 0.05)',
  coast: 'rgba(11, 90, 96, 0.3)',
  ink: 'rgba(0, 37, 41, 0.95)',
  muted: 'rgba(0, 37, 41, 0.64)',
  accent: 'rgb(77, 124, 15)',
  accentSoft: 'rgba(101, 163, 13, 0.16)',
  panel: 'rgba(228, 238, 237, 0.92)',
  ramp: [
    [214, 232, 228],
    [156, 199, 195],
    [76, 145, 143],
    [11, 90, 96],
    [0, 37, 41],
  ],
  grades: ['#65a30d', '#b8a412', '#d97706', '#dc4a35'],
  curb: { f: 'rgba(101, 163, 13, 0.32)', s: '#dc4a35', t: '#2b7fb8' },
};

function rampColor(ramp: Rgb[], t: number, alpha: number): string {
  const x = clamp(t) * (ramp.length - 1);
  const k = Math.min(ramp.length - 2, Math.floor(x));
  const c = ramp[k].map((v, i) => Math.round(v + (ramp[k + 1][i] - v) * (x - k)));
  return `rgba(${c.join(', ')}, ${alpha})`;
}

// ── Type ──  the card's own sizes, `label`, `data` and `body`

const LABEL = 10.4;
const DATA = 11.2;
const BODY = 12.8;

// ── Motion ──

const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** Progress of a step that starts at `start` and lasts `length` ms */
const step = (t: number, start: number, length: number) => clamp((t - start) / length);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

interface Camera {
  /** Metres at the focus point */
  x: number;
  y: number;
  /** Pixels per metre */
  scale: number;
  /** Where on the canvas the focus point sits */
  px: number;
  py: number;
}

/** The hills under the walk: how tall, and the whole strip they stand in */
const hillsFor = (h: number) => Math.round(h * 0.15);
const stripFor = (h: number) => hillsFor(h) + 32;

/** The week of curb rules, half an hour to a cell. `width` takes in the letters for the days. */
function weekFor(w: number) {
  const [cell, row, gap] = w < 480 ? [2.6, 10, 2] : [3.8, 14, 3];
  return { cell, row, gap, width: cell * 48 + 14, height: 7 * (row + gap) + 42 };
}

function cameraFor(id: SceneId, atlas: Atlas, w: number, h: number, inset: number): Camera {
  if (id === 'rents') {
    // The mainland; Treasure Island is allowed off the top
    return { x: 350, y: 0, scale: Math.min(h / 12200, w / 12800), px: w / 2, py: h / 2 };
  }
  if (id === 'walk') {
    const [x, y] = atlas.walk.center;
    const open = h - stripFor(h);
    return {
      x,
      y,
      scale: Math.min((open - 44) / 830, (w - 2 * inset - 50) / 1260),
      px: w / 2,
      py: open / 2 + 4,
    };
  }
  if (id === 'parking') {
    const [x, y] = atlas.parking.center;
    const open = w - weekFor(w).width - inset;
    return { x, y: y + 80, scale: Math.min(h / 290, open / 230), px: open / 2, py: h / 2 };
  }
  const [x, y] = atlas.playground.center;
  return { x: x + 40, y, scale: (h * 0.42) / atlas.playground.ring, px: w / 2, py: h / 2 };
}

/** Pull back, cross, push in, like a glance up from the street and down again. */
function fly(a: Camera, b: Camera, t: number): Camera {
  const e = easeInOut(t);
  const apart = Math.hypot(a.x - b.x, a.y - b.y) * Math.min(a.scale, b.scale);
  const lift = Math.min(1.6, apart / 500) * Math.sin(Math.PI * e);
  return {
    x: mix(a.x, b.x, e),
    y: mix(a.y, b.y, e),
    scale: Math.exp(mix(Math.log(a.scale), Math.log(b.scale), e) - lift),
    px: mix(a.px, b.px, e),
    py: mix(a.py, b.py, e),
  };
}

// ── The map ──

export interface AtlasEvents {
  /** The tour moved on by itself */
  onScene: (id: SceneId) => void;
  onType: (text: string) => void;
  onAnswer: (id: SceneId) => void;
}

export function startAtlas(view: CanvasView, canvas: HTMLCanvasElement, events: AtlasEvents) {
  const { ctx } = view;
  const still = stillness();
  // The map runs to the edges of the card, past its padding. What is written on the map lines up
  // with the card's text.
  const inset = -parseFloat(getComputedStyle(canvas.parentElement!).marginLeft);

  let atlas: Atlas | null = null;
  void import('./maia-atlas.json').then((m) => {
    atlas = decode(m.default as Raw);
  });

  let scene = 0;
  /** Where motion is unwelcome it starts paused, on a finished answer */
  let paused = still;
  /** Ms into the scene. Stops while it is paused or off screen. */
  let clock = still ? 1e5 : 0;
  /** Ms it has played for in all */
  let beat = 0;
  let last = 0;
  let from: Camera | null = null;
  let camera: Camera | null = null;
  let typed = -1;
  let answered = false;
  let chosen = false;
  /** The last frame of the answer before this one */
  const past = document.createElement('canvas');

  let visible = true;
  const watcher = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  });
  watcher.observe(canvas);

  let pointer: Pt | null = null;
  const onMove = (e: PointerEvent) => {
    // offsetX ignores the dialog's zoom; the ratio does not
    const box = canvas.getBoundingClientRect();
    pointer = [
      ((e.clientX - box.left) / box.width) * view.w,
      ((e.clientY - box.top) / box.height) * view.h,
    ];
  };
  const onLeave = () => {
    pointer = null;
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onMove);
  canvas.addEventListener('pointerleave', onLeave);

  function open(index: number, byHand: boolean) {
    if (canvas.width && canvas.height) {
      past.width = canvas.width;
      past.height = canvas.height;
      past.getContext('2d')!.drawImage(canvas, 0, 0);
    }
    scene = index;
    chosen = byHand;
    clock = still && paused ? 1e5 : 0;
    from = camera;
    typed = -1;
    answered = false;
  }

  /** A visitor's choice. It stays up longer, then the tour goes on from there. */
  function select(id: SceneId) {
    open(
      QUESTIONS.findIndex((q) => q.id === id),
      true,
    );
  }

  function setPaused(on: boolean) {
    paused = on;
  }

  let ink: Palette = DARK;
  let shapes: { key: string; paths: Path2D[] } | null = null;
  /** The finished streets, kept as a picture so they are drawn once */
  const ground = document.createElement('canvas');
  let groundKey = '';
  const font = (size: number, weight = 500) => {
    ctx.font = `${weight} ${size}px 'JetBrains Mono', monospace`;
  };
  const sx = (x: number) => (x - camera!.x) * camera!.scale + camera!.px;
  const sy = (y: number) => (y - camera!.y) * camera!.scale + camera!.py;

  function label(
    text: string,
    x: number,
    y: number,
    color: string,
    align: CanvasTextAlign = 'left',
  ) {
    ctx.textAlign = align;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = ink.panel;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  /** The streets sink into the card above and below, so the map has no edge there. */
  function sink(top: number, bottom: number) {
    const { w, h } = view;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const [y, size, outer, inner] of [
      [0, top, 0, 1],
      [h - bottom, bottom, 1, 0],
    ]) {
      const shade = ctx.createLinearGradient(0, y, 0, y + size);
      shade.addColorStop(outer, '#000');
      shade.addColorStop(inner, 'transparent');
      ctx.fillStyle = shade;
      ctx.fillRect(0, y, w, size);
    }
    ctx.restore();
  }

  /** Name a marker: beside it, or under it where the map is too narrow. */
  function name(text: string, x: number, y: number) {
    const edge = view.w - inset;
    if (x + 10 + ctx.measureText(text).width < edge) label(text, x + 10, y + 4, ink.ink);
    else label(text, edge, y + 18, ink.ink, 'right');
  }

  /** Stroke a path up to `reach` metres along it. */
  function trace(path: Path, reach: number) {
    ctx.moveTo(sx(path.points[0][0]), sy(path.points[0][1]));
    for (let i = 1; i < path.points.length && path.along[i - 1] < reach; i++) {
      const p = path.along[i] <= reach ? path.points[i] : pointAt(path, reach);
      ctx.lineTo(sx(p[0]), sy(p[1]));
    }
  }

  function drawLand(alpha: number) {
    const { scale, x, y, px, py } = camera!;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px - x * scale, py - y * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = ink.land;
    ctx.fill(atlas!.land);
    ctx.strokeStyle = ink.coast;
    ctx.lineWidth = 0.6 / scale;
    ctx.stroke(atlas!.land);
    ctx.restore();
  }

  /** `t` runs from the moment the camera is close enough to read a street. */
  function drawStreets(streets: Street[], t: number) {
    if (t <= 0) return;
    const reachable = Math.hypot(view.w, view.h) / 2 / camera!.scale;
    const styles: [string, number][] = [
      [ink.street, 0.8],
      [ink.mainStreet, 1.3],
      [ink.slowStreet, 2.4],
    ];
    styles.forEach(([color, width], kind) => {
      ctx.beginPath();
      for (const s of streets) {
        if (s.kind !== kind || s.away > reachable * 1.6) continue;
        const p = easeOut(step(t, (s.away / reachable) * 600, 450));
        if (p > 0) trace(s, s.length * p);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.stroke();
    });
  }

  function pin(x: number, y: number, text: string, grow: number) {
    if (grow <= 0) return;
    ctx.beginPath();
    ctx.arc(x, y, 8 * grow, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(163, 230, 53)';
    ctx.fill();
    ctx.strokeStyle = '#002529';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (grow < 0.8) return;
    font(LABEL, 700);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#002529';
    ctx.fillText(text, x, y + 3.5);
  }

  // ── Scenes. `t` is ms since the answer began. ──

  /** Neighborhoods land as tiles, one per place, then become the city. */
  function drawRents(t: number) {
    const { hoods, tile, cols, rows, order, rentRange } = atlas!;
    const { w, h } = view;
    const morph = easeInOut(step(t, 1500, 900));
    const cell = Math.min((w - 24) / cols, (h - 24) / rows);
    const cw = Math.min((w - 24) / cols, cell * 1.35);
    const ch = Math.min((h - 24) / rows, cell * 1.1);

    // Once the city has taken shape its outlines only change with the canvas
    const key = `${w}x${h}`;
    const paths =
      morph === 1 && shapes?.key === key
        ? shapes.paths
        : hoods.map((hood) => {
            const cx = w / 2 + (hood.col + 0.5 - cols / 2) * cw;
            const cy = h / 2 + (hood.row + 0.5 - rows / 2) * ch;
            const path = new Path2D();
            tile.forEach(([tx, ty], i) => {
              const [mx, my] = hood.outline[i];
              const x = mix(cx + tx * (cw - 2.5), sx(mx), morph);
              const y = mix(cy + ty * (ch - 2.5), sy(my), morph);
              if (i) path.lineTo(x, y);
              else path.moveTo(x, y);
            });
            path.closePath();
            return path;
          });
    if (morph === 1) shapes = { key, paths };

    // Path hit tests work in device pixels
    const dpr = canvas.width / w;
    const under = pointer
      ? paths.findIndex((path) => ctx.isPointInPath(path, pointer![0] * dpr, pointer![1] * dpr))
      : -1;
    const lit = hoods[under] as Hood | undefined;

    hoods.forEach((hood, i) => {
      const rank = order.get(hood.name);
      const shown = step(t, rank === undefined ? 0 : 150 + rank * 40, 260);
      if (rank !== undefined) {
        const value = Math.sqrt((hood.rent - rentRange[0]) / (rentRange[1] - rentRange[0]));
        ctx.fillStyle = rampColor(ink.ramp, value, 0.92 * easeOut(shown));
        ctx.fill(paths[i]);
      } else {
        ctx.globalAlpha = shown;
        ctx.fillStyle = ink.land;
        ctx.fill(paths[i]);
      }
      ctx.globalAlpha = shown;
      ctx.strokeStyle = ink.coast;
      ctx.lineWidth = 0.7;
      ctx.stroke(paths[i]);
      ctx.globalAlpha = 1;
      if (hood === lit) {
        ctx.strokeStyle = ink.ink;
        ctx.lineWidth = 1.5;
        ctx.stroke(paths[i]);
      }
    });

    const settled = step(t, 2300, 500);
    if (lit) {
      callout(lit, pointer![0] < w / 2 ? 'right' : 'left', 1);
    } else {
      callout(
        hoods.find((x) => x.name === 'Outer Sunset')!,
        'left',
        settled,
      );
      callout(
        hoods.find((x) => x.name === 'Mission')!,
        'right',
        step(t, 2550, 500),
      );
      callout(
        hoods.find((x) => x.name === 'Marina')!,
        'left',
        step(t, 2800, 500),
      );
    }
  }

  /** A line out of the city to the name and figure beside it. */
  function callout(hood: Hood, side: 'left' | 'right', p: number) {
    if (p <= 0) return;
    const { w } = view;
    const e = easeOut(p);
    const x = sx(hood.at[0]);
    const y = sy(hood.at[1]);
    const edge = side === 'left' ? inset : w - inset;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(mix(x, edge, e), y);
    ctx.strokeStyle = ink.muted;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = ink.ink;
    ctx.fill();

    ctx.globalAlpha = step(p, 0.5, 0.5);
    font(LABEL);
    label(hood.name, edge, y - 6, ink.muted, side);
    font(BODY, 700);
    label(
      hood.rent ? `$${Math.round(hood.rent).toLocaleString('en-US')}` : 'fewer than 5 listings',
      edge,
      y + 15,
      ink.ink,
      side,
    );
    ctx.globalAlpha = 1;
  }

  /** The route colors itself by grade while its hills fill in underneath. */
  function drawWalk(t: number) {
    const { legs, length, profile, bands, miles, top, start, end } = atlas!.walk;
    const { w, h } = view;
    const left = inset;
    const right = w - left;
    const base = h - 18;
    const rise = hillsFor(h);
    const at = (mi: number) => left + (mi / miles) * (right - left);
    const hill = (ft: number) => base - (ft / top) * rise;
    const feet = (mi: number) => {
      const i = (mi / miles) * (profile.length - 1);
      const k = Math.min(profile.length - 2, Math.floor(i));
      return mix(profile[k], profile[k + 1], i - k);
    };

    const p = easeInOut(step(t, 0, 2600));
    // Point at the hills, or the map, to walk it yourself
    const scrub = pointer && p === 1 ? clamp((pointer[0] - left) / (right - left)) : null;
    const pace = p < 1 ? p : (scrub ?? 1);
    const reach = length * p;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let done = 0;
    let walker: Pt = legs[0].points[0];
    for (const leg of legs) {
      if (reach > done) {
        ctx.beginPath();
        trace(leg, reach - done);
        ctx.strokeStyle = ink.grades[leg.grade];
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
      const here = length * pace - done;
      if (here > 0) walker = pointAt(leg, Math.min(here, leg.length));
      done += leg.length;
    }

    for (const [a, b, grade] of bands) {
      const to = Math.min(b, miles * p);
      if (to <= a) break;
      ctx.beginPath();
      ctx.moveTo(at(a), base);
      for (let mi = a; mi < to; mi += miles / 200) ctx.lineTo(at(mi), hill(feet(mi)));
      ctx.lineTo(at(to), hill(feet(to)));
      ctx.lineTo(at(to), base);
      ctx.closePath();
      ctx.fillStyle = ink.grades[grade];
      ctx.globalAlpha = 0.55;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.moveTo(left, base);
    ctx.lineTo(right, base);
    ctx.strokeStyle = ink.coast;
    ctx.lineWidth = 1;
    ctx.stroke();

    const mile = miles * pace;
    ctx.beginPath();
    ctx.moveTo(at(mile), base);
    ctx.lineTo(at(mile), hill(feet(mile)) - 5);
    ctx.strokeStyle = ink.ink;
    ctx.stroke();
    font(LABEL);
    if (scrub === null) {
      ctx.fillStyle = ink.muted;
      ctx.textAlign = 'left';
      ctx.fillText('0 mi', left, h - 5);
      ctx.textAlign = 'right';
      ctx.fillText(`${miles} mi`, right, h - 5);
    } else {
      ctx.fillStyle = ink.ink;
      ctx.textAlign = 'center';
      const x = Math.min(right - 60, Math.max(left + 60, at(mile)));
      ctx.fillText(`${mile.toFixed(2)} mi, ${Math.round(feet(mile))} ft up`, x, h - 5);
    }

    const [ax, ay] = [sx(start[0]), sy(start[1])];
    const [bx, by] = [sx(end[0]), sy(end[1])];
    font(LABEL, 700);
    name('Ferry Building', ax, ay);
    ctx.globalAlpha = step(t, 2300, 400);
    name('Coit Tower', bx + 2, by);
    ctx.globalAlpha = 1;
    for (const [px, py] of [
      [ax, ay],
      [bx, by],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = ink.panel;
      ctx.fill();
      ctx.strokeStyle = ink.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const [wx, wy] = [sx(walker[0]), sy(walker[1])];
    ctx.beginPath();
    ctx.arc(wx, wy, 9, 0, Math.PI * 2);
    ctx.fillStyle = ink.accentSoft;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, wy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = ink.ink;
    ctx.fill();
  }

  /** Both curbs, and the week of rules on one of them at a time. */
  function drawParking(t: number) {
    const { curbs, center } = atlas!.parking;
    const { w, h } = view;
    const e = easeOut(step(t, 0, 700));
    const showing = Math.floor(Math.max(0, t - 900) / 4200) % 2;

    font(LABEL);
    ctx.globalAlpha = e;
    label('24th St', sx(center[0]) + 12, sy(center[1]) - 7, ink.muted);
    ctx.save();
    ctx.translate(sx(center[0]) + 12, sy(center[1]) + 14);
    ctx.rotate(Math.PI / 2 - 0.09);
    label('Valencia St', 0, 0, ink.muted);
    ctx.restore();
    ctx.globalAlpha = 1;

    curbs.forEach((curb, i) => {
      const path = toPath(curb.line as Pt[]);
      ctx.beginPath();
      trace(path, path.length * e);
      ctx.lineCap = 'round';
      ctx.strokeStyle = ink.accentSoft;
      ctx.lineWidth = i === showing ? 15 : 9;
      ctx.stroke();
      ctx.strokeStyle = ink.accent;
      ctx.lineWidth = 4;
      ctx.stroke();
      const [mx, my] = pointAt(path, path.length * 0.62);
      pin(
        sx(mx) - (i ? 15 : 0),
        sy(my) + (i ? 0 : 16),
        String(i + 1),
        easeOut(step(t, 500 + i * 120, 350)),
      );
    });

    const p = step(t, 350, 500);
    if (p <= 0) return;
    const { cell, row, gap, width, height } = weekFor(w);
    const x0 = w - inset - cell * 48;
    const y0 = (h - height) / 2 + 24;
    const days = 'MTWTFSS';
    ctx.globalAlpha = easeOut(p);
    ctx.fillStyle = ink.panel;
    ctx.beginPath();
    ctx.roundRect(x0 - 24, y0 - 26, width + 20, height + 6, 6);
    ctx.fill();
    ctx.textAlign = 'left';
    font(LABEL, 700);
    ctx.fillStyle = ink.ink;
    ctx.fillText(showing ? '2  Valencia, west side' : '1  24th, south side', x0 - 14, y0 - 9);

    curbs[showing].week.forEach((day, d) => {
      const y = y0 + d * (row + gap);
      font(LABEL);
      ctx.fillStyle = ink.muted;
      ctx.fillText(days[d], x0 - 14, y + row / 2 + 3.7);
      // One pass over the day, a rectangle per run of the same rule
      const shown = Math.floor(48 * easeOut(step(t, 500 + d * 60, 600)));
      for (let a = 0; a < shown;) {
        let b = a;
        while (b < shown && day[b] === day[a]) b++;
        ctx.fillStyle = ink.curb[day[a]] ?? ink.coast;
        ctx.fillRect(x0 + a * cell, y, (b - a) * cell, row);
        a = b;
      }
    });
    // The night that was asked about: Friday 10 pm to Saturday 8 am
    ctx.globalAlpha = step(t, 1100, 300);
    ctx.strokeStyle = ink.ink;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x0 + 44 * cell, y0 + 4 * (row + gap) - 1, 4 * cell, row + 2);
    ctx.strokeRect(x0, y0 + 5 * (row + gap) - 1, 16 * cell, row + 2);

    const foot = y0 + 7 * (row + gap) + 12;
    font(LABEL);
    ctx.textAlign = 'left';
    ctx.fillStyle = ink.muted;
    let x = x0 - 14;
    for (const [code, name] of [
      ['f', 'free'],
      ['s', 'sweeping'],
      ['t', '1 hr'],
    ]) {
      ctx.fillStyle = ink.curb[code];
      ctx.fillRect(x, foot - 7, 7, 7);
      ctx.fillStyle = ink.muted;
      ctx.fillText(name, x + 10, foot);
      x += ctx.measureText(name).width + 18;
    }
    ctx.globalAlpha = 1;
  }

  /** A quarter mile around the pick, and what is inside it. */
  function drawPlayground(t: number) {
    const { center, ring, places } = atlas!.playground;
    const x = sx(center[0]);
    const y = sy(center[1]);
    const r = ring * camera!.scale;
    const sweep = easeInOut(step(t, 0, 1100)) * Math.PI * 2;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + sweep);
    ctx.closePath();
    ctx.fillStyle = ink.accentSoft;
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + sweep);
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = ink.accent;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);

    const cafe = places[2];
    const [cx, cy] = [sx(cafe.at[0]), sy(cafe.at[1])];
    const e = easeOut(step(t, 900, 500));
    if (e > 0) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(mix(x, cx, e), mix(y, cy, e));
      ctx.strokeStyle = ink.muted;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.globalAlpha = step(t, 1300, 300);
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = ink.panel;
    ctx.fill();
    ctx.strokeStyle = ink.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    font(LABEL);
    name('Bazaar Cafe, 950 ft', cx, cy);
    const slow = sy(center[1] - 90);
    if (x - r > 120) label('Lake Slow Street', x - r - 8, slow, ink.accent, 'right');
    else label('Lake Slow Street', view.w - inset, slow - 16, ink.accent, 'right');
    ctx.globalAlpha = 1;

    const pulse = (beat % 2400) / 2400;
    const grown = easeOut(step(t, 500, 400));
    if (grown === 1 && beat > 0) {
      ctx.beginPath();
      ctx.arc(x, y, 8 + pulse * 16, 0, Math.PI * 2);
      ctx.strokeStyle = ink.accent;
      ctx.globalAlpha = (1 - pulse) * 0.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    pin(x, y, '1', grown);
    ctx.globalAlpha = step(t, 700, 400);
    font(DATA, 700);
    if (x > 175) label('Rochambeau Playground', x - 15, y + 4, ink.ink, 'right');
    else label('Rochambeau Playground', x - 20, y + 24, ink.ink, 'center');
    ctx.globalAlpha = 1;
  }

  function draw(now: number) {
    const dt = Math.min(now - (last || now), 100);
    last = now;
    const { w, h } = view;
    if (!visible || w === 0) return;
    ink = isWarmTheme() ? WARM : DARK;
    ctx.clearRect(0, 0, w, h);
    if (!atlas) return;
    if (!paused) {
      clock += dt;
      beat += dt;
    }

    const question = QUESTIONS[scene];
    const chars = Math.min(question.text.length, Math.floor(clock / TYPE_MS));
    if (chars !== typed) {
      typed = chars;
      events.onType(question.text.slice(0, chars));
    }

    // The camera sets off while the last words are typed
    const typing = question.text.length * TYPE_MS;
    const takeoff = typing - 350;
    const goal = cameraFor(question.id, atlas, w, h, inset);
    const flight = from ? step(clock, takeoff, FLY_MS) : 1;
    camera = flight < 1 ? fly(from!, goal, flight) : goal;

    const landed = from ? takeoff + FLY_MS * 0.7 : typing;
    const t = clock - landed;
    if (!answered && t > ANSWER_MS[question.id]) {
      answered = true;
      events.onAnswer(question.id);
    }

    if (question.id === 'rents') {
      const arrive = step(t, 0, 300);
      if (arrive < 1) {
        drawLand(1 - arrive);
        sink(24, 24);
      }
      if (t > 0) drawRents(t);
    } else {
      const key = `${question.id} ${canvas.width}x${canvas.height} ${ink === WARM}`;
      if (groundKey === key && t > STREETS_MS) {
        ctx.drawImage(ground, 0, 0, w, h);
      } else {
        drawLand(1);
        drawStreets(atlas[question.id].streets, t);
        sink(24, 24);
        // The walk's hills stand at the bottom, so its streets end sooner
        const clear = question.id === 'walk' ? easeInOut(step(t, 0, 600)) : 0;
        if (clear) for (let i = 0; i < 2; i++) sink(1, mix(1, stripFor(h) + 16, clear));
        if (t > STREETS_MS && camera === goal) {
          ground.width = canvas.width;
          ground.height = canvas.height;
          ground.getContext('2d')!.drawImage(canvas, 0, 0);
          groundKey = key;
        }
      }
      const after = t - 500;
      if (after > 0) {
        if (question.id === 'walk') drawWalk(after);
        else if (question.id === 'parking') drawParking(after);
        else drawPlayground(after);
      }
    }

    if (clock < LEAVE_MS && past.width) {
      ctx.globalAlpha = 1 - easeInOut(clock / LEAVE_MS);
      ctx.drawImage(past, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // Wait for a visitor who is pointing at the answer
    if (!paused && !pointer && t > (chosen ? CHOSEN_MS : HOLD_MS)) {
      open((scene + 1) % QUESTIONS.length, false);
      events.onScene(QUESTIONS[scene].id);
    }
  }

  return {
    draw,
    select,
    setPaused,
    cleanup() {
      watcher.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
    },
  };
}
