import * as React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Readout, RelativeTime, ROUTES, Scramble, Sparkline, StatusBadge, StatusDot, STATUS_META } from '@/components/system';
import { cn } from '@/lib/utils';
import { BASE } from '@/lib/site';
import { moonPhaseName } from '@/lib/sky';
import { tideAt } from '@/lib/ocean';
import { EDGES, PROJECTS, PROJECT_BY_ID, ROUTE_ORDER, neighbours, type Project } from '@/data/projects';
import { useNetworkLive, type NetworkLive } from '@/components/network/shared';
import { arcAt, chartDisc, magnitudeOf, night, SEA_ORDER, type Frame } from './engine';
import { useFrame, useFrameValue, useNight, sfClock } from './hooks';
import { DetailCard, SheetBody, ShowcaseDock } from './Detail';
import { useOptimizer, type Game } from './game';

/**
 * The projects, at night. Two ways of looking at the same 22 stars:
 *
 *  - the sea (looking down): each star's light lies across the water as a broken column;
 *    touch a reflection to open its project.
 *  - the chart (looking up): the stars as a planisphere, routes drawn as constellations.
 *
 * Everything here is DOM over the WebGL world, positioned every frame from the engine, so
 * a star's button, label and card sit exactly on the light the shader draws.
 */
export default function NightSea({ atSea = false }: { atSea?: boolean }) {
  const n = useNight();
  const live = useNetworkLive();
  const game = useOptimizer();
  const here = useFrameValue((f) => f.p > 0.985, false);
  const settled = useFrameValue((f) => (f.tilt <= 0 ? 'ocean' : f.tilt >= 1 ? 'chart' : 'moving'), 'ocean' as 'ocean' | 'chart' | 'moving');
  const mobile = useFrameValue((f) => f.mobile, false);
  const [docked, setDocked] = React.useState(false);
  const layerRef = React.useRef<HTMLDivElement>(null);

  // statuses the sky draws (the OptiPlex dashboard's star goes dark when the box is unreachable)
  React.useEffect(() => {
    night.status = Object.fromEntries(PROJECTS.map((p) => [p.id, live.statusOf(p)]));
  }, [live]);

  const selected = n.selected ? PROJECT_BY_ID[n.selected] : null;
  const select = React.useCallback((id: string | null) => {
    night.select(id);
    setDocked(false);
    const url = `${BASE}/projects${id ? `#${id}` : ''}`;
    if (location.pathname.startsWith(`${BASE}/projects`) || id) history.replaceState(history.state, '', url);
  }, []);

  /* ── arriving: /projects lands at the sea; #id opens that project ── */
  React.useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id && PROJECT_BY_ID[id] ? id : null;
    if (!atSea && !target) return;
    const toSea = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' as ScrollBehavior });
    toSea();
    const ro = new ResizeObserver(toSea);
    ro.observe(document.body);
    const stop = () => {
      ro.disconnect();
      for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(e, stop, true);
    };
    for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, stop, { capture: true, passive: true });
    const t = window.setTimeout(stop, 6000);
    if (target) night.select(target);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [atSea]);

  /* ── the address bar follows the walk ── */
  React.useEffect(() => {
    const want = here ? `${BASE}/projects` : `${BASE}/`;
    if (location.pathname.replace(/\/$/, '') !== want.replace(/\/$/, '')) {
      history.replaceState(history.state, '', want + location.hash);
    }
    document.title = here ? 'Projects · c2k' : 'c2k';
  }, [here]);

  /* ── looking back up the page from the chart tilts the head down first ── */
  React.useEffect(() => {
    let touchY = 0;
    const atBottom = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
    const onWheel = (e: WheelEvent) => {
      if (night.mode === 'chart' && e.deltaY < -4 && atBottom() && !(e.target as HTMLElement).closest('[data-scrolls]')) {
        e.preventDefault();
        night.setMode('ocean');
      }
    };
    const onTouchStart = (e: TouchEvent) => (touchY = e.touches[0].clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (night.mode === 'chart' && e.touches[0].clientY - touchY > 40 && atBottom() && !(e.target as HTMLElement).closest('[data-scrolls]')) {
        e.preventDefault();
        night.setMode('ocean');
      }
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  /* ── keyboard: esc unwinds, focus arriving here brings you here ── */
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (game.popup) game.setPopup(null);
      else if (docked) setDocked(false);
      else if (night.selected) select(null);
      else if (night.routeFocus) night.setRouteFocus(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docked, select, game]);
  const onFocusIn = () => {
    if (!here) {
      const smooth = !night.reduced;
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    }
  };

  // closing a card hands focus back to the light or star it came from
  const lastSel = React.useRef<string | null>(null);
  React.useEffect(() => {
    const prev = lastSel.current;
    lastSel.current = n.selected;
    if (prev && !n.selected && !docked) {
      const sel = night.mode === 'ocean' ? `[data-sea="${prev}"]` : `[data-star="${prev}"]`;
      document.querySelector<HTMLButtonElement>(sel)?.focus({ preventScroll: true });
    }
  }, [n.selected, docked]);

  const mode = n.mode;
  const showSea = here && settled === 'ocean';
  const showChart = here && settled === 'chart';
  const dockSide: 'left' | 'right' = (() => {
    if (!selected) return 'right';
    const s = night.frame?.byId[selected.id];
    return s && s.x > (night.frame?.W ?? 0) / 2 ? 'left' : 'right';
  })();

  return (
    <div ref={layerRef} className="night-layer pointer-events-none fixed inset-0 z-20" onFocus={onFocusIn}>
      <h2 id="projects-heading" tabIndex={-1} className="sr-only">
        Projects: {mode === 'ocean' ? 'each a light on the water' : 'a star chart of constellations'}
      </h2>
      <ChartSky visible={here} mobile={mobile} game={game} />
      <SeaColumns active={showSea} reachable={mode === 'ocean' && settled !== 'moving'} mobile={mobile} live={live} onOpen={(id) => select(id)} />
      {showSea && !mobile && n.hovered && n.hovered !== n.selected && <SeaPreview id={n.hovered} live={live} />}
      <ChartStars active={showChart} interactive={here} mobile={mobile} live={live} game={game} onOpen={(id) => select(night.selected === id ? null : id)} />

      {here && (
        <>
          {mode === 'ocean' ? <SeaChrome live={live} settled={settled === 'ocean'} mobile={mobile} /> : <ChartChrome live={live} settled={settled === 'chart'} mobile={mobile} />}
          <ModeSwitch mode={mode} mobile={mobile} />
          {game.activated && settled === 'chart' && <GameHud tp={game.tp} rate={game.totalRate} mobile={mobile} />}
          {game.popup && <UpgradePopup game={game} />}
        </>
      )}

      {here && selected && settled !== 'moving' && !mobile && (
        <PositionedDetail key={selected.id} project={selected} live={live} mode={settled} onClose={() => select(null)} onSelect={select} onShowcase={() => setDocked(true)} />
      )}
      {here && selected?.showcase && docked && !mobile && (
        <ShowcaseDock project={selected} side={dockSide} live={live} onClose={() => setDocked(false)} onSelect={select} />
      )}
      {mobile && (
        <Sheet open={here && !!selected} onOpenChange={(v) => !v && select(null)}>
          <SheetContent side="bottom" className="max-h-[86dvh] gap-0 rounded-t-lg border-border-strong p-0">
            {selected && (
              <div className="flex min-h-0 flex-col" key={selected.id}>
                <div className="flex items-center gap-2 border-b border-border px-4 pt-4 pr-12 pb-3">
                  <StatusDot status={live.statusOf(selected)} activity={selected.activity} />
                  <SheetTitle className={cn('font-mono text-sm font-medium', ROUTES[selected.route].text)}>
                    <Scramble text={selected.name} trigger="mount" duration={500} />
                  </SheetTitle>
                  <span className={cn('chrome ml-auto', ROUTES[selected.route].text)}>{ROUTES[selected.route].name}</span>
                </div>
                <SheetDescription className="sr-only">{selected.tagline}</SheetDescription>
                <SheetBody project={selected} live={live} onSelect={select} />
              </div>
            )}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

/* ═════════════════════════ the sea: reflections you can touch ═════════════════════════ */

function SeaColumns({ active, reachable, mobile, live, onOpen }: { active: boolean; reachable: boolean; mobile: boolean; live: NetworkLive; onOpen: (id: string) => void }) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const n = useNight();
  useFrame((f) => {
    const step = mobile ? (f.W - 28) / 11 : (f.W * 0.88) / 26;
    const w = Math.max(30, Math.min(56, step * (mobile ? 1 : 0.92)));
    const mid = f.hor + (f.H - f.hor) * 0.46;
    for (const p of PROJECTS) {
      const el = refs.current[p.id];
      if (!el) continue;
      const s = f.byId[p.id];
      let top = s.y - 18;
      let bottom = f.H - 56;
      if (mobile) {
        if (p.kind === 'satellite') {
          top = f.hor + 4;
          bottom = mid;
        } else {
          top = mid;
          bottom = f.H - 64;
        }
      }
      el.style.transform = `translate3d(${(s.x - w / 2).toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
      el.style.width = `${w}px`;
      el.style.height = `${Math.max(40, bottom - top).toFixed(1)}px`;
    }
  });
  return (
    // reachable by keyboard from anywhere on the page (focusing one brings you to the sea),
    // but only touchable once you're there
    <div className={cn('absolute inset-0', !reachable && 'invisible', !active && '[&>button]:pointer-events-none [&>button>span]:opacity-0')} aria-hidden={!reachable}>
      {SEA_ORDER.map((p) => {
        const r = ROUTES[p.route];
        const st = live.statusOf(p);
        const sel = n.selected === p.id;
        const sat = p.kind === 'satellite';
        return (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[p.id] = el;
            }}
            type="button"
            data-sea={p.id}
            tabIndex={reachable ? 0 : -1}
            aria-label={`${p.name}: ${p.tagline}. ${STATUS_META[st].label}`}
            aria-expanded={sel}
            onClick={() => onOpen(p.id)}
            onPointerEnter={() => night.hover(p.id)}
            onPointerLeave={() => night.hover(null)}
            onFocus={() => night.hover(p.id)}
            onBlur={() => night.hover(null)}
            className="group/col pointer-events-auto absolute top-0 left-0 flex flex-col items-center justify-end rounded-sm pb-1 outline-offset-[-2px] will-change-transform"
          >
            <span
              className={cn(
                'font-mono whitespace-nowrap transition-opacity duration-200 [writing-mode:vertical-rl] rotate-180',
                sat ? 'text-[10px]' : 'text-2xs font-medium',
                r.text,
                sel ? 'opacity-100' : 'opacity-85 group-hover/col:opacity-100 group-focus-visible/col:opacity-100',
              )}
              style={{ textShadow: '0 0 8px var(--background)' }}
            >
              {p.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SeaChrome({ live, settled, mobile }: { live: NetworkLive; settled: boolean; mobile: boolean }) {
  const { online, total } = live.nominal;
  return (
    <>
      <header className={cn('pointer-events-auto absolute top-5 left-5 z-30 flex max-w-[min(30rem,calc(100%-2.5rem))] flex-col gap-1.5 sm:top-6 sm:left-8', !settled && 'invisible')}>
        <p className="font-display text-2xl text-foreground sm:text-3xl" aria-hidden="true">
          <Scramble text="Projects, on the water" trigger="mount" />
        </p>
        <div className="chrome flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge status={online === total ? 'online' : 'deploying'}>{`${online}/${total} NOMINAL`}</StatusBadge>
          <span>
            last sync <span className="text-muted-foreground">{live.systemSyncedAt ? <RelativeTime date={live.systemSyncedAt} tick={1000} /> : '--'}</span>
          </span>
        </div>
        {!mobile && (
          <p className="chrome max-w-[46ch] leading-relaxed">
            Each light is a project, as bright as its last twelve weeks of commits. Each swell is a push.
          </p>
        )}
      </header>
      {!mobile && settled && <SkyReadout />}
    </>
  );
}

/** what the sky above the water is doing, for real */
function SkyReadout() {
  const ref = React.useRef<HTMLDivElement>(null);
  const last = React.useRef('');
  useFrame((f) => {
    const tn = night.tide ? tideAt(night.tide, f.T) : null;
    const items = [
      ['sky', sfClock(f.T)],
      ['moon', `${Math.round(f.sky.moon.fraction * 100)}% ${moonPhaseName(f.sky.moon.phase)}${f.sky.moon.alt < 0 ? ', set' : ''}`],
      ['tide', tn ? `${tn.ft.toFixed(1)} ft ${tn.rising ? 'rising' : 'falling'}` : '--'],
      ['swell', f.wx?.wave != null ? `${f.wx.wave.toFixed(1)} m${f.wx.swellPeriod ? ` · ${Math.round(f.wx.swellPeriod)} s` : ''}` : '--'],
      ['fog', f.wx?.fog != null ? `${Math.round(f.wx.fog * 100)}%` : '--'],
    ];
    const key = items.flat().join('|');
    if (key === last.current || !ref.current) return;
    last.current = key;
    ref.current.querySelectorAll<HTMLElement>('[data-v]').forEach((el, i) => (el.textContent = items[i][1]));
  });
  return (
    <aside aria-label="The sky over the sea" className="absolute top-6 right-8 z-30 flex items-start gap-5" ref={ref}>
      {['sky', 'moon', 'tide', 'swell', 'fog'].map((k) => (
        <div key={k} className="flex flex-col items-end gap-0.5">
          <span data-v className="font-mono text-sm leading-none text-foreground tabular">--</span>
          <span className="chrome">{k}</span>
        </div>
      ))}
    </aside>
  );
}

/** hovering a light: what it is and what it's made of, beside the star */
function SeaPreview({ id, live }: { id: string; live: NetworkLive }) {
  const p = PROJECT_BY_ID[id];
  const ref = React.useRef<HTMLDivElement>(null);
  useFrame((f) => {
    const el = ref.current;
    if (!el) return;
    const s = f.byId[id];
    const w = el.offsetWidth;
    const right = s.x + 18 + w < f.W - 12;
    el.style.transform = `translate3d(${(right ? s.x + 18 : s.x - 18 - w).toFixed(0)}px, ${(s.y - 14).toFixed(0)}px, 0)`;
  });
  const weeks = night.weeks[id];
  const mag = magnitudeOf(weeks);
  const pushed = p.repo ? live.pushedAt[p.repo] : undefined;
  const st = live.statusOf(p);
  return (
    <div ref={ref} className="pointer-events-none absolute top-0 left-0 z-30 flex flex-col gap-0.5 rounded-md border border-border-strong bg-popover/90 px-2.5 py-1.5 backdrop-blur-md" aria-hidden="true">
      <span className="flex items-center gap-2">
        <span className={cn('font-mono text-xs font-medium', ROUTES[p.route].text)}>{p.name}</span>
        <span className={cn('chrome', STATUS_META[st].text)}>{STATUS_META[st].label}</span>
      </span>
      <span className="text-xs text-muted-foreground">{p.tagline}</span>
      <span className="chrome">
        magnitude {mag != null ? mag.toFixed(1) : '--'}
        {p.repo ? <> · last push {pushed ? <RelativeTime date={pushed} tick={60_000} /> : '--'}</> : null}
      </span>
    </div>
  );
}

/* ═════════════════════════ the chart: constellations ═════════════════════════ */

const edgeLit = (i: number, active: string | null, focus: string | null) => {
  const e = EDGES[i];
  if (active) return e.from === active || e.to === active;
  if (focus) return PROJECT_BY_ID[e.from].route === focus || PROJECT_BY_ID[e.to].route === focus;
  return null;
};

function ChartSky({ visible, mobile, game }: { visible: boolean; mobile: boolean; game: Game }) {
  const n = useNight();
  const svgRef = React.useRef<SVGSVGElement>(null);
  const lineRefs = React.useRef<(SVGLineElement | null)[]>([]);
  const glowRefs = React.useRef<(SVGLineElement | null)[]>([]);
  const packetRefs = React.useRef<(SVGCircleElement | null)[][]>([]);
  const ringRef = React.useRef<SVGGElement>(null);
  const rimRef = React.useRef<SVGEllipseElement>(null);
  const trailRefs = React.useRef<(SVGPathElement | null)[][]>([]);
  const sunRef = React.useRef<SVGGElement>(null);
  const moonRef = React.useRef<SVGGElement>(null);
  const labelRef = React.useRef<HTMLDivElement>(null);
  const labelKey = React.useRef('');
  const [size, setSize] = React.useState({ W: 1440, H: 900 });
  const motion = !night.reduced;

  useFrame((f) => {
    if (f.W !== size.W || f.H !== size.H) setSize({ W: f.W, H: f.H });
    const svg = svgRef.current;
    if (!svg) return;
    const on = f.swing > 0 || f.lines > 0;
    svg.style.opacity = on ? '1' : '0';
    if (!on) return;
    // long-exposure trails while the sky wheels from the sea into the chart
    const trailOn = f.swing > 0 && f.lines < 1;
    PROJECTS.forEach((p, i) => {
      const segs = trailRefs.current[i];
      if (!segs) return;
      if (!trailOn) {
        segs.forEach((el) => el && el.setAttribute('d', ''));
        return;
      }
      const from = f.seaPos[p.id], to = f.chartPos[p.id];
      const head = f.swing, tail = Math.max(0, head - 0.55);
      for (let k = 0; k < 3; k++) {
        const el = segs[k];
        if (!el) continue;
        const u0 = tail + ((head - tail) * k) / 3, u1 = tail + ((head - tail) * (k + 1)) / 3;
        let d = '';
        for (let j = 0; j <= 8; j++) {
          const pt = arcAt(from, to, f.disc, u0 + ((u1 - u0) * j) / 8);
          d += `${j ? 'L' : 'M'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
        }
        el.setAttribute('d', d);
        el.style.opacity = String((0.18 + 0.3 * k) * (1 - f.lines) * Math.min(1, f.swing * 5));
      }
    });
    const rim = rimRef.current;
    if (rim) rim.style.strokeDashoffset = String(1 - Math.min(1, Math.max(0, (f.tilt - 0.35) / 0.5)));
    if (f.lines <= 0) {
      if (ringRef.current) ringRef.current.style.opacity = '0';
      return;
    }
    EDGES.forEach((e, i) => {
      const a = f.byId[e.from], b = f.byId[e.to];
      for (const el of [lineRefs.current[i], glowRefs.current[i]]) {
        if (!el) continue;
        el.setAttribute('x1', a.x.toFixed(1));
        el.setAttribute('y1', a.y.toFixed(1));
        el.setAttribute('x2', b.x.toFixed(1));
        el.setAttribute('y2', b.y.toFixed(1));
      }
      const ln = lineRefs.current[i];
      if (ln) ln.style.strokeDashoffset = String(1 - f.lines);
      // light travelling the line, dependency → dependent
      const pk = packetRefs.current[i] ?? [];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const flow = game.flow(i);
      const dur = Math.max(2.4, len / (48 * flow));
      pk.forEach((c, k) => {
        if (!c) return;
        if (!motion || f.lines < 1) {
          c.style.opacity = '0';
          return;
        }
        const u = ((f.now / 1000 / dur + (i * 0.37 + k / pk.length)) % 1 + 1) % 1;
        c.setAttribute('cx', (a.x + (b.x - a.x) * u).toFixed(1));
        c.setAttribute('cy', (a.y + (b.y - a.y) * u).toFixed(1));
        c.style.opacity = String(Math.sin(Math.PI * u) * 0.9);
      });
    });
    const ring = ringRef.current;
    if (ring) {
      ring.style.opacity = String(f.lines);
      const { cx, cy, rx, ry } = chartDisc(f.W, f.H, f.mobile);
      const at = (hours: number, k = 1.0) => {
        const a = (hours / 24) * Math.PI * 2 + Math.PI / 2; // noon at the top, midnight at the bottom
        return { x: cx - Math.cos(a) * rx * k, y: cy - Math.sin(a) * ry * k };
      };
      const place = (g: SVGGElement | null, ha: number) => {
        if (!g) return;
        const p = at(12 + ha, 1.035);
        g.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
      };
      place(sunRef.current, f.sky.sunHA);
      place(moonRef.current, f.sky.moonHA);
    }
    // labels for lit lines: on the line where they cover no star, name or other label
    const box = labelRef.current;
    if (box) {
      box.style.opacity = f.lines >= 1 ? '1' : '0';
      const kids = Array.from(box.children) as HTMLElement[];
      const key = `${f.W}x${f.H}:${kids.map((k) => k.dataset.i).join(',')}`;
      if (key !== labelKey.current && f.lines >= 1) {
        labelKey.current = key;
        type B = { l: number; t: number; r: number; b: number };
        const hit = (a: B, b: B) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
        const placed: B[] = [];
        for (const p of PROJECTS) {
          const c = f.chartPos[p.id];
          const w = p.name.length * (p.kind === 'satellite' ? 6.4 : 7.3) + 10;
          placed.push({ l: c.x - 8, t: c.y - 8, r: c.x + 8, b: c.y + 8 });
          if (!f.mobile) placed.push(c.x >= f.disc.cx ? { l: c.x + 22, t: c.y - 9, r: c.x + 28 + w, b: c.y + 9 } : { l: c.x - 28 - w, t: c.y - 9, r: c.x - 22, b: c.y + 9 });
        }
        for (const el of kids) {
          const e = EDGES[Number(el.dataset.i)];
          const a = f.chartPos[e.from], b = f.chartPos[e.to];
          const w = e.label.length * 6.7 + 10;
          let spot: { x: number; y: number } | null = null;
          for (const u of [0.5, 0.4, 0.6, 0.32, 0.68, 0.25, 0.75, 0.18, 0.82]) {
            const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u;
            const bx = { l: x - w / 2, t: y - 8, r: x + w / 2, b: y + 8 };
            if (bx.l < 8 || bx.r > f.W - 8 || placed.some((q) => hit(q, bx))) continue;
            placed.push(bx);
            spot = { x, y };
            break;
          }
          el.style.display = spot ? '' : 'none';
          if (spot) el.style.transform = `translate3d(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    }
  });

  const active = n.selected ?? n.hovered;
  const { W, H } = size;
  const disc = chartDisc(W, H, mobile);
  const litList = EDGES.map((_, i) => edgeLit(i, active, n.routeFocus));
  const litIdx = litList.flatMap((v, i) => (v ? [i] : []));

  return (
    <div className={cn('absolute inset-0', !visible && 'invisible')} aria-hidden="true">
      <svg ref={svgRef} className="absolute inset-0 opacity-0" width={W} height={H}>
        <defs>
          <filter id="star-line-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter id="packet-glow" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* the planisphere's rim sweeps round as the sky turns */}
        <ellipse ref={rimRef} cx={disc.cx} cy={disc.cy} rx={disc.rx} ry={disc.ry} fill="none" stroke="currentColor" className="text-foreground" strokeOpacity={0.2} pathLength={1} strokeDasharray="1 1" style={{ strokeDashoffset: 1 }} />
        {PROJECTS.map((p, i) => (
          <g key={p.id} fill="none" stroke={ROUTES[p.route].stroke} strokeLinecap="round" strokeWidth={p.kind === 'project' ? 1.6 : 1.1}>
            {[0, 1, 2].map((k) => (
              <path
                key={k}
                ref={(el) => {
                  (trailRefs.current[i] ??= [])[k] = el;
                }}
              />
            ))}
          </g>
        ))}
        {/* the planisphere: rim, hour ring, a faint graticule */}
        <g ref={ringRef} className="text-foreground" style={{ opacity: 0 }}>
          <ellipse cx={disc.cx} cy={disc.cy} rx={disc.rx} ry={disc.ry} fill="none" stroke="currentColor" strokeOpacity={0.14} />
          <ellipse cx={disc.cx} cy={disc.cy} rx={disc.rx * 1.07} ry={disc.ry * 1.07} fill="none" stroke="currentColor" strokeOpacity={0.08} />
          <ellipse cx={disc.cx} cy={disc.cy} rx={disc.rx * 0.5} ry={disc.ry * 0.5} fill="none" stroke="currentColor" strokeOpacity={0.05} strokeDasharray="2 6" />
          <line x1={disc.cx - disc.rx} y1={disc.cy} x2={disc.cx + disc.rx} y2={disc.cy} stroke="currentColor" strokeOpacity={0.04} />
          <line x1={disc.cx} y1={disc.cy - disc.ry} x2={disc.cx} y2={disc.cy + disc.ry} stroke="currentColor" strokeOpacity={0.04} />
          {Array.from({ length: 96 }, (_, k) => {
            const a = (k / 96) * Math.PI * 2 + Math.PI / 2;
            const major = k % 4 === 0;
            const six = k % 24 === 0;
            const r0 = 1.0, r1 = six ? 1.07 : major ? 1.045 : 1.02;
            return (
              <line
                key={k}
                x1={disc.cx - Math.cos(a) * disc.rx * r0}
                y1={disc.cy - Math.sin(a) * disc.ry * r0}
                x2={disc.cx - Math.cos(a) * disc.rx * r1}
                y2={disc.cy - Math.sin(a) * disc.ry * r1}
                stroke="currentColor"
                strokeOpacity={six ? 0.4 : major ? 0.22 : 0.1}
              />
            );
          })}
          {[0, 6, 12, 18].map((h) => {
            const a = (h / 24) * Math.PI * 2 + Math.PI / 2;
            return (
              <text
                key={h}
                x={disc.cx - Math.cos(a) * disc.rx * 1.12}
                y={disc.cy - Math.sin(a) * disc.ry * 1.12 + 4}
                textAnchor="middle"
                className="fill-faint-foreground font-mono text-[11px]"
              >
                {String(h).padStart(2, '0')}
              </text>
            );
          })}
          <g ref={sunRef}>
            <circle r={4} fill="var(--ember)" />
            <title>the sun's hour</title>
          </g>
          <g ref={moonRef}>
            <circle r={3.5} fill="none" stroke="currentColor" strokeOpacity={0.8} />
            <title>the moon's hour</title>
          </g>
        </g>

        {/* constellation lines: real relationships, coloured by the routes they join */}
        {EDGES.map((e, i) => {
          const ra = PROJECT_BY_ID[e.from].route;
          const rb = PROJECT_BY_ID[e.to].route;
          const lit = litList[i];
          const level = game.edgeLevel(i);
          const density = Math.max(1, game.density(i));
          return (
            <g key={i} className="transition-opacity duration-150 ease-snap" style={{ opacity: lit ? 1 : lit === false ? 0.1 : 0.55 }}>
              {lit && (
                <line
                  ref={(el) => {
                    glowRefs.current[i] = el;
                  }}
                  stroke={ROUTES[ra].stroke}
                  strokeWidth={5}
                  opacity={0.18}
                  strokeLinecap="round"
                />
              )}
              <line
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                stroke={ra === rb ? ROUTES[ra].stroke : `url(#cg-${i})`}
                strokeWidth={(lit ? 1.4 : 0.9) + level * 0.3}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1 1"
                style={{ strokeDashoffset: 1 }}
              />
              {Array.from({ length: density }, (_, k) => (
                <circle
                  key={k}
                  ref={(el) => {
                    (packetRefs.current[i] ??= [])[k] = el;
                  }}
                  r={lit ? 1.9 : 1.3}
                  fill={ROUTES[ra].stroke}
                  stroke={ROUTES[ra].stroke}
                  strokeOpacity={0.25}
                  strokeWidth={4}
                  style={{ opacity: 0 }}
                />
              ))}
            </g>
          );
        })}
        <EdgeGradients />
      </svg>
      {!mobile && <ConstellationNames focus={n.routeFocus} />}
      <div ref={labelRef} className="absolute inset-0 opacity-0">
        {litIdx.map((i) => (
          <span
            key={i}
            data-i={i}
            className="chrome pointer-events-auto absolute top-0 left-0 rounded-xs bg-background/80 px-1 whitespace-nowrap text-muted-foreground"
            onContextMenu={(ev) => {
              ev.preventDefault();
              game.open({ kind: 'edge', index: i, x: ev.clientX, y: ev.clientY });
            }}
          >
            {EDGES[i].label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** each route named once, faint and spaced, where its stars gather, the way a star chart names constellations */
function ConstellationNames({ focus }: { focus: string | null }) {
  const refs = React.useRef<Record<string, HTMLSpanElement | null>>({});
  const key = React.useRef('');
  useFrame((f) => {
    const box = refs.current;
    const k = `${f.W}x${f.H}`;
    for (const r of ROUTE_ORDER) if (box[r]) box[r]!.style.opacity = String(Math.max(0, (f.lines - 0.6) / 0.4));
    if (k === key.current) return;
    key.current = k;
    const { cx: ox, cy: oy, rx, ry } = f.disc;
    // the bearing of each figure, then spread so no two names share the rim
    const ang = ROUTE_ORDER.map((r) => {
      const pts = PROJECTS.filter((p) => p.route === r).map((p) => f.chartPos[p.id]);
      const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
      const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
      // a figure at the pole (a single star) takes the top of the rim
      return Math.hypot(cx - ox, cy - oy) < 30 ? -Math.PI / 2 : Math.atan2((cy - oy) / ry, (cx - ox) / rx);
    });
    const sep = 0.42;
    // the hour labels at 00, 06, 12 and 18 hold their places; names make room around them
    const fixed = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
    const wrap = (d: number) => {
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return d;
    };
    for (let it = 0; it < 60; it++) {
      for (let i = 0; i < ang.length; i++) {
        for (let j = 0; j < ang.length; j++) {
          if (i === j) continue;
          const d = wrap(ang[j] - ang[i]);
          if (Math.abs(d) < sep) {
            const push = (sep - Math.abs(d)) / 2 + 0.001;
            ang[i] -= Math.sign(d || 1) * push;
            ang[j] += Math.sign(d || 1) * push;
          }
        }
        for (const fa of fixed) {
          // the bottom keeps a wider berth: the mode switch sits under it
          const room = fa === Math.PI / 2 ? 0.5 : 0.3;
          const d = wrap(ang[i] - fa);
          if (Math.abs(d) < room) ang[i] += Math.sign(d || 1) * (room - Math.abs(d) + 0.001);
        }
      }
    }
    ROUTE_ORDER.forEach((r, i) => {
      const el = box[r];
      if (!el) return;
      const kx = 1.13 + 0.09 * Math.abs(Math.cos(ang[i]));
      el.style.transform = `translate3d(${(ox + Math.cos(ang[i]) * rx * kx).toFixed(0)}px, ${(oy + Math.sin(ang[i]) * ry * 1.1).toFixed(0)}px, 0) translate(-50%, -50%)`;
    });
  });
  return (
    <div className="pointer-events-none absolute inset-0">
      {ROUTE_ORDER.map((r) => (
        <span
          key={r}
          ref={(el) => {
            refs.current[r] = el;
          }}
          className={cn('absolute top-0 left-0 font-mono text-[10px] tracking-[0.35em] whitespace-nowrap', ROUTES[r].text)}
          style={{ opacity: 0 }}
        >
          <span className={cn('transition-opacity duration-150', focus && focus !== r ? 'opacity-20' : 'opacity-45')}>{ROUTES[r].name}</span>
        </span>
      ))}
    </div>
  );
}

/** cross-route lines blend from one constellation's colour into the other's, along the line */
function EdgeGradients() {
  const refs = React.useRef<(SVGLinearGradientElement | null)[]>([]);
  useFrame((f) => {
    if (f.lines <= 0) return;
    EDGES.forEach((e, i) => {
      const g = refs.current[i];
      if (!g) return;
      const a = f.byId[e.from], b = f.byId[e.to];
      g.setAttribute('x1', a.x.toFixed(1));
      g.setAttribute('y1', a.y.toFixed(1));
      g.setAttribute('x2', b.x.toFixed(1));
      g.setAttribute('y2', b.y.toFixed(1));
    });
  });
  return (
    <defs>
      {EDGES.map((e, i) => (
        <linearGradient
          key={i}
          id={`cg-${i}`}
          gradientUnits="userSpaceOnUse"
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <stop offset="0.15" stopColor={ROUTES[PROJECT_BY_ID[e.from].route].stroke} />
          <stop offset="0.85" stopColor={ROUTES[PROJECT_BY_ID[e.to].route].stroke} />
        </linearGradient>
      ))}
    </defs>
  );
}

function ChartStars({ active, interactive, mobile, live, game, onOpen }: { active: boolean; interactive: boolean; mobile: boolean; live: NetworkLive; game: Game; onOpen: (id: string) => void }) {
  const n = useNight();
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const labelRefs = React.useRef<Record<string, HTMLSpanElement | null>>({});
  const mobileSpots = React.useRef<Record<string, { shift: number; above: boolean; hidden: boolean }>>({});
  const spotKey = React.useRef('');
  const [arrived, setArrived] = React.useState(false);
  useFrame((f) => {
    const now = f.swing >= 0.98;
    if (now !== arrived) setArrived(now);
    const key = `${f.W}x${f.H}`;
    if (f.mobile && now && spotKey.current !== key) {
      // greedy placement, brightest first: below, then above, else wait to be touched
      spotKey.current = key;
      const placed: { l: number; t: number; r: number; b: number }[] = PROJECTS.map((p) => {
        const c = f.chartPos[p.id];
        return { l: c.x - 7, t: c.y - 7, r: c.x + 7, b: c.y + 7 };
      });
      const hit = (k: { l: number; t: number; r: number; b: number }) => placed.some((q) => k.l < q.r && k.r > q.l && k.t < q.b && k.b > q.t);
      const order = [...PROJECTS].sort((a, b) => (a.kind === b.kind ? night.brightness(b) - night.brightness(a) : a.kind === 'project' ? -1 : 1));
      for (const p of order) {
        const c = f.chartPos[p.id];
        const w = p.name.length * (p.kind === 'satellite' ? 6.3 : 7.2) + 6;
        const want = c.x - w / 2;
        const left = Math.min(Math.max(want, 6), f.W - 6 - w);
        const below = { l: left, t: c.y + 8, r: left + w, b: c.y + 24 };
        const above = { l: left, t: c.y - 26, r: left + w, b: c.y - 10 };
        let spot = { shift: left - want, above: false, hidden: false };
        if (!hit(below)) placed.push(below);
        else if (!hit(above)) {
          placed.push(above);
          spot = { ...spot, above: true };
        } else spot = { ...spot, hidden: true };
        mobileSpots.current[p.id] = spot;
      }
    }
    const { cx } = chartDisc(f.W, f.H, f.mobile);
    for (const p of PROJECTS) {
      const el = refs.current[p.id];
      if (!el) continue;
      const s = f.byId[p.id];
      const left = s.x < cx;
      el.dataset.side = f.mobile ? 'b' : left ? 'l' : 'r';
      const lab = labelRefs.current[p.id];
      if (f.mobile && lab) {
        // phones: the name sits under its star (or over it), nudged to stay on screen;
        // a name with nowhere free waits until its star is touched
        const spot = mobileSpots.current[p.id];
        if (spot) {
          lab.style.transform = `translate(calc(-50% + ${spot.shift.toFixed(0)}px), ${spot.above ? '-38px' : '0px'})`;
          lab.dataset.hidden = spot.hidden && night.selected !== p.id && night.hovered !== p.id ? '1' : '';
        }
      } else if (lab) {
        lab.style.transform = '';
        lab.dataset.hidden = '';
      }
      el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0)`;
      el.style.opacity = f.swing > 0.05 ? '1' : '0';
    }
  });
  const activeId = n.selected ?? n.hovered;
  const lit = activeId ? new Set([activeId, ...neighbours(activeId)]) : n.routeFocus ? new Set(PROJECTS.filter((p) => p.route === n.routeFocus).map((p) => p.id)) : null;
  return (
    <div className={cn('absolute inset-0', !interactive && 'invisible')}>
      {PROJECTS.map((p, i) => {
        const r = ROUTES[p.route];
        const st = live.statusOf(p);
        const sat = p.kind === 'satellite';
        const dim = lit && !lit.has(p.id);
        const sel = n.selected === p.id;
        const spot = mobileSpots.current[p.id];
        const showLabel = arrived && (!mobile || !spot?.hidden || sel || n.hovered === p.id);
        const rate = game.activated ? game.rate(p.id) : null;
        return (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[p.id] = el;
            }}
            type="button"
            data-star={p.id}
            tabIndex={active ? 0 : -1}
            aria-hidden={!active}
            aria-label={`${p.name}: ${p.tagline}. ${STATUS_META[st].label}`}
            aria-expanded={sel}
            onClick={() => onOpen(p.id)}
            onPointerEnter={() => night.hover(p.id)}
            onPointerLeave={() => night.hover(null)}
            onFocus={() => night.hover(p.id)}
            onBlur={() => night.hover(null)}
            onContextMenu={(ev) => {
              ev.preventDefault();
              game.open({ kind: 'node', id: p.id, x: ev.clientX, y: ev.clientY });
            }}
            className={cn(
              'group/star absolute top-0 left-0 grid place-items-center rounded-full will-change-transform',
              mobile ? '-mt-4 -ml-4 size-8' : '-mt-3 -ml-3 size-6',
              active && 'pointer-events-auto',
            )}
          >
            <span
              ref={(el) => {
                labelRefs.current[p.id] = el;
              }}
              className={cn(
                'pointer-events-none absolute flex flex-col whitespace-nowrap transition-opacity duration-150 data-[hidden=1]:!opacity-0',
                'group-data-[side=r]/star:top-1/2 group-data-[side=r]/star:left-7 group-data-[side=r]/star:-translate-y-1/2 group-data-[side=r]/star:items-start',
                'group-data-[side=l]/star:top-1/2 group-data-[side=l]/star:right-7 group-data-[side=l]/star:-translate-y-1/2 group-data-[side=l]/star:items-end',
                'group-data-[side=b]/star:top-6 group-data-[side=b]/star:left-1/2 group-data-[side=b]/star:items-center',
                dim ? 'opacity-25' : 'opacity-100',
                !showLabel && 'opacity-0',
              )}
            >
              <span className={cn('rounded-xs px-0.5 font-mono font-medium', sat ? 'text-[10.5px]' : 'text-xs', r.text)} style={{ textShadow: '0 0 6px var(--background), 0 0 2px var(--background)' }}>
                {showLabel ? <Scramble key={`${p.id}-${arrived}`} text={p.name} trigger="mount" delay={i * 28} duration={520} /> : p.name}
              </span>
              <span className="chrome hidden px-0.5 group-hover/star:block group-focus-visible/star:block" style={{ textShadow: '0 0 6px var(--background)' }}>
                {p.tagline}
                {rate !== null && <span className="ml-1.5 text-ember tabular">{rate.toFixed(2)}/s</span>}
              </span>
            </span>
            {sel && <span className="pointer-events-none absolute inset-[-3px] rounded-full border" style={{ borderColor: r.stroke }} />}
          </button>
        );
      })}
    </div>
  );
}

function ChartChrome({ live, settled, mobile }: { live: NetworkLive; settled: boolean; mobile: boolean }) {
  const { online, total } = live.nominal;
  return (
    <>
      <header className={cn('pointer-events-auto absolute top-5 left-5 z-30 flex flex-col gap-1.5 sm:top-6 sm:left-8', !settled && 'invisible')}>
        <p className="font-display text-2xl text-foreground sm:text-3xl" aria-hidden="true">
          <Scramble text="Star chart" trigger="mount" />
        </p>
        <div className="chrome flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge status={online === total ? 'online' : 'deploying'}>{`${online}/${total} NOMINAL`}</StatusBadge>
          <span>
            last sync <span className="text-muted-foreground">{live.systemSyncedAt ? <RelativeTime date={live.systemSyncedAt} tick={1000} /> : '--'}</span>
          </span>
        </div>
        {!mobile && <p className="chrome max-w-[34ch] leading-relaxed">Lines are real dependencies; light runs from what is depended on to what depends on it.</p>}
      </header>
      {!mobile && settled && <Telemetry live={live} />}
      {settled && <Legend mobile={mobile} />}
    </>
  );
}

function Telemetry({ live }: { live: NetworkLive }) {
  const s = live.system?.status === 'online' ? live.system : null;
  const unreachable = live.systemFailed || live.system?.status === 'offline';
  const days = live.activity?.pushesByDay ?? null;
  const pushes = live.activity ? live.activity.totalPushes : null;
  return (
    <aside aria-label="OptiPlex telemetry" className="pointer-events-auto absolute top-6 right-8 z-30 flex flex-col items-end gap-2">
      <div className="flex items-start gap-5">
        <Readout label="cpu" value={s?.cpu != null ? Math.round(s.cpu) : null} unit="%" size="sm" />
        <Readout label="mem" value={s?.memory != null ? Math.round(s.memory) : null} unit="%" size="sm" />
        <Readout label="services" value={s ? `${s.services.running}/${s.services.total}` : null} size="sm" />
        <Readout label="crons" value={s ? <span className={s.crons.error ? 'text-status-advisory' : undefined}>{`${s.crons.ok}/${s.crons.total}`}</span> : null} size="sm" />
        <div className="flex items-end gap-2">
          <Readout label="pushes / 7d" value={pushes} size="sm" />
          {days && <Sparkline values={days} width={48} height={14} label={`${pushes} pushes in the last 7 days`} className="mb-4" />}
        </div>
      </div>
      <p className="chrome" aria-live="polite">
        {unreachable ? 'optiplex unreachable — no readings to show' : s ? (s.uptime ? `optiplex up ${s.uptime}` : 'optiplex') : 'reaching optiplex…'}
      </p>
    </aside>
  );
}

function Legend({ mobile }: { mobile: boolean }) {
  const n = useNight();
  const projects = PROJECTS.filter((p) => p.kind === 'project').length;
  return (
    <nav aria-label="Constellations" className={cn('pointer-events-auto absolute z-30 flex flex-col gap-2', mobile ? 'right-3 bottom-[68px] left-3' : 'bottom-5 left-8 max-w-[34rem]')}>
      <ul className={cn('flex flex-wrap items-center gap-1', mobile && 'justify-center')}>
        {ROUTE_ORDER.map((route) => {
          const r = ROUTES[route];
          const count = PROJECTS.filter((p) => p.route === route).length;
          const on = n.routeFocus === route;
          return (
            <li key={route}>
              <Button
                variant="chrome"
                aria-pressed={on}
                data-state={on ? 'on' : 'off'}
                onClick={() => {
                  night.select(null);
                  night.setRouteFocus(on ? null : route);
                }}
                className="gap-1.5"
              >
                <span className="h-0.5 w-3.5 rounded-full" style={{ background: r.stroke }} aria-hidden />
                <span className={on ? r.text : undefined}>{r.name}</span>
                <span className="text-faint-foreground tabular">{count}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      {!mobile && (
        <p className="chrome flex items-center gap-3 pl-2 whitespace-nowrap">
          <span>{projects} projects</span>
          <span>{PROJECTS.length - projects} small builds</span>
          <span>brighter = more commits</span>
          <span>ring = standby</span>
          <span className="text-faint-foreground/80">
            <Kbd>esc</Kbd> clears
          </span>
        </p>
      )}
    </nav>
  );
}

/* ═════════════════════════ shared chrome ═════════════════════════ */

function ModeSwitch({ mode, mobile }: { mode: 'ocean' | 'chart'; mobile: boolean }) {
  const up = mode === 'ocean';
  return (
    <div className={cn('pointer-events-auto absolute z-30', mobile ? 'bottom-3 left-3' : 'bottom-6 left-1/2 -translate-x-1/2')}>
      <Button
        variant="outline"
        size="sm"
        className="gap-2 rounded-full border-border-strong bg-background/70 px-4 font-mono text-xs backdrop-blur-md"
        onClick={() => night.setMode(up ? 'chart' : 'ocean')}
      >
        {up ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
        {mobile ? (up ? 'Look up' : 'Look down') : up ? 'Look up at the star chart' : 'Look down at the sea'}
        {mobile && <span className="sr-only">{up ? ' at the star chart' : ' at the sea'}</span>}
      </Button>
    </div>
  );
}

function PositionedDetail({ project, live, mode, onClose, onSelect, onShowcase }: { project: Project; live: NetworkLive; mode: 'ocean' | 'chart'; onClose: () => void; onSelect: (id: string) => void; onShowcase: () => void }) {
  const ref = React.useRef<HTMLElement>(null);
  const lineRef = React.useRef<SVGLineElement>(null);
  useFrame((f: Frame) => {
    const el = ref.current;
    if (!el) return;
    const s = f.byId[project.id];
    const w = 360;
    const h = el.offsetHeight;
    let x: number, y: number;
    if (mode === 'ocean') {
      const right = s.x < f.W * 0.58;
      x = right ? s.x + 40 : s.x - 40 - w;
      y = Math.min(f.hor + 28, f.H - h - 84);
    } else {
      const { cx, rx } = f.disc;
      const right = s.x >= cx;
      // outside the planisphere when the screen has room, so the figure stays readable
      const outside = right ? cx + rx * 1.16 : cx - rx * 1.16 - w;
      // no room: the far edge of the screen, so the star's own half of the sky stays clear
      x = outside >= 16 && outside + w <= f.W - 16 ? outside : right ? 24 : f.W - w - 24;
      y = s.y - h / 2;
    }
    x = Math.min(Math.max(16, x), f.W - w - 16);
    y = Math.min(Math.max(96, y), f.H - h - 76);
    el.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
    // a leader from the star to its card, as a chart annotates a star
    const ln = lineRef.current;
    if (ln) {
      const ex = s.x < x ? x : x + w;
      const ey = Math.min(Math.max(s.y, y + 18), y + h - 18);
      ln.setAttribute('x1', s.x.toFixed(1));
      ln.setAttribute('y1', s.y.toFixed(1));
      ln.setAttribute('x2', ex.toFixed(1));
      ln.setAttribute('y2', ey.toFixed(1));
    }
  });
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <line ref={lineRef} stroke={ROUTES[project.route].stroke} strokeOpacity={0.5} strokeDasharray="2 4" />
      </svg>
      <DetailCard ref={ref} project={project} live={live} mode={mode} onClose={onClose} onSelect={onSelect} onShowcase={onShowcase} />
    </>
  );
}

function GameHud({ tp, rate, mobile }: { tp: number; rate: number; mobile: boolean }) {
  return (
    <div className={cn('panel pointer-events-auto absolute z-30 flex items-center gap-4 px-3.5 py-2', mobile ? 'top-[136px] left-3' : 'right-8 bottom-20')} aria-live="off">
      <span className="chrome">network optimizer</span>
      <Readout label="throughput" value={tp.toFixed(1)} unit="TP" size="sm" />
      <Readout label="rate" value={`+${rate.toFixed(2)}`} unit="/s" size="sm" />
      {!mobile && <span className="chrome max-w-28 leading-tight">right-click a star or label to upgrade</span>}
    </div>
  );
}

function UpgradePopup({ game }: { game: Game }) {
  const { popup, opt } = game;
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) game.setPopup(null);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [game]);
  if (!popup || !opt) return null;
  let title: string, info: string, cost: number | null, upgrade: () => boolean;
  if (popup.kind === 'node') {
    const level = opt.state.nodes[popup.id]?.level ?? 0;
    title = PROJECT_BY_ID[popup.id].name;
    cost = opt.getNodeUpgradeCost(popup.id);
    info = `level ${level}${cost === null ? ' (max)' : ` → ${level + 1}`} · ${opt.getNodeRate(popup.id).toFixed(2)} TP/s`;
    upgrade = () => opt.upgradeNode(popup.id);
  } else {
    const e = EDGES[popup.index];
    const level = opt.state.edges[popup.index]?.level ?? 0;
    title = e.label;
    cost = opt.getEdgeUpgradeCost(popup.index);
    info = `level ${level}${cost === null ? ' (max)' : ` → ${level + 1}`} · ${opt.getEdgeFlowMultiplier(popup.index)}× flow`;
    upgrade = () => opt.upgradeEdge(popup.index);
  }
  const affordable = cost !== null && opt.state.tp >= cost;
  return (
    <div ref={ref} role="dialog" aria-label={`Upgrade ${title}`} className="pointer-events-auto fixed z-50 flex w-56 flex-col gap-2 rounded-md border border-border-strong bg-popover p-3 shadow-xl" style={{ left: popup.x, top: popup.y }}>
      <span className="font-mono text-sm text-foreground">{title}</span>
      <span className="chrome">{info}</span>
      {cost !== null && (
        <Button size="sm" variant={affordable ? 'default' : 'outline'} disabled={!affordable} onClick={() => upgrade()} autoFocus>
          Upgrade for {cost} TP
        </Button>
      )}
    </div>
  );
}

