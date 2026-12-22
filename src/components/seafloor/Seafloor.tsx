import * as React from 'react';
import { ArrowUp } from 'lucide-react';
import { ROUTES, type Route } from '@/components/system';
import { cn } from '@/lib/utils';
import { useLive } from '@/hooks/use-live';
import { prefersReducedMotion } from '@/lib/scramble';
import { deepPalette, getPalette, onPalette, setDeep, startDaylight } from '@/lib/daylight';
import { DIVE, darknessAt, glideTo, metresAt, onDescent, restY, zoneAt } from '@/lib/descent';
import type { TideData } from '@/lib/ocean';
import { EDGES, EDGES_BY_NODE, PROJECTS, PROJECT_BY_ID } from '@/data/projects';
import { useNetworkLive } from '@/components/network/shared';
import { place, routeEdges, type Size } from '@/components/network/layout';
import ProjectNetwork, { ShowcaseDock } from '@/components/network/ProjectNetwork';
import MobileNetwork from '@/components/network/MobileNetwork';
import type { Projected, SeafloorEngine } from './engine';
import { buildMounts, oceanLayout, type Mount, type Pt, type Survey } from './terrain';
import { ChartLegend, ChartReadouts, SummitLabels, SurveyCallout, TitleBlock } from './OceanChart';

type Mode = 'ocean' | 'network';
export type Start = 'home' | 'seafloor' | 'network';

/**
 * The bottom of the page: the seafloor (ocean mode) and the project network (graph
 * mode), which are the same 22 objects seen two ways. One WebGL canvas draws the water,
 * the seabed and the cables for both; HTML lays the labels, the chart furniture and, in
 * graph mode, the network's stations on top, each pinned to where the GPU put its summit.
 */
export default function Seafloor({ start: requested = 'home' }: { start?: Start }) {
  // an old #project link lands in the network, which opens that station inline
  const [start] = React.useState<Start>(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    return requested === 'seafloor' && PROJECT_BY_ID[id] ? 'network' : requested;
  });
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const engineRef = React.useRef<SeafloorEngine | null>(null);
  const [glOk, setGlOk] = React.useState(true);
  const [size, setSize] = React.useState<Size | null>(null);
  const [arrived, setArrived] = React.useState(false);
  const [mode, setMode] = React.useState<Mode>(start === 'network' ? 'network' : 'ocean');
  const [net, setNet] = React.useState<'off' | 'enter' | 'on' | 'leave'>('off');
  const [netKey, setNetKey] = React.useState(0);
  const [labelsIn, setLabelsIn] = React.useState(false);
  // deep links: #id opens that seamount (seafloor) or station (network)
  const [selected, setSelected] = React.useState<string | null>(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    return PROJECT_BY_ID[id] ? id : null;
  });
  const [hovered, setHovered] = React.useState<string | null>(null);
  const [routeFocus, setRouteFocus] = React.useState<Route | null>(null);
  const [docked, setDocked] = React.useState(false);
  const [motion] = React.useState(() => !prefersReducedMotion());
  const [engineReady, setEngineReady] = React.useState(0);

  const live = useNetworkLive();
  const { data: survey } = useLive<Survey>('/api/bathymetry', 6 * 3_600_000);
  const { data: tideRaw } = useLive<TideData>('/api/tide', 30 * 60_000);
  const tide = tideRaw && 'extremes' in tideRaw ? tideRaw : null;
  const mobile = size ? size.w < 1024 : false;

  const mounts = React.useMemo<Mount[]>(() => buildMounts(survey, live.activity?.pushes ?? null, mobile ? 0.62 : 1), [survey, live.activity, mobile]);

  // shared state the per-frame callback reads without re-subscribing
  const st = React.useRef({ mode, net, arrived, labelsIn, mobile, focusId: null as string | null });
  st.current = { mode, net, arrived, labelsIn, mobile, focusId: null };

  /* ── stage size ── */
  React.useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ── the engine (three.js is loaded only now, after the page is up) ── */
  React.useEffect(() => {
    let cancelled = false;
    let offPal = () => {};
    const load = async () => {
      const mod = await import('./engine');
      if (cancelled || !canvasRef.current) return;
      if (!mod.webglAvailable()) {
        setGlOk(false);
        return;
      }
      startDaylight();
      const e = new mod.SeafloorEngine(canvasRef.current, { reducedMotion: !motion, mobile: window.innerWidth < 1024 });
      engineRef.current = e;
      e.setPalette(getPalette());
      offPal = onPalette((p) => {
        e.setPalette(p);
        if (!motion) e.renderOnce();
      });
      if (start === 'network') {
        e.setMode(1, true);
        e.setCablesVisible(0);
      }
      setEngineReady((n) => n + 1);
    };
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => number }).requestIdleCallback;
    if (start !== 'home' || !idle) load();
    else idle(() => load(), { timeout: 1500 });
    return () => {
      cancelled = true;
      offPal();
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [motion, start]);

  /* ── layout: where every summit sits in each mode, and how each cable runs ── */
  const [mobileDots, setMobileDots] = React.useState<Pt[] | null>(null);
  React.useEffect(() => {
    const e = engineRef.current;
    if (!e || !size) return;
    e.setSize(size.w, size.h);
    const cx = size.w / 2, cy = size.h / 2;
    let graph: Pt[];
    let routes: Pt[][] | null = null;
    if (!mobile) {
      graph = PROJECTS.map((p) => {
        const c = place(p, size);
        return { x: c.x - cx, y: c.y - cy };
      });
      routes = routeEdges(PROJECTS, EDGES, size).map((r) => r.pts.map((q) => ({ x: q.x - cx, y: q.y - cy })));
    } else {
      graph = mobileDots ?? portraitLattice(size);
    }
    const lattice = mobile ? portraitLattice(size) : graph;
    e.setMounts(mounts);
    e.setLayout(oceanLayout(lattice, mobile), graph, routes);
    e.setStatuses(PROJECTS.map((p) => live.statusOf(p)));
    if (!motion) e.renderOnce();
  }, [size, mounts, mobile, mobileDots, engineReady, live, motion]);

  /* ── labels follow their summits; the network arrives when the summits do ── */
  const labelEls = React.useRef<(HTMLElement | null)[]>([]);
  const cableEls = React.useRef<(HTMLElement | null)[]>([]);
  React.useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    let frame = 0;
    const sizes: { w: number; h: number }[] = [];
    const order = PROJECTS.map((_, i) => i);
    e.onProject = (pr: Projected) => {
      // measure the plates now and then (reads before any writes this frame)
      if (frame++ % 90 === 0 || sizes.length === 0) {
        labelEls.current.forEach((el, i) => (sizes[i] = { w: el?.offsetWidth ?? 0, h: el?.offsetHeight ?? 0 }));
      }
      // no label sits on another: the one being looked at first, then seamounts before
      // knolls, nearer before farther; whatever still collides steps back until focused
      const focusI = st.current.focusId ? PROJECTS.findIndex((p) => p.id === st.current.focusId) : -1;
      order.sort((a, b) => (a === focusI ? -1 : b === focusI ? 1 : 0) || (PROJECTS[a].kind === PROJECTS[b].kind ? pr.depth[a] - pr.depth[b] : PROJECTS[a].kind === 'project' ? -1 : 1));
      const placed: [number, number, number, number][] = [];
      const culled = new Set<number>();
      for (const i of order) {
        const x = pr.x[i], y = pr.y[i];
        if (Number.isNaN(x) || !sizes[i]) continue;
        const sc = Math.max(0.8, Math.min(1.08, 1250 / pr.depth[i]));
        const w = sizes[i].w * sc, h = sizes[i].h * sc;
        const r: [number, number, number, number] = [x - w / 2 - 2, y - h - 2, x + w / 2 + 2, y + 1];
        if (i !== focusI && placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) culled.add(i);
        else placed.push(r);
      }
      for (let i = 0; i < labelEls.current.length; i++) {
        const el = labelEls.current[i];
        if (!el) continue;
        const x = pr.x[i], y = pr.y[i];
        if (Number.isNaN(x)) {
          el.style.visibility = 'hidden';
          continue;
        }
        el.style.visibility = '';
        const s = Math.max(0.8, Math.min(1.08, 1250 / pr.depth[i]));
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${s.toFixed(3)})`;
        el.style.transformOrigin = '50% 100%';
        el.style.zIndex = String(Math.round(3000 - pr.depth[i] / 2));
        if (culled.has(i)) el.dataset.culled = '';
        else delete el.dataset.culled;
      }
      for (let i = 0; i < cableEls.current.length; i++) {
        const el = cableEls.current[i];
        if (!el || Number.isNaN(pr.ex[i])) continue;
        el.style.transform = `translate3d(${pr.ex[i].toFixed(1)}px, ${pr.ey[i].toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      const s = st.current;
      if (s.mode === 'network' && s.net === 'off' && pr.m >= 0.84) {
        setNet('enter');
        setNetKey((k) => k + 1);
      }
      if (s.mode === 'ocean' && !s.labelsIn && pr.m <= 0.25 && s.arrived) setLabelsIn(true);
    };
    e.onModeSettled = (m) => {
      if (m === 1) {
        setNet((n) => (n === 'enter' || n === 'off' ? 'on' : n));
        window.setTimeout(() => engineRef.current?.setCablesVisible(st.current.mode === 'network' ? 0 : 1), 500);
      }
    };
    e.onArrive = () => {
      if (st.current.mode === 'ocean') e.resolve();
    };
  }, [engineReady]);

  /* ── the dive ── */
  React.useEffect(() => {
    return onDescent((d) => {
      engineRef.current?.setDescent(d);
      // past the light, the page's own colours are the deep's
      setDeep(metresAt(d) > 170);
      const here = d >= DIVE.arrived;
      setArrived((a) => (a === here ? a : here));
    });
  }, [engineReady]);

  // arriving shows this mode's furniture; leaving hides it and, from graph mode, brings the seafloor back
  const wasArrived = React.useRef(false);
  React.useEffect(() => {
    const left = wasArrived.current && !arrived;
    wasArrived.current = arrived;
    if (!arrived) {
      setLabelsIn(false);
      if (left && st.current.mode === 'network') toOcean(true);
      return;
    }
    if (mode === 'ocean') setLabelsIn(true);
    if (mode === 'network' && net === 'off') {
      setNet('enter');
      setNetKey((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived]);

  // two rooms for the keyboard: home while you're up there, the seafloor once you're down.
  // Arriving or surfacing hands focus across so Tab never wanders into the room off screen.
  React.useEffect(() => {
    const home = document.querySelector<HTMLElement>('.home');
    if (home) home.inert = arrived;
    const active = document.activeElement as HTMLElement | null;
    if (arrived) {
      if (!active || active === document.body || home?.contains(active) || active.classList.contains('dive-cue')) {
        document.getElementById('stage-title')?.focus({ preventScroll: true });
      }
    } else if (active && stageRef.current?.contains(active)) {
      const h1 = document.querySelector<HTMLElement>('.home h1');
      if (h1) {
        h1.tabIndex = -1;
        h1.style.outline = 'none';
        h1.focus({ preventScroll: true });
      }
    }
  }, [arrived]);

  /* ── the switch ── */
  const toNetwork = React.useCallback(() => {
    const e = engineRef.current;
    if (st.current.mode === 'network') return;
    setMode('network');
    setLabelsIn(false);
    setHovered(null);
    setDocked(false);
    e?.setHover(null);
    e?.setSelected(null); // the network expands it inline instead of the camera circling it
    e?.setMode(1);
    if (!e) {
      setNet('on');
      setNetKey((k) => k + 1);
    }
  }, []);

  const toOcean = React.useCallback((fromScroll = false) => {
    const e = engineRef.current;
    if (st.current.mode === 'ocean') return;
    setMode('ocean');
    setDocked(false);
    e?.setCablesVisible(1);
    setNet('leave');
    window.setTimeout(() => {
      setNet('off');
      e?.setMode(0);
      if (!fromScroll && selectedRef.current) e?.setSelected(selectedRef.current);
    }, motion ? 280 : 0);
  }, [motion]);
  const selectedRef = React.useRef(selected);
  selectedRef.current = selected;
  st.current.focusId = selected ?? hovered;

  // closing a survey hands focus back to the seamount it was about
  const prevSel = React.useRef<string | null>(null);
  React.useEffect(() => {
    const was = prevSel.current;
    prevSel.current = selected;
    if (was && !selected && st.current.mode === 'ocean') {
      const active = document.activeElement;
      if (!active || active === document.body) document.querySelector<HTMLElement>(`[data-seamount="${was}"]`)?.focus({ preventScroll: true });
    }
  }, [selected]);

  /* ── selection, hover, route focus → the engine ── */
  React.useEffect(() => {
    if (mode === 'ocean') engineRef.current?.setSelected(selected);
  }, [selected, mode, engineReady]);
  React.useEffect(() => engineRef.current?.setHover(mode === 'ocean' ? hovered : null), [hovered, mode, engineReady]);
  React.useEffect(() => engineRef.current?.setRouteFocus(mode === 'ocean' ? routeFocus : null), [routeFocus, mode, engineReady]);

  // the address bar follows: /next at home, /next/projects down here, #id for what's open
  const everArrived = React.useRef(start === 'home');
  React.useEffect(() => {
    if (arrived) everArrived.current = true;
    if (!everArrived.current) return; // landing on the seabed: wait until we're there
    const path = arrived ? '/next/projects' : '/next/';
    const q = arrived && mode === 'network' ? '?view=network' : '';
    const hour = new URLSearchParams(location.search).get('hour');
    const keep = hour ? `${q ? '&' : '?'}hour=${hour}` : '';
    const hash = arrived && selected ? `#${selected}` : '';
    const url = path + q + keep + hash;
    if (location.pathname + location.search + location.hash !== url) history.replaceState(null, '', url);
  }, [arrived, mode, selected]);

  React.useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || st.current.mode !== 'ocean' || !st.current.arrived) return;
      if (docked) setDocked(false);
      else if (selected) setSelected(null);
      else if (routeFocus) setRouteFocus(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docked, selected, routeFocus]);

  // pointer parallax for the drifting camera
  React.useEffect(() => {
    if (!motion) return;
    const onMove = (ev: PointerEvent) => engineRef.current?.setPointer(ev.clientX / window.innerWidth - 0.5, ev.clientY / window.innerHeight - 0.5);
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [motion]);


  // phones: graph mode is the transit-line list; measure where its stations sit so the
  // summits can fly to them
  const measureDots = React.useCallback(() => {
    const host = stageRef.current;
    if (!host) return;
    const r = host.getBoundingClientRect();
    const pts = PROJECTS.map((p) => {
      const el = host.querySelector<HTMLElement>(`[data-line-station="${p.id}"]`);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2 - r.left - r.width / 2, y: b.top + b.height / 2 - r.top - r.height / 2 };
    });
    if (pts.every(Boolean)) setMobileDots(pts as Pt[]);
  }, []);

  const litEdges = React.useMemo(() => {
    const f = selected ?? hovered;
    if (f) return new Set(EDGES_BY_NODE[f]);
    if (routeFocus) return new Set(EDGES.flatMap((e, i) => (PROJECT_BY_ID[e.from].route === routeFocus || PROJECT_BY_ID[e.to].route === routeFocus ? [i] : [])));
    return null;
  }, [selected, hovered, routeFocus]);

  const selectedMount = selected ? mounts.find((m) => m.id === selected) ?? null : null;
  const selIndex = selected ? PROJECTS.findIndex((p) => p.id === selected) : -1;
  const calloutSide: 'left' | 'right' = selIndex >= 0 && PROJECTS[selIndex].x > 50 ? 'left' : 'right';
  const oceanUi = arrived && mode === 'ocean';
  // the network stays mounted (hidden) once the seafloor is reached, so switching never
  // stalls on building it; phones need its stations measured before the summits fly there
  const [netWarm, setNetWarm] = React.useState(false);
  React.useEffect(() => {
    if (!arrived || netWarm) return;
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => number }).requestIdleCallback;
    if (idle) idle(() => setNetWarm(true), { timeout: 1200 });
    else setNetWarm(true);
  }, [arrived, netWarm]);
  const showNetwork = net !== 'off' || !glOk || netWarm;

  return (
    <>
      {!glOk && <PlainWater />}
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 -z-20 h-full w-full" />
      <div
        ref={stageRef}
        className={cn('seafloor-stage fixed inset-0 z-10', arrived ? 'is-arrived' : 'pointer-events-none', !glOk && !arrived && 'invisible')}
        inert={!arrived}
        aria-hidden={!arrived}
      >
        {arrived && <ModeSwitch mode={mode} onOcean={() => toOcean()} onNetwork={toNetwork} mobile={mobile} disabled={!glOk} />}

        {/* ocean mode */}
        {glOk && (
          <>
            <TitleBlock live={live} mounts={mounts} hidden={!oceanUi} />
            <ChartReadouts live={live} tide={tide} hidden={!oceanUi} />
            <SummitLabels
              mounts={mounts}
              live={live}
              hovered={hovered}
              selected={selected}
              routeFocus={routeFocus}
              hidden={!oceanUi || !labelsIn}
              onHover={setHovered}
              onSelect={(id) => setSelected((s) => (s === id ? null : id))}
              registerLabel={(i, el) => (labelEls.current[i] = el)}
              registerCable={(i, el) => (cableEls.current[i] = el)}
              litEdges={litEdges}
            />
            <ChartLegend routeFocus={routeFocus} onRouteFocus={(r) => { setSelected(null); setRouteFocus(r); }} hidden={!oceanUi} />
            {oceanUi && selectedMount && !docked && (
              <SurveyCallout
                mount={selectedMount}
                survey={survey}
                live={live}
                side={calloutSide}
                onClose={() => setSelected(null)}
                onSelect={(id) => setSelected(id)}
                onShowcase={() => setDocked(true)}
                inline={mobile}
              />
            )}
            {oceanUi && selectedMount?.project.showcase && docked && !mobile && (
              <ShowcaseDock project={selectedMount.project} side={calloutSide === 'left' ? 'left' : 'right'} live={live} onClose={() => setDocked(false)} onSelect={(id) => { setDocked(false); setSelected(id); }} />
            )}
          </>
        )}

        {/* graph mode */}
        {showNetwork && (
          <div
            key={mobile ? 'mobile' : 'desktop'}
            className={cn('network-layer absolute inset-0', `net-${glOk ? net : 'on'}`, mobile && 'overflow-y-auto overscroll-contain')}
            inert={glOk && net === 'off'}
          >
            {mobile ? (
              <MobileHost onReady={measureDots}>
                <MobileNetwork />
              </MobileHost>
            ) : (
              <ProjectNetwork ground={!glOk} initialSelected={selected} onSelectedChange={(id) => net !== 'off' && setSelected(id)} entry={glOk ? netKey : undefined} />
            )}
          </div>
        )}

      </div>
      {!arrived && <DiveCue />}
      <SoundingLine flakes={mounts.reduce((n, m) => n + (m.commits ?? 0), 0)} />
    </>
  );
}

/** Without WebGL the dive is still a dive: the hour's water, going dark with the depth. */
function PlainWater() {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    let last = 0;
    const paint = (d: number) => {
      last = d;
      const el = ref.current;
      if (!el) return;
      const under = d > DIVE.wet;
      el.style.opacity = under ? '1' : '0';
      if (!under) return;
      const from = getPalette().rgb.water, to = deepPalette().rgb.background;
      const k = Math.max(darknessAt(metresAt(d)), 1 - Math.exp(-metresAt(d) / 260));
      el.style.background = `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * k)).join(',')})`;
    };
    const a = onDescent(paint);
    const b = onPalette(() => paint(last));
    return () => {
      a();
      b();
    };
  }, []);
  return <div ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-20" />;
}

/* ───────────── controls ───────────── */

function ModeSwitch({ mode, onOcean, onNetwork, mobile, disabled }: { mode: Mode; onOcean: () => void; onNetwork: () => void; mobile: boolean; disabled: boolean }) {
  if (disabled) return null;
  return (
    <div
      role="group"
      aria-label="How to see the projects"
      className={cn(
        'mode-switch absolute left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-md border border-border-strong bg-popover/80 p-1 backdrop-blur-md',
        mobile ? 'top-3' : 'top-5',
      )}
    >
      <button type="button" data-mode="surface" onClick={() => glideTo(0, 2400)} className="chrome flex h-7 items-center gap-1 rounded-sm px-2 hover:bg-surface-2 hover:text-foreground max-lg:h-10" aria-label="Back to the surface">
        <ArrowUp className="size-3" aria-hidden />
        surface
      </button>
      <span className="mx-0.5 h-4 w-px bg-border-strong" aria-hidden />
      <div className="relative flex">
        <span className={cn('mode-pill absolute inset-y-0 w-1/2 rounded-sm bg-surface-2 transition-transform duration-300 ease-snap', mode === 'network' && 'translate-x-full')} aria-hidden />
        <button type="button" data-mode="ocean" aria-pressed={mode === 'ocean'} onClick={onOcean} className={cn('chrome relative h-7 w-[5.5rem] rounded-sm max-lg:h-10', mode === 'ocean' ? 'text-foreground' : 'hover:text-foreground')}>
          seafloor
        </button>
        <button type="button" data-mode="network" aria-pressed={mode === 'network'} onClick={onNetwork} className={cn('chrome relative h-7 w-[5.5rem] rounded-sm max-lg:h-10', mode === 'network' ? 'text-foreground' : 'hover:text-foreground')}>
          network
        </button>
      </div>
    </div>
  );
}

/** A quiet way down, for anyone who doesn't think to scroll. */
function DiveCue() {
  const [show, setShow] = React.useState(true);
  React.useEffect(() => onDescent((d) => setShow(d < 0.01)), []);
  return (
    <button
      type="button"
      onClick={() => glideTo(restY(), 3200)}
      className={cn(
        'dive-cue chrome fixed bottom-3 left-1/2 z-40 -translate-x-1/2 rounded-sm border border-border bg-popover/80 px-2.5 py-1 backdrop-blur-md transition-opacity duration-300 hover:text-foreground max-sm:left-3 max-sm:translate-x-0',
        show ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
      tabIndex={show ? 0 : -1}
    >
      dive to the projects
    </button>
  );
}

/**
 * The sounding line: how deep the lens is, on the way down. Home ends with a line going
 * over the side; this is the same line paying out, read in metres, with the sea's own
 * zones marked on it.
 */
function SoundingLine({ flakes }: { flakes: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const num = el.querySelector<HTMLElement>('[data-m]')!;
    const zone = el.querySelector<HTMLElement>('[data-zone]')!;
    const lead = el.querySelector<HTMLElement>('[data-lead]')!;
    const note = el.querySelector<HTMLElement>('[data-flakes]')!;
    const fmt = new Intl.NumberFormat('en-US');
    let lastText = '';
    return onDescent((d) => {
      const on = d > DIVE.wet + 0.01 && d < DIVE.arrived;
      el.style.opacity = on ? '1' : '0';
      if (!on) return;
      const m = metresAt(d);
      const text = m < 10 ? m.toFixed(1) : fmt.format(Math.round(m < 100 ? m : m < 1000 ? m / 5 : m / 10) * (m < 100 ? 1 : m < 1000 ? 5 : 10));
      if (text !== lastText) {
        lastText = text;
        num.textContent = text;
        zone.textContent = zoneAt(m);
        note.style.opacity = m > 60 && m < 3600 ? '1' : '0';
      }
      // the lead runs down the line on a square-root scale, so the first metres show
      lead.style.transform = `translateY(${(Math.sqrt(m / 4000) * 100).toFixed(2)}%)`;
    });
  }, []);
  const marks = [200, 1000, 4000];
  return (
    <div ref={ref} aria-hidden="true" className="sounding pointer-events-none fixed top-1/2 right-4 z-30 flex h-[52dvh] -translate-y-1/2 items-stretch gap-3 opacity-0 transition-opacity duration-500 max-sm:right-3 max-sm:h-[40dvh]">
      <div className="relative flex flex-col items-end text-right">
        <div data-lead className="absolute inset-0 will-change-transform">
          <div className="absolute top-0 right-0 -translate-y-1/2 rounded-sm bg-background/70 px-2 py-1 backdrop-blur-sm">
            <p className="font-mono text-lg leading-none text-foreground tabular">
              <span data-m>0</span>
              <span className="ml-1 text-xs text-muted-foreground">m</span>
            </p>
            <p data-zone className="chrome mt-1 whitespace-nowrap">surface</p>
          </div>
          {/* what's falling past you, and where it's going */}
          <p data-flakes className={cn('chrome absolute top-9 right-0 w-44 rounded-sm bg-background/70 px-2 py-1 text-right opacity-0 backdrop-blur-sm transition-opacity duration-500 tabular', !flakes && 'hidden')}>
            {flakes.toLocaleString('en-US')} flakes falling, one for each commit of the last 52 weeks. The seamounts are what they add up to.
          </p>
        </div>
      </div>
      <div className="relative w-px">
        <span className="sounding-rope absolute inset-0" />
        {marks.map((m) => (
          <span key={m} className="absolute right-0 h-px w-2 bg-faint-foreground" style={{ top: `${Math.sqrt(m / 4000) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}

function MobileHost({ children, onReady }: { children: React.ReactNode; onReady: () => void }) {
  React.useEffect(() => {
    const t = window.setTimeout(onReady, 60);
    return () => clearTimeout(t);
  }, [onReady]);
  return <div className="mobile-network min-h-full bg-background/80 pt-12 backdrop-blur-[2px]">{children}</div>;
}

/* ───────────── helpers ───────────── */

/** The network's lattice turned on its side for a portrait screen. */
function portraitLattice(size: Size): Pt[] {
  const w = size.w - 150;
  const h = size.h * 0.95;
  return PROJECTS.map((p) => ({ x: (p.y / 100 - 0.5) * w, y: (p.x / 100 - 0.5) * h + size.h * 0.04 }));
}

export { ROUTES };
