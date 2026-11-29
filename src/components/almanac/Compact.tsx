import * as React from 'react';
import { ROUTES, Scramble, StatusBadge, StatusDot, STATUS_META } from '@/components/system';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import MobileNetwork from '@/components/network/MobileNetwork';
import { ProjectFacts, useShowcaseMount, type NetworkLive } from '@/components/network/shared';
import { PROJECT_BY_ID } from '@/data/projects';
import { clock } from '@/lib/daylight';
import type { TideData } from '@/lib/ocean';
import { tideAt } from '@/lib/ocean';
import { moonIllumination, moonPhaseName } from '@/lib/sky';
import { cn } from '@/lib/utils';
import { drawAlmanac, type Pt } from './draw';
import { ringRadius, type Body } from './orrery';
import { scene, smoothstep } from './scene';
import { voyage } from './voyage';
import { paletteAt } from './World';
import { ModeSwitch } from './ModeSwitch';
import { RhythmBlock } from './OceanEntry';
import { oceanTide } from './Ephemeris';
import { fmtAgo, fmtDays, fmtHM } from './time';

type Mode = 'ocean' | 'graph';
const TAU = Math.PI * 2;
const FLIGHT_MS = 1100;

/**
 * The almanac on a phone. The orrery sits at the top at the width of the screen, and
 * below it the almanac's table: every body in order from the innermost ring out, with its
 * rhythm. Graph mode is the network's strip map. Switching modes flies each body from its
 * orbit down to its station on the strip map (and back up again), while the orrery folds
 * away above it.
 */
export function Compact({ list, live, tide, mode, onMode, uRef, reduced }: {
  list: Body[];
  live: NetworkLive;
  tide: TideData | null;
  mode: Mode;
  onMode: (m: Mode) => void;
  uRef: React.RefObject<number>;
  reduced: boolean;
}) {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const flyRef = React.useRef<HTMLCanvasElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [lastId, setLastId] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<Mode>(mode);
  const posRef = React.useRef<Record<string, Pt>>({});
  const flight = React.useRef<{ t0: number; to: Mode; from: Record<string, Pt>; dest: Record<string, Pt> | null } | null>(null);
  const list$ = React.useRef(list);
  list$.current = list;
  const tide$ = React.useRef(tide);
  tide$.current = tide;

  const open = (id: string | null) => {
    setOpenId(id);
    if (id) setLastId(id);
  };

  // the switch: remember where everything is, swap the view, then fly
  const go = (m: Mode) => {
    if (m === shown) return;
    onMode(m);
    if (reduced) {
      setShown(m);
      return;
    }
    const root = rootRef.current!.getBoundingClientRect();
    const from: Record<string, Pt> = {};
    if (shown === 'ocean') Object.assign(from, Object.fromEntries(Object.entries(posRef.current).map(([k, p]) => [k, { x: p.x, y: p.y + (boxRef.current?.offsetTop ?? 0) }])));
    else document.querySelectorAll<HTMLElement>('[data-pip]').forEach((el) => {
      const r = el.getBoundingClientRect();
      from[el.dataset.pip!] = { x: r.left + r.width / 2 - root.left, y: r.top + r.height / 2 - root.top };
    });
    flight.current = { t0: performance.now(), to: m, from, dest: null };
    rootRef.current?.classList.add('compact-flying');
    setShown(m);
  };

  React.useEffect(() => {
    const canvas = canvasRef.current, fly = flyRef.current, box = boxRef.current, root = rootRef.current;
    if (!canvas || !fly || !box || !root) return;
    const ctx = canvas.getContext('2d')!;
    const fctx = fly.getContext('2d')!;
    let raf = 0, last = performance.now(), tAnim = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const reveal = reduced ? (voyage.p > 0.8 ? 1 : 0) : smoothstep(0.8, 0.975, voyage.p);
      if (reveal <= 0.001) return;
      if (!reduced) tAnim += dt;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = box.clientWidth, H = box.clientHeight;
      for (const [c, w, h] of [[canvas, W, H], [fly, root.clientWidth, root.clientHeight]] as const) {
        if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
          c.width = Math.round(w * dpr);
          c.height = Math.round(h * dpr);
          c.style.width = `${w}px`;
          c.style.height = `${h}px`;
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const R = Math.min(W * 0.4, 330 * 0.42);
      const cx = W / 2, cy = Math.max(R * 1.18, H / 2);
      scene.center = { x: cx, y: cy + root.getBoundingClientRect().top + box.offsetTop };
      scene.radius = R;
      const L = list$.current;
      const polarOf: Record<string, { r: number; th: number }> = {};
      const pos: Record<string, Pt> = {};
      for (const b of L) {
        const r = ringRadius(b, R);
        const th = b.theta0 + (TAU * tAnim) / b.period;
        polarOf[b.id] = { r, th };
        pos[b.id] = { x: cx + r * Math.sin(th), y: cy - r * Math.cos(th) };
      }
      posRef.current = pos;

      const f = flight.current;
      let hidden: Set<string> | null = null;
      if (f && f.to === 'ocean') hidden = new Set(L.map((b) => b.id));
      if (H > 4) {
        const pal = paletteAt(clock.now());
        drawAlmanac(ctx, {
          W, H, cx, cy, R, u: 0, reveal, k: {}, polarOf, pos,
          rings: L.map((b) => ({ id: b.id, r: polarOf[b.id].r, dashed: b.charted === 'uncharted', route: b.project.route, th: polarOf[b.id].th })),
          routed: [], litEdges: null, litRing: null, pal, time: now / 1000, now: Date.now() + clock.offset, tide: tide$.current,
          weeks: weekly(L), game: { flow: () => 1, density: () => 1, level: () => 0 }, reduced, compact: true,
          rate: reduced ? 0 : 1, periods: Object.fromEntries(L.map((b) => [b.id, b.period])),
          bodies: L.map((b) => ({ id: b.id, satellite: b.project.kind === 'satellite', hollow: b.project.status === 'standby', name: b.project.name, hidden: hidden?.has(b.id) })),
        });
      } else ctx.clearRect(0, 0, W, H);

      // the flight between the orrery and the strip map
      fctx.clearRect(0, 0, fly.width, fly.height);
      if (f) {
        const rootR = root.getBoundingClientRect();
        if (!f.dest) {
          // wait a frame for the destination to lay out, then measure it
          const dest: Record<string, Pt> = {};
          if (f.to === 'graph') {
            document.querySelectorAll<HTMLElement>('[data-pip]').forEach((el) => {
              const r = el.getBoundingClientRect();
              dest[el.dataset.pip!] = { x: r.left + r.width / 2 - rootR.left, y: r.top + r.height / 2 - rootR.top };
            });
          }
          if (f.to === 'ocean' || Object.keys(dest).length) f.dest = dest;
        }
        const pal = paletteAt(clock.now());
        const t = (now - f.t0) / FLIGHT_MS;
        let done = true;
        L.forEach((b, i) => {
          const from = f.from[b.id];
          const to = f.to === 'ocean' ? (pos[b.id] && { x: pos[b.id].x, y: pos[b.id].y + box.offsetTop }) : f.dest?.[b.id];
          if (!from || !to) return;
          const k = Math.min(1, Math.max(0, (t - (i / L.length) * 0.35) / 0.65));
          if (k < 1) done = false;
          const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
          // an arc, not a straight drop: swing out sideways on the way
          const mx = (from.x + to.x) / 2 + (from.x < root.clientWidth / 2 ? -40 : 40);
          const x = (1 - e) ** 2 * from.x + 2 * (1 - e) * e * mx + e * e * to.x;
          const y = from.y + (to.y - from.y) * e;
          const col = pal.rgb.routes[b.project.route] ?? pal.rgb.fg;
          fctx.fillStyle = `rgb(${col.join(',')})`;
          fctx.beginPath();
          fctx.arc(x, y, b.project.kind === 'satellite' ? 3.2 : 4.4, 0, TAU);
          fctx.fill();
          if (f.to === 'graph' && k >= 1) {
            const pip = document.querySelector<HTMLElement>(`[data-pip="${b.id}"]`);
            if (pip) pip.style.opacity = '1';
          }
        });
        if (done && t > 0.2) {
          flight.current = null;
          root.classList.remove('compact-flying');
          document.querySelectorAll<HTMLElement>('[data-pip]').forEach((el) => (el.style.opacity = ''));
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const ordered = React.useMemo(() => [...list].sort((a, b) => a.norm - b.norm), [list]);
  const project = lastId ? PROJECT_BY_ID[lastId] : null;
  const body = lastId ? list.find((b) => b.id === lastId) : undefined;
  const [tNow, setTNow] = React.useState(() => Date.now() + clock.offset);
  React.useEffect(() => {
    const tick = () => setTNow(Date.now() + clock.offset);
    const id = window.setInterval(tick, 20_000);
    const off = clock.subscribe(tick);
    return () => {
      clearInterval(id);
      off();
    };
  }, []);
  const moon = moonIllumination(tNow);
  const tn = tide ? tideAt(tide, tNow) : null;

  return (
    <div ref={rootRef} className="compact absolute inset-0 flex flex-col">
      <header className="flex shrink-0 flex-col gap-2 px-4 pt-14">
        <div className="flex items-end justify-between gap-3">
          <h2 className="font-display text-2xl text-foreground">
            <Scramble text={shown === 'ocean' ? 'Tide almanac' : 'Project network'} trigger="manual" replayKey={shown} />
          </h2>
          <StatusBadge status={live.nominal.online === live.nominal.total ? 'online' : 'deploying'}>{`${live.nominal.online}/${live.nominal.total} NOMINAL`}</StatusBadge>
        </div>
        <ModeSwitch mode={mode} uRef={uRef} onMode={go} onDrag={() => {}} onRelease={() => {}} compact />
      </header>
      <div
        ref={boxRef}
        className="relative shrink-0 overflow-hidden transition-[height] duration-700 ease-snap"
        style={{ height: shown === 'ocean' ? 'min(46dvh, 380px)' : 0 }}
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const x = e.clientX - r.left, y = e.clientY - r.top;
          let best: string | null = null, bd = 24;
          for (const [id, p] of Object.entries(posRef.current)) {
            const d = Math.hypot(p.x - x, p.y - y);
            if (d < bd) {
              bd = d;
              best = id;
            }
          }
          if (best) open(best);
        }}
      >
        <canvas ref={canvasRef} className="absolute inset-0" aria-hidden />
      </div>
      <div className="compact-list min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {shown === 'ocean' ? (
          <div className="px-4 pt-3 pb-10">
            <dl className="mb-4 grid grid-cols-3 gap-3 font-mono text-2xs">
              <Mini k="tide" v={tn ? `${tn.ft.toFixed(1)} ft ${tn.rising ? '↑' : '↓'}` : '--'} />
              <Mini k="moon" v={`${Math.round(moon.fraction * 100)}% lit`} sub={oceanTide(moon.phase)} />
              <Mini k="now" v={fmtHM(tNow)} sub={moonPhaseName(moon.phase)} />
            </dl>
            <p className="chrome mb-2">innermost ring first · tap a body or a row</p>
            <ol className="flex flex-col">
              {ordered.map((b) => {
                const p = b.project;
                const r = ROUTES[p.route];
                const status = live.statusOf(p);
                return (
                  <li key={b.id}>
                    <button type="button" aria-haspopup="dialog" onClick={() => open(b.id)} className="flex w-full min-w-0 items-center gap-3 rounded-md py-2 text-left active:bg-surface-2">
                      <span className="grid size-4 shrink-0 place-items-center" style={{ color: r.stroke }} aria-hidden>
                        {p.kind === 'satellite' ? (
                          <span className={cn('size-2 rotate-45 rounded-[1px]', status === 'standby' ? 'ring-1 ring-current' : 'bg-current')} />
                        ) : (
                          <span className={cn('size-2.5 rounded-full', status === 'standby' ? 'ring-[1.5px] ring-current ring-inset' : 'bg-current')} />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={cn('truncate font-mono text-sm font-medium', r.text)}>{p.name}</span>
                          <span className={cn('chrome ml-auto shrink-0', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
                        </span>
                        <span className="chrome truncate">{rhythmShort(b)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <MobileNetwork />
        )}
      </div>
      <canvas ref={flyRef} className="pointer-events-none absolute inset-0 z-50" aria-hidden />

      <Sheet open={!!openId} onOpenChange={(v) => !v && open(null)}>
        <SheetContent side="bottom" className="max-h-[88dvh] gap-0 rounded-t-lg border-border-strong p-0">
          {project && body && <EntrySheet key={project.id} body={body} live={live} onSelect={open} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function weekly(list: Body[]) {
  let any = false;
  const out = new Array(52).fill(0);
  for (const b of list) {
    if (!b.weeks) continue;
    any = true;
    b.weeks.slice(-52).forEach((n, i) => (out[i] += n));
  }
  return any ? out : null;
}

function rhythmShort(b: Body) {
  if (b.charted === 'uncharted') return 'no public history';
  if (b.charted === 'dormant') return `dormant, last push ${b.lastActive ? fmtAgo(Date.now() - b.lastActive) : '--'}`;
  return `a working day every ${b.intervalDays != null ? fmtDays(b.intervalDays) : '--'}, last ${b.lastActive ? fmtAgo(Date.now() - b.lastActive) : '--'}`;
}

function Mini({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-faint-foreground">{k}</dt>
      <dd className="truncate text-xs text-foreground tabular">{v}</dd>
      {sub && <dd className="truncate text-muted-foreground">{sub}</dd>}
    </div>
  );
}

function EntrySheet({ body, live, onSelect }: { body: Body; live: NetworkLive; onSelect: (id: string) => void }) {
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  const project = body.project;
  useShowcaseMount(project.showcase, host);
  const r = ROUTES[project.route];
  const status = live.statusOf(project);
  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4 pt-4 pr-12 pb-3">
        <StatusDot status={status} activity={project.activity} />
        <SheetTitle className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble text={project.name} trigger="mount" duration={500} />
        </SheetTitle>
        <span className={cn('chrome ml-auto', r.text)}>{r.name}</span>
      </div>
      <SheetDescription className="sr-only">{project.tagline}</SheetDescription>
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <div className="border-b border-border px-4 pt-3 pb-4">
          <RhythmBlock body={body} width={Math.min(window.innerWidth - 32, 420)} />
        </div>
        {project.showcase && <div ref={setHost} className="showcase-host border-b border-border p-3" />}
        <div className="px-4 pt-4 pb-8">
          <ProjectFacts project={project} live={live} onSelect={onSelect} showStatus />
        </div>
      </div>
    </div>
  );
}

export { Button };
