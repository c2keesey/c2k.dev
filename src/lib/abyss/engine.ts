/**
 * The world's one animation loop. Three fixed canvases (the surface view, the water, and
 * the light layer with the creatures, filaments, bubbles and sonar), the label layer's
 * positions, the depth gauge and the palette are all driven from here in the same frame,
 * so nothing drifts against anything else while you scroll.
 */
import type { Route, Status } from '@/components/system';
import { EDGES, PROJECTS, PROJECT_BY_ID, type Project } from '@/data/projects';
import { CARD_H, cardWidth, place, routeEdges } from '@/components/network/layout';
import type { ActivityPush } from '@/lib/live';
import type { TideData } from '@/lib/ocean';
import { tideAt } from '@/lib/ocean';
import { clamp, oklchToRgb, smooth, type LCH, type RGB } from './color';
import { FORM_DRAW, extent, glow, heartbeat, rgba, type Look, type Mode } from './creatures';
import { FLOOR_M, ZONES, layoutColumn, type Column } from './depth';
import { Surface } from './surface';
import { Water } from './water';
import { onClock, paletteAt, paletteCss, skyAt, skyColors, skyNow, waterColor, type Palette, type Sky } from './sky';

/* ───────────── inputs from React ───────────── */

export interface Readings {
  pushes: ActivityPush[];
  tide: TideData | null;
  /** repo → weekly commit totals (52), public repos only */
  pulse: Record<string, number[] | null>;
  statusOf: (p: Project) => Status;
}

export type Phase = 'ocean' | 'toChart' | 'chart' | 'toOcean';

export interface Targets {
  /** id → centre and the glyph's box on the chart */
  nodes: Record<string, { x: number; y: number; w: number; h: number; diamond: boolean }>;
  /** edge index → polyline of the routed line (desktop chart only) */
  edges: Array<Array<{ x: number; y: number }> | null>;
}

export interface Hooks {
  /** scrolled above or below the waterline */
  onUnder?: (under: boolean) => void;
  onDepth?: (d: { metres: number; zone: string | null; under: boolean; tide: string | null }) => void;
  onPhaseDone?: (p: 'chart' | 'ocean') => void;
  onPalette?: (p: Palette, sky: Sky) => void;
}

/* ───────────── constants ───────────── */

const ROUTE_LIGHT: Record<Route, LCH> = {
  core: [0.74, 0.19, 300], hardware: [0.78, 0.165, 55], software: [0.79, 0.15, 160],
  claude: [0.7, 0.2, 28], config: [0.72, 0.15, 268], automation: [0.8, 0.12, 195],
};
const ROUTE_INK: Record<Route, LCH> = {
  core: [0.45, 0.22, 300], hardware: [0.5, 0.18, 45], software: [0.47, 0.14, 160],
  claude: [0.5, 0.21, 27], config: [0.44, 0.17, 268], automation: [0.47, 0.11, 200],
};
const ROUTE_IDX: Record<string, number> = { core: 0, hardware: 1, software: 2, claude: 3, config: 4, automation: 5 };
const CADENCE: Record<string, number> = { active: 2, periodic: 5, dormant: 8, none: 8 };
const BASE_I: Record<string, number> = { active: 0.6, periodic: 0.5, dormant: 0.34, none: 0.34 };
const OFFLINE_RGB: RGB = [0.45, 0.45, 0.5];
const ALT_GLOW: RGB[] = [oklchToRgb([0.72, 0.2, 345]), oklchToRgb([0.72, 0.19, 300]), oklchToRgb([0.8, 0.16, 55]), oklchToRgb([0.82, 0.12, 195])];
const ALT_INK: RGB[] = [oklchToRgb([0.5, 0.22, 345]), oklchToRgb([0.48, 0.22, 300]), oklchToRgb([0.55, 0.18, 45]), oklchToRgb([0.5, 0.11, 200])];

const TO_CHART_MS = 1900;
const TO_OCEAN_MS = 1500;

type Pt = { x: number; y: number };
interface Bubble { x: number; y: number; r: number; vy: number; ph: number; born: number }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const seg = (u: number, a: number, b: number) => clamp((u - a) / (b - a));

function resample(pts: Pt[], n: number): Pt[] {
  const L: number[] = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = L[L.length - 1] || 1;
  const out: Pt[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const d = (k / (n - 1)) * total;
    while (j < L.length - 2 && L[j + 1] < d) j++;
    const f = (d - L[j]) / Math.max(1e-6, L[j + 1] - L[j]);
    out.push({ x: pts[j].x + (pts[j + 1].x - pts[j].x) * f, y: pts[j].y + (pts[j + 1].y - pts[j].y) * f });
  }
  return out;
}

/* ───────────── the engine ───────────── */

export class World {
  readonly motion: boolean;
  private surface: Surface;
  private water: Water | null;
  private fx: CanvasRenderingContext2D;
  private cv: { surface: HTMLCanvasElement; water: HTMLCanvasElement; fx: HTMLCanvasElement };
  private raf = 0;
  private running = false;
  private W = 0;
  private H = 0;
  private dpr: number;
  col: Column;
  private lastSy = -1;
  private speed = 0;
  private lastT = 0;
  private sky: Sky;
  private skyAt = 0;
  private palKey = '';
  private palette: Palette | null = null;
  private lutKey = '';
  private wasUnder = false;
  private bubbles: Bubble[] = [];
  private lastP = 0;
  private styleEl: HTMLStyleElement;
  private chartPing = 0;
  private frameN = 0;
  private trails: Record<string, Pt[]> = {};
  private drops: Array<{ x: number; y: number; r: number; v: number; born: number }> = [];

  // state from React
  readings: Readings = { pushes: [], tide: null, pulse: {}, statusOf: (p) => p.status };
  hovered: string | null = null;
  selected: string | null = null;
  routeFocus: Route | null = null;
  phase: Phase = 'ocean';
  private tr: { kind: 'toChart' | 'toOcean'; t0: number; targets: Targets; from: Record<string, Pt> } | null = null;
  targets: Targets | null = null;
  labels: Record<string, HTMLElement> = {};
  detail: HTMLElement | null = null;
  chartEl: HTMLElement | null = null;
  gauge: { marker?: HTMLElement | null; track?: HTMLElement | null; ticks?: HTMLElement[] } = {};
  hooks: Hooks = {};
  /** sections in the page */
  private els: { surface: HTMLElement; deep: HTMLElement };
  /** per-project derived readings */
  private derived: Record<string, { I: number; period: number; reach: number; fresh: boolean; seed: number; pushes: number }> = {};

  constructor(canvases: { surface: HTMLCanvasElement; water: HTMLCanvasElement; fx: HTMLCanvasElement }, els: { surface: HTMLElement; deep: HTMLElement }, styleEl: HTMLStyleElement) {
    this.motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cv = canvases;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.surface = new Surface(canvases.surface, this.dpr);
    this.water = Water.create(canvases.water, window.innerWidth < 700 ? 0.42 : 0.55);
    if (!this.water) canvases.water.style.display = 'none';
    this.fx = canvases.fx.getContext('2d')!;
    this.els = els;
    this.styleEl = styleEl;
    this.sky = skyAt(skyNow());
    this.col = layoutColumn(window.innerWidth, window.innerHeight);
    this.derive();
    this.resize();
  }

  get hasWater() {
    return !!this.water;
  }

  /* ── sizing & geometry ── */

  resize() {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.col = layoutColumn(this.W, this.H);
    this.els.deep.style.height = `${Math.round(this.col.height)}px`;
    this.els.surface.style.height = `${Math.round(this.H * 1.45)}px`;
    this.surface.resize(this.W, this.H);
    this.water?.resize(this.W, this.H);
    const fx = this.fx.canvas;
    const d = Math.min(this.dpr, 1.5);
    fx.width = Math.round(this.W * d);
    fx.height = Math.round(this.H * d);
    this.fx.setTransform(d, 0, 0, d, 0, 0);
    this.lutKey = '';
    this.kick();
  }

  geom() {
    const surfaceTop = this.els.surface.offsetTop;
    const deepTop = this.els.deep.offsetTop;
    return { surfaceTop, surfaceH: this.els.surface.offsetHeight, deepTop };
  }

  /** document y to scroll to so a slot sits at `at` of the viewport */
  scrollFor(id: string, at = 0.45) {
    const s = this.col.slots.find((x) => x.id === id);
    if (!s) return null;
    return this.geom().deepTop + s.y - this.H * at;
  }

  zoneScroll(i: number) {
    return this.geom().deepTop + this.col.zoneTops[ZONES[i].id] - this.H * 0.12;
  }

  /* ── readings → how each form lives ── */

  setReadings(r: Readings) {
    this.readings = r;
    this.derive();
    this.kick();
  }

  private derive() {
    const per: Record<string, { n: number; last: number }> = {};
    for (const p of this.readings.pushes) {
      const e = (per[p.repo] ??= { n: 0, last: 0 });
      e.n++;
      e.last = Math.max(e.last, Date.parse(p.at));
    }
    PROJECTS.forEach((p, i) => {
      const pr = p.repo ? per[p.repo] : undefined;
      const n = pr?.n ?? 0;
      const pushF = Math.min(1, Math.log2(1 + n) / Math.log2(1 + 14));
      const weeks = p.repo ? this.readings.pulse[p.repo] : undefined;
      const reach = weeks ? weeks.filter((w) => w > 0).length / 52 : 0.25;
      this.derived[p.id] = {
        I: BASE_I[p.activity] + 0.4 * pushF,
        period: CADENCE[p.activity],
        reach: Math.min(1, 0.15 + reach * 1.6),
        fresh: !!pr && Date.now() - pr.last < 86_400_000,
        seed: i * 1.618 + 0.7,
        pushes: n,
      };
    });
  }

  /* ── loop ── */

  private offClock: (() => void) | null = null;
  start() {
    this.running = true;
    this.offClock ??= onClock(() => {
      this.skyAt = 0;
      this.kick();
    });
    this.kick();
  }
  stop() {
    this.running = false;
    this.offClock?.();
    this.offClock = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  kick() {
    if (!this.running || this.raf) return;
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }
  pointer(x: number, y: number) {
    this.surface.pointer(x, y, performance.now());
  }

  setTargets(t: Targets) {
    this.targets = t;
  }

  /** desktop chart geometry, straight from the network's own layout */
  static chartTargets(w: number, h: number): Targets {
    const size = { w, h };
    const cw = cardWidth(w);
    const nodes: Targets['nodes'] = {};
    for (const p of PROJECTS) {
      const c = place(p, size);
      nodes[p.id] = p.kind === 'satellite' ? { x: c.x, y: c.y, w: 18, h: 18, diamond: true } : { x: c.x, y: c.y, w: cw, h: CARD_H, diamond: false };
    }
    const routed = routeEdges(PROJECTS, EDGES, size);
    return { nodes, edges: routed.map((r) => (r ? r.pts : null)) };
  }

  toChart(targets: Targets) {
    if (this.phase !== 'ocean') return;
    this.targets = targets;
    this.tr = { kind: 'toChart', t0: performance.now(), targets, from: this.oceanPositions(performance.now() / 1000) };
    this.phase = this.motion ? 'toChart' : 'chart';
    if (!this.motion) {
      this.tr = null;
      this.hooks.onPhaseDone?.('chart');
    }
    this.kick();
  }

  toOcean() {
    if (this.phase !== 'chart' || !this.targets) return;
    this.tr = { kind: 'toOcean', t0: performance.now(), targets: this.targets, from: {} };
    this.phase = this.motion ? 'toOcean' : 'ocean';
    if (!this.motion) {
      this.tr = null;
      this.hooks.onPhaseDone?.('ocean');
    }
    this.kick();
  }

  /** where each creature floats right now, in screen px */
  oceanPositions(t: number): Record<string, Pt> {
    const { deepTop } = this.geom();
    const sy = window.scrollY;
    const out: Record<string, Pt> = {};
    const mobile = this.W < 700;
    const L = mobile ? 18 : 40;
    const R = this.W - (mobile ? 70 : 128);
    for (const s of this.col.slots) {
      const d = this.derived[s.id];
      const bob = this.motion && this.phase === 'ocean' ? 1 : 0;
      out[s.id] = {
        x: L + s.x * (R - L) + Math.sin(t * 0.21 + d.seed) * 9 * bob,
        y: deepTop + s.y - sy + Math.sin(t * 0.29 + d.seed * 2) * 7 * bob,
      };
    }
    return out;
  }

  private frame(now: number) {
    this.raf = 0;
    const t = now / 1000;
    const dt = this.lastT ? Math.min(0.1, t - this.lastT) : 0.016;
    this.lastT = t;
    const W = this.W, H = this.H;
    const sy = window.scrollY;
    if (this.lastSy < 0) this.lastSy = sy;
    const v = (sy - this.lastSy) / Math.max(dt, 0.001);
    this.speed += (v - this.speed) * 0.2;
    const scrolled = sy !== this.lastSy;
    this.lastSy = sy;

    // sky: every second, or immediately when a visitor scrubs the hour
    const wall = skyNow();
    if (Math.abs(wall - this.skyAt) > 1000) {
      this.sky = skyAt(wall);
      this.skyAt = wall;
    }
    const sky = this.sky;

    // the dive
    const g = this.geom();
    const P = (sy - (g.surfaceTop - H)) / g.surfaceH;
    const lower = smooth(0, 0.5, P);
    const men = 1 - smooth(0.42, 0.76, P);
    const under = men < 1;
    const deepPx = sy + H * 0.5 - g.deepTop;
    const depth = under ? Math.max(smooth(0.5, 1, P) * 4, this.col.metresAt(deepPx)) : 0;
    // the sonar chart is a dark instrument whatever the hour: its ink is always light
    const uiDepth = this.phase !== 'ocean' ? Math.max(depth, 900) : men < 0.5 ? depth : 0;
    const pitch = smooth(0.72, 0.88, P) * 0.44 * (1 - smooth(0.95, 1.35, P)) + 0.05 * smooth(0.9, 1.3, P);

    // bubbles: a burst when you break the surface, then a trail while you descend
    if (this.motion) {
      if ((this.lastP < 0.55 && P >= 0.55) || (this.lastP > 0.55 && P <= 0.55)) this.burst(sy, 110);
      // coming up, the lens is wet: droplets bead and run on it
      if (this.lastP > 0.5 && P <= 0.5 && this.drops.length < 40)
        for (let i = 0; i < 34; i++) this.drops.push({ x: Math.random() * W, y: Math.random() * H * 0.7, r: 2 + Math.random() * 7, v: 4 + Math.random() * 30, born: performance.now() + Math.random() * 300 });
      if (under && this.speed > 120 && depth < 600) {
        const n = Math.min(2, this.speed / 1200);
        for (let i = 0; i < 2; i++) if (Math.random() < n / 4) this.spawn(sy, W * (0.35 + Math.random() * 0.3), H * (0.85 + Math.random() * 0.2), 0.6);
      }
    }
    this.lastP = P;

    if (import.meta.env.DEV) (window as unknown as { __abyss: unknown }).__abyss = { P, men, pitch, depth, lower };
    if (under !== this.wasUnder) {
      this.wasUnder = under;
      this.hooks.onUnder?.(under);
    }

    // palette: the hour's light at your depth
    const pal = paletteAt(sky, uiDepth);
    const key = `${pal.vars['--background']}|${pal.vars['--primary']}`;
    if (key !== this.palKey) {
      this.palKey = key;
      this.palette = pal;
      this.styleEl.textContent = paletteCss(pal).replace(':root', 'html:root');
      if (pal.darkInk) document.documentElement.dataset.theme = 'warm';
      else delete document.documentElement.dataset.theme;
      document.documentElement.dataset.ink = pal.darkInk ? 'dark' : 'light';
      this.hooks.onPalette?.(pal, sky);
    }
    const sc = skyColors(sky);
    const lutKey = `${sky.light.toFixed(3)}|${sky.sun.alt.toFixed(1)}`;
    if (this.water && lutKey !== this.lutKey) {
      this.lutKey = lutKey;
      this.water.setLut((d) => oklchToRgb(waterColor(sky, d)));
    }

    // gauge
    const tideNow = this.readings.tide ? tideAt(this.readings.tide, Date.now()) : null;
    const zone = under ? ZONES.find((z) => depth >= z.from && depth < z.to)?.name ?? 'Abyssal plain' : null;
    this.hooks.onDepth?.({
      metres: depth,
      zone,
      under,
      tide: tideNow ? `${tideNow.ft.toFixed(1)} ft, ${tideNow.rising ? 'rising' : 'falling'}` : null,
    });
    if (this.gauge.marker) {
      const a = g.surfaceTop - H * 0.4;
      const b = g.deepTop + this.col.floorY - H * 0.5;
      const f = clamp((sy - a) / (b - a));
      for (const el of this.gauge.ticks ?? []) {
        const m = Number(el.dataset.m);
        el.style.top = `${(clamp((g.deepTop + this.col.pxAt(Math.max(m, 14)) - H * 0.5 - a) / (b - a)) * 100).toFixed(2)}%`;
      }
      this.gauge.marker.style.transform = `translateY(${(f * (this.gauge.track?.offsetHeight ?? 0)).toFixed(1)}px)`;
    }

    // ── draw ──
    const motionT = this.motion ? t : 0;
    const showSurface = men > 0.002 && this.phase === 'ocean';
    this.vis(this.cv.surface, showSurface);
    if (showSurface) {
      const fg = pal.rgb.fg;
      this.surface.draw(now, sky, {
        fg: uiDepth > 0 ? oklchToRgb(paletteAt(sky, 0).bg[0] > 0.5 ? [0.24, 0.02, 50] : [0.95, 0.012, 75]) : fg,
        zenith: sc.zenith, horizon: sc.horizon, sun: sc.sun,
        ember: pal.rgb.ember, pink: pal.rgb.pink, primary: pal.rgb.primary,
        sea: oklchToRgb(waterColor(sky, 0)),
        routes: pal.rgb.routes,
        dark: paletteAt(sky, 0).bg[0] < 0.5,
      }, { lower, pushes: this.readings.pushes, tide: this.readings.tide, motion: this.motion, fade: 1 });
    }

    // chart amount (darkened water, rings)
    let chart = this.phase === 'chart' ? 1 : 0;
    let pingR = 0, pingA = 0;
    const tr = this.tr;
    const u = tr ? now - tr.t0 : 0;
    const maxR = Math.hypot(W, H) * 0.55;
    if (tr?.kind === 'toChart') {
      chart = smooth(0, 700, u);
      pingR = maxR * seg(u, 0, 900) ** 0.8;
      pingA = 0.9 * (1 - seg(u, 650, 1000));
    } else if (tr?.kind === 'toOcean') {
      chart = 1 - smooth(150, 1000, u);
    }


    const waterVisible = under && !!this.water;
    this.frameN = (this.frameN + 1) % 1000;
    const skipWater = this.phase === 'chart' && this.frameN % 2 === 1;
    this.vis(this.cv.water, waterVisible);
    if (waterVisible && !skipWater) {
      const az = (sky.sun.az - 270) * (Math.PI / 180);
      const alt = sky.sun.alt * (Math.PI / 180);
      const maz = (sky.moon.az - 270) * (Math.PI / 180);
      const malt = sky.moon.alt * (Math.PI / 180);
      const thA = Math.PI / 2 - Math.max(alt, 0.05);
      const thW = Math.asin(Math.sin(thA) / 1.333);
      const slant = clamp(Math.sin(az) * Math.tan(thW) * (Math.cos(az) < 0 ? -1 : 1), -0.9, 0.9);
      const swells: Array<[number, number, number]> = [];
      const TRAVEL = 7 * 86_400_000;
      for (const p of this.readings.pushes) {
        const age = Date.now() - Date.parse(p.at);
        if (age < 0 || age > TRAVEL) continue;
        const prog = age / TRAVEL;
        const w = p.commits == null ? 0 : (Math.min(p.commits, 10) - 1) / 9;
        const route = PROJECTS.find((x) => x.repo === p.repo)?.route;
        swells.push([Math.max(depth, 1.5) * (1.2 + 9 * (1 - prog)), w, p.private || !route ? 6 : ROUTE_IDX[route]]);
        if (swells.length >= 32) break;
      }
      const routeCols = (['core', 'hardware', 'software', 'claude', 'config', 'automation'] as Route[]).map((r) => oklchToRgb(ROUTE_LIGHT[r]));
      this.water!.draw({
        time: motionT,
        depth,
        pitch,
        meniscus: men,
        light: sky.light,
        chart,
        snow: this.motion ? sy / H : 0,
        speed: this.motion ? this.speed : 0,
        glow: sc.glow,
        moonFrac: sky.moon.alt > 0 ? sky.moon.fraction : 0,
        floor: (g.deepTop + this.col.floorY - sy) / H,
        motion: this.motion ? 1 : 0,
        ink: pal.darkInk ? 1 : 0,
        zenith: sc.zenith,
        horizon: sc.horizon,
        sun: sc.sun,
        sunDir: [Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)],
        moonDir: [Math.sin(maz) * Math.cos(malt), Math.sin(malt), Math.cos(maz) * Math.cos(malt)],
        shaft: [slant, sky.sun.alt > 0 ? 0.9 : 0.75, sky.sun.alt > 0 ? 0.85 : 0.95],
        swells,
        swellColours: [...routeCols, pal.rgb.fg],
        ping: [W / 2, H / 2, pingR, pingA],
      });
    }

    this.drawFx(t, motionT, dt, sy, under, men, depth, chart, pal, u);

    const animating = this.motion || this.tr !== null;
    if (animating || scrolled) this.kick();
  }

  private inkCache = new Map<number, boolean>();
  private inkSky = 0;
  /** bioluminescence can't be seen in bright water: draw as ink where the water is light */
  private localInk(depth: number) {
    if (this.inkSky !== this.skyAt) {
      this.inkSky = this.skyAt;
      this.inkCache.clear();
    }
    const k = Math.round(depth / 4);
    let v = this.inkCache.get(k);
    if (v === undefined) {
      v = waterColor(this.sky, k * 4)[0] > 0.46;
      this.inkCache.set(k, v);
    }
    return v;
  }

  private vis(el: HTMLElement, on: boolean) {
    const v = on ? 'visible' : 'hidden';
    if (el.style.visibility !== v) el.style.visibility = v;
  }

  /* ── bubbles ── */

  private spawn(sy: number, x: number, y: number, size = 1) {
    this.bubbles.push({ x, y: sy + y, r: (1 + Math.random() * 4.5) * size, vy: 60 + Math.random() * 140, ph: Math.random() * 6.28, born: performance.now() });
    if (this.bubbles.length > 260) this.bubbles.shift();
  }
  private burst(sy: number, n: number) {
    for (let i = 0; i < n; i++) this.spawn(sy, this.W * (0.15 + Math.random() * 0.7), this.H * (0.6 + Math.random() * 0.5), 1.2);
  }

  /* ── the light layer ── */

  private drawFx(t: number, mt: number, dt: number, sy: number, under: boolean, men: number, depth: number, chart: number, pal: Palette, u: number) {
    const c = this.fx;
    const W = this.W, H = this.H;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    const inkWorld = pal.darkInk;

    // bubbles (world space: they rise past you as you sink)
    if (this.bubbles.length) {
      const nowMs = performance.now();
      c.lineWidth = 1;
      const bc = inkWorld ? pal.rgb.fg : ([1, 1, 1] as RGB);
      const night = this.sky.light < 0.32 && !inkWorld;
      const spark: RGB = [0.35, 0.75, 1];
      this.bubbles = this.bubbles.filter((b) => {
        b.y -= b.vy * dt;
        b.vy = Math.min(260, b.vy + 40 * dt);
        const age = (nowMs - b.born) / 1000;
        const x = b.x + Math.sin(age * 3 + b.ph) * 4;
        const y = b.y - sy;
        if (age > 7 || y < men * H - 4) return false;
        if (y > H + 20) return true;
        const a = Math.min(1, age * 4) * (1 - age / 7);
        c.strokeStyle = rgba(bc, (inkWorld ? 0.35 : 0.55) * a);
        c.beginPath();
        c.ellipse(x, y, b.r, b.r * (0.92 + 0.08 * Math.sin(age * 9 + b.ph)), 0, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = rgba(bc, 0.7 * a);
        c.fillRect(x - b.r * 0.35, y - b.r * 0.45, Math.max(1, b.r * 0.3), Math.max(1, b.r * 0.3));
        // at night the churned water lights up: dinoflagellates flash where you broke through
        if (night && age < 2.2 && b.ph > 3.5) {
          c.globalCompositeOperation = 'lighter';
          glow(c, x, y, 5 + b.r * 2, spark, 0.9 * (1 - age / 2.2));
          c.globalCompositeOperation = 'source-over';
        }
        return true;
      });
    }

    // droplets on the lens, refracting the sky behind them
    if (this.drops.length) {
      const nowMs = performance.now();
      this.drops = this.drops.filter((d) => {
        const age = (nowMs - d.born) / 1000;
        if (age < 0) return true;
        if (age > 4.5) return false;
        d.y += d.v * dt * (1 + age);
        const a = Math.min(1, age * 5) * (1 - age / 4.5);
        const g = c.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.4, 0, d.x, d.y, d.r);
        g.addColorStop(0, rgba([1, 1, 1], 0.5 * a));
        g.addColorStop(0.5, rgba(pal.rgb.bg, 0.12 * a));
        g.addColorStop(1, rgba(pal.rgb.fg, 0.25 * a));
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(d.x, d.y, d.r * 0.9, d.r, 0, 0, Math.PI * 2);
        c.fill();
        return true;
      });
    }

    const showLife = (under && men < 0.6) || this.phase !== 'ocean';
    if (!showLife) {
      this.placeLabels(this.phase === 'ocean' ? this.oceanPositions(t) : null, sy);
      return;
    }

    // the sonar instrument: range rings, bearings, a sweep, and returns that linger
    if (chart > 0.01) this.drawSonar(c, chart, pal);

    if (this.phase === 'chart') {
      this.placeLabels(null, sy);
      return;
    }

    // per-creature state: where it is, how much of a creature it still is (m), how much of a
    // chart glyph it has become (gl), and the return flash (fl)
    const ocean = this.oceanPositions(t);
    const tr = this.tr;
    const st: Record<string, { x: number; y: number; m: number; gl: number; fl: number }> = {};
    const cx = W / 2, cy = H / 2;
    const maxR = Math.hypot(W, H) * 0.55;
    let done = true;
    for (const s of this.col.slots) {
      const o = ocean[s.id];
      if (!tr) {
        st[s.id] = { x: o.x, y: o.y, m: 0, gl: 0, fl: 0 };
        continue;
      }
      const tg = tr.targets.nodes[s.id];
      if (tr.kind === 'toChart') {
        const from = tr.from[s.id];
        const dist = Math.min(maxR, Math.hypot(from.x - cx, from.y - cy));
        const hit = 900 * (dist / maxR) ** (1 / 0.8);
        const m = ease(seg(u, hit, hit + 260));
        const mv = ease(seg(u, hit + 120, hit + 720));
        const gl = ease(seg(u, hit + 680, hit + 920));
        const fl = Math.exp(-(((u - hit) / 140) ** 2));
        // a slight arc, so returns sweep in rather than slide
        const mx = (from.x + tg.x) / 2 + (from.y - tg.y) * 0.12;
        const my = (from.y + tg.y) / 2 - (from.x - tg.x) * 0.12;
        const x = (1 - mv) ** 2 * from.x + 2 * (1 - mv) * mv * mx + mv * mv * tg.x;
        const y = (1 - mv) ** 2 * from.y + 2 * (1 - mv) * mv * my + mv * mv * tg.y;
        st[s.id] = { x, y, m, gl, fl };
        if (u < hit + 920) done = false;
      } else {
        const dist = Math.hypot(tg.x - cx, tg.y - cy);
        const start = 140 + 380 * (dist / maxR);
        const gl = 1 - ease(seg(u, start, start + 200));
        const mv = ease(seg(u, start + 150, start + 700));
        const m = 1 - ease(seg(u, start + 650, start + 950));
        const fl = Math.exp(-(((u - start - 80) / 120) ** 2));
        const mx = (o.x + tg.x) / 2 - (o.y - tg.y) * 0.1;
        const my = (o.y + tg.y) / 2 + (o.x - tg.x) * 0.1;
        const x = (1 - mv) ** 2 * tg.x + 2 * (1 - mv) * mv * mx + mv * mv * o.x;
        const y = (1 - mv) ** 2 * tg.y + 2 * (1 - mv) * mv * my + mv * mv * o.y;
        st[s.id] = { x, y, m, gl, fl };
        if (u < start + 950) done = false;
      }
    }

    // DOM chart reveal / hide, in step with the glyphs
    if (this.chartEl) {
      if (tr?.kind === 'toChart' && W < 1024) {
        // phones: a side-scan line runs down the screen and the line view resolves behind it
        const f = ease(seg(u, TO_CHART_MS - 900, TO_CHART_MS));
        this.chartEl.style.clipPath = `inset(0 0 ${((1 - f) * 100).toFixed(1)}% 0)`;
        this.chartEl.style.opacity = '1';
        if (f > 0 && f < 1) {
          const phos = oklchToRgb([0.82, 0.11, 190]);
          c.globalCompositeOperation = 'lighter';
          const g = c.createLinearGradient(0, f * H - 60, 0, f * H);
          g.addColorStop(0, rgba(phos, 0));
          g.addColorStop(1, rgba(phos, 0.22));
          c.fillStyle = g;
          c.fillRect(0, f * H - 60, W, 60);
          c.fillStyle = rgba(phos, 0.8);
          c.fillRect(0, f * H - 1, W, 2);
          c.globalCompositeOperation = 'source-over';
        }
      } else if (tr?.kind === 'toChart') {
        const r = maxR * 1.3 * ease(seg(u, TO_CHART_MS - 520, TO_CHART_MS));
        this.chartEl.style.clipPath = `circle(${r.toFixed(0)}px at 50% 50%)`;
        this.chartEl.style.opacity = '1';
      } else if (tr?.kind === 'toOcean') {
        this.chartEl.style.opacity = String(1 - seg(u, 0, 160));
      }
    }

    if (!tr && this.phase === 'ocean') this.drawAmbience(c, ocean, sy, depth, pal, mt);

    const glowing = (id: string) => {
      if (this.hovered) return id === this.hovered || isNeighbour(this.hovered, id);
      if (this.selected) return id === this.selected || isNeighbour(this.selected, id);
      if (this.routeFocus) return PROJECT_BY_ID[id].route === this.routeFocus;
      return null;
    };

    // filaments
    const linkT = tr ? 1 : 0;
    EDGES.forEach((e, i) => {
      const a = st[e.from], b = st[e.to];
      if (!a || !b) return;
      if (Math.max(a.y, b.y) < -80 || Math.min(a.y, b.y) > H + 80) return;
      const lit = this.hovered || this.selected ? (e.from === (this.hovered ?? this.selected) || e.to === (this.hovered ?? this.selected)) : this.routeFocus ? PROJECT_BY_ID[e.from].route === this.routeFocus || PROJECT_BY_ID[e.to].route === this.routeFocus : null;
      const straight = Math.min(a.gl, b.gl);
      const routed = tr?.targets.edges[i];
      const sway = Math.sin(mt * 0.4 + i * 1.3) * 18;
      const dx = b.x - a.x, dy = b.y - a.y;
      const curve: Pt[] = [];
      for (let k = 0; k <= 23; k++) {
        const q = k / 23;
        const c1 = { x: a.x + dx * 0.15 + sway, y: a.y + dy * 0.45 + 40 };
        const c2 = { x: b.x - dx * 0.15 - sway, y: b.y - dy * 0.45 + 40 };
        const iq = 1 - q;
        curve.push({
          x: iq ** 3 * a.x + 3 * iq * iq * q * c1.x + 3 * iq * q * q * c2.x + q ** 3 * b.x,
          y: iq ** 3 * a.y + 3 * iq * iq * q * c1.y + 3 * iq * q * q * c2.y + q ** 3 * b.y,
        });
      }
      let pts = curve;
      if (routed && straight > 0) {
        const rp = resample(routed, 24);
        pts = curve.map((p, k) => ({ x: p.x + (rp[k].x - p.x) * straight, y: p.y + (rp[k].y - p.y) * straight }));
      }
      const da = this.derived[e.from], db = this.derived[e.to];
      const ra = PROJECT_BY_ID[e.from].route, rb = PROJECT_BY_ID[e.to].route;
      const ink = this.localInk(depth);
      const ca = oklchToRgb((ink ? ROUTE_INK : ROUTE_LIGHT)[ra]);
      const cb = oklchToRgb((ink ? ROUTE_INK : ROUTE_LIGHT)[rb]);
      const base = (ink ? 0.32 : 0.2) * Math.min(da.I, db.I) * (1 - 0.5 * Math.max(a.m, b.m) * (1 - straight));
      // mid-flight the threads let go, and take hold again as straight routes on the chart
      const held = (tr ? Math.max(straight, 1 - Math.max(a.m, b.m)) : 1) * (tr ? 1 : 1 / (1 + Math.max(0, Math.abs(dy) - H * 0.7) / (H * 0.8)));
      if (held < 0.02) return;
      const alpha = (lit === true ? 0.75 : lit === false ? 0.05 : base + straight * 0.3) * held;
      c.globalCompositeOperation = ink ? 'source-over' : 'lighter';
      const gr = c.createLinearGradient(a.x, a.y, b.x, b.y);
      gr.addColorStop(0.15, rgba(ca, alpha));
      gr.addColorStop(0.85, rgba(cb, alpha));
      c.strokeStyle = gr;
      c.lineWidth = lit ? 1.4 : 1;
      if (straight > 0.5) c.setLineDash([6, 4]);
      c.beginPath();
      pts.forEach((p, k) => (k ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.stroke();
      c.setLineDash([]);
      // a packet of light running from dependency to dependent
      if (!ink && this.motion && lit !== false) {
        const f = (mt * 0.12 + i * 0.37) % 1;
        const k = f * 23;
        const p0 = pts[Math.floor(k)], p1 = pts[Math.min(23, Math.floor(k) + 1)];
        const px = p0.x + (p1.x - p0.x) * (k % 1), py = p0.y + (p1.y - p0.y) * (k % 1);
        glow(c, px, py, lit ? 9 : 6, ca, lit ? 0.9 : 0.45);
      }
      void linkT;
    });

    // creatures
    for (const s of this.col.slots) {
      const p = PROJECT_BY_ID[s.id];
      const d = this.derived[s.id];
      const S = st[s.id];
      const scale = (p.kind === 'project' ? 1 : 0.62) * (this.W < 700 ? 0.85 : this.W >= 1280 ? 1.22 : 1.08);
      const ex = extent(p.route, scale, d.reach);
      if (S.y + ex.down < -40 || S.y - ex.up - 40 > H) continue;
      const status = this.readings.statusOf(p);
      const lit = glowing(s.id);
      const ink = this.localInk(s.depth);
      const mode: Mode = ink ? 'ink' : 'glow';
      let I = d.I;
      let rgb = oklchToRgb((ink ? ROUTE_INK : ROUTE_LIGHT)[p.route]);
      const beat = this.motion ? heartbeat(mt, d.period, d.seed) : 0.4;
      if (status === 'standby') I *= 0.42;
      if (status === 'deploying') I *= 0.6 + 0.4 * Math.abs(Math.sin(mt * 7 + d.seed) * Math.sin(mt * 2.3));
      if (status === 'offline') {
        I = 0.16;
        rgb = OFFLINE_RGB;
      }
      if (status === 'advisory') rgb = oklchToRgb(ink ? [0.53, 0.19, 35] : [0.72, 0.19, 38]);
      if (lit === false) I *= 0.22;
      if (lit === true) I = Math.min(1.15, I * 1.25);
      I *= 1 - 0.0 * S.m;
      // in mid-tone water (golden hour, the edge of the light) additive light washes out:
      // the form carries a pool of darker water with it, and burns a little brighter
      if (!ink && S.m < 0.999) {
        const local = waterColor(this.sky, s.depth)[0];
        if (local > 0.24) {
          const k = smooth(0.24, 0.46, local);
          c.globalCompositeOperation = 'source-over';
          glow(c, S.x, S.y + ex.down * 0.25, ex.r * 2.4, oklchToRgb([local * 0.45, 0.04, 285]), 0.55 * k * (1 - S.m));
          I *= 1 + 0.45 * k;
        }
      }
      c.globalCompositeOperation = ink ? 'source-over' : 'lighter';

      if (S.m < 0.999) {
        const look: Look = { route: p.route, rgb, I: I * (1 - S.m), beat, t: mt, scale: scale * (1 - 0.85 * S.m), reach: d.reach, seed: d.seed, hollow: status === 'standby' || status === 'offline', alt: ink ? ALT_INK : ALT_GLOW };
        c.save();
        FORM_DRAW[p.route](c, S.x, S.y, look, mode);
        c.restore();
        // pushed in the last day: a ring goes out with each heartbeat
        if (d.fresh && S.m < 0.1 && this.motion && status !== 'offline') {
          const ph = ((mt + d.seed) / d.period) % 1;
          c.strokeStyle = rgba(rgb, 0.4 * (1 - ph) * I);
          c.lineWidth = 1;
          c.beginPath();
          c.arc(S.x, S.y, ex.r * (0.9 + 1.6 * ph), 0, Math.PI * 2);
          c.stroke();
        }
      }
      // the return's wake while it travels
      if (tr) {
        const tl = (this.trails[s.id] ??= []);
        tl.push({ x: S.x, y: S.y });
        if (tl.length > 14) tl.shift();
        if (tl.length > 2 && S.m > 0.3 && S.gl < 0.9) {
          const tc = oklchToRgb(ROUTE_LIGHT[p.route]);
          c.globalCompositeOperation = inkWorld ? 'source-over' : 'lighter';
          for (let k = 1; k < tl.length; k++) {
            c.strokeStyle = rgba(inkWorld ? rgb : tc, (k / tl.length) * 0.7 * (1 - S.gl));
            c.lineWidth = 1 + 2.5 * (k / tl.length);
            c.beginPath();
            c.moveTo(tl[k - 1].x, tl[k - 1].y);
            c.lineTo(tl[k].x, tl[k].y);
            c.stroke();
          }
        }
      } else if (this.trails[s.id]) delete this.trails[s.id];
      // the sonar return: a point of light
      if (S.m > 0.001 || S.fl > 0.01) {
        const pr = 3 + 4 * S.m + 10 * S.fl;
        glow(c, S.x, S.y, pr * 3.2, ink ? oklchToRgb(ROUTE_LIGHT[p.route]) : rgb, (0.75 * S.m + S.fl) * (1 - S.gl * 0.5));
        if (S.fl > 0.05) {
          c.strokeStyle = rgba(rgb, 0.6 * S.fl);
          c.beginPath();
          c.arc(S.x, S.y, 14 + 26 * (1 - S.fl), 0, Math.PI * 2);
          c.stroke();
        }
      }
      // the chart glyph, opening from the point
      if (S.gl > 0.001 && tr) {
        const tg = tr.targets.nodes[s.id];
        c.globalCompositeOperation = 'source-over';
        const col = oklchToRgb(inkWorld ? ROUTE_INK[p.route] : ROUTE_LIGHT[p.route]);
        if (!inkWorld) {
          c.globalCompositeOperation = 'lighter';
          glow(c, S.x, S.y, (tg.diamond ? 26 : tg.w * 0.45) * S.gl, col, 0.22 * S.gl);
          c.globalCompositeOperation = 'source-over';
        }
        c.strokeStyle = rgba(col, 0.85 * S.gl);
        c.fillStyle = rgba(pal.rgb.bg, 0.55 * S.gl);
        c.lineWidth = 1.2;
        if (tg.diamond) {
          const r = 9 * S.gl + 1;
          c.beginPath();
          c.moveTo(S.x, S.y - r);
          c.lineTo(S.x + r, S.y);
          c.lineTo(S.x, S.y + r);
          c.lineTo(S.x - r, S.y);
          c.closePath();
          c.fill();
          c.stroke();
        } else {
          const w = Math.max(2, tg.w * ease(seg(S.gl, 0, 0.6)));
          const h = Math.max(1.5, tg.h * ease(seg(S.gl, 0.45, 1)));
          c.beginPath();
          c.roundRect(S.x - w / 2, S.y - h / 2, w, h, 8);
          c.fill();
          c.stroke();
        }
      }
    }
    c.globalCompositeOperation = 'source-over';

    this.placeLabels(tr ? null : st, sy);

    if (tr && done) {
      const kind = tr.kind;
      this.tr = null;
      if (kind === 'toChart') {
        this.phase = 'chart';
        this.chartPing = performance.now();
        this.sonarT0 = performance.now();
        if (this.chartEl) this.chartEl.style.clipPath = 'circle(150% at 50% 50%)';
        this.hooks.onPhaseDone?.('chart');
      } else {
        this.phase = 'ocean';
        this.hooks.onPhaseDone?.('ocean');
      }
    }
  }

  /* ── the column between the creatures: sounding line, zone layers, lights below ── */

  private drawAmbience(c: CanvasRenderingContext2D, ocean: Record<string, Pt>, sy: number, depth: number, pal: Palette, mt: number) {
    const W = this.W, H = this.H;
    const { deepTop } = this.geom();
    const ink = pal.darkInk;
    const fg = pal.rgb.fg;
    const mobile = W < 700;

    // a sounding line down the left edge: ticks every 10 m, labels every 100 (500 below
    // 1,000), spaced by the column's own scale, so you can see the metres speed up
    const x0 = mobile ? 4 : 10;
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = rgba(fg, ink ? 0.22 : 0.16);
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x0 + 0.5, 0);
    c.lineTo(x0 + 0.5, H);
    c.stroke();
    const m0 = this.col.metresAt(sy - deepTop - 40);
    const m1 = this.col.metresAt(sy - deepTop + H + 40);
    const step = m1 - m0 > 900 ? 50 : 10;
    c.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
    c.textAlign = 'left';
    for (let m = Math.ceil(m0 / step) * step; m <= m1 && m <= 4000; m += step) {
      const y = deepTop + this.col.pxAt(m) - sy;
      const major = m % (m >= 1000 ? 500 : 100) === 0;
      c.strokeStyle = rgba(fg, (ink ? 0.3 : 0.22) * (major ? 1.6 : 1));
      c.beginPath();
      c.moveTo(x0 + 0.5, Math.round(y) + 0.5);
      c.lineTo(x0 + (major ? 9 : 4), Math.round(y) + 0.5);
      c.stroke();
      if (major && !mobile && m > 0 && Math.abs(m - depth) > 6) {
        c.fillStyle = rgba(fg, ink ? 0.55 : 0.42);
        c.fillText(`${m.toLocaleString('en-US')} m`, x0 + 13, y + 3.5);
      }
    }

    // zone boundaries: a shimmering layer where the light changes (a thermocline)
    for (const z of ZONES) {
      if (z.from === 0) continue;
      const y = deepTop + this.col.pxAt(z.from) - sy;
      if (y < -40 || y > H + 40) continue;
      c.globalCompositeOperation = ink ? 'source-over' : 'lighter';
      for (let k = 0; k < 3; k++) {
        c.strokeStyle = rgba(ink ? fg : [0.55, 0.7, 1], (ink ? 0.07 : 0.06) * (1 - k * 0.25));
        c.lineWidth = 1;
        c.beginPath();
        for (let x = 0; x <= W; x += 12) {
          const yy = y + k * 7 + Math.sin(x * 0.012 + mt * (0.6 + k * 0.2) + k) * 4 + Math.sin(x * 0.031 - mt * 0.9) * 2;
          x === 0 ? c.moveTo(x, yy) : c.lineTo(x, yy);
        }
        c.stroke();
      }
      for (let i = 0; i < 26; i++) {
        const gx = ((i * 97.3 + mt * 9 * (i % 3 ? 1 : -1)) % W + W) % W;
        const gy = y + 6 + Math.sin(i * 1.7 + mt * 0.8) * 9;
        glow(c, gx, gy, 3 + (i % 4), ink ? fg : [0.6, 0.78, 1], (ink ? 0.12 : 0.16) * (0.5 + 0.5 * Math.sin(mt * 1.3 + i)));
      }
    }

    // hardware resting on the floor lights the sediment around it
    for (const s of this.col.slots) {
      if (!s.floor) continue;
      const o = ocean[s.id];
      if (o.y < -200 || o.y > H + 200) continue;
      const p = PROJECT_BY_ID[s.id];
      const d = this.derived[s.id];
      const beat = this.motion ? heartbeat(mt, d.period, d.seed) : 0.4;
      c.save();
      c.globalCompositeOperation = ink ? 'source-over' : 'lighter';
      c.translate(o.x, o.y + 44);
      c.scale(1, 0.22);
      glow(c, 0, 0, 190, oklchToRgb(ROUTE_LIGHT[p.route]), (0.16 + 0.1 * beat) * d.I);
      c.restore();
    }

    // lights below: what you are sinking toward glimmers in the dark ahead of you,
    // dimmer the farther down it lives, beating at its real cadence
    if (!ink || depth > 40) {
      c.globalCompositeOperation = ink ? 'source-over' : 'lighter';
      for (const s of this.col.slots) {
        const o = ocean[s.id];
        const dist = o.y - H;
        if (dist <= 0 || dist > H * 3.2) continue;
        const p = PROJECT_BY_ID[s.id];
        const d = this.derived[s.id];
        const status = this.readings.statusOf(p);
        if (status === 'offline') continue;
        const near = smooth(0, H * 0.6, dist);
        const far = Math.exp(-dist / (H * 1.3));
        const y = H * 0.7 + H * 0.27 * (1 - Math.exp(-dist / (H * 1.1)));
        const beat = this.motion ? heartbeat(mt, d.period, d.seed) : 0.4;
        const a = (status === 'standby' ? 0.45 : 1) * near * far ** 0.6 * (0.55 + 0.45 * beat) * Math.min(1, d.I + 0.2);
        const r = (p.kind === 'project' ? 26 : 16) * (0.45 + far);
        const col = oklchToRgb((ink ? ROUTE_INK : ROUTE_LIGHT)[p.route]);
        glow(c, o.x, y, r * 2.4, col, 0.35 * a);
        glow(c, o.x, y, r, col, a);
        glow(c, o.x, y, r * 0.25, [1, 1, 1], 0.5 * a);
      }
    }
    c.globalCompositeOperation = 'source-over';
  }

  private sonarT0 = 0;
  private chromeCache: { at: number; rects: DOMRect[] } = { at: 0, rects: [] };
  /** where the chart's own chrome sits, so the instrument's numbers stay out of its way */
  private chromeRects() {
    const now = performance.now();
    if (now - this.chromeCache.at > 1000) {
      const els = [
        ...(this.chartEl?.querySelectorAll<HTMLElement>('h1, aside, nav, .panel') ?? []),
        document.querySelector<HTMLElement>('[aria-label="How to see the projects"]')?.parentElement ?? null,
      ].filter(Boolean) as HTMLElement[];
      this.chromeCache = { at: now, rects: els.map((e) => (e.tagName === 'H1' ? (e.parentElement ?? e) : e).getBoundingClientRect()) };
    }
    return this.chromeCache.rects;
  }
  private drawSonar(c: CanvasRenderingContext2D, chart: number, pal: Palette) {
    const W = this.W, H = this.H;
    const cx = W / 2, cy = H / 2;
    const now = performance.now();
    if (!this.sonarT0) this.sonarT0 = now;
    const phos = oklchToRgb([0.82, 0.11, 190]);
    const fg = pal.rgb.fg;
    const maxR = Math.hypot(W, H) * 0.62;
    const ringGap = Math.max(110, Math.round(Math.min(W, H) / 6.5));
    const small = W < 1024;
    if (small) chart *= 0.55; // the line view sits on top: keep the instrument behind it
    c.globalCompositeOperation = 'source-over';
    c.lineWidth = 1;
    // range rings, numbered by ring
    c.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
    c.textAlign = 'left';
    let n = 0;
    for (let r = ringGap; r < maxR; r += ringGap) {
      n++;
      c.strokeStyle = rgba(phos, (n % 2 ? 0.08 : 0.13) * chart);
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.stroke();
    }
    // bearings on the frame itself, like the bezel of an instrument: a tick every 5°,
    // longer every 10°, numbered every 30° wherever no chrome sits
    const inset = 8;
    const edge = (th: number) => {
      const dx = Math.cos(th), dy = Math.sin(th);
      const tx = dx ? (dx > 0 ? W - inset - cx : inset - cx) / dx : Infinity;
      const ty = dy ? (dy > 0 ? H - inset - cy : inset - cy) / dy : Infinity;
      const t = Math.min(tx, ty);
      return { x: cx + dx * t, y: cy + dy * t, dx, dy };
    };
    const busy = this.chromeRects();
    const edgeR = Math.min(W, H) * 0.47;
    for (let deg = 0; deg < 360; deg += 5) {
      const th = ((deg - 90) * Math.PI) / 180;
      const e = edge(th);
      const len = deg % 30 === 0 ? 12 : deg % 10 === 0 ? 7 : 4;
      c.strokeStyle = rgba(phos, (deg % 30 === 0 ? 0.4 : 0.22) * chart);
      c.beginPath();
      c.moveTo(e.x, e.y);
      c.lineTo(e.x - e.dx * len, e.y - e.dy * len);
      c.stroke();
      if (deg % 30 === 0 && !small) {
        const lx = e.x - e.dx * (len + 12), ly = e.y - e.dy * (len + 12) + 3.5;
        if (!busy.some((r) => lx > r.left - 24 && lx < r.right + 24 && ly > r.top - 12 && ly < r.bottom + 12)) {
          c.fillStyle = rgba(fg, 0.45 * chart);
          c.textAlign = 'center';
          c.fillText(String(deg).padStart(3, '0'), lx, ly);
        }
      }
    }
    // cross hairs through own position
    c.strokeStyle = rgba(phos, 0.06 * chart);
    c.beginPath();
    c.moveTo(cx - edgeR, cy);
    c.lineTo(cx + edgeR, cy);
    c.moveTo(cx, cy - edgeR);
    c.lineTo(cx, cy + edgeR);
    c.stroke();

    if (!this.motion || this.phase !== 'chart') return;
    const phone = W < 1024;
    // the sweep: one turn every 7s, with a fading wake of phosphor behind it
    const PERIOD = 7000;
    const ang = (((now - this.sonarT0) % PERIOD) / PERIOD) * Math.PI * 2 - Math.PI / 2;
    c.globalCompositeOperation = 'lighter';
    const WAKE = 0.9;
    const steps = 24;
    for (let k = 0; k < steps; k++) {
      const a0 = ang - (WAKE * k) / steps;
      const a1 = ang - (WAKE * (k + 1)) / steps;
      c.fillStyle = rgba(phos, 0.05 * (1 - k / steps) ** 1.6 * chart);
      c.beginPath();
      c.moveTo(cx, cy);
      c.arc(cx, cy, maxR, a1, a0);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = rgba(phos, 0.35 * chart);
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
    c.stroke();
    // returns: each station lights where the beam last crossed it and fades over the turn
    if (this.targets && !phone) {
      for (const [id, tg] of Object.entries(this.targets.nodes)) {
        const b = Math.atan2(tg.y - cy, tg.x - cx);
        let since = (ang - b) % (Math.PI * 2);
        if (since < 0) since += Math.PI * 2;
        const age = since / (Math.PI * 2); // 0 just swept … 1 a full turn ago
        const a = Math.exp(-age * 3.2) * chart;
        if (a < 0.02) continue;
        const col = oklchToRgb(ROUTE_LIGHT[PROJECT_BY_ID[id].route]);
        if (tg.diamond) glow(c, tg.x, tg.y, 26, col, 0.55 * a);
        else {
          // a halo around the card's edge, behind it
          for (const fx of [-0.42, -0.14, 0.14, 0.42]) glow(c, tg.x + tg.w * fx, tg.y, tg.h * 0.9, col, 0.2 * a);
        }
        if (age < 0.04) glow(c, tg.x, tg.y, 40, phos, 0.35 * (1 - age / 0.04) * chart);
      }
    }
    c.globalCompositeOperation = 'source-over';
  }

  /** labels (real buttons) follow their creatures in the same frame */
  private placeLabels(st: Record<string, { x: number; y: number }> | null, _sy: number) {
    for (const s of this.col.slots) {
      const el = this.labels[s.id];
      if (!el) continue;
      if (!st || this.phase !== 'ocean') {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        continue;
      }
      // off-screen labels stay focusable (parked just outside the frame), so Tab can walk
      // the whole column; focusing one brings the camera to it
      const p = st[s.id];
      const y = Math.max(-400, Math.min(this.H + 400, p.y));
      if (el.style.visibility !== 'visible') el.style.visibility = 'visible';
      el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
    if (this.detail && this.selected && st?.[this.selected]) {
      const p = st[this.selected];
      this.detail.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    }
  }
}

function isNeighbour(a: string, b: string) {
  return EDGES.some((e) => (e.from === a && e.to === b) || (e.to === a && e.from === b));
}
