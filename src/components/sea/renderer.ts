/**
 * Draws the sea: sky, water, the week's push swells and the project swell trains, and
 * every transition between them (the flight out from the beach, the ride in to one
 * project, and the morph into the project network's metro routes).
 *
 * Plain Canvas 2D, one pass per frame, far to near so nearer crests hide farther ones.
 * React owns the state; it writes plain fields on this object and reads back the screen
 * geometry (crest polylines, label anchors) for hit-testing and the DOM overlay.
 */
import type { ActivityPush } from '@/lib/live';
import type { Palette, RGB } from '@/lib/sky';
import { moonIllumination, moonPosition, seasonMarks } from '@/lib/sky';
import { sunPosition, tideAt, tideLevel, type TideData } from '@/lib/ocean';
import { DAY, type Field, type Train } from '@/lib/swells';
import { PROJECTS } from '@/data/projects';
import type { WaterGL } from './water-gl';
import {
  cam,
  camDepth,
  clamp,
  depthAtRow,
  fieldPose,
  homePose,
  horizonY,
  layoutSlots,
  lerpPose,
  project,
  smooth,
  type Cam,
  type Slot,
} from './world';

export interface Target {
  /** one polyline per outgoing route (desktop) or the line down to the next station (phone) */
  segments: Float32Array[]; // each: x0,y0,x1,y1… in screen px, resampled on demand
  station: { x: number; y: number };
}

export interface ChartRect {
  x0: number;
  x1: number;
  base: number;
  height: number;
}

export interface TrainScreen {
  /** crest polyline, x,y pairs, N samples across u ∈ [0,1] */
  pts: Float32Array;
  base: number;
  left: { x: number; y: number };
  right: { x: number; y: number };
  alpha: number;
}

const N_DESKTOP = 168;
/** where across a swell to look for its silhouette (in crest half-widths), and its height there */
const SIL = [-0.25, 0, 0.25, 0.5, 0.75];
const SIL_SHAPE = SIL.map((q) => (1 - 2 * q * q) * Math.exp(-q * q));
const N_MOBILE = 110;
const ROUTE_OF_REPO: Record<string, string> = Object.fromEntries(PROJECTS.filter((p) => p.repo).map((p) => [p.repo!, p.route]));

interface Spray { x: number; y: number; vx: number; vy: number; life: number; max: number; col: RGB }

export class SeaRenderer {
  ctx: CanvasRenderingContext2D;
  W = 0;
  H = 0;
  dpr = 1;
  reduced = false;

  /* inputs */
  progress = 0; // 0 beach … 1 field
  graph = 0; // 0 ocean … 1 network
  routeFade = 1; // canvas routes' opacity once the morph lands (handed to the SVG)
  field: Field | null = null;
  palette: Palette;
  wall = Date.now(); // sky time (may be a preview)
  real = Date.now(); // data time
  pushes: ActivityPush[] = [];
  tide: TideData | null = null;
  /** set when React changes an input; reduced-motion mode only redraws then */
  dirty = true;
  hover: string | null = null;
  statusOf: Record<string, string> = {};
  focusRoute: string | null = null;
  selected: string | null = null;
  ride = 0; // 0 in the field … 1 ridden in to `selected`
  chart: ChartRect | null = null;
  chartHoverU: number | null = null;
  targets: Record<string, Target> | null = null;
  pointer = { x: -999, y: -999 };

  /* outputs */
  screens: Record<string, TrainScreen> = {};
  horizon = 0;

  private slots: Slot[] = [];
  private lift: Record<string, number> = {};
  private emergeSeen = 0;
  private spray: Spray[] = [];
  private stars: { x: number; y: number; r: number; a: number; s: number; p: number }[] = [];
  private pushZ: (prog: number) => number = () => 100;
  private ripples: { x: number; y: number; t0: number }[] = [];
  private lastRipple = { x: -999, y: -999 };
  private resampled = new Map<string, Float32Array>();
  private shore = 0.5;

  constructor(ctx: CanvasRenderingContext2D, palette: Palette) {
    this.ctx = ctx;
    this.palette = palette;
    this.palTarget = palette;
    this.palFrom = palette.rgb;
  }

  /* the canvas glides between palettes on the same clock as the page's CSS colours */
  private palTarget: Palette;
  private palFrom: Palette['rgb'];
  private palT0 = 0;
  private palDur = 1;
  setPalette(p: Palette) {
    queueMicrotask(() => this.syncWater());
    this.palFrom = this.palette.rgb;
    this.palDur = p.dark !== this.palTarget.dark ? 1.6 : 1;
    this.palTarget = p;
    this.palT0 = performance.now();
  }
  private stepPalette(now: number) {
    const k = this.reduced ? 1 : Math.min(1, (now - this.palT0) / (this.palDur * 1000));
    if (k >= 1) {
      this.palette = this.palTarget;
      return;
    }
    this.palette = { ...this.palTarget, rgb: mixPalette(this.palFrom, this.palTarget.rgb, k) };
  }

  private glint: RGB = [255, 160, 80];
  private cam: Cam | null = null;
  private horizonRaw = 0;
  private sunY: number | null = null;
  /** the WebGL sea; when present the overlay draws instruments only */
  water: WaterGL | null = null;
  private trainK: { amp: number; lift: number }[] = [];
  /** the sea grows as you head offshore: bigger, longer swells out in the field */
  seaAmp = 1;
  seaLen = 1;
  private lastNow = 0;
  private dt = 1 / 60;
  private measured = 22;
  /** lay the trains out again when the number with a measured history changes */
  private seasons: { t: number; name: string }[] = [];
  private seasonsFor = 0;
  setField(f: Field | null) {
    this.field = f;
    if (f && f.start !== this.seasonsFor) {
      this.seasonsFor = f.start;
      this.seasons = seasonMarks(f.start, f.end);
    }
    const m = f ? f.trains.filter((t) => t.env).length || 22 : 22;
    if (m !== this.measured && this.W) {
      this.measured = m;
      this.slots = layoutSlots(22, this.W, this.H, m);
    } else this.measured = m;
    if (f !== this.syncedField) this.syncWater();
  }

  private syncedField: Field | null = null;
  /** hand the trains (and where they sit) to the water shader */
  syncWater() {
    if (!this.water || !this.field || !this.slots.length) return;
    this.syncedField = this.field;
    this.water.setTrains(this.field, this.slots, this.field.trains.map((t) => this.palette.rgb.routes[t.project.route]));
  }

  resize(W: number, H: number, dpr: number) {
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.slots = layoutSlots(22, W, H, this.measured);
    this.syncWater();
    this.resampled.clear();
    // push swells: placed so that, from the beach, a push sits where the home page has
    // always drawn it (horizon to shore over seven days), then fixed in the world
    const home = cam(homePose(W, H), W, H);
    const hy = horizonY(home);
    const shoreY = H * 0.94;
    const table: number[] = [];
    for (let i = 0; i <= 64; i++) {
      const prog = i / 64;
      table.push(depthAtRow(home, Math.min(shoreY, hy + 2 + (shoreY - hy - 2) * prog ** 1.6)));
    }
    this.pushZ = (prog) => {
      const f = clamp(prog, 0, 1) * 64;
      const i = Math.min(63, Math.floor(f));
      return table[i] + (table[i + 1] - table[i]) * (f - i);
    };
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.stars = Array.from({ length: Math.round((W * H * 0.66) / 5200) }, () => {
      const y = rnd();
      return { x: rnd(), y, r: rnd() < 0.08 ? 1.6 : 1, a: (0.14 + rnd() * 0.42) * (0.4 + 0.6 * (1 - y)), s: 0.3 + rnd() * 1.2, p: rnd() * 6.28 };
    });
  }

  addRipple(x: number, y: number) {
    if (this.reduced || y < this.horizon + 6) return;
    const dx = x - this.lastRipple.x, dy = y - this.lastRipple.y;
    if (dx * dx + dy * dy < 2500) return;
    this.lastRipple = { x, y };
    this.ripples.push({ x, y, t0: performance.now() });
    if (this.ripples.length > 12) this.ripples.shift();
  }

  /** a resampled copy of polyline `src` with n points */
  private resample(key: string, src: Float32Array, n: number) {
    const k = `${key}:${n}`;
    const hit = this.resampled.get(k);
    if (hit) return hit;
    const m = src.length / 2;
    const cum = [0];
    for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(src[2 * i] - src[2 * i - 2], src[2 * i + 1] - src[2 * i - 1]));
    const L = cum[m - 1] || 1;
    const out = new Float32Array(2 * n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = (L * i) / (n - 1);
      while (j < m - 2 && cum[j + 1] < s) j++;
      const seg = cum[j + 1] - cum[j] || 1;
      const t = clamp((s - cum[j]) / seg, 0, 1);
      out[2 * i] = src[2 * j] + (src[2 * j + 2] - src[2 * j]) * t;
      out[2 * i + 1] = src[2 * j + 1] + (src[2 * j + 3] - src[2 * j + 1]) * t;
    }
    this.resampled.set(k, out);
    return out;
  }

  /** px offset of each crest's lane within its station row */
  private laneOf: Record<string, number> = {};

  clearTargets() {
    this.resampled.clear();
    this.laneOf = {};
    if (!this.targets || !this.field) return;
    const rows = new Map<number, string[]>();
    for (const tr of this.field.trains) {
      const t = this.targets[tr.project.id];
      if (!t) continue;
      const k = Math.round(t.station.y / 12);
      rows.set(k, [...(rows.get(k) ?? []), tr.project.id]);
    }
    for (const ids of rows.values()) ids.forEach((id, j) => (this.laneOf[id] = (j - (ids.length - 1) / 2) * 5));
  }

  frame(now: number) {
    const { ctx, W, H } = this;
    if (!W) return;
    this.stepPalette(now);
    const t = this.reduced ? 0 : now / 1000;
    const dt = Math.min(0.1, (now - (this.lastNow || now)) / 1000) || 1 / 60;
    this.lastNow = now;
    this.dt = dt;
    const pal = this.palette.rgb;
    const P = this.palette;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const pose = lerpPose(homePose(W, H), fieldPose(W, H), this.progress);
    this.seaAmp = 1 + 5 * smooth(0, 1, this.progress);
    this.seaLen = 1 + 2.2 * smooth(0, 1, this.progress);
    const c = cam(pose, W, H);
    const g = this.graph;
    const g1 = smooth(0.0, 0.5, g); // flatten into rows
    const g2 = smooth(0.38, 1, g); // rows onto routes
    const hy0 = horizonY(c);
    const hy = hy0 + (-60 - hy0) * g1;
    this.horizon = hy;
    this.horizonRaw = hy0;
    this.cam = c;

    /* ── sky and water: painted by CSS behind the canvas, repainted only when they move ── */
    ctx.clearRect(0, 0, W, H);
    const sun = sunPosition(this.wall);
    const fov = 110 * (W / Math.max(W, H * 1.2));
    const sunDir = dirOf(sun.alt, sun.az);
    const sunScr = projectDir(c, sunDir);
    const sx = sunScr ? sunScr.x : W * (0.5 + (sun.az - 270) / fov);
    const pxPerDeg = c.f / 57.3;
    const sunIn = !!sunScr && sx > -W * 0.3 && sx < W * 1.3;
    this.sunY = sunScr ? sunScr.y : null;
    const glow = sunIn ? P.glow : 0;
    this.paintBackground(hy, sx, glow);
    if (hy > 0) this.drawSky(t, hy, sx, sun.alt, pxPerDeg, glow, sunIn, fov);

    /* ── water: everything in it, far to near ── */
    const items: { z: number; draw: () => void }[] = [];
    let glitter = sunIn ? clamp(glow * 1.2 + (sun.alt > 0 ? clamp(1 - sun.alt / 30, 0, 1) * 0.5 : 0), 0, 1) : 0;
    let lx = sx;
    this.glint = pal.ember;
    // no sun on the water: a moon that's up and in the window lays its own path
    if (glitter < 0.05 && this.palette.dark) {
      const moon = moonPosition(this.wall);
      const mScr = projectDir(c, dirOf(moon.alt, moon.az));
      const mx = mScr ? mScr.x : -1e4;
      if (moon.alt > 0 && mx > -W * 0.2 && mx < W * 1.2) {
        glitter = 0.55 * moonIllumination(this.wall).fraction * clamp(1 - moon.alt / 50, 0.3, 1);
        lx = mx;
        this.glint = pal.fg;
      }
    }
    const fieldOn = smooth(0.25, 0.85, this.progress);
    const tideNow = this.tide ? tideAt(this.tide, this.real) : null;
    this.shore += ((tideNow && this.tide ? tideLevel(this.tide, tideNow.ft) : 0.5) - this.shore) * Math.min(1, dt * 3);

    // ambient swell: lines fixed in the world, thinned where perspective packs them
    const step = W < 700 ? 6 : 8;
    let lastY = -1e9;
    const amb: { z: number; y: number; a: number }[] = [];
    for (let j = 120; j >= 0; j--) {
      const z = 0.35 * Math.pow(1.085, j);
      const zc = camDepth(c, z);
      if (zc < 1) continue;
      const by = c.H / 2 - (c.f * ((0 - c.h) * Math.cos(c.pitch) + (z - c.z) * Math.sin(c.pitch))) / zc;
      if (by < hy0 + 1 || by > H + 30) continue;
      const gap = by - lastY;
      const minGap = W < 700 ? 6 : 7;
      if (gap < minGap) continue;
      lastY = by;
      amb.push({ z, y: by, a: clamp((gap - minGap) / 6, 0, 1) });
    }
    const shoreZ = 0;
    const swash = this.reduced ? 0 : Math.sin(t * ((2 * Math.PI) / 11)) * 0.35 + Math.sin(t * 0.9) * 0.08;
    const shoreWorld = shoreZ + (0.5 - this.shore) * 0.6 + swash;
    const gl = this.water;
    if (!gl) {
      for (const l of amb) {
        if (l.z < shoreWorld) continue;
        items.push({ z: l.z, draw: () => this.drawAmbient(c, l.z, l.a, t, lx, glitter, hy, g1, step) });
      }
      // the shoreline, seen from the beach
      items.push({ z: shoreWorld, draw: () => this.drawShore(c, shoreWorld, t, step, g1) });
    }
    const glPushes: { z: number; amp: number }[] = [];

    // the week's pushes, each a swell seven days from horizon to shore
    const TRAVEL = 7 * DAY;
    const labels: { score: number; y: number; text: string; col: RGB }[] = [];
    for (const p of this.pushes) {
      const age = this.real - Date.parse(p.at);
      if (age < 0 || age > TRAVEL) continue;
      const prog = age / TRAVEL;
      const z = this.pushZ(prog);
      const col = p.private ? pal.fg : (ROUTE_OF_REPO[p.repo] && pal.routes[ROUTE_OF_REPO[p.repo]]) || pal.ember;
      const w = p.commits == null ? 0 : (Math.min(p.commits, 10) - 1) / 9;
      glPushes.push({ z, amp: (0.05 + 0.12 * w) * (1 - g1) * (1 + 2 * smooth(0, 1, this.progress)) });
      items.push({
        z,
        draw: () => {
          const ly = gl ? this.pushLabelY(c, z) : this.drawPush(c, z, w, col, t, step, prog, g1);
          if (ly != null) labels.push({ score: (p.commits ?? 0.5) * (0.3 + (ly - hy) / H), y: ly, col, text: `${p.private ? 'private' : p.repo}${p.commits != null && p.commits > 1 ? ` ×${p.commits}` : ''} ${ago(age)}` });
        },
      });
    }

    // the project trains
    const field = this.field;
    const screens: Record<string, TrainScreen> = {};
    // from the beach the trains are already out there: a thin band of colour on the horizon
    const trainsOn = Math.max(0.4, fieldOn);
    if (field) {
      this.trainK = [];
      field.trains.forEach((tr, i) => {
        const slot = this.slots[i];
        if (!slot) return;
        const id = tr.project.id;
        const want = this.hover === id && this.ride < 0.5 ? 1 : 0;
        const l = (this.lift[id] ?? 0) + (want - (this.lift[id] ?? 0)) * (this.reduced ? 1 : 1 - Math.exp(-dt / 0.11));
        this.lift[id] = l;
        const others = this.selected && this.selected !== id ? this.ride : 0;
        this.trainK[i] = { amp: this.emergeOf(i) * (1 - g1) * (1 - 0.88 * others), lift: l };
        items.push({ z: slot.z, draw: () => (screens[id] = this.drawTrain(c, tr, i, slot, t, trainsOn, l, glitter, lx, g1, g2)) });
      });
    }

    // the sea itself, lit by the real sky
    if (gl) {
      const moon = moonPosition(this.wall);
      const moonUp = moon.alt > 0 && this.palette.dark;
      const hoverIdx = this.hover && field ? field.trains.findIndex((x) => x.project.id === this.hover) : -1;
      const firstHidden = this.slots[this.measured];
      gl.render({
        cam: c,
        horizon: hy,
        time: t,
        amb: 1 - g1,
        seaAmp: this.seaAmp,
        seaLen: this.seaLen,
        flat: g1,
        dim: this.selected ? this.ride * 0.7 : 0,
        palette: this.palette,
        sunDir: sunDir,
        sunInt: sun.alt > -1 ? clamp((sun.alt + 1) / 4, 0, 1) * (this.palette.dark ? 0.8 : 0.6) : 0,
        moonDir: dirOf(moon.alt, moon.az),
        moonInt: moonUp ? moonIllumination(this.wall).fraction * 0.9 : 0,
        shoreZ: shoreWorld,
        fogBankZ: firstHidden && fieldOn > 0 ? firstHidden.z - firstHidden.gap * 0.5 : 1e9,
        hover: hoverIdx,
        factor: (i) => this.trainK[i]?.amp ?? 0,
        lift: (i) => this.trainK[i]?.lift ?? 0,
        pushes: glPushes,
      });
    }

    // the fog bank on the horizon. Out in the field it reaches just past the trains with no
    // public history: those projects are out there, but there's nothing to see of them.
    if (g1 < 0.99 && !gl) {
      const firstHidden = this.slots[this.measured];
      const fogZ = firstHidden && fieldOn > 0 ? firstHidden.z - (firstHidden.z - (this.slots[this.measured - 1]?.z ?? firstHidden.z)) * 0.5 : Infinity;
      items.push({ z: Number.isFinite(fogZ) ? fogZ : 1e9, draw: () => this.drawFog(c, fogZ, t, hy, fieldOn, g1) });
    }
    items.sort((a, b) => b.z - a.z);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const it of items) it.draw();
    this.screens = screens;

    // the hovered train's cross-section: months along its crest, and where the pointer is
    if (this.hover && screens[this.hover] && this.ride < 0.5 && g1 < 0.05) this.drawHoverAxis(this.hover, screens[this.hover]);
    // the selected train, ridden in: drawn last, over everything
    if (this.selected && this.ride > 0.001 && screens[this.selected]) this.drawChartAxes(this.selected);

    this.drawSpray(t);

    // push labels: only the biggest, nearest few, never on top of each other
    const labelAlpha = (1 - g1) * (1 - this.ride) * (1 - fieldOn * 0.55);
    if (labelAlpha > 0.02) {
      ctx.font = '11px "JetBrains Mono Variable", ui-monospace, monospace';
      ctx.textAlign = 'right';
      const placed: number[] = [];
      const max = W < 700 ? 3 : 6;
      for (const l of labels.sort((a, b) => b.score - a.score)) {
        if (placed.length >= max) break;
        if (l.y - hy < 18 || l.y > H - 30 || placed.some((y) => Math.abs(y - l.y) < 16)) continue;
        placed.push(l.y);
        ctx.fillStyle = rgba(l.col, 0.75 * labelAlpha);
        ctx.fillText(l.text, W - 20, l.y - 7);
      }
    }


    while (this.ripples.length && now - this.ripples[0].t0 > 2600) this.ripples.shift();
  }

  /* ───────────── sky ───────────── */

  private drawSky(t: number, hy: number, sx: number, alt: number, pxPerDeg: number, glow: number, sunIn: boolean, fov: number) {
    const { ctx, W, H } = this;
    const pal = this.palette.rgb;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, hy);
    ctx.clip();
    const night = this.palette.night;
    if (night > 0 && this.palette.dark) {
      for (const s of this.stars) {
        const y = s.y * hy;
        const tw = this.reduced ? 1 : 0.65 + 0.35 * Math.sin(t * s.s + s.p);
        ctx.fillStyle = rgba(pal.fg, s.a * night * tw);
        ctx.fillRect(s.x * W, y, s.r, s.r);
      }
    }
    // the moon, where it really is, lit as it really is
    const moon = moonPosition(this.wall);
    const mScr = projectDir(this.cam!, dirOf(moon.alt, moon.az));
    const mx = mScr ? mScr.x : -999;
    if (moon.alt > -1 && mx > -20 && mx < W + 20) {
      const my = mScr!.y + (hy - this.horizonRaw);
      if (my > -20) {
        const ill = moonIllumination(this.wall);
        const r = 6.5;
        const lit = this.palette.dark ? pal.fg : pal.muted;
        ctx.fillStyle = rgba(lit, this.palette.dark ? 0.08 : 0.07);
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
        // lit part: limb semicircle plus a terminator half-ellipse
        const waxing = ill.phase < 0.5;
        const k = Math.cos(ill.phase * 2 * Math.PI); // 1 new, -1 full
        ctx.fillStyle = rgba(lit, this.palette.dark ? 0.85 : 0.55);
        ctx.beginPath();
        ctx.arc(mx, my, r, -Math.PI / 2, Math.PI / 2, !waxing);
        ctx.ellipse(mx, my, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === waxing ? true : false);
        ctx.fill();
        if (this.palette.dark) {
          const halo = ctx.createRadialGradient(mx, my, 0, mx, my, r * 7);
          halo.addColorStop(0, rgba(pal.fg, 0.06 * ill.fraction));
          halo.addColorStop(1, rgba(pal.fg, 0));
          ctx.fillStyle = halo;
          ctx.fillRect(mx - r * 7, my - r * 7, r * 14, r * 14);
        }
      }
    }
    if (sunIn && alt > -1 && alt < 40) {
      const sy = (this.sunY ?? hy - alt * pxPerDeg) + (hy - this.horizonRaw);
      const rad = 5;
      const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad * 9);
      halo.addColorStop(0, rgba(pal.ember, 0.16));
      halo.addColorStop(1, rgba(pal.ember, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(sx - rad * 9, sy - rad * 9, rad * 18, rad * 18);
      ctx.fillStyle = rgba(pal.ember, 0.7);
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = rgba(pal.fg, 0.1 + 0.25 * glow);
    ctx.fillRect(0, hy, W, 1);
  }

  /** how far a train has risen out of flat water as the camera arrives */
  private emergeOf(i: number) {
    const far = i / 21;
    const fieldOn = smooth(0.25, 0.85, this.progress);
    return this.reduced ? (fieldOn > 0.5 ? 1 : 0) : smooth(0.05 + (1 - far) * 0.25, 0.45 + (1 - far) * 0.45, this.progress);
  }

  private pushLabelY(c: Cam, z: number) {
    const out = { x: 0, y: 0, zc: 0 };
    if (!project(c, 0, 0, z, out) || out.y > this.H + 20 || out.y < this.horizon) return null;
    return out.y;
  }

  bg: HTMLElement | null = null;
  private bgKey = '';
  private paintBackground(hy: number, sx: number, glow: number) {
    if (!this.bg) return;
    const pal = this.palette.rgb;
    const h = Math.max(0, Math.round(hy));
    const key = `${h}|${Math.round(sx / 4)}|${glow.toFixed(2)}|${pal.bg.join()}|${pal.skyTop.join()}|${pal.waterNear.join()}`;
    if (key === this.bgKey) return;
    this.bgKey = key;
    const c = (v: RGB, a = 1) => `rgba(${v[0]},${v[1]},${v[2]},${a})`;
    const layers: string[] = [];
    if (glow > 0.01 && h > 0) {
      const r = Math.max(this.W, this.H) * 0.55;
      const k = (this.palette.dark ? 1 : 0.7) * glow;
      layers.push(
        `radial-gradient(${Math.round(r * 1.9)}px ${Math.round(r)}px at ${Math.round(sx)}px ${h}px, ${c(pal.ember, 0.36 * k)}, ${c(pal.pink, 0.17 * k)} 28%, ${c(pal.primary, 0.07 * k)} 62%, ${c(pal.primary, 0)}) 0 0 / 100% ${h}px no-repeat`,
      );
    }
    if (h > 0) layers.push(`linear-gradient(${c(pal.skyTop)}, ${c(pal.skyHorizon)}) 0 0 / 100% ${h}px no-repeat`);
    layers.push(`linear-gradient(${c(pal.waterFar)}, ${c(pal.waterNear)}) 0 ${h}px / 100% calc(100% - ${h}px) no-repeat`);
    this.bg.style.background = layers.join(', ');
  }

  private drawFog(c: Cam, fogZ: number, t: number, hy: number, fieldOn: number, g1: number) {
    const { ctx, W, H } = this;
    const pal = this.palette.rgb;
    const out = { x: 0, y: 0, zc: 0 };
    const reach = Number.isFinite(fogZ) && project(c, 0, 0, fogZ, out) ? out.y : hy + 40;
    const bottom = hy + (Math.max(hy + 30, reach) - hy) * fieldOn + 36 * (1 - fieldOn);
    if (bottom <= hy + 2) return;
    const fog = mixRgb(pal.skyHorizon, pal.waterFar, 0.4);
    const a = (this.palette.dark ? 0.62 : 0.7) * (1 - g1);
    const gr = ctx.createLinearGradient(0, hy, 0, bottom);
    gr.addColorStop(0, rgba(fog, a));
    gr.addColorStop(0.55, rgba(fog, a * 0.75));
    gr.addColorStop(1, rgba(fog, 0));
    ctx.fillStyle = gr;
    ctx.fillRect(0, hy, W, bottom - hy);
    void H;
  }

  /* ───────────── water ───────────── */

  private waveAt(xw: number, z: number, zc: number, t: number) {
    const s = 1 + zc / 22;
    const a = 0.045 * s;
    const k = 1 / (0.42 * s);
    // chop along the line, plus the long swell: whole crest lines rising and falling in
    // turn, so the groundswell visibly rolls in toward the beach
    return a * (0.6 * Math.sin(xw * k + t * 0.55 + z * 0.9) + 0.4 * Math.sin(xw * k * 2.1 - t * 0.32 + z * 2.3) + 0.55 * Math.sin((z / s) * 0.55 + t * 0.62));
  }

  private rippleAt(x: number, y0: number, d: number, now: number) {
    let y = 0;
    for (const rp of this.ripples) {
      const age = (now - rp.t0) / 1000;
      const rr = age * 140;
      const dx = x - rp.x, dy = (y0 - rp.y) * 3;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const fall = Math.exp(-((dist - rr) ** 2) / 600) * Math.max(0, 1 - age / 2.6);
      y += fall * 6 * (0.4 + d) * Math.sin(dist * 0.08 - age * 6);
    }
    return y;
  }

  private drawAmbient(c: Cam, z: number, fade: number, t: number, sx: number, glitter: number, hy: number, g1: number, step: number) {
    const { ctx, W, H } = this;
    const pal = this.palette.rgb;
    const zc = camDepth(c, z);
    const by = c.H / 2 - (c.f * (-c.h * Math.cos(c.pitch) + (z - c.z) * Math.sin(c.pitch))) / zc;
    const k = (c.f * Math.cos(c.pitch)) / zc;
    const d = clamp((by - hy) / (H - hy), 0, 1);
    // in the chart, the water lies flat as ruled lines
    const gridY = Math.round(by / 28) * 28;
    const y0 = by + (gridY - by) * g1;
    const ampK = 1 - g1;
    const base = (0.05 + 0.13 * d) * fade * (1 - 0.6 * g1) * (1 - 0.55 * this.ride) * (1 + 0.35 * smooth(0.6, 1, this.progress));
    const gw = W * (0.04 + 0.18 * d);
    if (glitter > 0.02 && g1 < 0.5) {
      const grad = ctx.createLinearGradient(sx - gw, 0, sx + gw, 0);
      grad.addColorStop(0, rgba(pal.fg, base));
      grad.addColorStop(0.5, rgba(this.glint, base + 0.45 * glitter * (1 - d * 0.5) * (1 - g1)));
      grad.addColorStop(1, rgba(pal.fg, base));
      ctx.strokeStyle = grad;
    } else ctx.strokeStyle = rgba(pal.fg, base);
    ctx.lineWidth = 1;
    ctx.beginPath();
    const now = performance.now();
    for (let x = -step; x <= W + step; x += step) {
      const xw = ((x - W / 2) * zc) / c.f;
      let y = y0 - k * this.waveAt(xw, z, zc, t) * ampK;
      if (this.ripples.length) y += this.rippleAt(x, y0, d, now) * ampK;
      x === -step ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  private drawShore(c: Cam, z: number, t: number, step: number, g1: number) {
    const { ctx, W, H } = this;
    const out = { x: 0, y: 0, zc: 0 };
    if (!project(c, 0, 0, z, out) || out.y > H + 20) return;
    ctx.strokeStyle = rgba(this.palette.rgb.fg, 0.22 * (1 - g1));
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = -step; x <= W + step; x += step) {
      const y = out.y + 3 * Math.sin(x * 0.006 + t * 0.2) + 2 * Math.sin(x * 0.017 - t * 0.5);
      x === -step ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  private drawPush(c: Cam, z: number, w: number, col: RGB, t: number, step: number, prog: number, g1: number) {
    const { ctx, W, H } = this;
    const zc = camDepth(c, z);
    if (zc < 1) return null;
    const by = c.H / 2 - (c.f * (-c.h * Math.cos(c.pitch) + (z - c.z) * Math.sin(c.pitch))) / zc;
    if (by > H + 20 || by < this.horizon) return null;
    const k = (c.f * Math.cos(c.pitch)) / zc;
    const d = clamp((by - this.horizon) / (H - this.horizon), 0, 1);
    const curl = prog > 0.985 ? (prog - 0.985) / 0.015 : 0;
    const a = (1.2 + 0.6 * w) * (1 - g1);
    ctx.strokeStyle = rgba(col, (0.03 + 0.28 * d + 0.12 * w) * (1 - g1) * (1 - 0.6 * this.ride));
    ctx.lineWidth = (0.5 + 1.1 * d ** 0.8) * (1 + 2.4 * w);
    ctx.beginPath();
    let labelY = by;
    for (let x = -step; x <= W + step; x += step) {
      const xw = ((x - W / 2) * zc) / c.f;
      const y = by - curl * (3 + 4 * w) - k * this.waveAt(xw, z, zc, t) * a;
      if (x <= W - 20) labelY = y;
      x === -step ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.lineWidth = 1;
    return labelY;
  }

  /* ───────────── trains ───────────── */

  private envAt(tr: Train, u: number) {
    const e = tr.env!;
    const f = clamp(u, 0, 1) * (e.length - 1);
    const i = Math.floor(f);
    return e[i] + ((e[Math.min(i + 1, e.length - 1)] ?? 0) - e[i]) * (f - i);
  }

  private drawTrain(c: Cam, tr: Train, i: number, slot: Slot, t: number, fieldOn: number, lift: number, glitter: number, sx: number, g1: number, g2: number): TrainScreen {
    const { ctx, W, H } = this;
    const pal = this.palette.rgb;
    const id = tr.project.id;
    const n = W < 700 ? N_MOBILE : N_DESKTOP;
    const has = !!tr.env;
    // depth haze: far crests take on the colour of the water near the horizon
    const col = mixRgb(pal.routes[tr.project.route], pal.waterFar, (i / 21) * 0.4 * (1 - (this.hover === id ? 1 : 0)));
    const sel = this.selected === id;
    const ride = sel ? smooth(0, 1, this.ride) : 0;
    const others = this.selected && !sel ? this.ride : 0;

    // trains rise out of flat water as the camera arrives, far ones first
    const far = i / 21;
    const emerge = this.emergeOf(i);
    const zc = camDepth(c, slot.z);
    if (zc < 1) return { pts: new Float32Array(0), base: -999, left: { x: -999, y: -999 }, right: { x: -999, y: -999 }, alpha: 0 };
    const kPx = (c.f * Math.cos(c.pitch)) / zc;
    const gl = !!this.water;
    // on the real sea a hovered crest rises out of the water; on the line sea it lifts its line
    const liftPx = gl ? 0 : lift * Math.min(34, slot.gap * kPx * 0.9 + 14);
    const base0 = c.H / 2 - (c.f * (-c.h * Math.cos(c.pitch) + (slot.z - c.z) * Math.sin(c.pitch))) / zc - liftPx;
    const bobU = this.reduced || !tr.period ? 0 : Math.sin((t * 2 * Math.PI) / tr.period) * (gl ? 0.04 : 0.035);
    const bob = bobU * slot.amp;
    const ampK = emerge * (1 - g1) * (1 - 0.88 * others) * (1 + (gl ? 0.45 : 0.15) * lift);
    const proj = { x: 0, y: 0, zc: 0 };

    // flat chart rows (the ocean, flattened)
    // flat chart rows (the ocean, flattened). On the map they lie along their stations' rows
    // as parallel lanes, so each crest only has to slide sideways onto its routes.
    const rowsTop = H * 0.2, rowsBot = H * 0.9;
    let flatY = rowsBot - ((rowsBot - rowsTop) * i) / 21;
    const st = this.targets?.[id]?.station;
    if (st && this.laneOf[id] != null && st.y > 0 && st.y < H) flatY = st.y + this.laneOf[id];
    const fx0 = W * 0.1, fx1 = W * 0.9;

    const focusDim = this.focusRoute && this.focusRoute !== tr.project.route ? 0.25 : 1;
    const hoverDim = this.hover && this.hover !== id && this.ride < 0.5 ? 0.38 : 1;
    const nearK = 1 - far;
    let alpha = (has ? 0.5 + 0.45 * nearK : 0.28 + 0.2 * nearK) * fieldOn * focusDim * hoverDim;
    alpha = Math.min(1, alpha + lift * 0.4 + ride) * (1 - 0.9 * others);
    // on the real sea the crest lines are quiet instruments laid on the water
    if (gl) alpha *= 0.5 + 0.5 * Math.max(lift, ride);

    // crest polyline
    const pts = new Float32Array(2 * n);
    let lastAmb = 0;
    let maxH = 0;
    for (let s = 0; s < n; s++) {
      const u = s / (n - 1);
      const xw = slot.xShift + (2 * u - 1) * slot.hw;
      let x = W / 2 + (c.f * xw) / zc;
      const e = has ? this.envAt(tr, u) : 0;
      maxH = Math.max(maxH, e);
      let y: number;
      if (gl) {
        // where the water shader's crest meets the sky: its silhouette from this camera,
        // the highest of a few points across the swell (the top of a hill seen from above
        // is a little behind its peak)
        const crestH = (e + bobU * (0.3 + e)) * slot.amp * ampK;
        const amb = (s & 1) === 0 || s === n - 1 ? ambientHeight(xw, slot.z, t, this.seaAmp, this.seaLen) * (1 - g1) : lastAmb;
        lastAmb = amb;
        y = base0;
        let best = Infinity;
        for (let k = 0; k < SIL.length; k++) {
          const dz = SIL[k] * slot.w;
          const hgt = crestH * SIL_SHAPE[k] + amb;
          if (project(c, xw, hgt, slot.z + dz, proj) && proj.y < best) best = proj.y;
        }
        if (best < Infinity) y = best;
      } else {
        const chop = this.waveAt(xw, slot.z, zc, t) * 0.5;
        y = base0 - kPx * ((e * slot.amp + bob * (0.3 + e)) * ampK + chop * (1 - g1));
      }
      if (g1 > 0) {
        x += (fx0 + u * (fx1 - fx0) - x) * g1;
        y += (flatY - y) * g1;
      }
      if (ride > 0 && this.chart) {
        // riding in: the swell peels along its length like a breaking wave, past to present,
        // and each part rises a little over where it lands before settling
        const ch = this.chart;
        const k = clamp(this.ride * 1.45 - 0.45 * u, 0, 1);
        const kr = k * k * (3 - 2 * k);
        const surge = Math.sin(Math.PI * k) * 0.12 * ch.height * (0.3 + e);
        x += (ch.x0 + u * (ch.x1 - ch.x0) - x) * kr;
        y += (ch.base - e * ch.height - surge - y) * kr;
      }
      pts[2 * s] = x;
      pts[2 * s + 1] = y;
    }

    // segments: one per route this project feeds (the network morph splits the crest)
    const target = this.targets?.[id];
    const segs = target && g2 > 0 ? Math.max(1, target.segments.length) : 1;

    // on the real sea the crest hides the instruments behind it: erase them under its face
    if (gl && g1 < 0.99 && ride < 0.5) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1] + 1.5);
      for (let s = 1; s < n; s++) ctx.lineTo(pts[2 * s], pts[2 * s + 1] + 1.5);
      const bottom = Math.max(base0 + 2, pts[1]);
      ctx.lineTo(pts[2 * n - 2], bottom);
      ctx.lineTo(pts[0], bottom);
      ctx.closePath();
      ctx.fillStyle = `rgba(0,0,0,${(1 - g1).toFixed(3)})`;
      ctx.fill();
      ctx.restore();
    }
    // water under the crest hides what's behind it
    if (!gl && has && g1 < 0.99 && alpha > 0.01) {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let s = 1; s < n; s++) ctx.lineTo(pts[2 * s], pts[2 * s + 1]);
      const bottom = Math.max(base0 + 2, pts[1]);
      if (ride > 0 && this.chart) {
        ctx.lineTo(pts[2 * n - 2], this.chart.base * ride + bottom * (1 - ride));
        ctx.lineTo(pts[0], this.chart.base * ride + bottom * (1 - ride));
      } else {
        ctx.lineTo(pts[2 * n - 2], bottom);
        ctx.lineTo(pts[0], bottom);
      }
      ctx.closePath();
      const water = ctx.createLinearGradient(0, Math.max(0, this.horizon), 0, H);
      water.addColorStop(0, rgba(pal.waterFar, 1));
      water.addColorStop(1, rgba(pal.waterNear, 1));
      ctx.globalAlpha = (1 - g1) * (ride > 0 ? 1 : Math.min(1, fieldOn * 1.4));
      ctx.fillStyle = water;
      ctx.fill();
      if (ride > 0 || lift > 0.02) {
        ctx.fillStyle = rgba(col, 0.1 * Math.max(ride, lift));
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // echoes: the train rolling in behind its front crest, once per rhythm period
    if (!gl && has && tr.period && !this.reduced && g1 < 0.5 && ride < 0.3) {
      const ph = (t / tr.period) % 1;
      const next = this.slots[i + 1];
      const dz = next ? (next.z - slot.z) * 0.36 : slot.gap * 0.5;
      for (let k = 1; k <= 2; k++) {
        const off = k - ph;
        const ez = slot.z + dz * off;
        const ezc = camDepth(c, ez);
        const ek = (c.f * Math.cos(c.pitch)) / ezc;
        const eb = c.H / 2 - (c.f * (-c.h * Math.cos(c.pitch) + (ez - c.z) * Math.sin(c.pitch))) / ezc - liftPx;
        const ea = Math.sin((Math.PI * off) / 2) * alpha * 0.4 * (1 - 2 * g1);
        if (ea < 0.01) continue;
        ctx.strokeStyle = rgba(col, ea);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let s = 0; s < n; s += 2) {
          const u = s / (n - 1);
          const xw = slot.xShift + (2 * u - 1) * slot.hw;
          const x = W / 2 + (c.f * xw) / ezc;
          const y = eb - ek * this.envAt(tr, u) * slot.amp * ampK * (0.62 - 0.18 * off);
          s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    // the crest itself
    const lw = (gl ? (has ? 0.9 + 0.5 * nearK : 0.9) : has ? 1 + 0.9 * nearK : 1) + lift * 0.7 + ride * 0.8;
    const per = Math.ceil((n - 1) / segs);
    for (let sg = 0; sg < segs; sg++) {
      const a = sg * per;
      const b = Math.min(n - 1, a + per);
      const len = b - a + 1;
      let tgt: Float32Array | null = null;
      if (target && g2 > 0) {
        const src = target.segments[sg];
        tgt = src ? this.resample(`${id}:${sg}`, src, len) : null;
      }
      const segAlpha = (g2 > 0 ? alpha + (1 - alpha) * g2 : alpha) * (1 + (this.routeFade - 1) * smooth(0.98, 1, g2));
      // the glow and dashes the network uses, arriving with it
      if (glitter > 0.02 && g1 < 0.5 && has) {
        const grad = ctx.createLinearGradient(sx - W * 0.15, 0, sx + W * 0.15, 0);
        grad.addColorStop(0, rgba(col, segAlpha));
        grad.addColorStop(0.5, rgba(mixRgb(col, this.glint, 0.55 * glitter), segAlpha));
        grad.addColorStop(1, rgba(col, segAlpha));
        ctx.strokeStyle = grad;
      } else ctx.strokeStyle = rgba(has ? col : mixRgb(col, pal.faint, 0.5), segAlpha);
      ctx.lineWidth = lw * (1 - g2) + 1.25 * g2;
      const path = new Path2D();
      // the crest settles from its station outward: each point lands a little after the one before
      // nearest crest first, the rest following one by one
      const lag = 0.32;
      const order = (i / 21) * 0.45;
      for (let s = 0; s < len; s++) {
        let x = pts[2 * (a + s)], y = pts[2 * (a + s) + 1];
        if (g2 > 0 && target) {
          const k = clamp(g2 * (1 + lag + 0.45) - order - lag * (s / Math.max(1, len - 1)), 0, 1);
          const e = k * k * (3 - 2 * k);
          // vertical first, then along: the way a metro line is drawn
          const ex = smooth(0.25, 1, e), ey = smooth(0, 0.75, e);
          const tx = tgt ? tgt[2 * s] : target.station.x;
          const ty = tgt ? tgt[2 * s + 1] : target.station.y;
          x += (tx - x) * ex;
          y += (ty - y) * ey;
        }
        s === 0 ? path.moveTo(x, y) : path.lineTo(x, y);
      }
      // a soft bloom under crests that carry water
      if (!gl && has && maxH > 0.04 && g1 < 0.6) {
        const st = ctx.strokeStyle;
        ctx.setLineDash([]);
        ctx.strokeStyle = rgba(col, segAlpha * 0.12 * (1 - g1));
        ctx.lineWidth = ctx.lineWidth + 5 + 3 * Math.max(lift, ride);
        ctx.stroke(path);
        ctx.strokeStyle = st;
        ctx.lineWidth = lw * (1 - g2) + 1.25 * g2;
      }
      if (!has && g2 < 0.5) ctx.setLineDash([0.5, 5.5]);
      else if (g2 > 0.6) ctx.setLineDash([6, 4]);
      else ctx.setLineDash([]);
      if (g2 > 0.6) ctx.lineDashOffset = -((t * 16) / 3) % 10;
      ctx.stroke(path);
    }
    ctx.setLineDash([]);

    // no public history, but this week's pushes are known: a sliver of live water at the end
    if (!has && tr.project.repo && g1 < 0.5 && ride < 0.5 && emerge > 0.5) {
      const span = 364 * DAY;
      ctx.fillStyle = rgba(pal.ember, alpha * 1.6);
      for (const p of this.pushes) {
        if (p.repo !== tr.project.repo) continue;
        const u = 1 - (this.real - Date.parse(p.at)) / span;
        const s = Math.round(clamp(u, 0, 1) * (n - 1));
        const hgt = 3 + Math.min(10, p.commits ?? 1) * 1.1;
        ctx.fillRect(pts[2 * s] - 0.5, pts[2 * s + 1] - hgt, 1.4, hgt);
      }
    }

    // the buoy at the crest's start: the project's status, breathing at the rate it actually runs
    if (g2 < 0.5 && ride < 0.5 && emerge > 0.3) {
      const status = this.statusOf[id] ?? tr.project.status;
      const sc = pal.status[status] ?? pal.faint;
      const bx = pts[0] - 1, by = pts[1];
      const ba = alpha * (1 - g2 * 2) * Math.min(1, emerge * 1.5);
      const period = { active: 2, periodic: 5, dormant: 8, none: 0 }[tr.project.activity];
      if (period && !this.reduced && status !== 'standby') {
        const ph = (t / period) % 1;
        ctx.strokeStyle = rgba(sc, ba * 0.55 * (1 - ph));
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(bx, by, 2.4 + ph * 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
      if (status === 'standby') {
        ctx.strokeStyle = rgba(sc, ba);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(sc, ba);
        ctx.fill();
      }
    }

    // a ring where each crest touches down on its station
    if (target && g2 > 0 && g2 < 1 && !this.reduced) {
      const k0 = clamp(g2 * (1 + 0.32 + 0.45) - (i / 21) * 0.45, 0, 1);
      if (k0 > 0.55 && k0 < 1) {
        const q = (k0 - 0.55) / 0.45;
        ctx.strokeStyle = rgba(col, 0.7 * (1 - q));
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(target.station.x, target.station.y, 3 + q * 16, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // stations arriving
    if (target && g2 > 0.5) {
      ctx.fillStyle = rgba(col, (g2 - 0.5) * 2 * this.routeFade);
      ctx.beginPath();
      ctx.arc(target.station.x, target.station.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // whitecaps: weeks above the field's threshold break into foam
    if (has && tr.weeks && this.field && g1 < 0.4 && emerge > 0.5) {
      const thr = this.field.whitecap;
      ctx.fillStyle = rgba(mixRgb(pal.fg, col, 0.25), alpha * 0.9 * (1 - g1 * 2));
      for (let w = 0; w < tr.weeks.length; w++) {
        if (tr.weeks[w] < thr) continue;
        const s0 = Math.floor(((w * 7) / 364) * (n - 1));
        const s1 = Math.ceil((((w + 1) * 7) / 364) * (n - 1));
        for (let s = s0; s <= s1; s++) {
          const x = pts[2 * s], y = pts[2 * s + 1];
          const j = Math.sin(s * 12.9898 + w) * 0.5 + 0.5;
          if (!gl) ctx.fillRect(x - 0.5, y - 1.5 - j * 2, 1.2 + j, 1);
          if (!this.reduced && Math.random() < 0.035 * emerge * this.dt * 60 && this.spray.length < 500) {
            this.spray.push({ x, y: y - 2, vx: 0.15 + Math.random() * 0.35, vy: -(0.25 + Math.random() * 0.55), life: 0, max: 0.8 + Math.random() * 0.9, col: mixRgb(pal.fg, col, 0.3) });
          }
        }
      }
    }

    const tilt = { x: pts[0], y: pts[1] };
    return {
      pts,
      base: base0,
      left: { x: g1 > 0 ? tilt.x : pts[0], y: g1 > 0 ? tilt.y : base0 },
      right: { x: pts[2 * n - 2], y: pts[2 * n - 1] },
      alpha,
    };
  }

  private drawSpray(t: number) {
    const { ctx } = this;
    if (!this.spray.length) return;
    const dt = this.dt;
    const f = dt * 60;
    for (let i = this.spray.length - 1; i >= 0; i--) {
      const p = this.spray[i];
      p.life += dt;
      if (p.life > p.max || this.graph > 0.2) {
        this.spray.splice(i, 1);
        continue;
      }
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.vy += 0.018 * f;
      ctx.fillStyle = rgba(p.col, 0.7 * (1 - p.life / p.max));
      ctx.fillRect(p.x, p.y, 1.2, 1.2);
    }
    void t;
  }

  /** axes for the ridden-in chart: commits a day on a √ scale, months, seasons, this week's pushes */
  private drawChartAxes(id: string) {
    const ch = this.chart;
    const field = this.field;
    if (!ch || !field) return;
    const { ctx } = this;
    const pal = this.palette.rgb;
    const a = smooth(0.55, 1, this.ride);
    if (a < 0.01) return;
    const tr = field.trains.find((x) => x.project.id === id);
    ctx.font = '10.5px "JetBrains Mono Variable", ui-monospace, monospace';
    // y: √ scale ticks
    ctx.textAlign = 'right';
    const ticks = tr?.env ? [1, 2, 5, 10, 20, 50, 100].filter((v) => v <= field.scaleMax * 1.05) : [];
    for (const v of ticks) {
      const y = ch.base - Math.sqrt(v / field.scaleMax) * ch.height;
      ctx.fillStyle = rgba(pal.fg, 0.07 * a);
      ctx.fillRect(ch.x0, Math.round(y), ch.x1 - ch.x0, 1);
      ctx.fillStyle = rgba(pal.faint, a);
      ctx.fillText(String(v), ch.x0 - 8, y + 3.5);
    }
    ctx.fillStyle = rgba(pal.fg, 0.22 * a);
    ctx.fillRect(ch.x0, Math.round(ch.base), ch.x1 - ch.x0, 1);
    // x: months
    ctx.textAlign = 'left';
    const d = new Date(field.start);
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    for (let tm = m.getTime(); tm < field.end; ) {
      const u = (tm - field.start) / (field.end - field.start);
      const x = ch.x0 + u * (ch.x1 - ch.x0);
      ctx.fillStyle = rgba(pal.fg, 0.16 * a);
      ctx.fillRect(Math.round(x), ch.base, 1, 5);
      const dt = new Date(tm);
      const narrow = ch.x1 - ch.x0 < 640;
      if (!narrow || dt.getUTCMonth() % 2 === 0) {
        ctx.fillStyle = rgba(pal.faint, a);
        ctx.fillText(dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + (dt.getUTCMonth() === 0 && !narrow ? ` ${dt.getUTCFullYear()}` : ''), x + 3, ch.base + 15);
      }
      const nx = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1));
      tm = nx.getTime();
    }
    // the year's turning points: solstices and equinoxes
    for (const sm of this.seasons) {
      const u = (sm.t - field.start) / (field.end - field.start);
      const x = ch.x0 + u * (ch.x1 - ch.x0);
      ctx.fillStyle = rgba(pal.fg, 0.1 * a);
      ctx.fillRect(Math.round(x), ch.base - ch.height - 8, 1, ch.height + 8);
      if (ch.x1 - ch.x0 >= 640) {
        ctx.fillStyle = rgba(pal.faint, a);
        ctx.fillText(sm.name, x + 4, ch.base - ch.height - 2);
      } else {
        ctx.save();
        ctx.translate(x, ch.base - ch.height - 8);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = rgba(pal.ember, 0.8 * a);
        ctx.fillRect(-2, -2, 4, 4);
        ctx.restore();
      }
    }
    // the week's pushes: the live swells, landing on the end of the year
    if (tr?.project.repo) {
      const span = field.end - field.start;
      ctx.fillStyle = rgba(pal.ember, 0.9 * a);
      for (const p of this.pushes) {
        if (p.repo !== tr.project.repo) continue;
        const u = clamp((Date.parse(p.at) - field.start) / span, 0, 1.01);
        const x = ch.x0 + u * (ch.x1 - ch.x0);
        ctx.fillRect(x - 0.5, ch.base - 4 - Math.min(10, p.commits ?? 1) * 1.4, 1.5, 3 + Math.min(10, p.commits ?? 1) * 1.4);
      }
    }
    // hover crosshair
    if (this.chartHoverU != null && tr?.env) {
      const u = this.chartHoverU;
      const x = ch.x0 + u * (ch.x1 - ch.x0);
      const y = ch.base - this.envAt(tr, u) * ch.height;
      ctx.fillStyle = rgba(pal.fg, 0.35 * a);
      ctx.fillRect(Math.round(x), y, 1, ch.base - y);
      ctx.fillStyle = rgba(pal.routes[tr.project.route], a);
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  hoverU: number | null = null;

  private drawHoverAxis(id: string, sc: TrainScreen) {
    const field = this.field;
    const tr = field?.trains.find((x) => x.project.id === id);
    if (!field || !tr || sc.pts.length < 4) return;
    const { ctx } = this;
    const pal = this.palette.rgb;
    const a = Math.min(1, (this.lift[id] ?? 0) * 1.4);
    if (a < 0.05) return;
    const n = sc.pts.length / 2;
    const xAt = (u: number) => {
      const f = clamp(u, 0, 1) * (n - 1);
      const i = Math.floor(f);
      return sc.pts[2 * i] + ((sc.pts[2 * Math.min(i + 1, n - 1)] ?? 0) - sc.pts[2 * i]) * (f - i);
    };
    const yAt = (u: number) => {
      const f = clamp(u, 0, 1) * (n - 1);
      const i = Math.floor(f);
      return sc.pts[2 * i + 1] + ((sc.pts[2 * Math.min(i + 1, n - 1) + 1] ?? 0) - sc.pts[2 * i + 1]) * (f - i);
    };
    ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
    ctx.textAlign = 'left';
    const d = new Date(field.start);
    for (let tm = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); tm < field.end; ) {
      const u = (tm - field.start) / (field.end - field.start);
      const x = xAt(u);
      const dt = new Date(tm);
      ctx.fillStyle = rgba(pal.fg, 0.25 * a);
      ctx.fillRect(Math.round(x), sc.base + 3, 1, 4);
      const every = xAt(1) - xAt(0) < 640 ? 2 : 1;
      if (dt.getUTCMonth() % every === 0) {
        ctx.fillStyle = rgba(pal.faint, a);
        ctx.fillText(dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), x + 2, sc.base + 15);
      }
      tm = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1);
    }
    for (const sm of this.seasons) {
      const x = xAt((sm.t - field.start) / (field.end - field.start));
      ctx.save();
      ctx.translate(x, sc.base + 5);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = rgba(pal.ember, 0.8 * a);
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    }
    if (this.hoverU != null) {
      const x = xAt(this.hoverU);
      const y = yAt(this.hoverU);
      ctx.fillStyle = rgba(pal.fg, 0.3 * a);
      ctx.fillRect(Math.round(x), y, 1, Math.max(0, sc.base - y));
      ctx.fillStyle = rgba(pal.routes[tr.project.route], a);
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

}

/* ───────────── helpers ───────────── */

/** the ambient sea, exactly as the water shader computes it (for laying instruments on it) */
export function ambientHeight(x: number, z: number, t: number, ampK = 1, lenK = 1) {
  const Wv = [
    [0.06, 1.0, 71.0, 0.3],
    [-0.17, 1.0, 43.0, 0.16],
    [0.25, 1.0, 23.7, 0.045],
    [-0.35, 1.0, 13.3, 0.022],
    [0.6, 0.8, 8.1, 0.014],
    [-0.8, 0.6, 4.9, 0.01],
    [0.31, 1.0, 3.1, 0.006],
    [-0.42, 0.7, 1.9, 0.004],
  ];  const group = 0.55 + 0.45 * Math.sin((x * 0.021 + z * 0.013) * lenK + t * 0.07) * Math.sin(-x * 0.017 + z * 0.011 + 1.3);
  let h = 0;
  for (let i = 0; i < 8; i++) {
    const [dx0, dz0, lam, a] = Wv[i];
    const len = Math.hypot(dx0, dz0);
    const k = (2 * Math.PI) / (lam * lenK);
    const om = Math.sqrt(9.81 * k) * 0.8;
    h += a * ampK * (i < 2 ? 1 : group) * Math.sin(((dx0 / len) * x + (dz0 / len) * z) * k + om * t + i * 2.39);
  }
  return h;
}

/** a direction from altitude and azimuth (degrees), in the sea's world: +z west, +x north */
export function dirOf(alt: number, az: number): [number, number, number] {
  const a = ((az - 270) * Math.PI) / 180;
  const e = (alt * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}

/** where a direction (the sun, the moon) lands on screen, or null when it's behind you */
export function projectDir(c: Cam, d: [number, number, number]) {
  const s = Math.sin(c.pitch), co = Math.cos(c.pitch);
  const zc = d[2] * co - d[1] * s;
  if (zc < 0.05) return null;
  const yc = d[1] * co + d[2] * s;
  return { x: c.W / 2 + (c.f * d[0]) / zc, y: c.H / 2 - (c.f * yc) / zc };
}

export function rgba([r, g, b]: RGB, a: number) {
  return `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;
}

function mixPalette(a: Palette['rgb'], b: Palette['rgb'], t: number): Palette['rgb'] {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b) as (keyof Palette['rgb'])[]) {
    const va = a[k] as RGB | Record<string, RGB>;
    const vb = b[k] as RGB | Record<string, RGB>;
    if (Array.isArray(vb)) out[k] = mixRgb(va as RGB, vb, t);
    else out[k] = Object.fromEntries(Object.entries(vb).map(([kk, v]) => [kk, mixRgb((va as Record<string, RGB>)[kk] ?? v, v, t)]));
  }
  return out as Palette['rgb'];
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB;
}

function ago(ms: number) {
  return ms < 3_600_000 ? `${Math.max(1, Math.floor(ms / 60_000))}m` : ms < DAY ? `${Math.floor(ms / 3_600_000)}h` : `${Math.floor(ms / DAY)}d`;
}
