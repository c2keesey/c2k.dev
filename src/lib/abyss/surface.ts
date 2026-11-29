/**
 * The view west from Ocean Beach, above the water: real sun and moon over the horizon,
 * stars when it's actually dark, the shoreline riding the real tide, and every push of the
 * last seven days as a swell travelling in (thickness from its commits, seven days from
 * horizon to shore). Drawn as line art, under a sky whose colour is the hour's.
 *
 * `lower` takes the camera down toward the water for the dive: the horizon settles to the
 * middle of the frame and the near swells loom.
 */
import { PROJECTS } from '@/data/projects';
import type { ActivityPush } from '@/lib/live';
import { tideAt, tideLevel, type TideData } from '@/lib/ocean';
import type { RGB } from './color';
import { rgba } from './creatures';
import type { Sky } from './sky';

export interface SurfaceColors {
  fg: RGB;
  zenith: RGB;
  horizon: RGB;
  sun: RGB;
  ember: RGB;
  pink: RGB;
  primary: RGB;
  sea: RGB;
  routes: Record<string, RGB>;
  dark: boolean; // light ink on dark sky
}

interface Star { x: number; y: number; r: number; a: number; speed: number; phase: number }
interface Ripple { x: number; y: number; t0: number }

const ROUTE_OF_REPO: Record<string, string> = Object.fromEntries(PROJECTS.filter((p) => p.repo).map((p) => [p.repo!, p.route]));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Surface {
  private ctx: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  private stars: Star[] = [];
  private ripples: Ripple[] = [];
  private last = { x: -999, y: -999 };
  private shore = 0.5;
  hy = 0;

  constructor(private canvas: HTMLCanvasElement, private dpr: number) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(w: number, h: number) {
    this.W = w;
    this.H = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const sh = h * 0.64;
    this.stars = Array.from({ length: Math.round((w * sh) / 6000) }, () => {
      const y = rnd() * sh * 0.96;
      return { x: rnd() * w, y, r: rnd() < 0.08 ? 1.6 : 1, a: (0.12 + rnd() * 0.4) * (0.4 + 0.6 * (1 - y / sh)), speed: 0.3 + rnd() * 1.2, phase: rnd() * 6.28 };
    });
  }

  pointer(x: number, y: number, now: number) {
    if (y < this.hy + 8) return;
    const dx = x - this.last.x, dy = y - this.last.y;
    if (dx * dx + dy * dy < 2500) return;
    this.last = { x, y };
    this.ripples.push({ x, y, t0: now });
    if (this.ripples.length > 14) this.ripples.shift();
  }

  draw(now: number, sky: Sky, C: SurfaceColors, opt: { lower: number; pushes: ActivityPush[]; tide: TideData | null; motion: boolean; fade: number }) {
    const ctx = this.ctx;
    const { W, H } = this;
    const t = opt.motion ? now / 1000 : 0;
    const wall = sky.t;
    const lower = opt.lower;
    const narrow = W < 700;
    const hy = H * ((narrow ? 0.66 : 0.62) * (1 - lower) + 0.5 * lower);
    this.hy = hy;
    ctx.clearRect(0, 0, W, H);
    if (opt.fade <= 0.001) return;
    ctx.globalAlpha = opt.fade;

    // ── sky: the hour's colour, deepening upward ──
    const sg = ctx.createLinearGradient(0, 0, 0, hy);
    sg.addColorStop(0, rgba(C.zenith, 1));
    sg.addColorStop(1, rgba(C.horizon, 1));
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, hy + 1);

    const pxPerDeg = W / 110;
    const { alt, az } = sky.sun;
    const sx = W * (0.5 + (az - 270) / 110);
    const inView = sx > -W * 0.3 && sx < W * 1.3;
    const glow = inView ? Math.exp(-((alt + 1.5) ** 2) / (2 * 6 ** 2)) : 0;
    const dark = clamp((-alt - 4) / 10, 0, 1);

    if (glow > 0.01) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, hy);
      ctx.clip();
      ctx.translate(sx, hy);
      ctx.scale(1.9, 1);
      const r = Math.max(W, H) * 0.55;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, rgba(C.ember, 0.38 * glow));
      g.addColorStop(0.28, rgba(C.pink, 0.18 * glow));
      g.addColorStop(0.62, rgba(C.primary, 0.08 * glow));
      g.addColorStop(1, rgba(C.primary, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, 2 * r, r);
      ctx.restore();
    }
    if (dark > 0 && C.dark) {
      for (const s of this.stars) {
        if (s.y > hy - 4) continue;
        const tw = opt.motion ? 0.65 + 0.35 * Math.sin(t * s.speed + s.phase) : 1;
        ctx.fillStyle = rgba(C.fg, s.a * dark * tw);
        ctx.fillRect(s.x, s.y * (hy / (H * 0.62)), s.r, s.r);
      }
    }
    // the moon, lit on its real side, when it's above the western horizon
    const m = sky.moon;
    const mx = W * (0.5 + (m.az - 270) / 110);
    if (m.alt > -1 && m.alt < 60 && mx > -40 && mx < W + 40) {
      const my = hy - m.alt * pxPerDeg;
      const rad = 7;
      const halo = ctx.createRadialGradient(mx, my, 0, mx, my, rad * 7);
      halo.addColorStop(0, rgba(C.fg, 0.12 * m.fraction * (C.dark ? 1 : 0.4)));
      halo.addColorStop(1, rgba(C.fg, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(mx - rad * 7, my - rad * 7, rad * 14, rad * 14);
      ctx.fillStyle = rgba(C.fg, C.dark ? 0.85 : 0.5);
      ctx.beginPath();
      // waxing: lit on the right (west side, toward the sun's set); terminator as an ellipse
      const waxing = m.phase < 0.5;
      const k = Math.cos(m.fraction * Math.PI); // 1 new → -1 full
      ctx.arc(mx, my, rad, -Math.PI / 2, Math.PI / 2, !waxing);
      ctx.ellipse(mx, my, Math.abs(k) * rad, rad, 0, Math.PI / 2, -Math.PI / 2, waxing ? k > 0 : k < 0);
      ctx.fill();
    }
    // the sun, when it's up and in the window
    if (inView && alt > -1 && alt < 40) {
      const sy = hy - alt * pxPerDeg;
      const rad = 5;
      const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad * 10);
      halo.addColorStop(0, rgba(C.sun, 0.22));
      halo.addColorStop(1, rgba(C.sun, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(sx - rad * 10, sy - rad * 10, rad * 20, rad * 20);
      ctx.fillStyle = rgba(C.sun, 0.9);
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── the sea ──
    const seaG = ctx.createLinearGradient(0, hy, 0, H);
    seaG.addColorStop(0, rgba(C.sea, 1));
    seaG.addColorStop(1, rgba(C.zenith, 1));
    ctx.fillStyle = seaG;
    ctx.fillRect(0, hy, W, H - hy);
    ctx.fillStyle = rgba(C.fg, 0.12 + 0.25 * glow);
    ctx.fillRect(0, hy, W, 1);

    const tideNow = opt.tide ? tideAt(opt.tide, wall) : null;
    const target = tideNow && opt.tide ? tideLevel(opt.tide, tideNow.ft) : 0.5;
    this.shore += (target - this.shore) * 0.02;
    const shoreY = H * (0.985 - 0.1 * this.shore) + lower * H * 0.4;
    const glitter = inView ? clamp(glow * 1.2 + (alt > 0 ? clamp(1 - alt / 30, 0, 1) * 0.5 : 0), 0, 1) : 0;
    const N = 34;
    const step = narrow ? 6 : 8;
    const loom = 1 + 2.6 * lower;
    const yOf = (d: number) => hy + (H - hy) * d ** (1.9 + 1.4 * lower);
    const base0 = C.dark ? 1 : 1.25;

    for (let k = 1; k <= N; k++) {
      const d = k / N;
      const y0 = yOf(d);
      if (y0 > shoreY) break;
      const a = (0.5 + 7 * d ** 1.6) * loom;
      const scale = 0.12 + d;
      const base = (0.045 + 0.12 * d) * base0;
      const gw = W * (0.04 + 0.18 * d);
      const grad = ctx.createLinearGradient(sx - gw, 0, sx + gw, 0);
      grad.addColorStop(0, rgba(C.fg, base));
      grad.addColorStop(0.5, glitter > 0.02 ? rgba(C.ember, base + 0.45 * glitter * (1 - d * 0.5)) : rgba(C.fg, base));
      grad.addColorStop(1, rgba(C.fg, base));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -step; x <= W + step; x += step) {
        let y = y0 + a * (0.6 * Math.sin((x * 0.011) / scale + t * 0.55 + k * 0.7) + 0.4 * Math.sin((x * 0.023) / scale - t * 0.32 + k * 1.9));
        for (const rp of this.ripples) {
          const age = (now - rp.t0) / 1000;
          const rr = age * 140;
          const dx = x - rp.x, dy = (y0 - rp.y) * 3;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const fall = Math.exp(-((dist - rr) ** 2) / 600) * Math.max(0, 1 - age / 2.6);
          y += fall * 6 * (0.4 + d) * Math.sin(dist * 0.08 - age * 6);
        }
        x === -step ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // ── swells: every push from the last week, travelling in ──
    const TRAVEL = 7 * 86_400_000;
    const FOAM = 90 * 60_000;
    const weight = (c: number | null) => (c == null ? 0 : Math.min(c, 10) - 1) / 9;
    const ago = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.floor(ms / 60_000))}m` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)}h` : `${Math.floor(ms / 86_400_000)}d`);
    const labels: { score: number; y: number; text: string; col: RGB }[] = [];
    for (const p of opt.pushes) {
      const age = Date.now() - Date.parse(p.at);
      if (age < 0 || age > TRAVEL + FOAM) continue;
      const col = p.private ? C.fg : (C.routes[ROUTE_OF_REPO[p.repo]] ?? C.ember);
      const w = weight(p.commits);
      if (age > TRAVEL) {
        if (lower > 0.5) continue;
        const f = 1 - (age - TRAVEL) / FOAM;
        ctx.fillStyle = rgba(col, (0.2 + 0.25 * w) * f);
        const gap = 23 - 10 * w;
        for (let x = (Date.parse(p.at) / 7919) % gap; x < W; x += gap) {
          const fy = shoreY + swash(t) - 4 - 6 * Math.abs(Math.sin(x * 0.07 + age / 4e5));
          ctx.fillRect(x, fy, 2 + (4 + 4 * w) * Math.abs(Math.sin(x * 0.31)), 1);
        }
        continue;
      }
      const prog = age / TRAVEL;
      const y0 = hy + (shoreY - hy) * prog ** 1.6;
      const d = (y0 - hy) / (H - hy);
      const a = (0.5 + 7 * d ** 1.6) * (1.2 + 0.6 * w) * loom;
      const scale = 0.12 + d;
      const k = d * N;
      const curl = prog > 0.985 ? (prog - 0.985) / 0.015 : 0;
      ctx.strokeStyle = rgba(col, (0.03 + 0.28 * d + 0.12 * w) * (C.dark ? 1 : 1.4) * (1 - 0.55 * lower));
      ctx.lineWidth = (0.5 + 1.1 * d ** 0.8) * (1 + 2.4 * w);
      ctx.beginPath();
      let labelY = y0;
      for (let x = -step; x <= W + step; x += step) {
        const y = y0 - curl * (3 + 4 * w) + a * (0.6 * Math.sin((x * 0.011) / scale + t * 0.55 + k * 0.7) + 0.4 * Math.sin((x * 0.023) / scale - t * 0.32 + k * 1.9));
        if (x <= W - 20) labelY = y;
        x === -step ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
      const n = p.commits;
      labels.push({ score: (n ?? 0.5) * (0.3 + d), y: labelY, col, text: `${p.private ? 'private' : p.repo}${n != null && n > 1 ? ` ×${n}` : ''} ${ago(age)}` });
    }
    ctx.lineWidth = 1;
    if (lower < 0.3) {
      ctx.font = '11px "JetBrains Mono Variable", ui-monospace, monospace';
      ctx.textAlign = 'right';
      const maxLabels = narrow ? 3 : 6;
      const placed: number[] = [];
      for (const l of labels.sort((p, q) => q.score - p.score)) {
        if (placed.length >= maxLabels) break;
        if (l.y - hy < 18 || placed.some((y) => Math.abs(y - l.y) < 16)) continue;
        placed.push(l.y);
        ctx.fillStyle = rgba(l.col, 0.8 * (1 - lower / 0.3));
        ctx.fillText(l.text, W - (narrow ? 14 : 84), l.y - 7);
      }
    }

    // shoreline: the swash runs up and back on an ~11s set, riding the tide
    if (shoreY < H + 10) {
      const sw = opt.motion ? swash(t) : 0;
      ctx.strokeStyle = rgba(C.fg, 0.22);
      ctx.beginPath();
      for (let x = -step; x <= W + step; x += step) {
        const y = shoreY + sw + 3 * Math.sin(x * 0.006 + t * 0.2) + 2 * Math.sin(x * 0.017 - t * 0.5);
        x === -step ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    while (this.ripples.length && now - this.ripples[0].t0 > 2600) this.ripples.shift();
    ctx.globalAlpha = 1;
  }
}

function swash(t: number) {
  return Math.sin(t * ((2 * Math.PI) / 11)) * 8 + Math.sin(t * 0.9) * 2;
}
