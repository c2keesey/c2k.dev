import * as React from 'react';
import OceanWindow from '@/components/home/OceanWindow';
import { applyPalette, clock, palette, type Palette } from '@/lib/daylight';
import { tideAt, tideLevel } from '@/lib/ocean';
import { PROJECTS } from '@/data/projects';
import { prefersReducedMotion } from '@/lib/scramble';
import { getLive, ACTIVITY, RHYTHM, TIDE } from './data';
import { camera, dirOf, project, projectPoint, swellZ, horizonFrac } from './camera';
import { sunPosition } from '@/lib/ocean';
import { moonPosition } from '@/lib/sky';
import { fmtHour } from './time';
import { scene, clamp } from './scene';
import { voyage } from './voyage';
import { WorldGL } from './world-gl';
import type { Activity } from '@/lib/live';
import type { TideData } from '@/lib/ocean';
import type { RhythmResponse } from '@/pages/api/rhythm';

/**
 * The page's sky and sea, behind everything, and the one place the palette is applied.
 * Reads the shared clock (real time + hour preview + scroll scrub) every frame.
 */
const ROUTE_OF_REPO: Record<string, string> = Object.fromEntries(PROJECTS.filter((p) => p.repo).map((p) => [p.repo!, p.route]));

const palCache = new Map<number, Palette>();
/** palettes are memoised per minute: the sun moves a quarter of a degree in that time */
export function paletteAt(t: number) {
  const k = Math.round(t / 60_000);
  let p = palCache.get(k);
  if (!p) {
    p = palette(k * 60_000);
    if (palCache.size > 3000) palCache.clear();
    palCache.set(k, p);
  }
  return p;
}

export default function World() {
  const glRef = React.useRef<HTMLCanvasElement>(null);
  const labelRef = React.useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = React.useState(false);

  React.useEffect(() => {
    const canvas = glRef.current;
    const labels = labelRef.current;
    if (!canvas || !labels) return;
    let world: WorldGL;
    try {
      world = new WorldGL(canvas);
    } catch {
      setFallback(true);
      // still own the palette, so the page keeps its hour
      const tick = () => applyPalette(paletteAt(clock.now()));
      tick();
      const id = window.setInterval(tick, 30_000);
      const off = clock.subscribe(tick);
      // no tilting camera without WebGL: the beach view just recedes under the almanac
      const fade = () => {
        const el = document.getElementById('world-fallback');
        if (el) el.style.opacity = String(1 - 0.8 * scene.descent);
      };
      voyage.listeners.add(fade);
      return () => {
        clearInterval(id);
        off();
        voyage.listeners.delete(fade);
      };
    }
    const lctx = labels.getContext('2d')!;
    scene.reduced = prefersReducedMotion();
    const tide = getLive<TideData>(...TIDE);
    const activity = getLive<Activity>(...ACTIVITY);
    const rhythm = getLive<RhythmResponse>(...RHYTHM);

    const derive = () => {
      // swells: every push of the last week
      scene.swells = (activity.data?.pushes ?? []).map((p) => ({
        at: Date.parse(p.at),
        weight: p.commits == null ? 0 : (Math.min(p.commits, 10) - 1) / 9,
        route: p.private ? null : ROUTE_OF_REPO[p.repo] ?? 'core',
        label: `${p.private ? 'private' : p.repo}${p.commits != null && p.commits > 1 ? ` ×${p.commits}` : ''}`,
      }));
      // spring/neap: the year's weekly commits across every public project, this week first
      const r = rhythm.data && 'projects' in rhythm.data ? rhythm.data : null;
      if (r) {
        const weeks = new Array(52).fill(0);
        for (const v of Object.values(r.projects)) {
          if (!v || !v.days.length) continue;
          for (let i = 0; i < v.days.length; i++) weeks[51 - Math.floor(i / 7)] += v.days[i];
        }
        const max = Math.max(1, ...weeks);
        weeks.forEach((n, i) => (scene.envelope[i] = Math.sqrt(n / max)));
      }
    };
    activity.subs.add(derive);
    rhythm.subs.add(derive);
    derive();

    let W = 0, H = 0;
    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 1.75);
      world.resize(W, H, dpr);
      labels.width = Math.round(W * dpr);
      labels.height = Math.round(H * dpr);
      labels.style.width = `${W}px`;
      labels.style.height = `${H}px`;
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (scene.reduced) frame(performance.now());
    };

    let last = -1;
    let lastApply = 0;
    let lastT = clock.now();
    let lastWall = performance.now();
    const ft: number[] = [];
    const frame = (now: number) => {
      const t = clock.now();
      // how fast is the clock being turned? (hours of sky per second of wall time)
      const dw = (now - lastWall) / 1000;
      if (dw > 0) {
        const rate = (t - lastT) / 3_600_000 / dw;
        scene.scrubRate += ((Math.abs(rate) < 0.01 ? 0 : rate) - scene.scrubRate) * 0.35;
      }
      lastT = t;
      lastWall = now;
      const p = paletteAt(t);
      // the CSS palette restyles the whole page, so while the scroll spins the clock it
      // updates at ~12Hz; the sky and sea (drawn from the palette directly) stay at full rate
      if (Math.abs(scene.scrubRate) < 0.3 || now - lastApply > 80) {
        applyPalette(p);
        lastApply = now;
      }
      const td = tide.data && 'extremes' in tide.data ? tide.data : null;
      const tn = td ? tideAt(td, t) : null;
      scene.tide = tn && td ? tideLevel(td, tn.ft) : null;
      world.render(p, now / 1000);
      drawLabels(p);
      // adapt resolution if this machine can't keep up
      if (last > 0) {
        ft.push(now - last);
        if (ft.length > 90) {
          const avg = ft.reduce((a, b) => a + b, 0) / ft.length;
          ft.length = 0;
          if (avg > 24 && world.scale > 0.55) {
            world.scale *= 0.8;
            resize();
          }
        }
      }
      last = now;
    };

    const ago = (ms: number) =>
      ms < 3_600_000 ? `${Math.max(1, Math.floor(ms / 60_000))}m` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)}h` : `${Math.floor(ms / 86_400_000)}d`;
    // the day's paths of the sun and moon across the sky, sampled every 10 minutes
    let pathKey = -1;
    let paths: { t: number; sun: [number, number, number]; sunAlt: number; moon: [number, number, number]; moonAlt: number }[] = [];
    function drawPaths(p: Palette, cam: NonNullable<typeof world.cam>, fade: number) {
      const key = Math.floor(p.t / 600_000);
      if (key !== pathKey) {
        pathKey = key;
        paths = [];
        for (let k = -72; k <= 72; k++) {
          const t = key * 600_000 + k * 600_000;
          const sp = sunPosition(t), mp = moonPosition(t);
          paths.push({ t, sun: dirOf(sp.alt, sp.az), sunAlt: sp.alt, moon: dirOf(mp.alt, mp.az), moonAlt: mp.alt });
        }
      }
      lctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
      lctx.textAlign = 'center';
      for (const [which, col, a] of [['sun', p.rgb.ember, 0.7], ['moon', p.rgb.muted, 0.55]] as const) {
        for (const q of paths) {
          const alt = which === 'sun' ? q.sunAlt : q.moonAlt;
          if (alt < 0.3) continue;
          const s = project(cam, which === 'sun' ? q.sun : q.moon);
          if (!s || s.x < -10 || s.x > W + 10 || s.y < -10) continue;
          const hour = q.t % 3_600_000 === 0;
          const past = q.t < p.t;
          lctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(past ? a * 0.5 : a) * fade * (hour ? 1 : 0.75)})`;
          lctx.beginPath();
          lctx.arc(s.x, s.y, hour ? 2.1 : 1.25, 0, Math.PI * 2);
          lctx.fill();
          if (hour && s.y > 24) lctx.fillText(fmtHour(q.t).padStart(2, '0'), s.x, s.y - 9);
        }
      }
    }

    function drawLabels(p: Palette) {
      lctx.clearRect(0, 0, W, H);
      const fade = clamp(1 - scene.descent * 3.5);
      if (fade <= 0 || !world.cam) return;
      const cam = world.cam;
      drawPaths(p, cam, fade);
      const hy = H * horizonFrac(W, H);
      const TRAVEL = 7 * 86_400_000;
      lctx.font = '11px "JetBrains Mono Variable", ui-monospace, monospace';
      lctx.textAlign = 'right';
      const cands = scene.swells
        .map((s) => {
          const age = p.t - s.at;
          if (age < 0 || age > TRAVEL) return null;
          const q = age / TRAVEL;
          const pt = projectPoint(cam, [0, 0, swellZ(q)]);
          if (!pt) return null;
          return { s, y: pt.y, score: (s.weight * 9 + 1) * (0.3 + q), age };
        })
        .filter((x): x is NonNullable<typeof x> => !!x)
        .sort((a, b) => b.score - a.score);
      const placed: number[] = [];
      const max = W < 700 ? 3 : 6;
      for (const c of cands) {
        if (placed.length >= max) break;
        if (c.y - hy < 18 || c.y > H - 10 || placed.some((y) => Math.abs(y - c.y) < 16)) continue;
        placed.push(c.y);
        const col = c.s.route ? p.rgb.routes[c.s.route] ?? p.rgb.ember : p.rgb.faint;
        lctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.8 * fade})`;
        lctx.fillText(`${c.s.label} ${ago(c.age)}`, W - 20, c.y - 7);
      }
    }

    let raf = 0;
    const loop = (now: number) => {
      frame(now);
      raf = requestAnimationFrame(loop);
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !scene.reduced) raf = requestAnimationFrame(loop);
    };
    let lastRipple = { x: -999, y: -999 };
    const onPointer = (e: PointerEvent) => {
      if (scene.reduced || e.pointerType === 'touch') return;
      const dx = e.clientX - lastRipple.x, dy = e.clientY - lastRipple.y;
      if (dx * dx + dy * dy < 50 * 50) return;
      lastRipple = { x: e.clientX, y: e.clientY };
      scene.ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
      if (scene.ripples.length > 8) scene.ripples.shift();
    };
    // reduced motion: draw when something actually changes, never on a loop
    const still = () => frame(performance.now());
    const offClock = clock.subscribe(() => scene.reduced && still());
    const stillTimer = scene.reduced ? window.setInterval(still, 30_000) : 0;
    const onScrollStill = () => scene.reduced && requestAnimationFrame(still);

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('scroll', onScrollStill, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    if (scene.reduced) still();
    else raf = requestAnimationFrame(loop);
    (window as unknown as { __world: WorldGL }).__world = world;
    if (import.meta.env.DEV) (window as unknown as { __scene: typeof scene }).__scene = scene;

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(stillTimer);
      offClock();
      activity.subs.delete(derive);
      rhythm.subs.delete(derive);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('scroll', onScrollStill);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <>
      {fallback ? (
        <div id="world-fallback" className="pointer-events-none fixed inset-0 -z-20">
          <OceanWindow swells />
        </div>
      ) : (
        <canvas ref={glRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20" />
      )}
      <canvas ref={labelRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />
    </>
  );
}
