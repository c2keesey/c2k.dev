import * as React from 'react';
import { useLive } from '@/hooks/use-live';
import type { Activity, ActivityPush } from '@/lib/live';
import { PROJECTS } from '@/data/projects';
import { sunPosition, tideAt, tideLevel, type TideData } from '@/lib/ocean';
import { getPalette, lchToRgb, mixLch, onPalette, skyLch, startDaylight, worldNow, type Palette, type RGB } from '@/lib/daylight';
import { DIVE, onDescent } from '@/lib/descent';
import OceanWindow from '@/components/home/OceanWindow';
import { MAX_SETS, SurfaceGL, meniscus, type SetWave, type SurfaceCam, type V3 } from './surface-gl';

/**
 * Above the water: the view west from the Outer Sunset, as a real sea under the real sky.
 *
 * Nothing in it is invented. The sun and moon sit where they are over Ocean Beach right
 * now and light the water; stars come out when it is dark; the shoreline rides the NOAA
 * tide. Every push of the last seven days is out there as a set of waves: it appears at
 * the horizon when it's pushed and reaches the shore seven days later, as tall as the
 * commits it carried. Private work rides in unnamed and uncoloured.
 *
 * It is also the top of the dive. Scrolling past home takes the camera out past the
 * break and down to the water, then the waterline climbs the lens. Below that line the
 * canvas is clear, and the water column (the seafloor's canvas, underneath) shows through.
 *
 * Without WebGL2 the same view is drawn as lines (OceanWindow).
 */
export default function Surface() {
  const glRef = React.useRef<HTMLCanvasElement>(null);
  const inkRef = React.useRef<HTMLCanvasElement>(null);
  const [lines, setLines] = React.useState(() => typeof location !== 'undefined' && new URLSearchParams(location.search).has('lines'));
  const { data: tide } = useLive<TideData>('/api/tide', 30 * 60_000);
  const tideRef = React.useRef<TideData | null>(null);
  tideRef.current = tide && 'extremes' in tide ? tide : null;
  const { data: activity } = useLive<Activity>('/api/activity', 5 * 60_000);
  const pushRef = React.useRef<ActivityPush[]>([]);
  pushRef.current = activity?.pushes ?? [];
  const kick = React.useRef<() => void>(() => {});
  React.useEffect(() => kick.current(), [activity, tide]);

  React.useEffect(() => {
    if (lines) return;
    const canvas = glRef.current, ink = inkRef.current;
    if (!canvas || !ink) return;
    const sea = SurfaceGL.create(canvas);
    const ctx = ink.getContext('2d');
    if (!sea || !ctx) {
      setLines(true);
      return;
    }
    startDaylight();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const native = Math.min(window.devicePixelRatio || 1, 2);
    let dprScale = 1;
    let W = 0, H = 0;
    let d = 0;
    let raf = 0;
    let stopped = false;
    let shore = 0.5;
    let look = readLook(getPalette());
    let pushZ: (prog: number) => number = () => 100;
    let sets: SeaSet[] = [];
    let setsFrom: ActivityPush[] | null = null;
    const sun = { at: 0, alt: 0, az: 0 };

    const resize = () => {
      W = document.documentElement.clientWidth;
      H = window.innerHeight;
      const dpr = Math.max(1, native * dprScale);
      sea.resize(W, H, dpr);
      const idpr = native;
      ink.width = Math.round(W * idpr);
      ink.height = Math.round(H * idpr);
      ctx.setTransform(idpr, 0, 0, idpr, 0, 0);
      // a set sits where the home page has always drawn a push: horizon to shore over
      // seven days, as seen from the beach; then it is fixed in the world
      const home = camOf(homePose(W, H), W, H);
      const hy = horizonY(home);
      const shoreY = H * 0.94;
      const table: number[] = [];
      for (let i = 0; i <= 64; i++) table.push(depthAtRow(home, Math.min(shoreY, hy + 2 + (shoreY - hy - 2) * (i / 64) ** 1.6)));
      pushZ = (prog) => {
        const f = clamp(prog, 0, 1) * 64;
        const i = Math.min(63, Math.floor(f));
        return table[i] + (table[i + 1] - table[i]) * (f - i);
      };
      if (reduced || stopped) draw(performance.now());
    };

    function draw(now: number) {
      const t = reduced ? 0 : now / 1000;
      const wall = worldNow();
      const real = Date.now();
      if (Math.abs(wall - sun.at) > 20_000) Object.assign(sun, { at: wall, ...sunPosition(wall) });
      const p = look.p;

      // the dive: out past the break and down to the water, then the lens goes under
      const out = smooth(0, DIVE.under, d);
      const low = smooth(0.02, DIVE.wet + 0.03, d);
      const home = homePose(W, H);
      const pose = { z: home.z + 52 * out ** 1.4, h: home.h + (0.42 - home.h) * low, pitch: home.pitch + (0.035 - home.pitch) * smooth(0, DIVE.wet, d) };
      // the lens floats: down at the water it rides the swell instead of being buried by it,
      // and the sea eases as you go out past the break so there is a horizon to go under
      const calm = 1 - 0.6 * smooth(0.03, DIVE.wet, d);
      const seaAmp = (1 + 0.5 * out) * calm;
      const seaLen = 1 + 0.5 * out;
      pose.h += smooth(0.05, DIVE.wet, d) * swellAt(pose.z, t, seaAmp, seaLen);
      const c = camOf(pose, W, H);
      const hy = horizonY(c);
      const wl = d > DIVE.wet ? H * (1 - smooth(DIVE.wet, DIVE.under, d)) - 8 : H + 200;

      const tideNow = tideRef.current ? tideAt(tideRef.current, wall) : null;
      shore += ((tideNow && tideRef.current ? tideLevel(tideRef.current, tideNow.ft) : 0.5) - shore) * 0.03;
      const swash = reduced ? 0 : Math.sin(t * ((2 * Math.PI) / 11)) * 0.35 + Math.sin(t * 0.9) * 0.08;
      const shoreZ = (0.5 - shore) * 0.6 + swash;

      if (setsFrom !== pushRef.current) {
        setsFrom = pushRef.current;
        sets = gatherSets(setsFrom);
      }
      const waves: SetWave[] = [];
      const labels: { score: number; y: number; text: string; col: RGB }[] = [];
      for (const s of sets) {
        const age = real - s.at;
        if (age < 0 || age > TRAVEL) continue;
        const z = pushZ(age / TRAVEL);
        const w = s.commits == null ? 0.1 : clamp(Math.log1p(s.commits) / Math.log1p(40), 0.08, 1);
        const route = s.private ? null : ROUTE_OF_REPO[s.repo];
        const col = route ? (p.rgb[`route-${route}`] as RGB) : s.private ? (p.rgb.foreground as RGB) : (p.rgb.ember as RGB);
        waves.push({ z, amp: (0.14 + 0.46 * w) * (1 + 0.4 * out) * calm, w: Math.max(2.4, z * 0.075) * (0.8 + 0.5 * w), weight: w, col: v3(col), tint: s.private ? 0 : 1 });
        const ly = rowOf(c, z);
        if (ly != null && ly > hy + 16 && ly < H - 40) {
          labels.push({
            score: (s.commits ?? 0.5) * (0.3 + (ly - hy) / H),
            y: ly,
            col: s.private ? (p.rgb['muted-foreground'] as RGB) : col,
            text: `${s.repo}${!(s.private && s.repo === 'private') && s.commits != null && s.commits > 1 ? ` ×${s.commits}` : ''} ${ago(age)}`,
          });
        }
      }
      // the biggest sets are the ones the water has room for
      waves.sort((a, b) => b.weight - a.weight);

      const sunDir = dirOf(sun.alt, sun.az);
      const lowSun = clamp(1 - sunDir[1] * 3, 0, 1);
      const moonUp = p.moon.alt > 0 && !p.light;
      sea!.render({
        cam: c,
        time: t,
        seaAmp,
        seaLen,
        sky: look.sky,
        elTop: 0.58 * (Math.atan((0.5 * H) / c.f) - home.pitch),
        glow: p.glow * (p.light ? 0.75 : 1),
        glowCols: look.glow,
        body: look.body,
        sand: look.sand,
        foam: look.foam,
        ink: look.ink,
        dark: !p.light,
        night: p.dark,
        sunDir,
        sunCol: p.light ? look.sunDay : [1, 1 - 0.3 * lowSun, 1 - 0.6 * lowSun],
        sunInt: sun.alt > -1 ? clamp((sun.alt + 1) / 4, 0, 1) * (p.light ? 0.6 : 0.8) : 0,
        moonDir: dirOf(p.moon.alt, p.moon.az),
        moonInt: moonUp ? p.moon.fraction * 0.9 : 0,
        moonFrac: p.moon.fraction,
        moonWaxing: p.moon.waxing,
        shoreZ,
        sets: waves.slice(0, MAX_SETS),
        waterline: wl,
      });

      // ── ink: the names of the sets, and the water's edge on the lens ──
      ctx!.clearRect(0, 0, W, H);
      const labelAlpha = 1 - smooth(0.01, 0.07, d);
      if (labelAlpha > 0.02) {
        ctx!.font = '11px "JetBrains Mono Variable", ui-monospace, monospace';
        ctx!.textAlign = 'right';
        ctx!.textBaseline = 'alphabetic';
        const placed: number[] = [];
        const max = W < 700 ? 3 : 6;
        const right = W - (W < 700 ? 14 : 22);
        for (const l of labels.sort((a, b) => b.score - a.score)) {
          if (placed.length >= max) break;
          if (placed.some((y) => Math.abs(y - l.y) < 19)) continue;
          placed.push(l.y);
          // a plate of the page's colour: the water behind it changes with every hour
          const tw = ctx!.measureText(l.text).width;
          ctx!.fillStyle = rgba(look.bg, 0.72 * labelAlpha);
          roundRect(ctx!, right - tw - 6, l.y - 19, tw + 12, 17, 3);
          ctx!.fill();
          ctx!.fillStyle = rgba(l.col, labelAlpha);
          ctx!.fillText(l.text, right, l.y - 7);
          // a tick from the plate down to its crest
          ctx!.fillStyle = rgba(l.col, 0.5 * labelAlpha);
          ctx!.fillRect(right + 8, l.y - 11, 1, 11);
        }
      }
      if (wl < H + 20 && wl > -30) {
        const lift = smooth(DIVE.wet, DIVE.wet + 0.02, d) * (1 - smooth(DIVE.under - 0.025, DIVE.under, d));
        ctx!.lineWidth = 2;
        ctx!.strokeStyle = rgba(mixRgb(look.fg, look.horizon, 0.45), 0.6 * lift);
        ctx!.beginPath();
        for (let x = -8; x <= W + 8; x += 8) {
          const y = wl + meniscus(x, t, W);
          x === -8 ? ctx!.moveTo(x, y) : ctx!.lineTo(x, y);
        }
        ctx!.stroke();
        // the thin lens of water hanging under the line
        const band = ctx!.createLinearGradient(0, wl - 4, 0, wl + 34);
        band.addColorStop(0, rgba(look.horizon, 0));
        band.addColorStop(0.2, rgba(mixRgb(look.horizon, look.fg, 0.25), 0.26 * lift));
        band.addColorStop(1, rgba(look.water, 0));
        ctx!.fillStyle = band;
        ctx!.fillRect(0, wl - 4, W, 38);
      }
    }

    // adaptive resolution: when frames run long the sea renders at a lower pixel density
    let avg = 16, frames = 0, last = 0;
    const loop = (now: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      draw(now);
      const dt = now - (last || now);
      last = now;
      if (dt > 0 && dt < 200) avg = avg * 0.95 + dt * 0.05;
      if (++frames > 90) {
        frames = 0;
        if (avg > 21 && native * dprScale > 1.01) {
          dprScale = Math.max(1 / native, dprScale - 0.25);
          resize();
        } else if (avg < 9 && dprScale < 1) {
          dprScale = Math.min(1, dprScale + 0.25);
          resize();
        }
      }
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!reduced && !stopped && !document.hidden) raf = requestAnimationFrame(loop);
    };
    kick.current = () => {
      if (reduced && !stopped) draw(performance.now());
    };

    const offPalette = onPalette((p) => {
      look = readLook(p);
      sun.at = 0;
      if (reduced && !stopped) draw(performance.now());
    });
    const offDescent = onDescent((v) => {
      d = v;
      // fully under: nothing of the surface left to draw
      if (d >= DIVE.under) {
        if (!stopped) {
          stopped = true;
          cancelAnimationFrame(raf);
          sea.clear();
          ctx.clearRect(0, 0, W, H);
          canvas.style.visibility = ink.style.visibility = 'hidden';
        }
      } else {
        if (stopped) {
          stopped = false;
          canvas.style.visibility = ink.style.visibility = '';
          start();
        }
        if (reduced) draw(performance.now());
      }
    });

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', start);
    if (reduced) draw(performance.now());
    start();
    return () => {
      cancelAnimationFrame(raf);
      stopped = true;
      offPalette();
      offDescent();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', start);
      kick.current = () => {};
    };
  }, [lines]);

  if (lines) return <OceanWindow swells dive />;
  return (
    <>
      <canvas ref={glRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />
      <canvas ref={inkRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />
    </>
  );
}

/* ───────────── sets ───────────── */

const TRAVEL = 7 * 86_400_000;
const ROUTE_OF_REPO: Record<string, string> = Object.fromEntries(PROJECTS.filter((p) => p.repo).map((p) => [p.repo!, p.route]));

interface SeaSet {
  repo: string;
  private: boolean;
  /** when its newest push landed */
  at: number;
  /** commits it carried; null when GitHub couldn't count any of its pushes */
  commits: number | null;
}

/**
 * Pushes to the same repo less than two hours apart travel as one set, the way waves
 * do: a working session arrives together. Its height is the commits it carried.
 */
export function gatherSets(pushes: ActivityPush[]): SeaSet[] {
  const by = new Map<string, ActivityPush[]>();
  for (const p of pushes) {
    const k = p.private && p.repo === 'private' ? 'private' : p.repo;
    (by.get(k) ?? by.set(k, []).get(k)!).push(p);
  }
  const out: SeaSet[] = [];
  for (const list of by.values()) {
    list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    let cur: SeaSet | null = null;
    let prev = 0;
    for (const p of list) {
      const at = Date.parse(p.at);
      if (!cur || prev - at > 2 * 3_600_000) {
        cur = { repo: p.repo, private: p.private, at, commits: p.commits };
        out.push(cur);
      } else if (p.commits != null) cur.commits = (cur.commits ?? 0) + p.commits;
      prev = at;
    }
  }
  return out;
}

/* ───────────── the camera: metres, z out to sea, y up ───────────── */

interface Pose { z: number; h: number; pitch: number }

const focal = (W: number, H: number) => Math.max(H, W * 0.55);
const camOf = (p: Pose, W: number, H: number): SurfaceCam => ({ ...p, f: focal(W, H), W, H });
const horizonY = (c: SurfaceCam) => c.H / 2 - c.f * Math.tan(c.pitch);

/** from the sand, the horizon a little below the middle of the screen */
function homePose(W: number, H: number): Pose {
  const horizon = W < 700 ? 0.66 : 0.62;
  return { z: -3.4, h: 2, pitch: Math.atan(((0.5 - horizon) * H) / focal(W, H)) };
}

/** height of the long swell under the lens: the first two waves of ambient() in surface-gl */
function swellAt(z: number, t: number, amp: number, len: number) {
  let h = 0;
  const W = [[0.06, 1, 71, 0.26], [-0.17, 1, 43, 0.13]];
  W.forEach(([dx, dz, wl, a], i) => {
    const k = (2 * Math.PI) / (wl * len);
    h += a * amp * Math.sin((dz / Math.hypot(dx, dz)) * z * k + Math.sqrt(9.81 * k) * 0.8 * t + i * 2.39);
  });
  return h;
}

/** the water distance (z) seen at screen row sy */
function depthAtRow(c: SurfaceCam, sy: number) {
  const v = (c.H / 2 - sy) / c.f;
  const s = Math.sin(c.pitch), co = Math.cos(c.pitch);
  const dirY = -s + v * co;
  if (dirY >= 0) return 9000;
  return Math.min(9000, c.z + (-c.h / dirY) * (co + v * s));
}

/** the screen row of the water at distance z, or null when it's behind the camera */
function rowOf(c: SurfaceCam, z: number) {
  const s = Math.sin(c.pitch), co = Math.cos(c.pitch);
  const dz = z - c.z;
  const zc = dz * co + c.h * s;
  if (zc < 0.5) return null;
  return c.H / 2 - (c.f * (-c.h * co + dz * s)) / zc;
}

/** a direction from altitude and azimuth (degrees), in the sea's world: +z west, +x north */
function dirOf(alt: number, az: number): V3 {
  const a = ((az - 270) * Math.PI) / 180;
  const e = (alt * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
}

/* ───────────── colour ───────────── */

const v3 = (c: RGB): V3 => [c[0] / 255, c[1] / 255, c[2] / 255];

/** This hour's colours for the sea, from the daylight engine. */
function readLook(p: Palette) {
  const day = p.light;
  const body = lchToRgb(mixLch(p.lch.water, p.lch.deep, day ? 0.42 : 0.7));
  return {
    p,
    sky: [0, 1, 2, 3, 4].map((i) => v3(lchToRgb(skyLch(p, (0.58 * i) / 4)))),
    glow: [v3(p.rgb.ember as RGB), v3(p.rgb['dusk-pink'] as RGB), v3(p.rgb.primary as RGB)] as [V3, V3, V3],
    body: v3(day ? body : (body.map((x) => Math.min(255, x * 1.25)) as RGB)),
    sand: v3(lchToRgb(mixLch(p.lch.background, p.lch.deep, day ? 0.3 : 0.45))),
    foam: day ? ([1, 1, 1] as V3) : v3((p.rgb.foreground as RGB).map((x) => x * 0.82) as RGB),
    ink: v3(p.rgb.foreground as RGB),
    sunDay: v3(lchToRgb([0.8, 0.16, 62])),
    bg: p.rgb.background as RGB,
    fg: p.rgb.foreground as RGB,
    horizon: p.rgb.horizon as RGB,
    water: p.rgb.water as RGB,
  };
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB;
}
const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function smooth(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function ago(ms: number) {
  return ms < 3_600_000 ? `${Math.max(1, Math.floor(ms / 60_000))}m` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)}h` : `${Math.floor(ms / 86_400_000)}d`;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
