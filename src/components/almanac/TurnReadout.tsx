import * as React from 'react';
import { clock } from '@/lib/daylight';
import { tideAt } from '@/lib/ocean';
import { moonIllumination, moonPhaseName } from '@/lib/sky';
import { sunPosition } from '@/lib/ocean';
import { useTide } from './data';
import { fmtHM } from './time';
import { voyage, TURN_END } from './voyage';
import { smoothstep } from './scene';

/**
 * While the scroll turns the day: the hour it has reached, the tide at that hour (NOAA's
 * prediction) on a trace of the whole 24h, and the sun and moon. Written straight to the
 * DOM from the scroll handler, so it keeps up with a fast flick.
 */
export default function TurnReadout() {
  const tide = useTide();
  const root = React.useRef<HTMLDivElement>(null);
  const hourRef = React.useRef<HTMLSpanElement>(null);
  const plusRef = React.useRef<HTMLSpanElement>(null);
  const tideRef = React.useRef<HTMLSpanElement>(null);
  const skyRef = React.useRef<HTMLSpanElement>(null);
  const markRef = React.useRef<SVGCircleElement>(null);
  const handRef = React.useRef<SVGLineElement>(null);
  const [trace, setTrace] = React.useState<{ d: string; base: number; marks: { x: number; y: number; type: string; ft: number; t: number }[] } | null>(null);
  const [W, setW] = React.useState(360);
  const H = 64;
  React.useEffect(() => setW(Math.min(360, window.innerWidth - 48)), []);
  const [still, setStill] = React.useState(false);
  React.useEffect(() => setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches), []);

  // the trace: tide from now to +24h, built once the tide arrives
  React.useEffect(() => {
    if (!tide) return;
    const base = Date.now() + clock.offset;
    const pts: string[] = [];
    const vals: number[] = [];
    for (let i = 0; i <= 96; i++) {
      const tn = tideAt(tide, base + (i / 96) * 86_400_000);
      vals.push(tn ? tn.ft : NaN);
    }
    const ok = vals.filter((v) => !Number.isNaN(v));
    if (!ok.length) return;
    const lo = Math.min(...ok), hi = Math.max(...ok);
    const y = (v: number) => H - 6 - ((v - lo) / Math.max(0.1, hi - lo)) * (H - 14);
    vals.forEach((v, i) => !Number.isNaN(v) && pts.push(`${pts.length ? 'L' : 'M'}${((i / 96) * W).toFixed(1)},${y(v).toFixed(1)}`));
    const marks = tide.extremes
      .filter((e) => e.t > base && e.t < base + 86_400_000)
      .map((e) => ({ x: ((e.t - base) / 86_400_000) * W, y: y(e.ft), type: e.type, ft: e.ft, t: e.t }));
    setTrace({ d: pts.join(' '), base, marks });
    (root.current as HTMLDivElement & { _y?: (v: number) => number })._y = y;
  }, [tide, W]);

  React.useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = root.current;
      if (!el) return;
      const p = voyage.p;
      const vis = smoothstep(0.01, 0.07, p) * (1 - smoothstep(TURN_END - 0.08, TURN_END + 0.04, p));
      el.style.opacity = String(vis);
      el.style.visibility = vis < 0.01 ? 'hidden' : 'visible';
      if (vis < 0.01) return;
      const t = clock.now();
      const frac = clock.scrub / 86_400_000;
      if (hourRef.current) hourRef.current.textContent = fmtHM(t);
      if (plusRef.current) plusRef.current.textContent = `+${Math.floor(frac * 24)}h ${String(Math.floor((frac * 24 * 60) % 60)).padStart(2, '0')}m`;
      const tn = tide ? tideAt(tide, t) : null;
      if (tideRef.current) tideRef.current.textContent = tn ? `${tn.ft.toFixed(1)} ft ${tn.rising ? 'rising' : 'falling'}` : '--';
      const sun = sunPosition(t);
      const m = moonIllumination(t);
      if (skyRef.current) skyRef.current.textContent = `sun ${sun.alt > 0 ? `${Math.round(sun.alt)}° up` : `${Math.round(-sun.alt)}° down`} · ${moonPhaseName(m.phase)}`;
      const x = frac * W;
      const y = (root.current as HTMLDivElement & { _y?: (v: number) => number })._y;
      if (markRef.current && tn && y) {
        markRef.current.setAttribute('cx', String(x));
        markRef.current.setAttribute('cy', String(y(tn.ft)));
      }
      if (handRef.current) {
        handRef.current.setAttribute('x1', String(x));
        handRef.current.setAttribute('x2', String(x));
      }
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    voyage.listeners.add(on);
    const off = clock.subscribe(on);
    update();
    return () => {
      voyage.listeners.delete(on);
      off();
      cancelAnimationFrame(raf);
    };
  }, [tide, W]);

  return (
    <div ref={root} className="pointer-events-none absolute top-[16dvh] left-5 z-10 flex flex-col gap-3 sm:left-10 lg:top-[20dvh] lg:left-[8vw]" style={{ opacity: 0, visibility: 'hidden' }} aria-hidden="true">
      <span className="chrome">{still ? 'the next 24 hours' : 'the next 24 hours, by the scroll'}</span>
      <div className="flex items-baseline gap-4">
        <span ref={hourRef} className="font-mono text-[clamp(4rem,10vw,8.5rem)] leading-none font-extralight tracking-[-0.04em] text-foreground tabular">--:--</span>
        <span ref={plusRef} className="chrome tabular text-muted-foreground" />
      </div>
      <div className="flex flex-col gap-1 font-mono text-xs">
        <span>
          <span className="text-faint-foreground">tide </span>
          <span ref={tideRef} className="text-foreground tabular">--</span>
        </span>
        <span ref={skyRef} className="text-muted-foreground" />
      </div>
      {trace && (
        <svg width={W} height={H + 16} className="mt-1 overflow-visible text-foreground">
          <path d={trace.d} fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.2" />
          <line ref={handRef} x1="0" x2="0" y1="0" y2={H} stroke="var(--ember)" strokeOpacity="0.7" />
          <circle ref={markRef} r="3.2" fill="var(--ember)" />
          {trace.marks.map((m) => (
            <text key={m.t} x={m.x} y={m.type === 'H' ? m.y - 6 : m.y + 13} textAnchor="middle" className="fill-faint-foreground font-mono text-[10px]">
              {m.type === 'H' ? 'high' : 'low'} {fmtHM(m.t)}
            </text>
          ))}
          {!trace.marks.some((m) => m.x < 50 && m.type === 'L') && <text x="0" y={H + 14} className="fill-faint-foreground font-mono text-[10px]">now</text>}
          {!trace.marks.some((m) => m.x > W - 70 && m.type === 'L') && <text x={W} y={H + 14} textAnchor="end" className="fill-faint-foreground font-mono text-[10px]">+24h</text>}
        </svg>
      )}
    </div>
  );
}
