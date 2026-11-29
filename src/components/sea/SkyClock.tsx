import * as React from 'react';
import { cn } from '@/lib/utils';
import { getPreviewOffset, isPreviewing, onSky, setPreviewOffset, skyNow } from '@/lib/sky-clock';
import { lightName, oklchToRgb, paletteAt } from '@/lib/sky';
import { sunPosition } from '@/lib/ocean';

/**
 * The page's light comes from the real sun over Ocean Beach. This is where you can see
 * which hour it is, and borrow another one: drag through the day and the whole page
 * relights for that hour. It says plainly when it's a preview. Data never shifts: pushes,
 * commits and the tide stay real.
 */
const TZ = 'America/Los_Angeles';
const fmtTime = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).toLowerCase().replace(' ', '');

/** ms since local (SF) midnight */
function sfMinutes(t: number) {
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZone: TZ }).formatToParts(new Date(t));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

export function SkyClock({ className }: { className?: string }) {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => onSky(force), []);
  React.useEffect(() => {
    const id = window.setInterval(force, 30_000);
    return () => clearInterval(id);
  }, []);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const t = skyNow();
  const sun = sunPosition(t);
  const rising = sunPosition(t + 600_000).alt > sun.alt;
  const previewing = isPreviewing();
  const realMin = sfMinutes(Date.now());
  const shownMin = sfMinutes(t);

  // the day's light as a strip: the palette sampled every 30 minutes from local midnight
  const strip = React.useMemo(() => {
    const midnight = Date.now() - realMin * 60_000;
    const stops: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const p = paletteAt(midnight + i * 30 * 60_000);
      stops.push(`rgb(${p.rgb.bg.join(',')}) ${(i / 48) * 100}%`);
    }
    return `linear-gradient(90deg, ${stops.join(',')})`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(realMin / 30)]);

  const scrub = (min: number) => {
    let delta = (min - realMin) * 60_000;
    if (Math.abs(min - realMin) < 8) delta = 0;
    setPreviewOffset(delta - (skyNow() - Date.now() - getPreviewOffset()));
  };

  return (
    <div ref={ref} className={cn('pointer-events-auto relative', className)}>
      {open && (
        <div
          role="dialog"
          aria-label="Preview another hour"
          className="absolute right-0 bottom-full mb-2 w-[min(320px,calc(100vw-2rem))] lg:right-auto lg:left-1/2 lg:-translate-x-1/2 rounded-md border border-border-strong bg-popover p-3 shadow-xl"
        >
          <p className="mb-2 text-xs text-muted-foreground">The page is lit by the real sun over Ocean Beach. Drag to see another hour.</p>
          <div className="relative">
            <div className="h-6 rounded-xs border border-border" style={{ background: strip }} aria-hidden />
            <span className="absolute top-0 h-6 w-px bg-foreground/60" style={{ left: `${(realMin / 1440) * 100}%` }} aria-hidden />
            <input
              type="range"
              min={0}
              max={1439}
              step={5}
              value={shownMin}
              autoFocus
              onChange={(e) => scrub(Number(e.target.value))}
              aria-label="Hour of the day"
              aria-valuetext={`${fmtTime(t)}, ${lightName(sun.alt, rising)}`}
              className="sky-range absolute inset-0 h-6 w-full cursor-ew-resize appearance-none bg-transparent"
            />
          </div>
          <div className="chrome mt-1.5 flex justify-between">
            <span>12am</span>
            <span>6am</span>
            <span>noon</span>
            <span>6pm</span>
            <span>12am</span>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="chrome text-muted-foreground">
              {fmtTime(t)} · sun {sun.alt >= 0 ? '+' : ''}
              {sun.alt.toFixed(0)}°
            </span>
            <button
              type="button"
              disabled={!previewing}
              onClick={() => setPreviewOffset(0)}
              className="chrome rounded-xs px-1.5 py-0.5 text-primary hover:bg-surface-2 disabled:text-faint-foreground disabled:opacity-60"
            >
              back to now
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="chrome flex items-center gap-2 rounded-sm border border-border bg-background/60 px-2 py-1 backdrop-blur-sm hover:border-border-strong hover:text-muted-foreground"
      >
        <SunGlyph alt={sun.alt} />
        <span>
          {previewing ? 'previewing ' : ''}
          {fmtTime(t)}
          <span className="hidden sm:inline"> · {lightName(sun.alt, rising)}</span>
        </span>
      </button>
    </div>
  );
}

/** a tiny horizon with the sun at its real altitude */
function SunGlyph({ alt }: { alt: number }) {
  const y = 8 - Math.max(-6, Math.min(6, alt / 6));
  const fg = oklchToRgb([0.76, 0.165, 55]);
  return (
    <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden className="shrink-0">
      <circle cx="9" cy={y} r="2.6" fill={alt > -0.8 ? `rgb(${fg.join(',')})` : 'none'} stroke="currentColor" strokeWidth={alt > -0.8 ? 0 : 1} />
      <rect x="0" y="8" width="18" height="4" fill="var(--background)" />
      <line x1="0" y1="8.5" x2="18" y2="8.5" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
