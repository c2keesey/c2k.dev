import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { sunPosition } from '@/lib/ocean';
import { getOffset, moonName, offsetForHour, onClock, setOffset, sfClock, sfMinutes, skyAt, skyNow } from '@/lib/abyss/sky';
import { cn } from '@/lib/utils';

/**
 * The hour. The whole site is lit by the real sun and moon over Ocean Beach, so instead
 * of a light/dark switch there is this: it says what time it is in SF and what the light
 * is doing, and lets a visitor drag through the day to see the other hours.
 */
export function HourDial() {
  const [open, setOpen] = React.useState(false);
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const ref = React.useRef<HTMLDivElement>(null);
  const btnRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    // ?hour=6:30 opens on that hour (handy for sharing a particular light)
    const h = new URLSearchParams(location.search).get('hour');
    if (h) setOffset(offsetForHour(h));
    const off = onClock(force);
    const id = window.setInterval(force, 30_000);
    return () => {
      off();
      clearInterval(id);
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const t = skyNow();
  const s = skyAt(t);
  const previewing = Math.abs(getOffset()) > 60_000;
  const mins = sfMinutes(t);
  const dayStart = Date.now() - sfMinutes(Date.now()) * 60_000;

  const curve = React.useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (let m = 0; m <= 1440; m += 20) pts.push([m, sunPosition(dayStart + m * 60_000).alt]);
    return pts;
  }, [Math.floor(dayStart / 3_600_000)]);

  const W = 248, H = 58, mid = 30;
  const x = (m: number) => (m / 1440) * W;
  const y = (alt: number) => mid - alt * 0.55;
  const path = curve.map(([m, a], i) => `${i ? 'L' : 'M'}${x(m).toFixed(1)},${y(a).toFixed(1)}`).join(' ');

  const scrub = (m: number) => {
    const real = sfMinutes(Date.now());
    setOffset((m - real) * 60_000);
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={btnRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="abyss-pill flex h-8 items-center gap-1.5 rounded-sm px-2.5 font-mono text-2xs text-muted-foreground transition-colors hover:text-foreground"
        aria-label={`Light at Ocean Beach: ${sfClock(t)}, ${s.phase}${previewing ? ' (preview)' : ''}. Change the hour.`}
      >
        {s.sun.alt > -0.8 ? <Sun className="size-3" aria-hidden /> : <Moon className="size-3" aria-hidden />}
        <span className="tabular text-foreground">{sfClock(t)}</span>
        <span className="hidden sm:inline">{s.phase}</span>
        {previewing && <span className="text-ember">{'preview'}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="The hour" className="abyss-open absolute top-full right-0 mt-2 w-[284px] rounded-md border border-border-strong bg-popover p-4 shadow-xl sm:left-1/2 sm:-translate-x-1/2">
          <p className="text-sm text-foreground">The light at Ocean Beach</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Colours, water and light follow the real sun and moon over SF. Drag to see another hour.</p>
          <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mt-3 block overflow-visible" role="img" aria-label={`Sun altitude through today; now ${Math.round(s.sun.alt)} degrees`}>
            <rect x={0} y={mid} width={W} height={H - mid} fill="currentColor" className="text-foreground" opacity={0.05} />
            <line x1={0} x2={W} y1={mid} y2={mid} stroke="currentColor" className="text-foreground" opacity={0.3} />
            <path d={path} fill="none" stroke="var(--ember)" strokeWidth={1.4} />
            <line x1={x(mins)} x2={x(mins)} y1={0} y2={H} stroke="currentColor" className="text-foreground" opacity={0.5} />
            <circle cx={x(mins)} cy={y(s.sun.alt)} r={3.5} fill="var(--ember)" />
            {[0, 6, 12, 18].map((h) => (
              <text key={h} x={x(h * 60) + 2} y={H - 2} className="fill-[var(--faint-foreground)] font-mono" fontSize={9}>
                {h}h
              </text>
            ))}
          </svg>
          <input
            type="range"
            min={0}
            max={1439}
            step={5}
            value={mins}
            onChange={(e) => scrub(Number(e.target.value))}
            aria-label="Preview an hour of the day in SF"
            aria-valuetext={`${sfClock(t)}, ${s.phase}`}
            className="abyss-range mt-1 w-full"
            style={{ width: W }}
          />
          <dl className="chrome mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
            <dt>sun</dt>
            <dd className="text-muted-foreground tabular">{s.sun.alt.toFixed(0)}° {s.sun.alt > 0 ? 'up' : 'down'}</dd>
            <dt>moon</dt>
            <dd className="text-muted-foreground">{moonName(s.moon.phase)}, {Math.round(s.moon.fraction * 100)}%</dd>
          </dl>
          <div className="mt-3 flex items-center justify-between">
            <span className={cn('chrome', previewing && 'text-ember')}>{previewing ? 'previewing' : 'live'}</span>
            <button type="button" onClick={() => setOffset(0)} disabled={!previewing} className="font-mono text-2xs text-primary disabled:text-faint-foreground">
              Back to now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
