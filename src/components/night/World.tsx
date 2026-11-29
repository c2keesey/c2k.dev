import * as React from 'react';
import { useLive } from '@/hooks/use-live';
import type { Activity } from '@/lib/live';
import type { TideData } from '@/lib/ocean';
import { lchToSrgb8, textOnSky } from '@/lib/sky';
import { night, type WeatherHour } from './engine';
import { WorldGL } from './world-gl';
import { SwellLabels } from './SwellLabels';

/**
 * The world behind every page section: one fixed canvas, one clock. Owns the frame loop,
 * the scroll → time/camera mapping, the real data the sky needs, and the site palette
 * (written to <html> as CSS custom properties, so every token follows the real light).
 */
export default function World() {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const { data: light } = useLive<{ projects: Record<string, { weeks: number[] | null }> }>('/api/light', 30 * 60_000);
  const { data: activity } = useLive<Activity>('/api/activity', 5 * 60_000);
  const { data: tide } = useLive<TideData>('/api/tide', 30 * 60_000);
  const { data: weather } = useLive<{ hours?: WeatherHour[] }>('/api/weather', 30 * 60_000);
  React.useEffect(() => {
    night.weather = weather?.hours ?? null;
  }, [weather]);

  React.useEffect(() => {
    if (light) {
      night.weeks = Object.fromEntries(Object.entries(light.projects).map(([k, v]) => [k, v.weeks]));
      night.changed();
    }
  }, [light]);
  React.useEffect(() => {
    night.pushes = activity?.pushes ?? [];
  }, [activity]);
  React.useEffect(() => {
    night.tide = tide && 'extremes' in tide ? tide : null;
  }, [tide]);

  React.useEffect(() => {
    const canvas = ref.current!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    night.reduced = reduced;
    night.hourOffset = devOffset() + (night.hourOffset || 0);
    let gl: WorldGL | null = null;
    try {
      gl = new WorldGL(canvas);
    } catch {
      gl = null; // the palette and the DOM stars still work; the sky is painted with CSS
    }
    let W = 0, H = 0;
    let quality = 0.75;
    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      gl?.resize(W, H, quality);
    };
    resize();

    const anchor = () => document.getElementById('projects');
    const readScroll = () => {
      const a = anchor();
      const top = a ? a.offsetTop : 1;
      night.scrollP = Math.min(1, Math.max(0, window.scrollY / Math.max(1, top)));
    };
    readScroll();

    let lastVars = '';
    const root = document.documentElement;
    const meta = document.querySelector('meta[name="theme-color"]');
    const applyPalette = () => {
      const pal = night.frame?.pal;
      if (!pal) return;
      const sig = pal.vars['--background'] + pal.vars['--foreground'] + pal.vars['--route-core'];
      if (sig === lastVars) return;
      lastVars = sig;
      for (const [k, v] of Object.entries(pal.vars)) root.style.setProperty(k, v);
      const warm = pal.day > 0.5;
      if (warm) root.dataset.theme = 'warm';
      else delete root.dataset.theme;
      root.style.colorScheme = warm ? 'light' : 'dark';
      const [r, g, b] = lchToSrgb8(pal.bg);
      meta?.setAttribute('content', `rgb(${r},${g},${b})`);
      if (!gl) {
        const c = (l: typeof pal.skyTop) => `rgb(${lchToSrgb8(l).join(',')})`;
        const hor = night.frame ? (night.frame.hor / night.frame.H) * 100 : 62;
        canvas.style.background = `linear-gradient(${c(pal.skyTop)}, ${c(pal.skyMid)} ${hor * 0.6}%, ${c(pal.skyHor)} ${hor}%, ${c(pal.sea)} ${hor + 6}%)`;
      }
    };

    // adaptive resolution: hold the frame rate, give up pixels first
    let acc = 0, n = 0, last = performance.now();
    const adapt = (now: number) => {
      const dt = now - last;
      last = now;
      if (dt > 200) return; // a hidden tab or a stall, not a slow frame
      acc += dt;
      n++;
      if (n >= 40) {
        const avg = acc / n;
        acc = 0;
        n = 0;
        if (avg > 19 && quality > 0.45) {
          quality = Math.max(0.45, quality - 0.15);
          gl?.resize(W, H, quality);
        } else if (avg < 14 && quality < 0.75) {
          quality = Math.min(0.75, quality + 0.05);
          gl?.resize(W, H, quality);
        }
      }
    };

    // text that sits straight on the sky gets colours solved against the real pixels under it
    let lastSample = 0;
    const skyText = (now: number) => {
      if (!gl || (!reduced && now - lastSample < 250)) return;
      lastSample = now;
      const groups = Array.from(document.querySelectorAll<HTMLElement>('[data-sky-text]'));
      for (const g of groups) {
        const boxes = Array.from(g.querySelectorAll<HTMLElement>('[data-sky-box]')).map((el) => el.getBoundingClientRect());
        const vis = boxes.filter((b) => b.bottom > 0 && b.top < H && b.width > 0);
        if (!vis.length) continue;
        const res = gl.sample(vis.map((b) => ({ x: b.left - 6, y: b.top - 4, w: b.width + 12, h: b.height + 8 })));
        let lo = 1, hi = 0;
        for (const r of res) if (r) (lo = Math.min(lo, r[0]), hi = Math.max(hi, r[1]));
        if (hi < lo) continue;
        const key = `${lo.toFixed(3)}|${hi.toFixed(3)}`;
        if (g.dataset.skyKey === key) continue;
        g.dataset.skyKey = key;
        const t = textOnSky(lo, hi);
        for (const [k, v] of Object.entries(t.vars)) g.style.setProperty(k, v);
        g.dataset.skyContrast = t.reached.toFixed(2);
      }
    };

    let raf = 0;
    const draw = (now: number) => {
      const f = night.step(W, H, now);
      applyPalette();
      gl?.render(f, now, !reduced);
      skyText(now);
    };
    const loop = (now: number) => {
      adapt(now);
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    // reduced motion: still frames, redrawn only when something changes
    let pending = false;
    const request = () => {
      if (!reduced || pending) return;
      pending = true;
      requestAnimationFrame((now) => {
        pending = false;
        draw(now);
      });
    };

    const onScroll = () => {
      readScroll();
      request();
    };
    const onResize = () => {
      resize();
      readScroll();
      request();
    };
    const onPointer = (e: PointerEvent) => {
      if (reduced) return;
      gl?.pointer(e.clientX, e.clientY, night.frame, performance.now());
    };
    const onDown = (e: PointerEvent) => {
      if (reduced || !night.frame || e.clientY < night.frame.hor) return;
      gl?.burst(e.clientX, e.clientY, performance.now());
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) raf = requestAnimationFrame(loop);
    };
    const unsub = night.subscribe(request);
    const tick = window.setInterval(request, 30_000);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    (window as unknown as { __night: typeof night }).__night = night;

    if (reduced) request();
    else raf = requestAnimationFrame(loop);
    // the layout under us settles (fonts, live panels); keep the scroll mapping true
    const ro = new ResizeObserver(() => {
      readScroll();
      request();
    });
    ro.observe(document.body);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(tick);
      unsub();
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onDown);
      document.removeEventListener('visibilitychange', onVis);
      gl?.dispose();
    };
  }, []);

  return (
    <>
      <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 block" />
      <SwellLabels />
    </>
  );
}

/** Dev only: ?sky=+2h (or -90m) starts the dial at another hour. */
function devOffset(): number {
  if (!import.meta.env.DEV) return 0;
  const m = /sky=([+-]?\d+(?:\.\d+)?)(h|m)/.exec(location.search);
  return m ? Number(m[1]) * (m[2] === 'h' ? 3_600_000 : 60_000) : 0;
}
