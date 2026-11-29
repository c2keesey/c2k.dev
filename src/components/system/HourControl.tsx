import * as React from 'react';
import { cn } from '@/lib/utils';
import { getOffset, getPalette, offsetForHour, onPalette, setOffset, sfHour, startDaylight, worldNow, type Palette } from '@/lib/daylight';

/**
 * Replaces the dusk / golden-hour toggle. The palette follows the real sun over Ocean
 * Beach; this says what time it is out there and lets a visitor drag the sun to another
 * hour to see the page then. "now" hands it back to the real clock.
 */
export function HourControl({ className }: { className?: string }) {
  const [p, setP] = React.useState<Palette | null>(null);
  const [open, setOpen] = React.useState(false);
  const [hour, setHour] = React.useState(0);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    startDaylight();
    setP(getPalette());
    setHour(sfHour(worldNow()));
    const off = onPalette((np) => {
      setP(np);
      setHour(sfHour(worldNow()));
    });
    return () => {
      off();
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  if (!p) return <div className={cn('h-7', className)} />;
  const previewing = Math.abs(getOffset()) > 60_000;
  const hh = Math.floor(hour);
  const mm = Math.floor((hour - hh) * 60);
  const clock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const sunUp = p.alt > -0.833;

  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="hour-panel"
        onClick={() => setOpen((v) => !v)}
        className="chrome flex h-7 items-center gap-2 rounded-sm bg-background/60 px-2 backdrop-blur-sm transition-colors duration-200 hover:bg-surface-2/70 hover:text-foreground"
        title="The page is lit by the real sun over Ocean Beach. Drag it to another hour."
      >
        <SunGlyph alt={p.alt} />
        <span className="tabular text-muted-foreground">{clock}</span>
        <span>{p.phase}</span>
        {previewing && <span className="text-ember">preview</span>}
      </button>
      {open && (
        <div
          id="hour-panel"
          role="group"
          aria-label="Time of day"
          className="absolute right-0 bottom-9 z-50 w-72 rounded-md border border-border-strong bg-popover p-3 shadow-xl"
        >
          <p className="chrome mb-2 leading-snug">
            lit by the real sun over Ocean Beach{sunUp ? `, ${p.alt.toFixed(0)}° up` : `, ${Math.abs(p.alt).toFixed(0)}° below the horizon`}
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="sr-only">Hour of the day in San Francisco</span>
            <input
              type="range"
              min={0}
              max={23.99}
              step={0.25}
              value={hour}
              onChange={(e) => {
                const h = Number(e.target.value);
                setHour(h);
                setOffset(offsetForHour(h));
              }}
              className="hour-range w-full"
              aria-valuetext={`${clock} in San Francisco, ${p.phase}`}
            />
            <span className="chrome flex justify-between tabular" aria-hidden>
              <span>00</span><span>06</span><span>12</span><span>18</span><span>24</span>
            </span>
          </label>
          <div className="mt-2 flex items-center justify-between">
            <span className="chrome">{previewing ? 'previewing another hour' : 'live'}</span>
            <button
              type="button"
              disabled={!previewing}
              onClick={() => setOffset(0)}
              className="chrome rounded-xs px-1.5 py-0.5 text-primary hover:bg-surface-2 disabled:opacity-40"
            >
              now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** a half-disc on a horizon line, raised or sunk by the real altitude */
function SunGlyph({ alt }: { alt: number }) {
  const y = 7 - Math.max(-5, Math.min(5, alt / 4));
  return (
    <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden className="shrink-0">
      <clipPath id="sun-clip"><rect x="0" y="0" width="14" height="8.5" /></clipPath>
      <circle cx="7" cy={y} r="3.2" fill="var(--ember)" clipPath="url(#sun-clip)" opacity={alt > -6 ? 1 : 0.35} />
      <line x1="1" x2="13" y1="8.5" y2="8.5" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
