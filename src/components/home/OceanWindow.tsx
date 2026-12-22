import * as React from 'react';
import { useLive } from '@/hooks/use-live';
import type { Activity, ActivityPush } from '@/lib/live';
import { PROJECTS } from '@/data/projects';
import { moonPosition, sunPosition, tideAt, tideLevel, type TideData } from '@/lib/ocean';
import { getPalette, onPalette, worldNow, type Palette } from '@/lib/daylight';
import { DIVE, onDescent } from '@/lib/descent';

/**
 * The view west from the Outer Sunset, drawn as line art: what the page shows above the
 * water when WebGL2 isn't there (see sea/Surface.tsx for the sea itself).
 *
 * Nothing in it is invented. The sun sits where it actually is over Ocean Beach right
 * now (computed, so it never needs the network); its glow is the site's sunset gradient,
 * which only shows up when the real sun is near the horizon. Stars come out when it's
 * actually dark. The shoreline rides the real tide (NOAA predictions); if the tide can't
 * be fetched, the shore sits at mid-tide and stops moving with it. The swell itself is
 * periodic, waves inside sets inside tides. Your cursor leaves ripples on the water.
 *
 * It is also the first half of the dive. As the page scrolls past home the view tips
 * down to the water, the surface goes glassy, and the waterline crosses the lens from
 * the bottom of the screen to the top. Below that line this canvas is clear, and the
 * seafloor's WebGL canvas underneath shows through.
 */
export default function OceanWindow({ swells = false, dive = false }: { swells?: boolean; dive?: boolean }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const { data: tide } = useLive<TideData>('/api/tide', 30 * 60_000);
  const tideRef = React.useRef<TideData | null>(null);
  tideRef.current = tide && 'extremes' in tide ? tide : null;
  const { data: activity } = useLive<Activity>(swells ? '/api/activity' : '', 5 * 60_000);
  const pushRef = React.useRef<ActivityPush[]>([]);
  pushRef.current = swells ? activity?.pushes ?? [] : [];

  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0, H = 0;
    let colors = readColors(getPalette());
    let d = 0;
    let stopped = false;
    let stars: Star[] = [];
    const ripples: Ripple[] = [];
    let lastPointer = { x: -999, y: -999 };
    let raf = 0;
    let shore = 0.5; // smoothed tide level
    const sunCache = { at: 0, alt: 0, az: 0 };

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = makeStars(W, H * horizonFrac(W));
      if (reduced) draw(performance.now());
    };

    const offPalette = onPalette((p) => {
      colors = readColors(p);
      if (reduced || stopped) draw(performance.now());
    });
    const offDescent = dive
      ? onDescent((v) => {
          d = v;
          // fully under: nothing of the surface left to draw
          if (d >= DIVE.under) {
            if (!stopped) {
              stopped = true;
              cancelAnimationFrame(raf);
              ctx.clearRect(0, 0, W, H);
            }
          } else if (stopped) {
            stopped = false;
            if (!reduced) raf = requestAnimationFrame(loop);
          }
          if (reduced && d < DIVE.under) draw(performance.now());
        })
      : () => {};

    const onPointer = (e: PointerEvent) => {
      if (reduced) return;
      const hy = H * horizonFrac(W) * (1 - tip(d));
      if (e.clientY < hy + 8 || d > DIVE.wet) return;
      const dx = e.clientX - lastPointer.x, dy = e.clientY - lastPointer.y;
      if (dx * dx + dy * dy < 50 * 50) return;
      lastPointer = { x: e.clientX, y: e.clientY };
      ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
      if (ripples.length > 14) ripples.shift();
    };

    function draw(now: number) {
      const t = now / 1000;
      const wall = worldNow();
      const real = Date.now();
      if (wall - sunCache.at > 30_000) {
        const s = sunPosition(wall);
        Object.assign(sunCache, { at: wall, alt: s.alt, az: s.az });
      }
      const { alt, az } = sunCache;
      // the dive: the view tips down until the horizon leaves the top of the screen,
      // the water goes glassy, then the waterline climbs the lens
      const tilt = tip(d);
      const hy = H * horizonFrac(W) * (1 - tilt) - tilt * H * 0.12;
      const glass = 1 - 0.88 * smooth(0.02, DIVE.wet, d);
      const wl = dive ? H * (1 - smooth(DIVE.wet, DIVE.under, d)) : H + 40; // the waterline on the lens
      const light = colors;
      ctx!.clearRect(0, 0, W, H);
      ctx!.save();
      if (wl < H + 20) {
        ctx!.beginPath();
        ctx!.moveTo(0, 0);
        ctx!.lineTo(W, 0);
        for (let x = W; x >= -8; x -= 8) ctx!.lineTo(x, wl + meniscus(x, t, W));
        ctx!.closePath();
        ctx!.clip();
      }
      // the sky of this hour, kept close to the page colour where the writing sits
      const sky = ctx!.createLinearGradient(0, 0, 0, Math.max(hy, 1));
      sky.addColorStop(0, rgba(light.bg, 1));
      sky.addColorStop(0.55, rgba(mixRgb(light.bg, light.sky, 0.3), 1));
      sky.addColorStop(1, rgba(mixRgb(light.bg, light.horizon, 0.45), 1));
      ctx!.fillStyle = light.bg ? sky : '#000';
      ctx!.fillRect(0, 0, W, Math.max(0, hy));
      const sea = ctx!.createLinearGradient(0, Math.max(0, hy), 0, H);
      sea.addColorStop(0, rgba(mixRgb(light.bg, light.water, 0.18 + 0.2 * tilt), 1));
      sea.addColorStop(1, rgba(mixRgb(light.bg, light.water, 0.08 + 0.35 * tilt), 1));
      ctx!.fillStyle = sea;
      ctx!.fillRect(0, Math.max(0, hy), W, H - Math.max(0, hy));

      // ── sky ──
      const pxPerDeg = W / 110;
      const sx = W * (0.5 + (az - 270) / 110); // looking due west, 110° field of view
      const inView = sx > -W * 0.3 && sx < W * 1.3;
      const glow = inView ? Math.exp(-((alt + 1.5) ** 2) / (2 * 6 ** 2)) : 0; // strongest just after sunset
      const dark = clamp((-alt - 4) / 10, 0, 1);
      const amp = 1;
      const tg = t * (0.35 + 0.65 * glass); // glassy water moves slower

      if (glow > 0.01) {
        ctx!.save();
        ctx!.beginPath();
        ctx!.rect(0, 0, W, hy);
        ctx!.clip();
        ctx!.translate(sx, hy);
        ctx!.scale(1.9, 1);
        const r = Math.max(W, H) * 0.55;
        const g = ctx!.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, rgba(light.ember, 0.34 * glow * amp));
        g.addColorStop(0.28, rgba(light.pink, 0.16 * glow * amp));
        g.addColorStop(0.62, rgba(light.primary, 0.07 * glow * amp));
        g.addColorStop(1, rgba(light.primary, 0));
        ctx!.fillStyle = g;
        ctx!.fillRect(-r, -r, 2 * r, r);
        ctx!.restore();
      }

      if (dark > 0 && !light.warm) {
        for (const s of stars) {
          const tw = reduced ? 1 : 0.65 + 0.35 * Math.sin(t * s.speed + s.phase);
          ctx!.fillStyle = rgba(light.fg, s.a * dark * tw * amp);
          ctx!.fillRect(s.x, s.y, s.r, s.r);
        }
      }

      // the sun itself, when it's up and in the window
      if (inView && alt > -1 && alt < 40) {
        const sy = hy - alt * pxPerDeg;
        const rad = 5;
        const halo = ctx!.createRadialGradient(sx, sy, 0, sx, sy, rad * 9);
        halo.addColorStop(0, rgba(light.ember, 0.14 * amp));
        halo.addColorStop(1, rgba(light.ember, 0));
        ctx!.fillStyle = halo;
        ctx!.fillRect(sx - rad * 9, sy - rad * 9, rad * 18, rad * 18);
        ctx!.fillStyle = rgba(light.ember, 0.6 * amp);
        ctx!.beginPath();
        ctx!.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx!.fill();
      }

      // the real moon, lit as much as it really is, when it's up and in the window
      const mp = moonCache(wall);
      const mx = W * (0.5 + (mp.az - 270) / 110);
      if (mp.alt > -0.5 && mx > -20 && mx < W + 20) {
        const my = hy - mp.alt * pxPerDeg;
        const r = 6;
        ctx!.save();
        ctx!.fillStyle = rgba(light.fg, 0.08 * (0.3 + 0.7 * dark));
        ctx!.beginPath();
        ctx!.arc(mx, my, r, 0, Math.PI * 2);
        ctx!.fill();
        // the lit part: a semicircle plus an ellipse whose width follows the phase
        const crescent = mp.fraction < 0.5;
        ctx!.fillStyle = rgba(light.fg, (0.35 + 0.5 * dark) * amp);
        ctx!.beginPath();
        ctx!.arc(mx, my, r, -Math.PI / 2, Math.PI / 2, !mp.waxing);
        ctx!.ellipse(mx, my, Math.abs(1 - 2 * mp.fraction) * r, r, 0, Math.PI / 2, -Math.PI / 2, mp.waxing === crescent);
        ctx!.fill();
        ctx!.restore();
      }

      // horizon
      ctx!.fillStyle = rgba(light.fg, 0.1 + 0.25 * glow);
      ctx!.fillRect(0, hy, W, 1);

      // ── water ──
      const tideNow = tideRef.current ? tideAt(tideRef.current, wall) : null;
      const target = tideNow && tideRef.current ? tideLevel(tideRef.current, tideNow.ft) : 0.5;
      shore += (target - shore) * 0.02;
      const shoreY = H * (0.985 - 0.1 * shore);
      const glitter = inView ? clamp(glow * 1.2 + (alt > 0 ? clamp(1 - alt / 30, 0, 1) * 0.5 : 0), 0, 1) : 0;
      const N = 34;
      const step = W < 700 ? 6 : 8;

      for (let k = 1; k <= N; k++) {
        const d = k / N; // 0 at the horizon, 1 at your feet
        const y0 = hy + (H - hy) * d ** 1.9;
        if (y0 > shoreY) break;
        const a = (0.5 + 7 * d ** 1.6) * glass;
        const scale = 0.12 + d;
        const base = (0.045 + 0.12 * d) * amp * (0.7 + 0.3 * glass);
        const gw = W * (0.04 + 0.18 * d);
        const grad = ctx!.createLinearGradient(sx - gw, 0, sx + gw, 0);
        grad.addColorStop(0, rgba(light.fg, base));
        grad.addColorStop(0.5, glitter > 0.02 ? rgba(light.ember, base + 0.45 * glitter * (1 - d * 0.5)) : rgba(light.fg, base));
        grad.addColorStop(1, rgba(light.fg, base));
        ctx!.strokeStyle = grad;
        ctx!.lineWidth = 1;
        ctx!.beginPath();
        for (let x = -step; x <= W + step; x += step) {
          let y =
            y0 +
            a *
              (0.6 * Math.sin((x * 0.011) / scale + tg * 0.55 + k * 0.7) +
                0.4 * Math.sin((x * 0.023) / scale - tg * 0.32 + k * 1.9));
          for (const rp of ripples) {
            const age = (now - rp.t0) / 1000;
            const rr = age * 140;
            const dx = x - rp.x, dy = (y0 - rp.y) * 3;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const fall = Math.exp(-((dist - rr) ** 2) / 600) * Math.max(0, 1 - age / 2.6);
            y += fall * 6 * (0.4 + d) * Math.sin(dist * 0.08 - age * 6);
          }
          x === -step ? ctx!.moveTo(x, y) : ctx!.lineTo(x, y);
        }
        ctx!.stroke();
      }

      // ── swells: every push from the last week, travelling in ──
      // A push starts as a swell at the horizon and reaches the shore seven days
      // later, then breaks. Its thickness is the commits it carried (1 thin, 10+
      // thickest); a push GitHub couldn't count rides in at the thinnest weight.
      // Private repos ride in unnamed and uncoloured.
      const TRAVEL = 7 * 86_400_000;
      const FOAM = 90 * 60_000;
      const weight = (c: number | null) => (c == null ? 0 : Math.min(c, 10) - 1) / 9; // 0..1
      const ago = (ms: number) =>
        ms < 3_600_000 ? `${Math.max(1, Math.floor(ms / 60_000))}m` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)}h` : `${Math.floor(ms / 86_400_000)}d`;
      const labels: { score: number; y: number; text: string; col: RGB }[] = [];
      for (const p of pushRef.current) {
        const age = real - Date.parse(p.at);
        if (age < 0 || age > TRAVEL + FOAM) continue;
        const col = p.private ? light.fg : routeRgb(light, p.repo);
        const w = weight(p.commits);
        if (age > TRAVEL) {
          // broken: foam along the shore, more of it for a bigger set, fading out
          const f = 1 - (age - TRAVEL) / FOAM;
          ctx!.fillStyle = rgba(col, (0.2 + 0.25 * w) * f * amp);
          const gap = 23 - 10 * w;
          for (let x = (Date.parse(p.at) / 7919) % gap; x < W; x += gap) {
            const fy = shoreY + swash0(t) - 4 - 6 * Math.abs(Math.sin(x * 0.07 + age / 4e5));
            ctx!.fillRect(x, fy, 2 + (4 + 4 * w) * Math.abs(Math.sin(x * 0.31)), 1);
          }
          continue;
        }
        const prog = age / TRAVEL;
        const y0 = hy + (shoreY - hy) * prog ** 1.6;
        const d = (y0 - hy) / (H - hy);
        const a = (0.5 + 7 * d ** 1.6) * (1.2 + 0.6 * w) * glass;
        const scale = 0.12 + d;
        const k = d * N;
        const curl = prog > 0.985 ? (prog - 0.985) / 0.015 : 0; // steepening in its last couple of hours
        // nearer is bigger: perspective times the set's weight
        // far swells stay faint so a busy week doesn't pile into a bright band at the horizon
        ctx!.strokeStyle = rgba(col, (0.03 + 0.28 * d + 0.12 * w) * amp * (1 - 0.65 * tilt));
        ctx!.lineWidth = (0.5 + 1.1 * d ** 0.8) * (1 + 2.4 * w);
        ctx!.beginPath();
        let labelY = y0;
        for (let x = -step; x <= W + step; x += step) {
          const y =
            y0 - curl * (3 + 4 * w) +
            a * (0.6 * Math.sin((x * 0.011) / scale + tg * 0.55 + k * 0.7) + 0.4 * Math.sin((x * 0.023) / scale - tg * 0.32 + k * 1.9));
          if (x <= W - 20) labelY = y;
          x === -step ? ctx!.moveTo(x, y) : ctx!.lineTo(x, y);
        }
        ctx!.stroke();
        const n = p.commits;
        labels.push({
          score: (n ?? 0.5) * (0.3 + d),
          y: labelY,
          col,
          text: `${p.private ? 'private' : p.repo}${!p.private && n != null && n > 1 ? ` ×${n}` : ''} ${ago(age)}`,
        });
      }
      ctx!.lineWidth = 1;
      // only the biggest, nearest sets are named, and never on top of each other
      ctx!.font = '11px "JetBrains Mono Variable", ui-monospace, monospace';
      ctx!.textAlign = 'right';
      const maxLabels = tilt > 0.25 ? 0 : W < 700 ? 3 : 6;
      const placed: number[] = [];
      for (const l of labels.sort((p, q) => q.score - p.score)) {
        if (placed.length >= maxLabels) break;
        if (l.y - hy < 18 || placed.some((y) => Math.abs(y - l.y) < 16)) continue;
        placed.push(l.y);
        ctx!.fillStyle = rgba(l.col, 0.75 * amp);
        ctx!.fillText(l.text, W - 20, l.y - 7);
      }

      // shoreline: the swash runs up and back on a ~11s set, riding the tide
      const swash = reduced ? 0 : swash0(t);
      ctx!.strokeStyle = rgba(light.fg, 0.22 * amp);
      ctx!.beginPath();
      for (let x = -step; x <= W + step; x += step) {
        const y = shoreY + swash + 3 * Math.sin(x * 0.006 + t * 0.2) + 2 * Math.sin(x * 0.017 - t * 0.5);
        x === -step ? ctx!.moveTo(x, y) : ctx!.lineTo(x, y);
      }
      ctx!.stroke();

      ctx!.restore();

      // the waterline on the lens: a bright, uneven meniscus, refracting what's above it
      if (wl < H + 20 && wl > -30) {
        const lift = smooth(DIVE.wet, DIVE.wet + 0.02, d) * (1 - smooth(DIVE.under - 0.025, DIVE.under, d));
        ctx!.lineWidth = 2;
        ctx!.strokeStyle = rgba(mixRgb(light.fg, light.horizon, 0.4), 0.55 * lift);
        ctx!.beginPath();
        for (let x = -8; x <= W + 8; x += 8) {
          const y = wl + meniscus(x, t, W);
          x === -8 ? ctx!.moveTo(x, y) : ctx!.lineTo(x, y);
        }
        ctx!.stroke();
        // the thin lens of water hanging under the line
        const band = ctx!.createLinearGradient(0, wl - 6, 0, wl + 26);
        band.addColorStop(0, rgba(light.horizon, 0.0));
        band.addColorStop(0.25, rgba(mixRgb(light.horizon, light.fg, 0.3), 0.22 * lift));
        band.addColorStop(1, rgba(light.water, 0));
        ctx!.fillStyle = band;
        ctx!.fillRect(0, wl - 6, W, 32);
      }

      while (ripples.length && now - ripples[0].t0 > 2600) ripples.shift();
    }

    const loop = (now: number) => {
      if (stopped) return;
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced && !stopped) raf = requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    if (reduced) draw(performance.now());
    else raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      offPalette();
      offDescent();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />;
}

/* ───────────── helpers ───────────── */

let moonMemo = { at: 0, v: { alt: -90, az: 0, fraction: 0, waxing: true } };
function moonCache(t: number) {
  if (Math.abs(t - moonMemo.at) > 60_000) moonMemo = { at: t, v: moonPosition(t) };
  return moonMemo.v;
}

interface Star { x: number; y: number; r: number; a: number; speed: number; phase: number }
interface Ripple { x: number; y: number; t0: number }
type RGB = [number, number, number];

function swash0(t: number) {
  return Math.sin(t * ((2 * Math.PI) / 11)) * 8 + Math.sin(t * 0.9) * 2;
}

const ROUTE_OF_REPO: Record<string, string> = Object.fromEntries(PROJECTS.filter((p) => p.repo).map((p) => [p.repo!, p.route]));

function routeRgb(light: ReturnType<typeof readColors>, repo: string): RGB {
  const r = ROUTE_OF_REPO[repo];
  return (r && light.routes[r]) || light.ember;
}

function horizonFrac(w: number) {
  return w < 700 ? 0.66 : 0.62;
}

function makeStars(w: number, h: number): Star[] {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = Math.round((w * h) / 6000);
  return Array.from({ length: n }, () => {
    const y = rnd() * h * 0.96;
    return { x: rnd() * w, y, r: rnd() < 0.08 ? 1.6 : 1, a: (0.12 + rnd() * 0.4) * (0.4 + 0.6 * (1 - y / h)), speed: 0.3 + rnd() * 1.2, phase: rnd() * 6.28 };
  });
}

/** This hour's colours, from the daylight engine (src/lib/daylight.ts). */
function readColors(p: Palette) {
  return {
    bg: p.rgb.background as RGB,
    fg: p.rgb.foreground as RGB,
    primary: p.rgb.primary as RGB,
    pink: p.rgb['dusk-pink'] as RGB,
    ember: p.rgb.ember as RGB,
    sky: p.rgb.sky as RGB,
    horizon: p.rgb.horizon as RGB,
    water: p.rgb.water as RGB,
    warm: p.light,
    routes: Object.fromEntries(['core', 'hardware', 'software', 'claude', 'config', 'automation'].map((r) => [r, p.rgb[`route-${r}`] as RGB])) as Record<string, RGB>,
  };
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB;
}

function smooth(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** how far the view has tipped down toward the water (0 level, 1 looking down) */
function tip(d: number) {
  return smooth(0, DIVE.wet, d);
}

/** the waterline's wobble across the lens */
function meniscus(x: number, t: number, w: number) {
  return Math.sin(x * 0.012 + t * 1.3) * 5 + Math.sin(x * 0.031 - t * 2.1) * 2.5 + Math.sin((x / w) * Math.PI) * -6;
}

function rgba([r, g, b]: RGB, a: number) {
  return `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}


