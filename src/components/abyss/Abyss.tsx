import * as React from 'react';
import { ArrowUp, Waves, Radar, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { RelativeTime, ROUTES, Scramble, StatusDot, STATUS_META, type Route } from '@/components/system';
import { ProjectFacts, useNetworkLive, useShowcaseMount, type NetworkLive } from '@/components/network/shared';
import { EDGES_BY_NODE, PROJECTS, PROJECT_BY_ID, ROUTE_ORDER, type Project } from '@/data/projects';
import { useLive } from '@/hooks/use-live';
import type { TideData } from '@/lib/ocean';
import { cn } from '@/lib/utils';
import { decode } from '@/lib/scramble';
import { FORMS, ZONES, zoneOf } from '@/lib/abyss/depth';
import { World, type Targets } from '@/lib/abyss/engine';
import { HourDial } from './HourDial';

const ProjectNetwork = React.lazy(() => import('@/components/network/ProjectNetwork'));
const MobileNetwork = React.lazy(() => import('@/components/network/MobileNetwork'));
const StationSheet = React.lazy(() => import('@/components/network/MobileNetwork').then((m) => ({ default: m.StationSheet })));

type View = 'ocean' | 'chart';

/**
 * Abyss: the dive from the surface to the abyssal floor, and the projects living at
 * depth. One island, so the water, the creatures, their labels, the gauge and the chart
 * all move in one frame.
 */
export default function Abyss({ start = 'surface' }: { start?: 'surface' | 'deep' }) {
  const live = useNetworkLive();
  const { data: tide } = useLive<TideData>('/api/tide', 30 * 60_000);
  const { data: pulse } = useLive<{ weeks: Record<string, number[] | null> }>('/api/pulse', 60 * 60_000);

  const surfaceCv = React.useRef<HTMLCanvasElement>(null);
  const waterCv = React.useRef<HTMLCanvasElement>(null);
  const fxCv = React.useRef<HTMLCanvasElement>(null);
  const surfaceSec = React.useRef<HTMLElement>(null);
  const deepSec = React.useRef<HTMLElement>(null);
  const styleRef = React.useRef<HTMLStyleElement | null>(null);
  const worldRef = React.useRef<World | null>(null);
  const chartRef = React.useRef<HTMLDivElement>(null);
  const detailRef = React.useRef<HTMLDivElement>(null);
  const markerRef = React.useRef<HTMLDivElement>(null);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const depthRef = React.useRef<HTMLSpanElement>(null);
  const zoneRef = React.useRef<HTMLSpanElement>(null);
  const tideRef = React.useRef<HTMLSpanElement>(null);
  const chartDepthRef = React.useRef<HTMLSpanElement>(null);

  const [ready, setReady] = React.useState(false);
  const [under, setUnder] = React.useState(false);
  const [view, setView] = React.useState<View>('ocean');
  const [chartMounted, setChartMounted] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [docked, setDocked] = React.useState(false);
  const [routeFocus, setRouteFocus] = React.useState<Route | null>(null);
  const [mobile, setMobile] = React.useState(false);
  const [noWater, setNoWater] = React.useState(false);
  const [, setLayoutTick] = React.useReducer((n: number) => n + 1, 0);

  /* ── the engine ── */
  React.useLayoutEffect(() => {
    let style = document.getElementById('sky-palette') as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = 'sky-palette';
      document.head.appendChild(style);
    }
    styleRef.current = style;
    const w = new World({ surface: surfaceCv.current!, water: waterCv.current!, fx: fxCv.current! }, { surface: surfaceSec.current!, deep: deepSec.current! }, style);
    w.gauge = { marker: markerRef.current, track: trackRef.current, ticks: [...(trackRef.current?.querySelectorAll<HTMLElement>('[data-m]') ?? [])] };
    w.hooks = {
      onUnder: setUnder,
      onDepth: ({ metres, zone, under: u, tide: td }) => {
        if (depthRef.current) depthRef.current.textContent = u ? `${Math.round(metres).toLocaleString('en-US')} m` : 'surface';
        if (chartDepthRef.current) chartDepthRef.current.textContent = `${Math.round(metres).toLocaleString('en-US')} m`;
        const zt = u ? (zone ?? '') : 'Ocean Beach';
        // crossing into a new zone, the gauge decodes its name
        if (zoneRef.current && zoneRef.current.dataset.zone !== zt) {
          zoneRef.current.dataset.zone = zt;
          decode(zoneRef.current, zt, { duration: 600 });
        }
        if (tideRef.current) tideRef.current.textContent = td ? `tide ${td}` : 'tide --';
      },
      onPhaseDone: (p) => {
        setBusy(false);
        if (p === 'ocean') setChartMounted(false);
      },
    };
    worldRef.current = w;
    setNoWater(!w.hasWater);
    setMobile(window.innerWidth < 1024);
    w.start();
    setReady(true);

    const onResize = () => {
      w.resize();
      setMobile(window.innerWidth < 1024);
      setLayoutTick();
    };
    const onScroll = () => w.kick();
    const onPointer = (e: PointerEvent) => w.pointer(e.clientX, e.clientY);
    const onVis = () => (document.hidden ? w.stop() : w.start());
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    // the home board's height changes as live panels load; keep the sections in step
    const ro = new ResizeObserver(() => w.kick());
    ro.observe(document.body);
    return () => {
      w.stop();
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // have the chart's code parsed during the first quiet moment after load, so neither
  // the dive nor the switch ever stalls on it
  React.useEffect(() => {
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
    const t = setTimeout(() => idle(() => {
      if (window.innerWidth >= 1024) import('@/components/network/ProjectNetwork');
      else import('@/components/network/MobileNetwork');
    }, { timeout: 4000 }), 1800);
    return () => clearTimeout(t);
  }, []);

  // readings in
  React.useEffect(() => {
    worldRef.current?.setReadings({
      pushes: live.activity?.pushes ?? [],
      tide: tide && 'extremes' in tide ? tide : null,
      pulse: pulse?.weeks ?? {},
      statusOf: live.statusOf,
    });
  }, [live.activity, live.statusOf, tide, pulse]);

  React.useEffect(() => {
    const w = worldRef.current;
    if (!w) return;
    w.hovered = hovered;
    w.selected = selected;
    w.routeFocus = routeFocus;
    w.detail = detailRef.current;
    w.kick();
  });

  /* ── moving through the column ── */
  const glide = React.useCallback((to: number, ms = 2200) => {
    const from = window.scrollY;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || Math.abs(to - from) < 4) {
      window.scrollTo({ top: to, behavior: 'instant' as ScrollBehavior });
      return;
    }
    const dur = Math.min(ms, 600 + Math.abs(to - from) * 0.5);
    const t0 = performance.now();
    let cancelled = false;
    const cancel = () => (cancelled = true);
    window.addEventListener('wheel', cancel, { once: true, passive: true });
    window.addEventListener('touchstart', cancel, { once: true, passive: true });
    const step = (now: number) => {
      if (cancelled) return;
      const f = Math.min(1, (now - t0) / dur);
      const e = 0.5 - 0.5 * Math.cos(Math.PI * f);
      window.scrollTo({ top: from + (to - from) * e, behavior: 'instant' as ScrollBehavior });
      if (f < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, []);

  const dive = React.useCallback(() => {
    const w = worldRef.current;
    if (w) glide(w.zoneScroll(0), 3200);
  }, [glide]);
  const surface = React.useCallback(() => {
    setSelected(null);
    glide(0, 5200);
  }, [glide]);

  React.useEffect(() => {
    const d = () => dive();
    window.addEventListener('abyss:dive', d);
    return () => window.removeEventListener('abyss:dive', d);
  }, [dive]);

  const select = React.useCallback(
    (id: string | null, scroll = true) => {
      setSelected(id);
      setDocked(false);
      if (id) history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
      else if (location.hash) history.replaceState(null, '', `${location.pathname}${location.search}`);
      const w = worldRef.current;
      if (id && w && scroll) {
        const y = w.scrollFor(id, window.innerWidth < 1024 ? 0.32 : 0.42);
        if (y != null) glide(y, 1400);
      }
    },
    [glide],
  );

  /* ── modes ── */
  const toChart = React.useCallback(() => {
    const w = worldRef.current;
    if (!w || busy || view === 'chart') return;
    setSelected(null);
    setDocked(false);
    setHovered(null);
    setBusy(true);
    setView('chart');
    setChartMounted(true);
    const u = new URL(location.href);
    u.searchParams.set('view', 'chart');
    history.replaceState(null, '', u);
  }, [busy, view]);

  const toOcean = React.useCallback(() => {
    const w = worldRef.current;
    if (!w || busy || view === 'ocean') return;
    setBusy(true);
    setView('ocean');
    w.toOcean();
    const u = new URL(location.href);
    u.searchParams.delete('view');
    history.replaceState(null, '', u);
  }, [busy, view]);

  // when the chart overlay exists, hand the engine its targets and start the morph
  React.useLayoutEffect(() => {
    const w = worldRef.current;
    if (!w || !chartMounted || view !== 'chart' || w.phase !== 'ocean') return;
    w.chartEl = chartRef.current;
    if (chartRef.current) {
      chartRef.current.style.clipPath = w.motion ? 'circle(0px at 50% 50%)' : 'none';
      chartRef.current.style.opacity = '1';
    }
    const launch = (targets: Targets) => w.toChart(targets);
    if (window.innerWidth >= 1024) launch(World.chartTargets(window.innerWidth, window.innerHeight));
    else {
      // phones: the stations are measured once the line view has laid out
      let tries = 0;
      const measure = () => {
        const nodes: Targets['nodes'] = {};
        document.querySelectorAll<HTMLElement>('[data-chart] [data-node]').forEach((el) => {
          const r = el.getBoundingClientRect();
          nodes[el.dataset.node!] = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: 18, h: 18, diamond: PROJECT_BY_ID[el.dataset.node!]?.kind === 'satellite' };
        });
        if (Object.keys(nodes).length < PROJECTS.length && tries++ < 30) return requestAnimationFrame(measure);
        for (const p of PROJECTS) nodes[p.id] ??= { x: window.innerWidth / 2, y: window.innerHeight + 40, w: 14, h: 14, diamond: p.kind === 'satellite' };
        // stations below the fold: their returns line up along the bottom edge, in list
        // order, as if waiting to scroll into view
        const below = Object.entries(nodes).filter(([, n]) => n.y > window.innerHeight - 24).sort((a, b) => a[1].y - b[1].y);
        below.forEach(([, n], i) => {
          n.x = 24 + ((i + 0.5) / below.length) * (window.innerWidth - 48);
          n.y = window.innerHeight - 18 - (i % 2) * 10;
        });
        launch({ nodes, edges: [] });
      };
      requestAnimationFrame(measure);
    }
  }, [chartMounted, view]);

  // scroll is held while the chart is up; a scroll on the open water dissolves it back
  React.useEffect(() => {
    if (view !== 'chart') return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = prev;
    };
  }, [view]);
  React.useEffect(() => {
    if (view !== 'chart') return;
    const el = chartRef.current;
    const onWheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement;
      if (Math.abs(e.deltaY) < 24 || busy) return;
      if (t.closest('article, section[role=region], nav, aside, [role=dialog], button, [data-scrolls]')) return;
      toOcean();
    };
    el?.addEventListener('wheel', onWheel, { passive: true });
    return () => el?.removeEventListener('wheel', onWheel);
  }, [view, busy, toOcean]);

  // the showcase dock holds the page still too
  React.useEffect(() => {
    if (!docked) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = prev;
    };
  }, [docked]);

  /* ── arriving: /next/projects, #deep links, ?view=chart, ?hour= ── */
  React.useEffect(() => {
    if (!ready) return;
    const w = worldRef.current!;
    const params = new URLSearchParams(location.search);
    const id = decodeURIComponent(location.hash.slice(1));
    const wantChart = params.get('view') === 'chart';
    const target = () => (id && PROJECT_BY_ID[id] && !wantChart ? w.scrollFor(id, window.innerWidth < 1024 ? 0.32 : 0.42) : start === 'deep' || wantChart ? w.zoneScroll(0) : null);
    if (target() == null) return;
    history.scrollRestoration = 'manual';
    const pin = () => {
      const y = target();
      if (y != null) window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    };
    pin();
    const ro = new ResizeObserver(pin);
    ro.observe(document.body);
    const stop = () => {
      ro.disconnect();
      for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(e, stop, true);
    };
    for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, stop, { capture: true, passive: true });
    const t = setTimeout(() => {
      stop();
      if (id && PROJECT_BY_ID[id] && !wantChart) setSelected(id);
      if (wantChart) toChart();
    }, wantChart ? 500 : 900);
    if (id && PROJECT_BY_ID[id] && !wantChart) setSelected(id);
    return () => {
      stop();
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // the address follows you: above the water it's home, below it's the projects
  React.useEffect(() => {
    const base = location.pathname.replace(/\/projects\/?$/, '').replace(/\/$/, '') || '';
    const path = under ? `${base}/projects` : `${base}/`;
    if (location.pathname !== path) history.replaceState(null, '', `${path}${location.search}${location.hash}`);
  }, [under]);

  // keys
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || view !== 'ocean') return;
      if (docked) setDocked(false);
      else if (selected) {
        const id = selected;
        select(null, false);
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-creature="${id}"]`)?.focus({ preventScroll: true }));
      } else if (routeFocus) setRouteFocus(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, docked, selected, routeFocus, select]);

  const w = worldRef.current;
  const col = w?.col;
  // the sonar chart marks every station with the depth it lives at in the column
  const soundings = React.useMemo(
    () => Object.fromEntries((col?.slots ?? []).map((s) => [s.id, `${Math.round(s.depth).toLocaleString('en-US')} m`])),
    [col],
  );
  const selectedProject = selected ? PROJECT_BY_ID[selected] : null;
  const counts = Object.fromEntries(ZONES.map((z) => [z.id, PROJECTS.filter((p) => zoneOf(p) === z.id).length]));

  return (
    <>
      {/* the world's three layers */}
      <canvas ref={surfaceCv} aria-hidden className="pointer-events-none fixed inset-0 -z-30 h-full w-full" />
      <canvas ref={waterCv} aria-hidden className="pointer-events-none fixed inset-0 -z-20 h-full w-full" style={{ visibility: 'hidden' }} />
      {noWater && <div aria-hidden className="abyss-fallback pointer-events-none fixed inset-0 -z-20" style={{ opacity: under ? 1 : 0 }} />}
      <canvas ref={fxCv} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />

      {/* the dive */}
      <section ref={surfaceSec} id="surface" aria-label="Under the surface" className="relative" />

      {/* the creatures' names: real buttons that follow the light */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-label="Projects" role="list" inert={view !== 'ocean' || busy}>
        {col?.slots.map((s) => (
          <CreatureLabel
            key={s.id}
            project={PROJECT_BY_ID[s.id]}
            live={live}
            side={s.x > 0.6 ? 'left' : 'right'}
            selected={selected === s.id}
            dim={(hovered && hovered !== s.id) || (routeFocus && PROJECT_BY_ID[s.id].route !== routeFocus) ? true : false}
            refEl={(el) => {
              if (worldRef.current && el) worldRef.current.labels[s.id] = el;
            }}
            onHover={(v) => setHovered(v ? s.id : null)}
            onFocusIn={() => {
              const y = worldRef.current?.scrollFor(s.id, 0.45);
              if (y == null) return;
              if (Math.abs(window.scrollY - y) > window.innerHeight * 0.3) window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
            }}
            onClick={() => select(selected === s.id ? null : s.id)}
          />
        ))}
        {selectedProject && view === 'ocean' && !mobile && (
          <div ref={detailRef} className="absolute top-0 left-0 will-change-transform">
            <CreatureDetail
              project={selectedProject}
              live={live}
              weeks={selectedProject.repo ? pulse?.weeks?.[selectedProject.repo] ?? null : null}
              side={(col?.slots.find((s) => s.id === selected)?.x ?? 0) > 0.55 ? 'left' : 'right'}
              onClose={() => select(null, false)}
              onSelect={(id) => select(id)}
              onShowcase={() => setDocked(true)}
            />
          </div>
        )}
      </div>

      <section ref={deepSec} id="deep" aria-label="The projects, by depth" className={cn('relative transition-opacity duration-500', view === 'chart' && 'opacity-0')}>
        {col &&
          ZONES.map((z, i) => (
            <header key={z.id} className="abyss-halo absolute left-0 w-full px-5 sm:px-10" style={{ top: col.zoneTops[z.id] + window.innerHeight * 0.1 }}>
              <div className="abyss-pool inline-block max-w-[44ch]">
              <h2 className="font-display text-3xl text-foreground sm:text-4xl">
                <Scramble text={z.name} />
              </h2>
              <p className="chrome mt-2">
                {z.from.toLocaleString('en-US')}–{z.to.toLocaleString('en-US')} m
              </p>
              <p className="mt-3 max-w-[38ch] text-sm leading-relaxed text-muted-foreground">
                {z.says}. {counts[z.id]} {counts[z.id] === 1 ? 'system lives' : 'systems live'} here, each pulsing at its real cadence ({z.heartbeat}).
                {i === 0 && ' The brighter a form, the more was pushed to it this week.'}
              </p>
              </div>
            </header>
          ))}
        {col && (
          <footer className="abyss-halo abyss-pool absolute left-0 px-5 sm:px-10" style={{ top: col.floorY + window.innerHeight * 0.3 }}>
            <p className="font-display text-2xl text-foreground">Abyssal plain</p>
            <p className="chrome mt-1">4,000 m, the floor of the column</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={surface}>
              <ArrowUp className="size-3.5" aria-hidden /> Return to the surface
            </Button>
          </footer>
        )}
      </section>

      {/* phones: detail rises in a sheet */}
      {mobile && (
        <Sheet open={!!selectedProject && view === 'ocean'} onOpenChange={(v) => !v && select(null, false)}>
          <SheetContent side="bottom" className="max-h-[88dvh] gap-0 rounded-t-lg border-border-strong p-0">
            <React.Suspense fallback={null}>{selectedProject && <StationSheet key={selectedProject.id} project={selectedProject} live={live} onSelect={(id) => select(id)} />}</React.Suspense>
          </SheetContent>
        </Sheet>
      )}

      {docked && selectedProject?.showcase && <AbyssDock project={selectedProject} live={live} side={(col?.slots.find((s) => s.id === selected)?.x ?? 0) > 0.55 ? 'right' : 'left'} onClose={() => setDocked(false)} onSelect={(id) => select(id)} />}

      {/* the sonar chart */}
      {chartMounted && (
        <div ref={chartRef} data-chart className={cn('fixed inset-0 z-20', mobile && 'overflow-y-auto overscroll-contain')} style={{ clipPath: 'circle(0px at 50% 50%)' }}>
          <React.Suspense fallback={null}>
            {mobile ? (
              <div className="pt-14">
                <MobileNetwork />
              </div>
            ) : (
              <ProjectNetwork bare notes={soundings} />
            )}
          </React.Suspense>
        </div>
      )}

      {/* the instrument's own line: where you are taking the reading from */}
      {chartMounted && view === 'chart' && !mobile && !busy && (
        <p className="chrome abyss-plate fixed bottom-4 left-1/2 z-30 -translate-x-1/2 px-2 py-1 tabular" aria-live="off">
          sounding from <span ref={chartDepthRef} className="text-muted-foreground" /> · {PROJECTS.length} returns · one sweep every 7 s
        </p>
      )}

      {/* chrome: the mode switch and the hour, top centre */}
      <div className="fixed top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5">
        <div className={cn('abyss-pill flex items-center gap-0.5 rounded-sm p-0.5 transition-opacity duration-300', under || view === 'chart' ? 'opacity-100' : 'pointer-events-none opacity-0')} role="group" aria-label="How to see the projects">
          <ModeButton on={view === 'ocean'} disabled={busy} onClick={toOcean} icon={<Waves className="size-3" aria-hidden />} label="living light" />
          <ModeButton on={view === 'chart'} disabled={busy} onClick={toChart} icon={<Radar className="size-3" aria-hidden />} label="sonar chart" />
          {view === 'ocean' && (
            <Button variant="chrome" size="sm" className="h-7 px-2" onClick={surface} aria-label="Return to the surface">
              <ArrowUp className="size-3" aria-hidden />
            </Button>
          )}
        </div>
        <HourDial />
      </div>

      {/* depth gauge, right edge */}
      <aside aria-label="Depth" className={cn('abyss-halo fixed right-3 bottom-3 z-30 flex flex-col items-end gap-3 transition-opacity duration-300 sm:top-1/2 sm:right-5 sm:bottom-auto sm:-translate-y-1/2', view === 'chart' && 'opacity-0', !under && 'max-sm:opacity-0')}>
        <div className="abyss-plate flex flex-col items-end px-2 py-1">
          <span ref={depthRef} className="font-mono text-sm text-foreground tabular sm:text-base" aria-live="off">surface</span>
          <span ref={zoneRef} className="chrome">Ocean Beach</span>
          <span ref={tideRef} className="chrome hidden sm:block">tide --</span>
        </div>
        <div ref={trackRef} className="relative hidden h-[34vh] w-3 sm:block" aria-hidden>
          <span className="absolute top-0 right-0 h-full w-px bg-[color-mix(in_oklch,var(--foreground)_25%,transparent)]" />
          {[...ZONES.map((z) => z.from), 4000].map((m) => (
            <span key={m} data-m={m} className="absolute right-0 h-px w-2.5 bg-[color-mix(in_oklch,var(--foreground)_45%,transparent)]" />
          ))}
          <div ref={markerRef} className="absolute top-0 right-[-3px] will-change-transform">
            <span className="block size-[7px] -translate-y-1/2 rounded-full bg-foreground" />
          </div>
        </div>
      </aside>

      {/* how to read the water: routes are forms */}
      <nav aria-label="Forms" className={cn('fixed bottom-3 left-3 z-30 hidden transition-opacity duration-300 sm:left-5 md:block', under && view === 'ocean' ? 'opacity-100' : 'pointer-events-none opacity-0')}>
        <ul className="abyss-plate flex flex-wrap items-center gap-1 p-0.5">
          {ROUTE_ORDER.map((r) => {
            const on = routeFocus === r;
            return (
              <li key={r}>
                <Button variant="chrome" aria-pressed={on} data-state={on ? 'on' : 'off'} className="gap-1.5" onClick={() => setRouteFocus(on ? null : r)} title={FORMS[r].why}>
                  <span className="h-0.5 w-3.5 rounded-full" style={{ background: ROUTES[r].stroke }} aria-hidden />
                  <span className={on ? ROUTES[r].text : undefined}>{ROUTES[r].name}</span>
                  <span className="text-faint-foreground">{FORMS[r].form}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

function ModeButton({ on, disabled, onClick, icon, label }: { on: boolean; disabled: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled && !on}
      onClick={onClick}
      className={cn(
        'flex h-7 items-center gap-1.5 rounded-xs px-2 font-mono text-2xs transition-colors duration-200 sm:px-2.5',
        on ? 'bg-[color-mix(in_oklch,var(--foreground)_12%,transparent)] text-foreground' : 'text-faint-foreground hover:text-foreground',
      )}
    >
      {icon}
      <span className="sr-only sm:not-sr-only">{label}</span>
    </button>
  );
}

/* ───────────── a creature's name ───────────── */

function CreatureLabel({
  project: p,
  live,
  side,
  selected,
  dim,
  refEl,
  onHover,
  onFocusIn,
  onClick,
}: {
  project: Project;
  live: NetworkLive;
  side: 'left' | 'right';
  selected: boolean;
  dim: boolean;
  refEl: (el: HTMLDivElement | null) => void;
  onHover: (v: boolean) => void;
  onFocusIn: () => void;
  onClick: () => void;
}) {
  const r = ROUTES[p.route];
  const status = live.statusOf(p);
  const pushed = p.repo ? live.pushedAt[p.repo] : undefined;
  const pushes = p.repo ? (live.activity?.pushes ?? []).filter((x) => x.repo === p.repo).length : null;
  const big = p.kind === 'project';
  return (
    <div ref={refEl} role="listitem" className="absolute top-0 left-0 will-change-transform" style={{ visibility: 'hidden' }}>
      <button
        type="button"
        data-creature={p.id}
        aria-expanded={selected}
        aria-label={`${p.name}: ${p.tagline}. ${STATUS_META[status].label}. ${FORMS[p.route].form} in the ${zoneOf(p)} zone.`}
        onClick={onClick}
        onPointerEnter={() => onHover(true)}
        onPointerLeave={() => onHover(false)}
        onFocus={() => {
          onHover(true);
          onFocusIn();
        }}
        onBlur={() => onHover(false)}
        className={cn(
          'group/c pointer-events-auto absolute -translate-y-1/2 cursor-pointer rounded-md transition-opacity duration-200 ease-snap',
          big ? '-ml-11 h-24 w-22' : '-ml-7 h-16 w-14',
          dim && 'opacity-40',
        )}
      >
        <span
          className={cn(
            'abyss-halo absolute top-1/2 flex -translate-y-1/2 flex-col gap-0.5 whitespace-nowrap',
            side === 'right' ? (big ? 'left-[calc(100%+6px)] items-start text-left' : 'left-[calc(100%+2px)] items-start text-left') : big ? 'right-[calc(100%+6px)] items-end text-right' : 'right-[calc(100%+2px)] items-end text-right',
          )}
        >
          <span className={cn('abyss-plate flex gap-x-2 px-1.5 py-0.5 max-sm:flex-col max-sm:gap-0', side === 'left' ? 'items-end sm:items-center' : 'items-start sm:items-center')}>
            <span className={cn('font-mono font-medium', big ? 'text-sm' : 'text-xs', r.text)}>
              <Scramble text={p.name} />
            </span>
            <span className={cn('chrome', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
          </span>
          <span className={cn('abyss-plate px-1.5 text-xs text-muted-foreground transition-opacity duration-200', selected ? 'opacity-0' : 'opacity-0 group-hover/c:opacity-100 group-focus-visible/c:opacity-100')}>{p.tagline}</span>
          <span className={cn('chrome abyss-plate px-1.5 transition-opacity duration-200', selected ? 'opacity-0' : 'opacity-0 group-hover/c:opacity-100 group-focus-visible/c:opacity-100')}>
            {EDGES_BY_NODE[p.id].length} links
            {p.repo && (
              <>
                {' · '}
                {pushes != null && live.activity ? `${pushes} pushes / 7d` : 'pushes --'}
                {' · '}last push {pushed ? <RelativeTime date={pushed} tick={60_000} /> : '--'}
              </>
            )}
          </span>
        </span>
      </button>
    </div>
  );
}

/* ───────────── opened in the water ───────────── */

function CreatureDetail({
  project: p,
  live,
  weeks,
  side,
  onClose,
  onSelect,
  onShowcase,
}: {
  project: Project;
  live: NetworkLive;
  weeks: number[] | null;
  side: 'left' | 'right';
  onClose: () => void;
  onSelect: (id: string) => void;
  onShowcase: () => void;
}) {
  const r = ROUTES[p.route];
  const status = live.statusOf(p);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => closeRef.current?.focus({ preventScroll: true }), [p.id]);
  const total = weeks?.reduce((a, b) => a + b, 0) ?? null;
  const active = weeks?.filter((x) => x > 0).length ?? null;
  return (
    <section
      role="region"
      aria-label={`${p.name}, opened`}
      className={cn(
        'pointer-events-auto absolute w-[340px] -translate-y-1/2 rounded-lg border bg-popover/95 shadow-2xl backdrop-blur-md',
        'abyss-open',
        side === 'right' ? 'left-[150px]' : 'right-[150px]',
      )}
      style={{ borderColor: `color-mix(in oklch, ${r.stroke} 40%, transparent)` }}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <StatusDot status={status} activity={p.activity} />
        <h3 className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble text={p.name} trigger="mount" duration={500} />
        </h3>
        <span className="chrome">{FORMS[p.route].form}</span>
        <Button ref={closeRef} variant="ghost" size="icon" className="ml-auto size-7" onClick={onClose} aria-label={`Close ${p.name}`}>
          <X className="size-4" />
        </Button>
      </header>
      <div className="max-h-[min(520px,62vh)] overflow-y-auto overscroll-contain px-4 pt-3 pb-4" data-scrolls>
        <p className="mb-3 text-sm text-foreground">{p.tagline}</p>
        <ProjectFacts project={p} live={live} onSelect={onSelect} showStatus />
        {p.repo && <YearOfCommits weeks={weeks} total={total} active={active} colour={r.stroke} />}
        {p.showcase && (
          <Button variant="outline" size="sm" className="mt-3 w-full" onClick={onShowcase}>
            {p.showcase === 'alldifferent' ? 'Play it here' : 'Open the showcase'}
          </Button>
        )}
      </div>
    </section>
  );
}

/** 52 weekly totals from GitHub; hover or arrow through the weeks to read one */
function YearOfCommits({ weeks, total, active, colour }: { weeks: number[] | null; total: number | null; active: number | null; colour: string }) {
  const [at, setAt] = React.useState<number | null>(null);
  const W = 150, H = 30;
  const max = Math.max(1, ...(weeks ?? [1]));
  const x = (i: number) => (i / 51) * W;
  const y = (v: number) => H - 1 - (v / max) * (H - 3);
  const weekLabel = (i: number) => {
    const d = new Date(Date.now() - (51 - i) * 7 * 86_400_000);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  return (
    <div className="mt-3 flex items-end justify-between gap-3 border-t border-border pt-3">
      <div className="flex min-w-0 flex-col">
        <span className="chrome">{at != null && weeks ? `week of ${weekLabel(at)}` : 'commits / 52 weeks'}</span>
        <span className="font-mono text-sm text-foreground tabular">{at != null && weeks ? `${weeks[at]} commits` : total ?? '--'}</span>
        <span className="chrome">{active != null ? `${active} weeks with commits` : 'weekly counts unavailable'}</span>
      </div>
      {weeks && (
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          tabIndex={0}
          aria-label={`${total} commits over the last 52 weeks; ${active} weeks had commits. Use arrow keys to read week by week.`}
          className="shrink-0 overflow-visible rounded-xs outline-offset-4"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setAt(Math.max(0, Math.min(51, Math.round(((e.clientX - r.left) / r.width) * 51))));
          }}
          onPointerLeave={() => setAt(null)}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setAt((v) => Math.max(0, (v ?? 52) - 1));
            if (e.key === 'ArrowRight') setAt((v) => Math.min(51, (v ?? -1) + 1));
          }}
        >
          <line x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} stroke="currentColor" className="text-faint-foreground" opacity={0.4} />
          {weeks.map((v, i) => (v > 0 ? <rect key={i} x={x(i) - 1} y={y(v)} width={2} height={H - 1 - y(v)} rx={1} fill={colour} opacity={at == null || at === i ? 0.9 : 0.35} /> : null))}
          {at != null && <line x1={x(at)} x2={x(at)} y1={0} y2={H} stroke="currentColor" className="text-foreground" opacity={0.5} />}
        </svg>
      )}
    </div>
  );
}

function AbyssDock({ project, live, side, onClose, onSelect }: { project: Project; live: NetworkLive; side: 'left' | 'right'; onClose: () => void; onSelect: (id: string) => void }) {
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  useShowcaseMount(project.showcase, host);
  React.useEffect(() => closeRef.current?.focus(), [project.id]);
  const r = ROUTES[project.route];
  const status = live.statusOf(project);
  return (
    <section
      role="region"
      aria-label={`${project.name} showcase`}
      className={cn('abyss-open fixed top-16 bottom-16 z-40 flex w-[min(700px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border bg-popover/95 shadow-2xl backdrop-blur-md', side === 'right' ? 'right-4 sm:right-16' : 'left-4 sm:left-8')}
      style={{ borderColor: `color-mix(in oklch, ${r.stroke} 35%, transparent)` }}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <StatusDot status={status} activity={project.activity} />
        <h2 className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble text={project.name} trigger="mount" duration={500} />
        </h2>
        <span className="chrome">{project.tagline}</span>
        <Button ref={closeRef} variant="ghost" size="icon" className="ml-auto size-7" onClick={onClose} aria-label="Close showcase">
          <X className="size-4" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div ref={setHost} className="showcase-host p-4" />
        <div className="border-t border-border px-4 py-4">
          <ProjectFacts project={project} live={live} onSelect={onSelect} />
        </div>
      </div>
    </section>
  );
}
