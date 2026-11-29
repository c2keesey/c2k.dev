/**
 * The night sea's engine: one clock and one set of positions that every layer reads.
 *
 * The WebGL world (sky, sea, swells, reflections) and the DOM overlay (the star buttons,
 * labels, constellation lines, detail cards) both draw from the same frame, so a star and
 * its reflection, its button and its label are always the same object in the same place.
 *
 * Time is the page's axis. The top of the page is the real now (plus whatever hour the
 * visitor has dialled); scrolling down runs the real sky forward to tonight, and the camera
 * tips from the horizon down to the water. The mode switch is the head tilting up from the
 * water to the sky: one number, `tilt`, from 0 (sea) to 1 (chart).
 */
import { EDGES, PROJECTS, ROUTE_ORDER, type Project } from '@/data/projects';
import type { ActivityPush } from '@/lib/live';
import type { Status } from '@/components/system';
import { nextDark, paletteFor, skyAt, type Palette, type SkyState } from '@/lib/sky';
import { tideAt, tideLevel, type TideData } from '@/lib/ocean';

export type Mode = 'ocean' | 'chart';

export interface WeatherHour {
  t: number;
  cloud: number | null;
  cloudLow: number | null;
  visibility: number | null;
  wind: number | null;
  windDir: number | null;
  wave: number | null;
  swellHeight: number | null;
  swellPeriod: number | null;
}
/** the weather at a moment, interpolated between forecast hours; null fields are unknown */
export interface Wx {
  fog: number | null; // 0..1
  wave: number | null; // m
  swellPeriod: number | null; // s
  wind: number | null; // km/h
  windDir: number | null; // degrees, from
}
export function weatherAt(hours: WeatherHour[] | null, T: number): Wx | null {
  if (!hours || hours.length < 2) return null;
  let i = hours.findIndex((h) => h.t > T);
  if (i <= 0) return null;
  const a = hours[i - 1], b = hours[i];
  const f = (T - a.t) / (b.t - a.t);
  const mix = (x: number | null, y: number | null) => (x == null || y == null ? (x ?? y) : x + (y - x) * f);
  const low = mix(a.cloudLow, b.cloudLow);
  const vis = mix(a.visibility, b.visibility);
  // fog: low cloud, thickened when visibility drops under 10 km
  const fog = low == null ? null : Math.min(1, (low / 100) * 0.85 + (vis != null ? Math.max(0, 1 - vis / 10_000) * 0.5 : 0));
  return { fog, wave: mix(a.wave, b.wave), swellPeriod: mix(a.swellPeriod, b.swellPeriod), wind: mix(a.wind, b.wind), windDir: a.windDir };
}
export type Pt = { x: number; y: number };

export interface StarFrame {
  id: string;
  x: number;
  y: number;
  /** 0..1 how much it shows (twilight brings the brightest out first) */
  vis: number;
  /** 0..1 light, from real activity */
  b: number;
}

export interface Frame {
  W: number;
  H: number;
  mobile: boolean;
  /** css px: where the horizon is (can be below the screen when looking up) */
  hor: number;
  pxPerDeg: number;
  shore: number;
  T: number;
  sky: SkyState;
  pal: Palette;
  /** 0 = top of home, 1 = at the projects */
  p: number;
  /** 0 = sea, 1 = chart, animated */
  tilt: number;
  stars: StarFrame[];
  byId: Record<string, StarFrame>;
  wx: Wx | null;
  /** sub-curves of the tilt, so DOM and GL agree on the choreography */
  reflect: number; // 1 = full reflections, 0 = retracted into the stars
  lines: number; // 0..1 constellation lines drawn
  swing: number; // 0..1 stars travelled from sea to chart
  now: number;
  /** where each star hangs over the sea, and where it sits on the chart, this frame */
  seaPos: Record<string, Pt>;
  chartPos: Record<string, Pt>;
  disc: { cx: number; cy: number; rx: number; ry: number };
}

/**
 * The path a star takes between the sea and the chart: around the chart's pole, the way
 * the sky turns, with a shared extra turn so the whole sky visibly wheels.
 */
export function arcAt(from: Pt, to: Pt, disc: { cx: number; cy: number; rx: number; ry: number }, s: number): Pt {
  const k = disc.rx / disc.ry;
  const a0 = Math.atan2((from.y - disc.cy) * k, from.x - disc.cx);
  const a1 = Math.atan2((to.y - disc.cy) * k, to.x - disc.cx);
  const r0 = Math.hypot(from.x - disc.cx, (from.y - disc.cy) * k);
  const r1 = Math.hypot(to.x - disc.cx, (to.y - disc.cy) * k);
  let da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const a = a0 + da * s + Math.sin(Math.PI * s) * 0.55;
  const r = r0 + (r1 - r0) * s;
  return { x: disc.cx + Math.cos(a) * r, y: disc.cy + (Math.sin(a) * r) / k };
}

/* ───────────── brightness: the light each project gives off ───────────── */

/** commits in the last 12 weeks → 0..1; unknown → by how often it actually runs */
export function brightnessOf(p: Project, weeks: number[] | null | undefined): number {
  if (weeks && weeks.length) {
    const c = weeks.slice(-12).reduce((s, n) => s + n, 0);
    return 0.3 + 0.7 * Math.min(1, Math.log10(1 + c) / Math.log10(501));
  }
  return p.activity === 'active' ? 0.6 : p.activity === 'periodic' ? 0.46 : 0.3;
}

/** an astronomer's apparent magnitude for those 12 weeks: 0 commits ≈ 6 (naked-eye limit) */
export function magnitudeOf(weeks: number[] | null | undefined): number | null {
  if (!weeks || !weeks.length) return null;
  const c = weeks.slice(-12).reduce((s, n) => s + n, 0);
  return 6 - 2.5 * Math.log10(1 + c);
}

/* ───────────── layout ───────────── */

/** Sea order: grouped by route so each constellation's lights sit together on the water. */
export const SEA_ORDER: Project[] = ROUTE_ORDER.flatMap((r) => {
  const g = PROJECTS.filter((p) => p.route === r);
  const proj = g.filter((p) => p.kind === 'project');
  const sat = g.filter((p) => p.kind === 'satellite');
  // projects in the middle of their group, small builds either side
  const out: Project[] = [];
  sat.forEach((s, i) => (i % 2 ? out.push(s) : out.unshift(s)));
  out.splice(Math.ceil(out.length / 2), 0, ...proj);
  return out;
});

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};

/** where each star hangs over the sea: x across the water, `lift` px above the horizon */
export function seaSlots(W: number, H: number, mobile: boolean): Record<string, { x: number; lift: number; tier: 0 | 1 }> {
  const out: Record<string, { x: number; lift: number; tier: 0 | 1 }> = {};
  if (mobile) {
    // two tiers: the 11 projects' lights reach the near water; the 11 small builds the far
    const projs = SEA_ORDER.filter((p) => p.kind === 'project');
    const sats = SEA_ORDER.filter((p) => p.kind === 'satellite');
    const step = (W - 28) / 11;
    projs.forEach((p, i) => (out[p.id] = { x: 14 + step * (i + 0.5), lift: 46 + 22 * hash(p.id), tier: 0 }));
    sats.forEach((p, i) => (out[p.id] = { x: 14 + step * (i + 0.5), lift: 16 + 12 * hash(p.id), tier: 1 }));
    return out;
  }
  const gaps = ROUTE_ORDER.length - 1;
  const units = SEA_ORDER.length - 1 + gaps * 0.9;
  const x0 = W * 0.06, x1 = W * 0.94;
  let u = 0;
  let prev = SEA_ORDER[0].route;
  for (const p of SEA_ORDER) {
    if (p.route !== prev) u += 0.9;
    prev = p.route;
    const lift = (p.kind === 'project' ? 0.07 : 0.035) * H + (p.kind === 'project' ? 0.05 : 0.03) * H * hash(p.id);
    out[p.id] = { x: x0 + ((x1 - x0) * u) / units, lift, tier: 0 };
    u += 1;
  }
  return out;
}

/** the planisphere: centre and radii of the chart's disc (an ellipse on phones) */
export function chartDisc(W: number, H: number, mobile: boolean) {
  if (mobile) {
    const rx = W / 2 - 30;
    const ry = Math.min(H * 0.29, rx * 1.6);
    return { cx: W / 2, cy: H * 0.47, rx, ry };
  }
  const r = Math.min(H / 2 - 64, W / 2 - 340, 470);
  return { cx: W / 2, cy: H / 2 + 8, rx: Math.max(r, 300), ry: Math.max(r, 300) };
}

/** the lattice in projects.ts, mapped from its square onto the disc (rows and columns curve like a planisphere's grid) */
export function chartPos(p: Pick<Project, 'x' | 'y'>, W: number, H: number, mobile: boolean): Pt {
  const { cx, cy, rx, ry } = chartDisc(W, H, mobile);
  const u = p.x / 50 - 1;
  const v = p.y / 50 - 1;
  const X = u * Math.sqrt(1 - (v * v) / 2);
  const Y = v * Math.sqrt(1 - (u * u) / 2);
  const k = 0.84;
  return { x: cx + X * rx * k, y: cy + Y * ry * k };
}

/* ───────────── the store ───────────── */

type Listener = (f: Frame) => void;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

class NightEngine {
  /* inputs */
  hourOffset = 0;
  mode: Mode = 'ocean';
  selected: string | null = null;
  hovered: string | null = null;
  routeFocus: string | null = null;
  weeks: Record<string, number[] | null> = {};
  pushes: ActivityPush[] = [];
  status: Record<string, Status> = {};
  levels: Record<string, number> = {};
  tide: TideData | null = null;
  weather: WeatherHour[] | null = null;
  reduced = false;
  /** set by the page: px of scroll from the top to the projects */
  scrollP = 0;

  /* animation */
  tilt = 0;
  private tiltFrom = 0;
  private tiltTo = 0;
  private tiltT0 = 0;
  private tiltDur = 2400;
  private shoreSmooth = 0.5;

  /* cached */
  private nightAt = 0;
  private nightFor = -Infinity;
  private palKey = '';
  private pal: Palette | null = null;
  private skyCache: SkyState | null = null;
  private seaCache = { W: 0, H: 0, mobile: false, slots: {} as ReturnType<typeof seaSlots>, chart: {} as Record<string, Pt> };

  frame: Frame | null = null;
  private listeners = new Set<Listener>();
  private changeListeners = new Set<() => void>();
  version = 0;

  onFrame(fn: Listener) {
    this.listeners.add(fn);
    if (this.frame) fn(this.frame);
    return () => this.listeners.delete(fn);
  }
  /** React: subscribe to discrete changes (mode, selection…) */
  subscribe = (fn: () => void) => {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  };
  getVersion = () => this.version;
  changed() {
    this.version++;
    this.changeListeners.forEach((f) => f());
  }

  setMode(m: Mode, now = performance.now()) {
    if (m === this.mode) return;
    this.mode = m;
    this.tiltFrom = this.tilt;
    this.tiltTo = m === 'chart' ? 1 : 0;
    this.tiltT0 = now;
    if (this.reduced) this.tilt = this.tiltTo;
    this.changed();
  }
  get transitioning() {
    return this.tilt !== this.tiltTo;
  }
  select(id: string | null) {
    if (id === this.selected) return;
    this.selected = id;
    this.changed();
  }
  hover(id: string | null) {
    if (id === this.hovered) return;
    this.hovered = id;
    this.changed();
  }
  setRouteFocus(r: string | null) {
    this.routeFocus = r;
    this.changed();
  }
  setHourOffset(ms: number) {
    this.hourOffset = ms;
    this.changed();
  }

  brightness(p: Project) {
    return brightnessOf(p, this.weeks[p.id]);
  }

  /** compute the frame for wall time `wall` and animation time `now` */
  step(W: number, H: number, now: number): Frame {
    const mobile = W < 768;
    // tilt animation
    if (this.tilt !== this.tiltTo) {
      const k = this.reduced ? 1 : Math.min(1, (now - this.tiltT0) / this.tiltDur);
      this.tilt = k >= 1 ? this.tiltTo : lerp(this.tiltFrom, this.tiltTo, k);
    }
    const base = Date.now() + this.hourOffset;
    // tonight: dark enough for every star, and at least two hours on so the sky visibly turns
    if (Math.abs(base - this.nightFor) > 60_000) {
      this.nightAt = Math.max(nextDark(base, -15), base + 2 * 3_600_000);
      this.nightFor = base;
    }
    const p = this.scrollP;
    const timeP = ease(smooth(0.04, 0.96, p));
    const T = lerp(base, this.nightAt, timeP);
    const sky = skyAt(T);
    this.skyCache = sky;
    const key = `${Math.round(T / 20_000)}`;
    if (key !== this.palKey || !this.pal) {
      this.pal = paletteFor(sky);
      this.palKey = key;
    }
    const pal = this.pal;

    // camera: level at the horizon at home, looking down at the water by the projects,
    // then the head tilts up and the horizon drops out of view
    const tilt = this.tilt;
    const tc = ease(Math.min(1, Math.max(0, tilt)));
    const homeHor = mobile ? 0.66 : 0.62;
    const seaHor = mobile ? 0.3 : 0.34;
    const look = smooth(0.45, 1, p);
    const horF = lerp(lerp(homeHor, seaHor, look), mobile ? 1.18 : 1.24, smooth(0.12, 1, tc));
    const hor = H * horF;
    const pxPerDeg = mobile ? Math.max(W / 80, 4.2) : W / 110;

    // tide
    let target = 0.5;
    if (this.tide) {
      const tn = tideAt(this.tide, T);
      if (tn) target = tideLevel(this.tide, tn.ft);
    }
    this.shoreSmooth += (target - this.shoreSmooth) * 0.05;
    const shore = H * (0.985 - 0.08 * this.shoreSmooth) + (hor - H * homeHor) * 0.0; // the beach stays at your feet

    // positions
    const sc = this.seaCache;
    if (sc.W !== W || sc.H !== H || sc.mobile !== mobile) {
      sc.W = W;
      sc.H = H;
      sc.mobile = mobile;
      sc.slots = seaSlots(W, H, mobile);
      sc.chart = Object.fromEntries(PROJECTS.map((pr) => [pr.id, chartPos(pr, W, H, mobile)]));
    }
    const disc = chartDisc(W, H, mobile);
    // choreography (one curve each, read by GL and DOM alike)
    const reflect = 1 - smooth(0.0, 0.45, tilt);
    const swing = ease(smooth(0.22, 0.92, tilt));
    const lines = smooth(0.72, 1, tilt);

    const seaHorNow = lerp(H * homeHor, H * seaHor, look);
    const stars: StarFrame[] = [];
    const byId: Record<string, StarFrame> = {};
    const seaNow: Record<string, Pt> = {};
    for (const pr of PROJECTS) {
      const slot = sc.slots[pr.id];
      // the sea position follows the horizon as the head tips up, before the star swings away
      const sx = slot.x;
      // tipping the head up carries the sky down a little before the stars wheel away
      const sy = seaHorNow - slot.lift + (hor - seaHorNow) * 0.22;
      const c = sc.chart[pr.id];
      let { x, y } = swing > 0 ? arcAt({ x: sx, y: sy }, c, disc, swing) : { x: sx, y: sy };
      if (swing >= 1) {
        x = c.x;
        y = c.y;
      }
      seaNow[pr.id] = { x: sx, y: sy };
      const b = this.brightness(pr);
      // twilight: the brightest come out first, as real stars do
      const threshold = -0.8 - 7.5 * (1 - b);
      const vis = Math.max(smooth(threshold + 1.6, threshold - 1.6, sky.sun.alt), smooth(0.3, 0.95, tilt));
      // the light running back up the water into the star makes it flare as it arrives
      const flare = 1 + 0.9 * 4 * reflect * (1 - reflect) * (tilt > 0 && tilt < 1 ? 1 : 0);
      const f: StarFrame = { id: pr.id, x, y, vis, b: Math.min(1, b * flare) };
      stars.push(f);
      byId[pr.id] = f;
    }

    const frame: Frame = { W, H, mobile, hor, pxPerDeg, shore, T, sky, pal, p, tilt, stars, byId, reflect, lines, swing, now, seaPos: seaNow, chartPos: sc.chart, disc, wx: weatherAt(this.weather, T) };
    this.frame = frame;
    this.listeners.forEach((fn) => fn(frame));
    return frame;
  }

  seaSlot(id: string) {
    return this.seaCache.slots[id];
  }
}

export const night = new NightEngine();

/** edges as index pairs, for drawing */
export const EDGE_IDS = EDGES.map((e) => [e.from, e.to] as const);
