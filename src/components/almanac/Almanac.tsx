import * as React from 'react';
import { Button } from '@/components/ui/button';
import { RelativeTime, ROUTES, Scramble, StatusBadge, StatusDot, STATUS_META, type Route } from '@/components/system';
import { cn } from '@/lib/utils';
import { prefersReducedMotion } from '@/lib/scramble';
import { EDGES, EDGES_BY_NODE, PROJECTS, PROJECT_BY_ID, neighbours, type Project } from '@/data/projects';
import { ProjectFacts, useNetworkLive, type NetworkLive } from '@/components/network/shared';
import { CARD_H, EXPANDED_W, cardWidth, place, placeLabels, routeEdges, type Size } from '@/components/network/layout';
import { GameHud, Header, Legend, ShowcaseDock, Telemetry, UpgradePopup, useOptimizer } from '@/components/network/ProjectNetwork';
import { Compact } from './Compact';
import { clock } from '@/lib/daylight';
import { useRhythm, useTide } from './data';
import { bodies, ringRadius, type Body } from './orrery';
import { drawAlmanac, type Pt } from './draw';
import { scene, clamp, smoothstep } from './scene';
import { voyage } from './voyage';
import { paletteAt } from './World';
import { Ephemeris, OceanKey } from './Ephemeris';
import { OceanEntry } from './OceanEntry';
import { ModeSwitch } from './ModeSwitch';
import { fmtAgo, fmtDays, fmtHM } from './time';
import { tideAt } from '@/lib/ocean';
import './almanac.css';

type Mode = 'ocean' | 'graph';
const MORPH_MS = 1900;
const TAU = Math.PI * 2;

/**
 * The tide almanac: the far end of the voyage, pinned under the camera as it looks
 * straight down at the water.
 *
 * Ocean mode is an orrery. Each project is a body circling once per its rhythm of work
 * (see orrery.ts for the encodings), inside a 24-hour tide dial and a ring of the year's
 * weekly commits. Graph mode is the project network. They are the same 22 elements:
 * switching modes unwinds every orbit into the network's routes and stations, and
 * switching back winds them up again.
 */
export default function Almanac({ start }: { start: 'home' | 'almanac' }) {
  const live = useNetworkLive();
  const rhythm = useRhythm();
  const tide = useTide();
  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [size, setSize] = React.useState<Size | null>(null);
  const [mode, setMode] = React.useState<Mode>('ocean');
  const [half, setHalf] = React.useState<Mode>('ocean'); // which side of the switch we're past
  const [settled, setSettled] = React.useState(true);
  const [hovered, setHovered] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [docked, setDocked] = React.useState(false);
  const [routeFocus, setRouteFocus] = React.useState<Route | null>(null);
  const [revealed, setRevealed] = React.useState(false);
  const [near, setNear] = React.useState(false);
  const [reduced, setReduced] = React.useState(false);
  const [dialTip, setDialTip] = React.useState<{ x: number; y: number; text: string } | null>(null);
  const game = useOptimizer();

  React.useEffect(() => setReduced(prefersReducedMotion()), []);
  void start;

  React.useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const desktop = (size?.w ?? 1440) >= 1024;
  const [bodyNow] = React.useState(() => Date.now());
  const list = React.useMemo(() => bodies(rhythm, live.activity?.pushes ?? null, bodyNow), [rhythm, live.activity, bodyNow]);
  const byId = React.useMemo(() => Object.fromEntries(list.map((b) => [b.id, b])), [list]);
  // stagger: inner rings unwind first and wind back last
  const order = React.useMemo(() => {
    const s = [...list].sort((a, b) => a.norm - b.norm).map((b) => b.id);
    return Object.fromEntries(s.map((id, i) => [id, i / Math.max(1, s.length - 1)]));
  }, [list]);

  const geo = React.useMemo(() => {
    if (!size) return null;
    if (!desktop) {
      const R = Math.min(size.w * 0.4, size.h * 0.3);
      return { cx: size.w / 2, cy: Math.max(R * 1.2 + 64, size.h * 0.4), R };
    }
    // narrower desktops keep room either side for the readings and the key
    const R = Math.min(size.h * 0.37, size.w * (size.w < 1280 ? 0.22 : 0.27));
    return { cx: size.w / 2, cy: size.h * 0.545, R };
  }, [size, desktop]);

  const routed = React.useMemo(() => (size && desktop ? routeEdges(PROJECTS, EDGES, size) : []), [size, desktop]);
  const stations = React.useMemo(() => (size ? Object.fromEntries(PROJECTS.map((p) => [p.id, place(p, size)])) : {}), [size]);

  /* ── selection & highlight ── */
  const active = selected ?? hovered;
  const graphish = half === 'graph';
  const litEdges = React.useMemo(() => {
    if (active) return new Set(EDGES_BY_NODE[active]);
    if (graphish && routeFocus) return new Set(EDGES.flatMap((e, i) => (PROJECT_BY_ID[e.from].route === routeFocus || PROJECT_BY_ID[e.to].route === routeFocus ? [i] : [])));
    return null;
  }, [active, routeFocus, graphish]);
  const litNodes = React.useMemo(() => {
    if (active) return new Set([active, ...neighbours(active)]);
    if (graphish && routeFocus) return new Set(PROJECTS.filter((p) => p.route === routeFocus).map((p) => p.id));
    return null;
  }, [active, routeFocus, graphish]);

  const select = React.useCallback((id: string | null) => {
    setSelected(id);
    setDocked(false);
    setHovered(null);
  }, []);

  /* ── the switch ── */
  const uRef = React.useRef(0);
  const targetRef = React.useRef(0);
  const dragRef = React.useRef<number | null>(null);
  const switchTo = React.useCallback((m: Mode, instant = false) => {
    setMode(m);
    targetRef.current = m === 'graph' ? 1 : 0;
    dragRef.current = null;
    if (instant || prefersReducedMotion()) uRef.current = targetRef.current;
  }, []);

  // /projects#parley: open it on the network
  React.useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id && PROJECT_BY_ID[id]) {
        switchTo('graph', true);
        select(id);
      }
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [select, switchTo]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || voyage.p < 0.9) return;
      if (game.popup) game.setPopup(null);
      else if (docked) setDocked(false);
      else if (selected) select(null);
      else if (routeFocus) setRouteFocus(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docked, selected, routeFocus, select, game]);

  // closing the dock hands focus back to the station it came from
  const wasDocked = React.useRef(false);
  React.useEffect(() => {
    if (wasDocked.current && !docked && selected) {
      document.querySelector<HTMLButtonElement>(`[data-station="${selected}"] [aria-controls="node-${selected}"], [data-station="${selected}"] .st-hit`)?.focus({ preventScroll: true });
    }
    wasDocked.current = docked;
  }, [docked, selected]);

  /* ── the frame loop ── */
  const els = React.useRef(new Map<string, HTMLDivElement>());
  const posRef = React.useRef<Record<string, Pt>>({});
  const live$ = React.useRef({ list, byId, order, geo, stations, routed, litEdges, active, size, desktop, game, tide, reduced, selected, hovered, docked });
  live$.current = { list, byId, order, geo, stations, routed, litEdges, active, size, desktop, game, tide, reduced, selected, hovered, docked };

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let last = performance.now();
    let tAnim = 0;
    let rate = 1;
    let cw = 0, ch = 0;
    let lastHalf: Mode = 'ocean';
    let lastSettled = true;
    let lastRevealed = false;
    let lastNear = false;
    let interactive: boolean | null = null;
    const labelVis = new Map<string, number>();
    const dropped = new Set<string>();

    const frame = (now: number) => {
      const L = live$.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { geo: g, size: sz } = L;
      if (!g || !sz) return;
      const reveal = L.reduced ? (voyage.p > 0.8 ? 1 : 0) : smoothstep(0.8, 0.975, voyage.p);
      const on = reveal > 0.001;
      stage.style.visibility = on ? 'visible' : 'hidden';
      const inter = voyage.p > 0.94;
      if (inter !== interactive) {
        interactive = inter;
        stage.dataset.interactive = String(inter);
      }
      if (on !== lastNear) {
        lastNear = on;
        setNear(on);
      }
      const isRevealed = reveal > 0.92;
      if (isRevealed !== lastRevealed) {
        lastRevealed = isRevealed;
        setRevealed(isRevealed);
      }
      if (!on && !scene.almanacVisible) return;

      // the switch: u runs 0 → 1 over MORPH_MS unless the crown is being dragged
      const target = dragRef.current ?? targetRef.current;
      if (dragRef.current != null || L.reduced) uRef.current = target;
      else {
        const step = dt / (MORPH_MS / 1000);
        uRef.current = uRef.current < target ? Math.min(target, uRef.current + step) : Math.max(target, uRef.current - step);
      }
      const u = uRef.current;
      scene.mode = u;
      const h: Mode = u >= 0.5 ? 'graph' : 'ocean';
      if (h !== lastHalf) {
        lastHalf = h;
        setHalf(h);
      }
      const st = u === targetRef.current && dragRef.current == null;
      if (st !== lastSettled) {
        lastSettled = st;
        setSettled(st);
        stage.dataset.moving = String(!st);
      }

      if (!L.desktop) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      // time stops while you look at something, while the switch turns, and in graph mode
      const still = L.reduced || !!L.hovered || !!L.selected || u > 0.001 || !isRevealed;
      rate += ((still ? 0 : 1) - rate) * Math.min(1, dt * (still ? 9 : 2));
      if (L.selected && rate < 0.02) rate = 0;
      tAnim += dt * rate;

      // canvas size
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cw !== sz.w || ch !== sz.h) {
        cw = sz.w;
        ch = sz.h;
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        canvas.style.width = `${cw}px`;
        canvas.style.height = `${ch}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene.center = { x: g.cx, y: g.cy + (stage.getBoundingClientRect().top || 0) };
      scene.radius = g.R;

      // bodies
      const polarOf: Record<string, { r: number; th: number }> = {};
      const kOf: Record<string, number> = {};
      const pos: Record<string, Pt> = {};
      const rings: { id: string; r: number; dashed: boolean; route: string; th: number }[] = [];
      for (const b of L.list) {
        const r = ringRadius(b, g.R);
        const th = b.theta0 + (TAU * tAnim) / b.period;
        polarOf[b.id] = { r, th };
        rings.push({ id: b.id, r, dashed: b.charted === 'uncharted', route: b.project.route, th });
        const s = L.order[b.id] ?? 0;
        // two beats: first every orbit unwinds and its body spirals out to its station
        // (inner rings first), then each body blooms into its card, outer ones last
        const k = clamp((u - s * 0.25) / 0.55);
        const kCard = clamp((u - 0.45 - s * 0.2) / 0.35);
        kOf[b.id] = k;
        const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
        const sp = L.stations[b.id];
        let x: number, y: number;
        if (!sp || e <= 0) {
          x = g.cx + r * Math.sin(th);
          y = g.cy - r * Math.cos(th);
        } else {
          // spiral out: interpolate around the centre, not across it
          const dx = sp.x - g.cx, dy = sp.y - g.cy;
          const rs = Math.hypot(dx, dy);
          const ts = Math.atan2(dx, -dy);
          let d = (ts - th) % TAU;
          if (d > Math.PI) d -= TAU;
          if (d < -Math.PI) d += TAU;
          const rr = r + (rs - r) * e;
          const tt = th + d * e;
          x = g.cx + rr * Math.sin(tt) + (sp.x - (g.cx + rs * Math.sin(ts))) * e;
          y = g.cy - rr * Math.cos(tt) + (sp.y - (g.cy - rs * Math.cos(ts))) * e;
        }
        pos[b.id] = { x, y };
        const el = els.current.get(b.id);
        if (el) {
          el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
          const kc = kCard.toFixed(3);
          // (checked per element: React may have swapped a diamond for a card since last frame)
          el.querySelectorAll<HTMLElement>('.st-card, .st-card-inner, .st-sat, .st-body, .st-label').forEach((c) => {
            if (c.style.getPropertyValue('--k') !== kc) c.style.setProperty('--k', kc);
          });
          // ocean labels sit just outside the body, away from the centre
          const label = kCard < 0.4 ? el.querySelector<HTMLElement>('.st-label') : null;
          if (label) {
            const ox = x - g.cx, oy = y - g.cy;
            const len = Math.hypot(ox, oy) || 1;
            label.style.setProperty('--lx', ((ox / len) * 9 + (ox >= 0 ? 6 : -6)).toFixed(1));
            label.style.setProperty('--ly', ((oy / len) * 9).toFixed(1));
            label.style.setProperty('--ax', ox >= 0 ? '0%' : '-100%');
          }
          const op = smoothstep(0.35 + s * 0.4, 0.65 + s * 0.35, reveal);
          el.style.opacity = String(op);
          // each body lands on the water like a stone as the almanac resolves
          if (op > 0.5 && !dropped.has(b.id)) {
            dropped.add(b.id);
            if (!L.reduced) scene.ripples.push({ x, y: y + stage.getBoundingClientRect().top, t0: performance.now(), w: 0.45 });
          } else if (op < 0.05) dropped.delete(b.id);
        }
      }
      posRef.current = pos;
      // hand the bodies to the water for their wakes (ocean mode only)
      const top = stage.getBoundingClientRect().top || 0;
      scene.bodies = L.desktop && u < 0.02 ? L.list.map((b) => {
        const q = polarOf[b.id];
        return { x: pos[b.id].x, y: pos[b.id].y + top, dx: Math.cos(q.th), dy: Math.sin(q.th) };
      }) : [];
      scene.wake = L.reduced ? 0 : rate * (1 - u);

      // ocean labels: place the important ones first, hide any that would collide
      const placed: { l: number; t: number; r: number; b: number }[] = [];
      const prio = [...L.list].sort((a, b) => {
        const pa = a.id === L.selected || a.id === L.hovered ? -2 : a.project.kind === 'project' ? -1 : 0;
        const pb = b.id === L.selected || b.id === L.hovered ? -2 : b.project.kind === 'project' ? -1 : 0;
        return pa - pb || a.norm - b.norm;
      });
      for (const b of prio) {
        const q = pos[b.id];
        const ox = q.x - g.cx, oy = q.y - g.cy;
        const len = Math.hypot(ox, oy) || 1;
        const w = b.project.name.length * (b.project.kind === 'project' ? 7.3 : 6.7) + 8;
        const x0 = q.x + (ox / len) * 9 + (ox >= 0 ? 6 : -6 - w);
        const y0 = q.y + (oy / len) * 9 - 8;
        const box = { l: x0, t: y0, r: x0 + w, b: y0 + 16 };
        const hitsLabel = placed.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t);
        const hitsBody = L.list.some((o) => o.id !== b.id && pos[o.id].x > box.l - 5 && pos[o.id].x < box.r + 5 && pos[o.id].y > box.t - 5 && pos[o.id].y < box.b + 5);
        const show = b.id === L.selected || b.id === L.hovered || (!hitsLabel && !hitsBody);
        if (show) placed.push(box);
        const prev = labelVis.get(b.id) ?? (show ? 1 : 0);
        const next = prev + ((show ? 1 : 0) - prev) * Math.min(1, dt * 10);
        labelVis.set(b.id, next);
        els.current.get(b.id)?.querySelector<HTMLElement>('.st-label')?.style.setProperty('--lo', next.toFixed(3));
      }

      const pal = paletteAt(clock.now());
      drawAlmanac(ctx, {
        W: sz.w,
        H: sz.h,
        cx: g.cx,
        cy: g.cy,
        R: g.R,
        u: L.desktop ? u : 0,
        reveal,
        k: L.desktop ? kOf : Object.fromEntries(Object.keys(kOf).map((id) => [id, 0])),
        polarOf,
        pos,
        rings,
        routed: L.routed,
        litEdges: L.litEdges,
        litRing: L.active,
        pal,
        time: now / 1000,
        now: Date.now() + clock.offset,
        tide: L.tide,
        weeks: weeklyTotals(L.list),
        game: {
          flow: (i) => L.game.flow(i),
          density: (i) => L.game.density(i),
          level: (i) => L.game.levels.edges[i] ?? 0,
        },
        reduced: L.reduced,
        rate,
        periods: Object.fromEntries(L.list.map((b) => [b.id, b.period])),
      });
    };

    const loop = (now: number) => {
      frame(now);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  /* ── render ── */
  const selectedProject = selected ? PROJECT_BY_ID[selected] : null;
  const dockSide: 'left' | 'right' = selectedProject && (stations[selectedProject.id]?.x ?? 0) > (size?.w ?? 0) / 2 ? 'left' : 'right';
  const oceanSettled = settled && mode === 'ocean';
  const graphSettled = settled && mode === 'graph';

  return (
    <div
      ref={stageRef}
      id="almanac-stage"
      tabIndex={-1}
      aria-label={half === 'ocean' ? 'Tide almanac: projects in orbit' : 'Project network'}
      className="almanac-stage absolute inset-0 z-20 select-none outline-none"
      data-interactive="false"
      style={{ visibility: 'hidden' }}
      onPointerMove={(e) => {
        if (!geo || !desktop || half !== 'ocean' || (e.target as HTMLElement).dataset.stageBg === undefined) {
          if (dialTip) setDialTip(null);
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        const dx = x - geo.cx, dy = y - geo.cy;
        const r = Math.hypot(dx, dy);
        const th = Math.atan2(dx, -dy); // clockwise from the top
        const R = geo.R;
        let text: string | null = null;
        if (r > R * 0.99 && r < R * 1.13) {
          const ago = Math.floor((((-th % TAU) + TAU) % TAU) / TAU * 52);
          const w = weeklyTotals(list);
          text = w ? `${ago === 0 ? 'this week' : ago === 1 ? 'last week' : `${ago} weeks ago`}: ${w[51 - ago]} commits` : null;
        } else if (r > R * 0.84 && r < R * 0.93) {
          const t = Date.now() + clock.offset + (th / TAU) * 86_400_000;
          const tn = tide ? tideAt(tide, t) : null;
          text = `${fmtHM(t)}${tn ? `, tide ${tn.ft.toFixed(1)} ft ${tn.rising ? 'rising' : 'falling'}` : ''}`;
        }
        setDialTip(text ? { x, y, text } : null);
      }}
      onPointerLeave={() => setDialTip(null)}
      onClick={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.stageBg !== undefined) {
          if (docked) setDocked(false);
          else select(null);
        }
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0" data-stage-bg aria-hidden />

      {dialTip && (
        <span className="chrome pointer-events-none absolute z-40 rounded-xs border border-border bg-popover/95 px-1.5 py-0.5 whitespace-nowrap text-foreground" style={{ left: dialTip.x + 12, top: dialTip.y + 14 }}>
          {dialTip.text}
        </span>
      )}

      {/* the centre: the mark the whole almanac turns about */}
      {desktop && geo && revealed && half === 'ocean' && (
        <span className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 font-mono text-xs font-medium" style={{ left: geo.cx, top: geo.cy + 22 }} aria-hidden>
          <Scramble text="c2k" trigger="mount" className="text-sunset" duration={500} />
        </span>
      )}

      {/* phones get their own composition */}
      {!desktop && size && near && <Compact list={list} live={live} tide={tide} mode={mode} onMode={(m) => switchTo(m)} uRef={uRef} reduced={reduced} />}

      {/* the switch */}
      {desktop && revealed && (
        <ModeSwitch
          mode={mode}
          uRef={uRef}
          onMode={(m) => switchTo(m)}
          onDrag={(v) => {
            dragRef.current = v;
          }}
          onRelease={() => {
            const v = dragRef.current ?? uRef.current;
            dragRef.current = null;
            switchTo(v > 0.5 ? 'graph' : 'ocean');
          }}
        />
      )}

      {/* connection labels on lit routes, once the routes are routes */}
      {desktop && size && graphSettled && litEdges &&
        placeLabels(PROJECTS, EDGES, routed, litEdges, active, size).map(({ i, x, y }) => (
          <span
            key={i}
            className="chrome absolute z-[25] -translate-x-1/2 -translate-y-1/2 rounded-xs bg-background/85 px-1 whitespace-nowrap text-muted-foreground"
            style={{ left: x, top: y }}
            onContextMenu={(ev) => {
              ev.preventDefault();
              game.open({ kind: 'edge', index: i, x: ev.clientX, y: ev.clientY }, stageRef.current);
            }}
          >
            {EDGES[i].label}
          </span>
        ))}

      {/* the 22: bodies in orbit, stations on the network */}
      {desktop && size &&
        PROJECTS.map((p, i) => (
          <Station
            key={p.id}
            project={p}
            body={byId[p.id]}
            index={i}
            size={size}
            center={stations[p.id]}
            live={live}
            ocean={oceanSettled}
            graph={graphSettled}
            half={half}
            expanded={graphSettled && selected === p.id && !docked}
            selected={selected === p.id}
            hovered={hovered === p.id}
            lit={litNodes ? litNodes.has(p.id) : null}
            level={game.levels.nodes[p.id] ?? 0}
            rate={game.activated ? game.rate(p.id) : null}
            register={(el) => (el ? els.current.set(p.id, el) : els.current.delete(p.id))}
            onHover={(v) => !selected && setHovered(v ? p.id : null)}
            onToggle={() => (selected === p.id ? select(null) : select(p.id))}
            onOpenShowcase={() => setDocked(true)}
            onSelect={select}
            onContextMenu={(ev) => {
              if (!graphSettled) return;
              ev.preventDefault();
              game.open({ kind: 'node', id: p.id, x: ev.clientX, y: ev.clientY }, stageRef.current);
            }}
          />
        ))}

      {/* ocean chrome */}
      {desktop && revealed && half === 'ocean' && (
        <>
          <div className="pointer-events-none absolute top-6 left-6 z-30 flex max-w-[19rem] flex-col gap-2 xl:left-8">
            <h2 className="font-display text-2xl text-foreground">
              <Scramble text="Tide almanac" trigger="mount" />
            </h2>
            <div className="chrome pointer-events-auto flex items-center gap-3">
              <StatusBadge status={live.nominal.online === live.nominal.total ? 'online' : 'deploying'}>{`${live.nominal.online}/${live.nominal.total} NOMINAL`}</StatusBadge>
              <span>
                rhythms <span className="text-muted-foreground">{rhythm ? <RelativeTime date={rhythm.generatedAt} tick={60_000} /> : '--'}</span>
              </span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Every project circles once per its rhythm of work. Busy ones run close and fast; dormant ones drift on the outer rings.
            </p>
          </div>
          <Ephemeris list={list} tide={tide} live={live} />
          <OceanKey />
        </>
      )}

      {/* graph chrome */}
      {desktop && revealed && half === 'graph' && (
        <>
          <Header live={live} as="h2" />
          <Legend routeFocus={routeFocus} onRouteFocus={(r) => { select(null); setRouteFocus(r); }} />
          <div className="[&>aside]:top-16">
            <Telemetry live={live} />
          </div>
          {game.activated && <GameHud tp={game.tp} rate={game.totalRate} />}
          {game.popup && <UpgradePopup game={game} />}
        </>
      )}

      {/* an opened body, in ocean mode */}
      {desktop && oceanSettled && selectedProject && !docked && (
        <OceanEntry
          key={selectedProject.id}
          body={byId[selectedProject.id]}
          at={posRef.current[selectedProject.id]}
          center={geo ? { x: geo.cx, y: geo.cy } : null}
          size={size}
          live={live}
          onClose={() => select(null)}
          onSelect={select}
          onOpenShowcase={() => setDocked(true)}
        />
      )}

      {desktop && selectedProject?.showcase && docked && (
        <ShowcaseDock project={selectedProject} side={dockSide} live={live} onClose={() => setDocked(false)} onSelect={select} />
      )}
    </div>
  );
}

function weeklyTotals(list: Body[]) {
  let any = false;
  const out = new Array(52).fill(0);
  for (const b of list) {
    if (!b.weeks) continue;
    any = true;
    b.weeks.slice(-52).forEach((n, i) => (out[i] += n));
  }
  return any ? out : null;
}

/* ───────────── station ───────────── */

interface StationProps {
  project: Project;
  body: Body | undefined;
  index: number;
  size: Size;
  center: Pt | undefined;
  live: NetworkLive;
  ocean: boolean;
  graph: boolean;
  half: Mode;
  expanded: boolean;
  selected: boolean;
  hovered: boolean;
  lit: boolean | null;
  level: number;
  rate: number | null;
  register: (el: HTMLDivElement | null) => void;
  onHover: (v: boolean) => void;
  onToggle: () => void;
  onOpenShowcase: () => void;
  onSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

function rhythmLine(b: Body | undefined) {
  if (!b) return '--';
  if (b.charted === 'uncharted') return 'no public history';
  if (b.charted === 'dormant') return `dormant · last push ${b.lastActive ? fmtAgo(Date.now() - b.lastActive) : '--'}`;
  const every = b.intervalDays != null ? `a working day every ${fmtDays(b.intervalDays)}` : '--';
  return `${every} · last ${b.lastActive ? fmtAgo(Date.now() - b.lastActive) : '--'}`;
}

function Station(props: StationProps) {
  const { project: p, body, index, size, center, live, ocean, graph, half, expanded, selected, hovered, lit, level, rate, register, onHover, onToggle, onOpenShowcase, onSelect, onContextMenu } = props;
  const r = ROUTES[p.route];
  const status = live.statusOf(p);
  const id = `node-${p.id}`;
  const satellite = p.kind === 'satellite';
  const pushed = p.repo ? live.pushedAt[p.repo] : undefined;
  const links = EDGES_BY_NODE[p.id].length;
  const hollow = status === 'standby' || status === 'offline';
  const c = center ?? { x: 0, y: 0 };

  const growUp = c.y > size.h * 0.55;
  const cardW = cardWidth(size.w);
  const width = expanded ? EXPANDED_W : cardW;
  const leftAbs = expanded ? Math.min(Math.max(c.x - width / 2, 16), size.w - width - 16) : c.x - cardW / 2;
  const left = leftAbs - c.x;
  const top = expanded && growUp ? CARD_H / 2 : -CARD_H / 2;
  const dim = lit === false;

  const toggleRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (satellite && expanded) toggleRef.current?.focus({ preventScroll: true });
  }, [satellite, expanded]);
  const nameEl = <Scramble text={p.name} trigger="manual" replayKey={half} delay={40 + index * 22} duration={600} />;

  const hover = {
    onPointerEnter: () => onHover(true),
    onPointerLeave: () => onHover(false),
  };
  const focus = { onFocus: () => onHover(true), onBlur: () => onHover(false) };

  return (
    <div
      ref={register}
      data-station={p.id}
      className={cn('st', expanded || selected ? 'z-30' : hovered ? 'z-[26]' : 'z-20')}
      style={{ ['--node-color' as string]: r.stroke }}
      onContextMenu={onContextMenu}
    >
      {/* the body, in orbit */}
      <span className={cn('st-body transition-opacity duration-150', dim && ocean && '!opacity-30')} aria-hidden>
        {satellite ? <span className="st-body-diamond" data-hollow={hollow || undefined} /> : <span className={cn('st-body-disc', !hollow && (p.activity === 'active' ? 'animate-pulse-active' : p.activity === 'periodic' ? 'animate-pulse-periodic' : ''))} data-hollow={hollow || undefined} />}
      </span>
      <button
        type="button"
        className="st-hit"
        tabIndex={ocean ? 0 : -1}
        aria-hidden={!ocean}
        aria-expanded={ocean ? selected : undefined}
        aria-label={`${p.name}: ${p.tagline}. ${STATUS_META[status].label}. ${rhythmLine(body)}.`}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        style={{ pointerEvents: ocean ? 'auto' : 'none' }}
        {...hover}
        {...focus}
      >
        <span className={cn('st-label flex flex-col items-start gap-0.5 transition-opacity duration-150', dim && ocean && '!opacity-25')}>
          <span className={cn('rounded-xs px-1 font-mono font-medium', satellite ? 'text-2xs opacity-80' : 'text-xs', r.text)}>{p.name}</span>
          {(hovered || selected) && ocean && <span className="chrome rounded-xs bg-background/80 px-1">{rhythmLine(body)}</span>}
        </span>
      </button>

      {/* the station, on the network */}
      {satellite && !expanded ? (
        <button
          ref={toggleRef}
          type="button"
          tabIndex={graph ? 0 : -1}
          aria-hidden={!graph}
          aria-expanded={false}
          aria-controls={id}
          aria-label={`${p.name}: ${p.tagline}. ${STATUS_META[status].label}`}
          onClick={onToggle}
          {...hover}
          {...focus}
          className={cn('st-sat group/sat absolute top-[-9px] left-0 flex flex-col items-center gap-1.5 rounded-sm px-1.5 pt-1 pb-0.5', dim && graph && 'opacity-25!')}
          style={{ pointerEvents: graph ? 'auto' : 'none' }}
        >
          <span
            className="grid size-[18px] rotate-45 place-items-center rounded-[3px] border bg-background transition-[border-color,background-color] duration-200 group-hover/sat:bg-surface-2"
            style={{ borderColor: `color-mix(in oklch, ${r.stroke} ${45 + level * 15}%, transparent)` }}
          >
            <StatusDot status={status} activity={p.activity} className="-rotate-45" />
          </span>
          <span className={cn('rounded-xs bg-background/85 px-1 font-mono text-2xs font-medium whitespace-nowrap', r.text)}>{nameEl}</span>
          <span className="chrome -mt-1 rounded-xs bg-background/85 px-1 whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover/sat:opacity-100 group-focus-visible/sat:opacity-100">{p.tagline}</span>
          {rate !== null && <span className="chrome -mt-1 text-ember tabular">{rate.toFixed(2)}/s</span>}
        </button>
      ) : (
        <article
          data-expanded={expanded || undefined}
          className={cn(
            'st-card group/node panel absolute flex flex-col transition-[width,left,opacity,border-color] duration-300 ease-snap',
            expanded ? 'rounded-lg' : '',
            growUp && expanded && '-translate-y-full',
            dim && graph && 'opacity-30',
          )}
          style={{
            left,
            top,
            width,
            pointerEvents: graph ? 'auto' : 'none',
            borderColor: graph && (expanded || level || selected) ? `color-mix(in oklch, ${r.stroke} ${expanded ? 45 : selected ? 55 : 18 + level * 14}%, transparent)` : undefined,
          }}
          aria-hidden={!graph}
          {...hover}
        >
          <div className="st-card-inner flex flex-col">
            <button
              ref={toggleRef}
              type="button"
              tabIndex={graph ? 0 : -1}
              aria-expanded={expanded}
              aria-controls={id}
              onClick={onToggle}
              {...focus}
              className="flex h-[60px] w-full shrink-0 cursor-pointer flex-col justify-center gap-0.5 rounded-[inherit] px-3.5 text-left"
            >
              <span className="flex w-full min-w-0 items-center gap-2">
                <StatusDot status={status} activity={p.activity} />
                <span className={cn('truncate font-mono text-sm font-medium', r.text)}>{nameEl}</span>
                <span className={cn('chrome ml-auto shrink-0', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
              </span>
              <span className="flex min-w-0 items-center gap-2 pl-3.5">
                <span className="truncate text-xs text-muted-foreground">{p.tagline}</span>
                {rate !== null && <span className="chrome ml-auto shrink-0 text-ember tabular">{rate.toFixed(2)}/s</span>}
              </span>
            </button>
            {!expanded && graph && (
              <span className="chrome pointer-events-none absolute top-full left-2.5 mt-1.5 rounded-xs bg-background/85 px-1 whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover/node:opacity-100 group-focus-within/node:opacity-100">
                {links} connections{p.repo ? <> · last push {pushed ? <RelativeTime date={pushed} tick={60_000} /> : '--'}</> : null}
              </span>
            )}
            <div id={id} className={cn('grid transition-[grid-template-rows] duration-300 ease-snap', expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
              <div className="min-h-0 overflow-hidden" inert={!expanded}>
                <div className="max-h-[min(460px,56vh)] overflow-y-auto border-t border-border px-3.5 pt-3 pb-3.5">
                  <ProjectFacts project={p} live={live} onSelect={onSelect} />
                  {p.showcase && (
                    <Button variant="outline" size="sm" className="mt-3 w-full" onClick={onOpenShowcase}>
                      {p.showcase === 'alldifferent' ? 'Play it here' : 'Open the showcase'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}

