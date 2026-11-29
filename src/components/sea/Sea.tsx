import * as React from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Readout, RelativeTime, ROUTES, Scramble, Sparkline, StatusBadge, StatusDot, STATUS_META, type Route } from '@/components/system';
import { Legend } from '@/components/network/Legend';
import { ProjectFacts, useNetworkLive, useShowcaseMount, type NetworkLive } from '@/components/network/shared';
import { place, routeEdges } from '@/components/network/layout';
import { EDGES, PROJECTS, PROJECT_BY_ID } from '@/data/projects';
import type { SwellsResponse } from '@/data/swells';
import { useLive } from '@/hooks/use-live';
import { tideAt, type TideData } from '@/lib/ocean';
import { moonIllumination, moonPhaseName, nextCrossing } from '@/lib/sky';
import { currentPalette, onSky, skyNow } from '@/lib/sky-clock';
import { buildField, DAY, fmtDate, type Field, type Train } from '@/lib/swells';
import { cn } from '@/lib/utils';
import { SeaRenderer, type ChartRect, type Target } from './renderer';
import { WaterGL } from './water-gl';
import { SkyClock } from './SkyClock';

/**
 * The sea: one canvas behind the whole page, and the projects out on it.
 *
 * Scroll is the camera. At the top you stand on the beach (home); scrolling past home
 * flies you out over the water to the swell field, where every project is a swell train
 * whose crest is its last year of commits. From there the same 22 crests can lie down
 * into the project network: each one splits along the routes it feeds and settles onto
 * them, and back.
 */
type Mode = 'ocean' | 'graph';

// the network views load when first asked for, not with the first screen
const ProjectNetwork = React.lazy(() => import('@/components/network/ProjectNetwork'));
const MobileNetwork = React.lazy(() => import('@/components/network/MobileNetwork'));

const BASE = '/next';
const IN_MS = 2600;
const OUT_MS = 2200;

export default function Sea({ atSea = false }: { atSea?: boolean }) {
  const live = useNetworkLive();
  const [swellsUrl, setSwellsUrl] = React.useState('/api/swells');
  const { data: swells } = useLive<SwellsResponse>(swellsUrl, 10 * 60_000);
  const { data: tideRaw } = useLive<TideData>('/api/tide', 30 * 60_000);
  const tide = tideRaw && 'extremes' in tideRaw ? tideRaw : null;
  const field = React.useMemo(() => buildField(swells, live.activity), [swells, live.activity]);

  // GitHub computes stats lazily: ask again shortly if any are still counting
  const pending = swells ? Object.values(swells.projects).some((p) => p === 'pending') : false;
  React.useEffect(() => {
    if (!pending) return;
    const id = window.setTimeout(() => setSwellsUrl(`/api/swells?r=${Date.now()}`), 20_000);
    return () => clearTimeout(id);
  }, [pending, swells]);

  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const bgRef = React.useRef<HTMLDivElement>(null);
  const glRef = React.useRef<HTMLCanvasElement>(null);
  const rRef = React.useRef<SeaRenderer | null>(null);
  const labelRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const rhythmRefs = React.useRef<Record<string, HTMLSpanElement | null>>({});
  const cardRef = React.useRef<HTMLDivElement>(null);
  const axisRef = React.useRef<HTMLDivElement>(null);

  const [desktop, setDesktop] = React.useState(true);
  const [reduced, setReduced] = React.useState(false);
  const [arrived, setArrived] = React.useState(false);
  const [mode, setModeState] = React.useState<Mode>('ocean');
  const [graphMounted, setGraphMounted] = React.useState(false);
  const [graphReveal, setGraphReveal] = React.useState(false);
  const [routesVisible, setRoutesVisible] = React.useState(false);
  const [hover, setHover] = React.useState<string | null>(null);
  const [hoverWeek, setHoverWeek] = React.useState<{ u: number; x: number; y: number } | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [lastSelected, setLastSelected] = React.useState<string | null>(null);
  const [routeFocus, setRouteFocus] = React.useState<Route | null>(null);

  // the animation's own state lives in refs: the loop reads them every frame
  const anim = React.useRef({ last: 0, settled: !atSea, progress: 0, g: 0, gTarget: 0, gFrom: 0, gStart: 0, ride: 0, rideTarget: 0, routeFade: 1, fadeStart: 0, arrived: false, mode: 'ocean' as Mode });

  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setDesktop(mq.matches);
      setReduced(rm.matches);
    };
    sync();
    mq.addEventListener('change', sync);
    rm.addEventListener('change', sync);
    return () => {
      mq.removeEventListener('change', sync);
      rm.removeEventListener('change', sync);
    };
  }, []);

  /* ───────── renderer + loop ───────── */
  React.useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const r = new SeaRenderer(ctx, currentPalette());
    r.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rRef.current = r;
    r.bg = bgRef.current;
    // the sea's surface in WebGL when the browser has it; the overlay draws lines otherwise
    if (glRef.current && !new URLSearchParams(location.search).has('lines')) r.water = WaterGL.create(glRef.current);
    let dprScale = 1; // lowered when frames run long, raised again when there's room
    const resize = () => {
      const W = document.documentElement.clientWidth;
      const H = window.innerHeight;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2) * dprScale);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      r.water?.resize(W, H, dpr);
      r.resize(W, H, dpr);
      window.dispatchEvent(new Event('sea-resize'));
    };
    resize();
    const offSky = onSky(() => {
      r.setPalette(currentPalette());
      r.dirty = true;
    });
    const onPointer = (e: PointerEvent) => {
      r.pointer = { x: e.clientX, y: e.clientY };
      if (anim.current.g < 0.05) r.addRipple(e.clientX, e.clientY);
    };
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });

    let raf = 0;
    let lastDraw = 0;
    let avg = 16;
    let frames = 0;
    let resting = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const a = anim.current;
      // mode switch: time-driven, the renderer stages it
      if (a.g !== a.gTarget) {
        const dur = a.gTarget > a.gFrom ? IN_MS : OUT_MS;
        const k = r.reduced ? 1 : Math.min(1, (now - a.gStart) / dur);
        a.g = a.gFrom + (a.gTarget - a.gFrom) * k;
        if (k >= 1) a.g = a.gTarget;
        window.dispatchEvent(new CustomEvent('sea-graph', { detail: a.g }));
      }
      if (a.g === 1 && a.routeFade > 0 && a.fadeStart) a.routeFade = Math.max(0, 1 - (now - a.fadeStart) / 380);
      const dt = Math.min(0.1, (now - (a.last || now)) / 1000);
      a.last = now;
      // time-based easing, so a 120Hz screen rides in no faster than a 60Hz one
      a.ride += (a.rideTarget - a.ride) * (r.reduced ? 1 : 1 - Math.exp(-dt / 0.22));
      if (Math.abs(a.ride - a.rideTarget) < 0.001) a.ride = a.rideTarget;

      r.progress = r.reduced ? (a.progress > 0.6 ? 1 : 0) : a.progress;
      r.graph = a.g;
      r.ride = a.ride;
      r.routeFade = a.routeFade;
      r.wall = skyNow();
      r.real = Date.now();
      // reduced motion: draw when something changes, not every frame
      if (r.reduced && now - lastDraw < 1000 && !r.dirty && a.g === a.gTarget) return;
      r.dirty = false;
      lastDraw = now;
      // once the network has fully taken over, the sea is still and hidden under it: rest
      if (a.g === 1 && a.routeFade === 0 && r.water) {
        if (!resting) {
          r.frame(now);
          resting = true;
        }
        return;
      }
      resting = false;
      r.frame(now);
      placeLabels(r);
      // adaptive resolution: when frames come slower than ~50fps, render the sea at a lower
      // pixel density (the lines stay sharp enough); recover when there's room again
      if (!r.reduced && dt > 0) avg = avg * 0.95 + dt * 1000 * 0.05;
      if (++frames > 90 && !document.hidden) {
        const native = Math.min(window.devicePixelRatio || 1, 2);
        if (avg > 40 && r.water && native * dprScale <= 1.01) {
          // even at one pixel per point the sea is too slow here: fall back to the line sea
          const g = r.water.gl;
          g.clearColor(0, 0, 0, 0);
          g.clear(g.COLOR_BUFFER_BIT);
          r.water = null;
          frames = 0;
        } else if (avg > 20 && native * dprScale > 1.01) {
          dprScale = Math.max(1 / native, dprScale - 0.25);
          resize();
          frames = 0;
        } else if (avg < 9 && dprScale < 1) {
          dprScale = Math.min(1, dprScale + 0.25);
          resize();
          frames = 0;
        }
      }
    };
    raf = requestAnimationFrame(loop);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      offSky();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // feed the renderer
  React.useEffect(() => {
    const r = rRef.current;
    if (!r) return;
    r.setField(field);
    r.statusOf = Object.fromEntries(PROJECTS.map((p) => [p.id, live.statusOf(p)]));
    r.pushes = live.activity?.pushes ?? [];
    r.tide = tide;
    r.hover = hover;
    r.focusRoute = routeFocus;
    r.selected = selected ?? lastSelected;
    r.hoverU = hoverWeek?.u ?? null;
    r.chartHoverU = selected ? hoverWeek?.u ?? null : null;
    r.dirty = true;
  });

  /** label buttons ride the crests: written straight to the DOM every frame */
  const placeLabels = React.useCallback((r: SeaRenderer) => {
    const a = anim.current;
    const show = Math.max(0, Math.min(1, (r.progress - 0.78) / 0.2)) * (1 - Math.min(1, a.g * 6));
    for (const tr of r.field?.trains ?? []) {
      const el = labelRefs.current[tr.project.id];
      const sc = r.screens[tr.project.id];
      if (!el) continue;
      if (!sc) {
        el.style.opacity = '0';
        continue;
      }
      const dimmed = (r.selected && a.ride > 0.05) || (r.hover && r.hover !== tr.project.id);
      const mobile = r.W < 700;
      const x = sc.left.x - (mobile ? 9 : 15);
      const y = sc.left.y - (mobile ? 4 : 9);
      el.style.transform = `translate(${x}px, ${y}px) translate(-100%, -50%)`;
      // names fade where perspective packs the crests too close to read (focus still shows them)
      const prev = r.field!.trains[r.field!.trains.indexOf(tr) - 1];
      const gapPx = prev && r.screens[prev.project.id] ? r.screens[prev.project.id].base - sc.base : 99;
      const room = document.activeElement === el || r.hover === tr.project.id ? 1 : Math.max(0, Math.min(1, (gapPx - 9) / 5));
      const op = show * room * (dimmed ? (a.ride > 0.05 ? 0 : 0.3) : 1) * (r.focusRoute && r.focusRoute !== tr.project.route ? 0.35 : 1);
      el.style.opacity = String(op);
      el.style.pointerEvents = op > 0.2 && a.arrived ? 'auto' : 'none';
      // the rhythm a crest rolls in at, written at its present-day end
      const rh = rhythmRefs.current[tr.project.id];
      if (rh) {
        rh.style.transform = `translate(${sc.right.x + 10}px, ${sc.base - 9}px) translateY(-50%)`;
        rh.style.opacity = String(op * (r.hover && r.hover !== tr.project.id ? 0 : 0.9));
      }
    }
    // the field's time axis, under the nearest crest: a year ago on the left, this week on the right
    const axis = axisRef.current;
    const near = r.field?.trains[0] ? r.screens[r.field.trains[0].project.id] : null;
    if (axis && near && near.pts.length) {
      const n = near.pts.length / 2;
      axis.style.transform = `translate(${near.pts[0]}px, ${near.base + 14}px)`;
      axis.style.width = `${near.pts[2 * n - 2] - near.pts[0]}px`;
      axis.style.opacity = String(show * (r.hover || a.ride > 0.05 ? 0 : 1));
    }
    const card = cardRef.current;
    if (card && r.hover && r.screens[r.hover]) {
      const sc = r.screens[r.hover];
      const n = sc.pts.length / 2;
      let top = Infinity;
      for (let i = 0; i < n; i++) top = Math.min(top, sc.pts[2 * i + 1]);
      const yTop = Math.max(16, top - 12);
      card.style.transform = `translate(${Math.min(r.W - 340, Math.max(12, sc.left.x - 4))}px, ${yTop}px) translateY(-100%)`;
    }
  }, []);

  /* ───────── scroll: the camera ───────── */
  React.useEffect(() => {
    const passage = document.getElementById('passage');
    const fieldEl = document.getElementById('field');
    if (!passage || !fieldEl) return;
    const onScroll = () => {
      const H = window.innerHeight;
      const fieldTop = fieldEl.getBoundingClientRect().top + window.scrollY;
      const passageTop = passage.getBoundingClientRect().top + window.scrollY;
      const start = passageTop - H * 0.5;
      const p = Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, fieldTop - start)));
      const a = anim.current;
      a.progress = p;
      if (rRef.current) rRef.current.dirty = true;
      const now = p > 0.985;
      if (now !== a.arrived) {
        a.arrived = now;
        setArrived(now);
      }
      // landing at sea: nothing below reacts until the camera has first arrived
      if (now) a.settled = true;
      if (!a.settled) return;
      // the address bar follows you out and back
      const path = location.pathname.replace(/\/$/, '');
      if (p > 0.9 && path === BASE) history.replaceState(history.state, '', `${BASE}/projects${location.search}${location.hash}`);
      if (p < 0.4 && path === `${BASE}/projects`) history.replaceState(history.state, '', `${BASE}/`);
      // heading back to the beach: the network lies back down into swells, a ridden-in swell sets down
      if (p < 0.97 && a.mode === 'graph') setMode('ocean');
      if (p < 0.9 && a.rideTarget) setSelectedSafe(null);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // /next/projects lands at sea and stays there while home finishes loading above it
  React.useEffect(() => {
    if (!atSea) return;
    history.scrollRestoration = 'manual';
    let pinned = true;
    const pin = () => pinned && window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' as ScrollBehavior });
    pin();
    const ro = new ResizeObserver(pin);
    ro.observe(document.body);
    const release = () => {
      pinned = false;
      ro.disconnect();
    };
    const t = window.setTimeout(release, 4000);
    window.addEventListener('wheel', release, { once: true, passive: true });
    window.addEventListener('touchstart', release, { once: true, passive: true });
    window.addEventListener('keydown', release, { once: true });
    return () => {
      release();
      clearTimeout(t);
    };
  }, [atSea]);

  /* ───────── modes ───────── */
  const setMode = React.useCallback((m: Mode) => {
    const a = anim.current;
    if (a.mode === m) return;
    a.mode = m;
    setModeState(m);
    const url = new URL(location.href);
    if (m === 'graph') url.searchParams.set('view', 'graph');
    else url.searchParams.delete('view');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    setHover(null);
    if (m === 'graph') {
      setSelected(null);
      setGraphMounted(true);
      a.routeFade = 1;
      a.fadeStart = 0;
    } else {
      setGraphReveal(false);
      setRoutesVisible(false);
      a.routeFade = 1;
      a.fadeStart = 0;
    }
  }, []);

  // start the morph once the targets exist
  const [targetsReady, setTargetsReady] = React.useState(0);
  React.useEffect(() => {
    const r = rRef.current;
    if (!r) return;
    const build = () => {
      if (!r.W) return;
      if (desktop) {
        const size = { w: r.W, h: r.H };
        const routed = routeEdges(PROJECTS, EDGES, size);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
        document.body.appendChild(svg);
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.appendChild(path);
        const sample = (d: string) => {
          path.setAttribute('d', d);
          const L = path.getTotalLength();
          const out = new Float32Array(2 * 160);
          for (let i = 0; i < 160; i++) {
            const p = path.getPointAtLength((L * i) / 159);
            out[2 * i] = p.x;
            out[2 * i + 1] = p.y;
          }
          return out;
        };
        const t: Record<string, Target> = {};
        for (const p of PROJECTS) {
          const c = place(p, size);
          const segs: Float32Array[] = [];
          EDGES.forEach((e, i) => e.from === p.id && routed[i] && segs.push(sample(routed[i].d)));
          t[p.id] = { segments: segs, station: c };
        }
        svg.remove();
        r.targets = t;
      } else {
        // phone: each crest settles onto its own stop on its line, then the line down to the next stop
        const host = document.getElementById('graph-host');
        const dots = host ? Array.from(host.querySelectorAll<HTMLElement>('[data-station-dot]')) : [];
        if (!dots.length) return false;
        const t: Record<string, Target> = {};
        dots.forEach((el, i) => {
          const b = el.getBoundingClientRect();
          const id = el.dataset.stationDot!;
          const c = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
          const next = dots[i + 1];
          const segs: Float32Array[] = [];
          if (next && next.dataset.route === el.dataset.route) {
            const nb = next.getBoundingClientRect();
            segs.push(new Float32Array([c.x, c.y, c.x, nb.top + nb.height / 2]));
          }
          t[id] = { segments: segs, station: c };
        });
        r.targets = t;
      }
      r.clearTargets();
      return true;
    };
    if (!graphMounted && desktop) {
      build();
      return;
    }
    if (graphMounted) {
      let tries = 0;
      const tryBuild = () => {
        if (build() !== false || tries++ > 20) setTargetsReady((n) => n + 1);
        else requestAnimationFrame(tryBuild);
      };
      requestAnimationFrame(() => requestAnimationFrame(tryBuild));
    }
    const onResize = () => build();
    window.addEventListener('sea-resize', onResize);
    return () => window.removeEventListener('sea-resize', onResize);
  }, [desktop, graphMounted]);

  // drive g toward the mode once targets are in place
  React.useEffect(() => {
    const a = anim.current;
    const target = mode === 'graph' ? 1 : 0;
    if (mode === 'graph' && !targetsReady) return;
    const go = () => {
      a.gFrom = a.g;
      a.gStart = performance.now();
      a.gTarget = target;
    };
    if (mode === 'ocean') {
      const t = window.setTimeout(go, reduced ? 0 : 180);
      return () => clearTimeout(t);
    }
    go();
  }, [mode, targetsReady, reduced]);

  // react to the morph's progress
  React.useEffect(() => {
    const on = (e: Event) => {
      const g = (e as CustomEvent<number>).detail;
      const a = anim.current;
      if (a.mode === 'graph') {
        if (g > 0.8) setGraphReveal(true);
        if (g >= 1 && !a.fadeStart) {
          a.fadeStart = performance.now();
          setRoutesVisible(true);
        }
      } else if (g <= 0.02) {
        setGraphMounted(false);
        setTargetsReady(0);
      }
    };
    window.addEventListener('sea-graph', on);
    return () => window.removeEventListener('sea-graph', on);
  }, []);

  // ?view=graph and #project on arrival
  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('view') === 'graph') {
      const a = anim.current;
      a.mode = 'graph';
      setModeState('graph');
      setGraphMounted(true);
    }
  }, []);
  const hashDone = React.useRef(false);
  React.useEffect(() => {
    if (hashDone.current || !arrived || mode !== 'ocean') return;
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && PROJECT_BY_ID[id] && field.trains.length) {
      hashDone.current = true;
      setSelectedSafe(id);
    }
  }, [arrived, mode, field]);

  /* ───────── ride in / out ───────── */
  const setSelectedSafe = React.useCallback((id: string | null) => {
    const a = anim.current;
    setSelected(id);
    if (id) setLastSelected(id);
    a.rideTarget = id ? 1 : 0;
    const url = new URL(location.href);
    url.hash = id ? id : '';
    history.replaceState(history.state, '', url.pathname + url.search + (id ? `#${id}` : ''));
  }, []);

  React.useEffect(() => {
    const onHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (anim.current.mode === 'ocean' && id && PROJECT_BY_ID[id] && anim.current.arrived) setSelectedSafe(id);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [setSelectedSafe]);
  React.useEffect(() => {
    if (!selected && lastSelected) {
      const t = window.setTimeout(() => {
        if (anim.current.ride < 0.01) setLastSelected(null);
      }, 900);
      return () => clearTimeout(t);
    }
  }, [selected, lastSelected]);

  // chart geometry for the ridden-in crest
  React.useEffect(() => {
    const set = () => {
      const r = rRef.current;
      if (!r) return;
      const W = r.W, H = r.H;
      const chart: ChartRect = desktop
        ? { x0: Math.max(64, W * 0.06), x1: W - Math.max(40, W * 0.05), base: H * 0.42, height: H * 0.22 }
        : { x0: 36, x1: W - 14, base: H * 0.33, height: H * 0.16 };
      r.chart = chart;
    };
    set();
    window.addEventListener('sea-resize', set);
    return () => window.removeEventListener('sea-resize', set);
  }, [desktop]);

  /* ───────── pointer: which crest is under it ───────── */
  const pick = React.useCallback((x: number, y: number) => {
    const r = rRef.current;
    if (!r?.field) return null;
    let best: { id: string; u: number } | null = null;
    // nearest first: nearer crests hide farther ones
    for (const tr of r.field.trains) {
      const sc = r.screens[tr.project.id];
      if (!sc || sc.pts.length < 4) continue;
      const n = sc.pts.length / 2;
      const x0 = sc.pts[0], x1 = sc.pts[2 * n - 2];
      if (x < x0 - 6 || x > x1 + 6) continue;
      const u = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
      const yc = sc.pts[2 * Math.round(u * (n - 1)) + 1];
      if (y >= yc - 10 && y <= sc.base + 8) {
        best = { id: tr.project.id, u };
        break;
      }
    }
    return best;
  }, []);

  const onFieldMove = (e: React.PointerEvent) => {
    if (!arrived || mode !== 'ocean') return;
    const r = rRef.current;
    if (selected && r?.chart) {
      const ch = r.chart;
      if (e.clientX >= ch.x0 && e.clientX <= ch.x1 && e.clientY > ch.base - ch.height - 30 && e.clientY < ch.base + 10) {
        setHoverWeek({ u: (e.clientX - ch.x0) / (ch.x1 - ch.x0), x: e.clientX, y: e.clientY });
      } else setHoverWeek(null);
      return;
    }
    if (e.pointerType === 'touch') return;
    const hit = pick(e.clientX, e.clientY);
    setHover(hit?.id ?? null);
    setHoverWeek(hit ? { u: hit.u, x: e.clientX, y: e.clientY } : null);
  };
  const onFieldClick = (e: React.MouseEvent) => {
    if (!arrived || mode !== 'ocean' || selected) return;
    const hit = pick(e.clientX, e.clientY);
    if (hit) setSelectedSafe(hit.id);
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || anim.current.mode !== 'ocean') return;
      if (selected) {
        setSelectedSafe(null);
        labelRefs.current[selected]?.focus({ preventScroll: true });
      } else if (routeFocus) setRouteFocus(null);
      else setHover(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, routeFocus, setSelectedSafe]);

  const ocean = mode === 'ocean';
  const hoverTrain = hover ? field.trains.find((t) => t.project.id === hover) ?? null : null;
  const shown = selected ?? lastSelected;
  const shownTrain = shown ? field.trains.find((t) => t.project.id === shown) ?? null : null;

  const focusField = () => {
    const el = document.getElementById('field');
    if (el && anim.current.progress < 0.98) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <>
      <div ref={bgRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20" />
      <canvas ref={glRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-[15] h-full w-full" />
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />

      {/* the field: fixed over the sea, live once the camera has arrived */}
      <div
        className={cn('fixed inset-0 z-10', arrived ? 'pointer-events-auto' : 'pointer-events-none')}
        aria-hidden={!arrived && !graphMounted ? undefined : undefined}
        onPointerMove={onFieldMove}
        onPointerLeave={() => !selected && (setHover(null), setHoverWeek(null))}
        onClick={onFieldClick}
        onFocusCapture={() => !anim.current.arrived && focusField()}
        style={{ cursor: hover && ocean && !selected ? 'pointer' : undefined }}
      >

        <div className={cn('transition-opacity duration-300', arrived ? 'opacity-100' : 'opacity-0')}>
          <ModeSwitch mode={mode} onMode={setMode} hidden={!!selected} />
        </div>

        {/* labels on the crests: the field's keyboard way in */}
        <ol aria-label="Projects, as swells. Nearest first." className={cn(!ocean && 'hidden')}>
          {field.trains.map((tr, i) => (
            <li key={tr.project.id}>
              <button
                ref={(el) => {
                  labelRefs.current[tr.project.id] = el;
                }}
                type="button"
                className={cn(
                  'on-sea absolute top-0 left-0 flex items-baseline gap-1.5 rounded-xs px-1 font-mono whitespace-nowrap opacity-0 will-change-transform focus-visible:outline-2',
                  desktop ? 'text-xs' : 'min-h-6 items-center text-2xs',
                )}
                style={{ transition: 'opacity 150ms' }}
                onFocus={() => {
                  focusField();
                  setHover(tr.project.id);
                  setHoverWeek(null);
                }}
                onBlur={() => setHover((h) => (h === tr.project.id ? null : h))}
                onPointerEnter={() => setHover(tr.project.id)}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedSafe(tr.project.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    const next = field.trains[i + (e.key === 'ArrowUp' ? 1 : -1)];
                    if (next) labelRefs.current[next.project.id]?.focus();
                  }
                }}
                aria-label={`${tr.project.name}: ${trainSummary(tr, field)}. Open.`}
              >
                <span className={cn('font-medium', ROUTES[tr.project.route].text)}>{tr.project.name}</span>
                <span className="text-2xs text-faint-foreground tabular max-lg:hidden">{tr.total != null ? tr.total : '--'}</span>
              </button>
            </li>
          ))}
        </ol>

        <FieldChrome
          live={live}
          field={field}
          tide={tide}
          mode={mode}
          arrived={arrived}
          desktop={desktop}
          onMode={setMode}
          routeFocus={routeFocus}
          onRouteFocus={setRouteFocus}
          riding={!!selected}
        />

        {ocean && desktop && (
          <div aria-hidden="true">
            {field.trains.map((tr) =>
              tr.period ? (
                <span
                  key={tr.project.id}
                  ref={(el) => {
                    rhythmRefs.current[tr.project.id] = el;
                  }}
                  className="chrome on-sea pointer-events-none absolute top-0 left-0 opacity-0 tabular"
                >
                  @ {tr.period}d
                </span>
              ) : null,
            )}
          </div>
        )}
        {ocean && (
          <div ref={axisRef} aria-hidden="true" className="chrome on-sea pointer-events-none absolute top-0 left-0 flex justify-between opacity-0">
            <span>{fmtDate(field.start, true)}</span>
            <span>this week</span>
          </div>
        )}

        {/* hover: the crest's cross-section, in words */}
        {ocean && hoverTrain && !selected && arrived && (
          <div ref={cardRef} className="pointer-events-none absolute top-0 left-0 z-20 w-[min(320px,calc(100vw-24px))]" aria-hidden="true">
            <HoverCard train={hoverTrain} field={field} live={live} weekU={hoverWeek?.u ?? null} />
          </div>
        )}

        {/* ridden in: the project's detail, under its own crest */}
        {ocean && shownTrain && (
          <RideIn
            key={shownTrain.project.id}
            train={shownTrain}
            field={field}
            live={live}
            open={!!selected}
            desktop={desktop}
            hoverU={hoverWeek && selected ? hoverWeek.u : null}
            onClose={(viaKeyboard) => {
              const id = selected;
              setSelectedSafe(null);
              if (id && viaKeyboard) labelRefs.current[id]?.focus({ preventScroll: true });
            }}
            onSelect={(id) => setSelectedSafe(id)}
          />
        )}

        {/* graph mode: the project network, on the flattened sea */}
        {graphMounted && (
          <div
            id="graph-host"
            className={cn('absolute inset-0 transition-opacity duration-300 ease-snap', graphReveal ? 'opacity-100' : 'pointer-events-none', !graphReveal && (desktop ? 'opacity-0' : 'opacity-0'))}
            onClick={(e) => e.stopPropagation()}
          >
            <React.Suspense fallback={null}>
              {desktop ? (
                graphReveal && <ProjectNetwork embedded routesVisible={routesVisible} />
              ) : (
                <div className="graph-scroll absolute inset-x-0 top-24 bottom-0 overflow-y-auto overscroll-contain pt-4">
                  <MobileNetwork embedded />
                </div>
              )}
            </React.Suspense>
          </div>
        )}
      </div>

      <div className="fixed right-4 bottom-4 z-30 lg:right-auto lg:left-1/2 lg:-translate-x-1/2">
        <SkyClock />
      </div>
    </>
  );
}

/* ───────────── field chrome ───────────── */

function FieldChrome({
  live,
  field,
  tide,
  mode,
  arrived,
  desktop,
  onMode,
  routeFocus,
  onRouteFocus,
  riding,
}: {
  live: NetworkLive;
  field: Field;
  tide: TideData | null;
  mode: Mode;
  arrived: boolean;
  desktop: boolean;
  onMode: (m: Mode) => void;
  routeFocus: Route | null;
  onRouteFocus: (r: Route | null) => void;
  riding: boolean;
}) {
  const { online, total } = live.nominal;
  const ocean = mode === 'ocean';
  const title = ocean ? 'Swells' : 'Project network';
  return (
    <div className={cn('on-sea pointer-events-none absolute inset-0 transition-opacity duration-300', arrived ? 'opacity-100' : 'opacity-0')}>
      <header className={cn('absolute top-5 left-4 z-30 flex flex-col gap-1.5 sm:left-6', riding && 'opacity-0')}>
        <h2 className="font-display text-2xl text-foreground">
          <Scramble text={title} trigger="manual" replayKey={`${title}:${arrived}`} />
        </h2>
        <div className="chrome pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge status={online === total ? 'online' : 'deploying'}>{`${online}/${total} NOMINAL`}</StatusBadge>
          <span>
            last sync <span className="text-muted-foreground">{live.systemSyncedAt ? <RelativeTime date={live.systemSyncedAt} tick={1000} /> : '--'}</span>
          </span>
        </div>
        {ocean && desktop && (
          <p className="chrome max-w-[32ch] pt-1 leading-relaxed">
            a year of commits per project, one swell each, freshest nearest. point at a swell to read it; click to ride it in.
          </p>
        )}
      </header>


      {ocean && !riding && desktop && <SurfReport live={live} tide={tide} field={field} />}

      {ocean && !riding && (
        <>
          <div className={cn('pointer-events-auto absolute left-4 z-30 sm:left-6', desktop ? 'bottom-[5.5rem]' : 'bottom-14')}>
            <SwellKey field={field} compact={!desktop} />
          </div>
          {desktop && (
            <div className="pointer-events-auto">
              <Legend routeFocus={routeFocus} onRouteFocus={onRouteFocus} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ModeSwitch({ mode, onMode, hidden }: { mode: Mode; onMode: (m: Mode) => void; hidden: boolean }) {
  return (
    <div
      role="group"
      aria-label="How to see the projects"
      className={cn(
        'pointer-events-auto absolute top-5 left-1/2 z-40 flex -translate-x-1/2 items-center rounded-sm border border-border bg-background/70 p-0.5 backdrop-blur-sm transition-opacity max-lg:left-auto max-lg:right-4 max-lg:translate-x-0',
        hidden && 'pointer-events-none opacity-0',
      )}
    >
      <span
        className="absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-xs bg-surface-2 transition-transform duration-300 ease-snap"
        style={{ transform: `translateX(${mode === 'ocean' ? 0 : 'calc(100% + 0px)'})` }}
        aria-hidden
      />
      {(['ocean', 'graph'] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={(e) => {
            e.stopPropagation();
            onMode(m);
          }}
          className={cn('chrome relative z-10 w-16 rounded-xs py-1 text-center transition-colors', mode === m ? 'text-foreground' : 'hover:text-muted-foreground')}
        >
          {m === 'ocean' ? 'swells' : 'network'}
        </button>
      ))}
    </div>
  );
}

const TZ = 'America/Los_Angeles';
const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toLowerCase().replace(' ', '');

function SurfReport({ live, tide, field }: { live: NetworkLive; tide: TideData | null; field: Field }) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onSky(tick), []);
  React.useEffect(() => {
    const id = window.setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  const now = Date.now();
  const t = tide ? tideAt(tide, now) : null;
  const sky = skyNow();
  const moon = moonIllumination(sky);
  const set = nextCrossing(sky, 'set');
  const rise = nextCrossing(sky, 'rise');
  const nextSun = set && (!rise || set < rise) ? { k: 'sunset', t: set } : rise ? { k: 'sunrise', t: rise } : null;
  const days = live.activity?.pushesByDay ?? null;
  const pushes = live.activity ? live.activity.totalPushes : null;
  const thisWeek = field.trains.reduce((a, tr) => a + (tr.days ? tr.days.slice(-7).reduce((x, y) => x + y, 0) : 0), 0);
  return (
    <aside aria-label="Sea state" className="pointer-events-auto absolute top-5 right-6 z-30 flex flex-col items-end gap-2">
      <div className="flex items-start gap-5">
        <Readout label={t ? `tide · ${t.rising ? 'rising' : 'falling'}` : 'tide'} value={t ? t.ft.toFixed(1) : null} unit="ft" size="sm" />
        <Readout label={t ? `next ${t.next.type === 'H' ? 'high' : 'low'}` : 'next tide'} value={t ? clock(t.next.t) : null} size="sm" />
        <Readout label={moonPhaseName(moon.phase)} value={`${Math.round(moon.fraction * 100)}`} unit="% lit" size="sm" />
        <Readout label={nextSun?.k ?? 'sun'} value={nextSun ? clock(nextSun.t) : null} size="sm" />
        <Readout label="work rhythm" value={field.period ? `@ ${field.period}d` : null} size="sm" />
        <div className="flex items-end gap-2">
          <Readout label="pushes / 7d" value={pushes} size="sm" />
          {days && <Sparkline values={days} width={48} height={14} label={`${pushes} pushes in the last 7 days`} className="mb-4" />}
        </div>
      </div>
      <p className="chrome">
        {field.totalCommits ? (
          <>
            {field.totalCommits} commits in 52 weeks{field.allBranches ? ', every branch' : ''} · {thisWeek} this week
          </>
        ) : (
          'counting commits…'
        )}
      </p>
    </aside>
  );
}

function SwellKey({ field, compact }: { field: Field; compact: boolean }) {
  return (
    <div className={cn('chrome flex flex-wrap items-center gap-x-4 gap-y-1 pl-2', compact ? 'max-w-[70vw]' : 'max-w-[44rem]')}>
      <span className="flex items-center gap-1.5">
        <svg width="26" height="10" viewBox="0 0 26 10" aria-hidden className="text-muted-foreground">
          <path d="M0 9 L6 9 C9 9 10 2 13 2 C16 2 17 9 20 9 L26 9" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
        height: commits a day, √ scale
      </span>
      {!compact && (
        <>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-px w-5 bg-muted-foreground" aria-hidden /> flat: a quiet stretch
          </span>
          <span className="flex items-center gap-1.5">
            <span className="text-foreground" aria-hidden>⁘</span> whitecaps: {field.whitecap}+ commits in a week
          </span>
          <span>@ 5d: the rhythm a swell rolls in at</span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-5 border-t border-dashed border-muted-foreground" aria-hidden /> no public history
          </span>
        </>
      )}
    </div>
  );
}

/* ───────────── hover card ───────────── */

function trainSummary(tr: Train, field: Field) {
  if (!tr.days) return `history ${tr.why ?? 'not public'}`;
  return `${tr.total} ${tr.total === 1 ? 'commit' : 'commits'} in 52 weeks${tr.peak && tr.peak.count ? `, busiest the week of ${fmtDate(tr.peak.start)} with ${tr.peak.count}` : ''}${tr.period ? `, a ${tr.period}-day rhythm` : ''}`;
  void field;
}

function weekAt(tr: Train, field: Field, u: number) {
  if (!tr.days) return null;
  const day = Math.min(363, Math.max(0, Math.round(u * 363)));
  const w = Math.floor(day / 7);
  return { start: field.start + w * 7 * DAY, count: tr.weeks![w], day: field.start + day * DAY, dayCount: tr.days[day] };
}

function HoverCard({ train: tr, field, live, weekU }: { train: Train; field: Field; live: NetworkLive; weekU: number | null }) {
  const status = live.statusOf(tr.project);
  const wk = weekU != null ? weekAt(tr, field, weekU) : null;
  return (
    <div className="rounded-md border border-border-strong bg-popover/92 px-3 py-2.5 shadow-lg backdrop-blur-md">
      <div className="flex items-center gap-2">
        <StatusDot status={status} activity={tr.project.activity} />
        <span className={cn('font-mono text-sm font-medium', ROUTES[tr.project.route].text)}>{tr.project.name}</span>
        <span className={cn('chrome ml-auto', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
      </div>
      <p className="mt-0.5 pl-3.5 text-xs text-muted-foreground">{tr.project.tagline}</p>
      <div className="mt-2 grid grid-cols-3 gap-2 border-t border-border pt-2">
        <Readout label="commits / 52w" value={tr.total} size="sm" />
        <Readout label="last 4 wks" value={tr.last28} size="sm" />
        <Readout label="rhythm" value={tr.period ? `@ ${tr.period}d` : null} size="sm" />
      </div>
      <p className="chrome mt-2 tabular">
        {!tr.days ? (
          <>history: {tr.why}</>
        ) : wk ? (
          <>
            week of {fmtDate(wk.start)} · <span className="text-foreground">{wk.count}</span> {wk.count === 1 ? 'commit' : 'commits'}
          </>
        ) : tr.peak?.count ? (
          <>busiest: week of {fmtDate(tr.peak.start)} · {tr.peak.count}</>
        ) : (
          <>no commits in 52 weeks: flat water</>
        )}
      </p>
      <p className="chrome mt-0.5">click to ride it in</p>
    </div>
  );
}

/* ───────────── ride in: the detail ───────────── */

function RideIn({
  train: tr,
  field,
  live,
  open,
  desktop,
  hoverU,
  onClose,
  onSelect,
}: {
  train: Train;
  field: Field;
  live: NetworkLive;
  open: boolean;
  desktop: boolean;
  hoverU: number | null;
  onClose: (viaKeyboard: boolean) => void;
  onSelect: (id: string) => void;
}) {
  const p = tr.project;
  const r = ROUTES[p.route];
  const status = live.statusOf(p);
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  useShowcaseMount(open ? p.showcase : undefined, host);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (open) closeRef.current?.focus({ preventScroll: true });
  }, [open]);
  const wk = hoverU != null ? weekAt(tr, field, hoverU) : null;
  const readouts = (
    <div className={cn('grid grid-cols-3 gap-3', desktop && !p.showcase ? 'max-w-md gap-y-5' : 'sm:grid-cols-6 lg:grid-cols-3')}>
      <Readout label="commits / 52w" value={tr.total} size={desktop && !p.showcase ? 'md' : 'sm'} />
      <Readout label="busiest week" value={tr.peak?.count ? `${tr.peak.count}` : null} unit={tr.peak?.count ? fmtDate(tr.peak.start) : undefined} size={desktop && !p.showcase ? 'md' : 'sm'} />
      <Readout label="last 4 wks" value={tr.last28} size={desktop && !p.showcase ? 'md' : 'sm'} />
      <Readout label="active days" value={tr.activeDays} size={desktop && !p.showcase ? 'md' : 'sm'} />
      <Readout label="rhythm" value={tr.period ? `@ ${tr.period}d` : null} size={desktop && !p.showcase ? 'md' : 'sm'} />
      <Readout label="pushes / 7d" value={tr.pushes7d} size={desktop && !p.showcase ? 'md' : 'sm'} />
    </div>
  );
  const H = typeof window !== 'undefined' ? window.innerHeight : 800;
  const chartBase = desktop ? H * 0.42 : H * 0.33;

  return (
    <section
      role="region"
      aria-label={`${p.name}, ridden in`}
      className={cn('absolute inset-0 z-30 transition-opacity duration-300', open ? 'opacity-100' : 'pointer-events-none opacity-0')}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="absolute top-5 right-4 left-4 flex items-start gap-3 sm:right-6 sm:left-6">
        <div className="min-w-0">
          <h2 className={cn('font-display text-3xl sm:text-4xl', r.text)}>
            <Scramble text={p.name} trigger="manual" replayKey={open ? p.id : undefined} duration={650} />
          </h2>
          <div className="chrome mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <StatusBadge status={status}>{STATUS_META[status].label}</StatusBadge>
            <span className={r.text}>{r.name}</span>
            <span className="max-sm:hidden">{p.tagline}</span>
          </div>
        </div>
        <Button ref={closeRef} variant="outline" size="sm" className="ml-auto shrink-0" onClick={(e) => onClose(e.detail === 0)}>
          <X className="size-3.5" /> Back to the swells
        </Button>
      </div>

      {/* chart caption, over the crest */}
      <div className="chrome absolute right-4 left-4 flex items-center justify-between sm:right-6 sm:left-6" style={{ top: chartBase - (desktop ? H * 0.22 : H * 0.16) - 34 }}>
        <span>
          commits a day, √ scale<span className="max-sm:hidden"> · {fmtDate(field.start, true)} to {fmtDate(field.end - DAY, true)}</span>
        </span>
        <span className="tabular text-muted-foreground">
          {!tr.days ? (
            <>history: {tr.why}</>
          ) : wk ? (
            <>
              week of {fmtDate(wk.start)} · <span className="text-foreground">{wk.count}</span> {wk.count === 1 ? 'commit' : 'commits'} · {fmtDate(wk.day)}: {wk.dayCount}
            </>
          ) : (
            <span className="max-sm:hidden">ember ticks: this week's pushes</span>
          )}
        </span>
      </div>

      {!tr.days && (
        <p className="chrome absolute inset-x-0 text-center" style={{ top: chartBase - (desktop ? H * 0.11 : H * 0.08) }}>
          {tr.why === 'company repo' ? "MAIA's repo belongs to the company, so its history stays off the page" : tr.why === 'counting' ? "still counting this year's commits" : 'no repo to read a history from'}
        </p>
      )}
      <div
        className="absolute right-0 bottom-0 left-0 overflow-y-auto overscroll-contain"
        style={{ top: chartBase + 30, background: 'linear-gradient(to bottom, color-mix(in oklch, var(--background) 55%, transparent), color-mix(in oklch, var(--background) 88%, transparent) 120px)' }}
      >
        <div className={cn('mx-auto grid max-w-[1400px] gap-8 px-4 pt-4 pb-24 sm:px-6', desktop && (p.showcase ? 'grid-cols-[minmax(0,26rem)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,34rem)_minmax(0,1fr)] gap-16'))}>
          <div className="flex min-w-0 flex-col gap-5">
            {(p.showcase || !desktop) && readouts}
            <ProjectFacts project={p} live={live} onSelect={onSelect} />
          </div>
          {p.showcase ? (
            <div className="min-w-0">
              <div ref={setHost} className="showcase-host" />
            </div>
          ) : (
            desktop && <div className="min-w-0 pt-1">{readouts}</div>
          )}
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {open ? `${p.name}. ${trainSummary(tr, field)}.` : ''}
      </span>
      {/* the tag row for screen readers who can't see the chart */}
      <div className="sr-only">
        {tr.weeks && (
          <table>
            <caption>{p.name}: commits per week</caption>
            <tbody>
              {tr.weeks.map((c, i) => (
                <tr key={i}>
                  <th scope="row">{fmtDate(field.start + i * 7 * DAY)}</th>
                  <td>{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

