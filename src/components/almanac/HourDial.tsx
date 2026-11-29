import * as React from 'react';
import { clock } from '@/lib/daylight';
import { sunPosition } from '@/lib/ocean';
import { cn } from '@/lib/utils';
import { fmtHM, localHours } from './time';

/**
 * Where the old dusk / golden-hour switch was. The page's light is the real hour now, so
 * this shows the hour (a little sun on a 24h dial, noon at the top) and lets you preview
 * the light at any other hour. Nothing is stored: a reload is back to now.
 */
export default function HourDial() {
  const [open, setOpen] = React.useState(false);
  const [offset, setOffset] = React.useState(0);
  const [t, setT] = React.useState<number | null>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const tick = () => setT(Date.now() + clock.offset);
    tick();
    const id = window.setInterval(tick, 15_000);
    const off = clock.subscribe(tick);
    return () => {
      clearInterval(id);
      off();
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (panelRef.current && !panelRef.current.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const set = (min: number) => {
    setOffset(min);
    clock.set('offset', min * 60_000);
  };

  const hours = t ? localHours(t) : 12;
  const a = ((hours - 12) / 24) * Math.PI * 2; // noon at the top
  const up = t ? sunPosition(t).alt > -0.833 : true;
  const sx = 16 + 10 * Math.sin(a);
  const sy = 16 - 10 * Math.cos(a);

  return (
    <div className="fixed top-3 right-3 z-50 flex flex-col items-end gap-2 sm:top-4 sm:right-5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="hour-dial-panel"
        aria-label={`The page's light follows the hour in San Francisco${t ? `, now ${fmtHM(t)}` : ''}${offset ? ' (previewing)' : ''}. Preview another hour.`}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'chrome flex items-center gap-2 rounded-full border border-border bg-background/60 py-1 pr-3 pl-1 text-muted-foreground backdrop-blur-md transition-colors hover:border-border-strong hover:text-foreground',
          offset !== 0 && 'border-[color-mix(in_oklch,var(--ember)_50%,transparent)] text-foreground',
        )}
      >
        <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden>
          <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeOpacity="0.35" />
          <line x1="6" y1="16" x2="26" y2="16" stroke="currentColor" strokeOpacity="0.5" />
          <circle cx={sx} cy={sy} r={up ? 3.2 : 2.4} fill={up ? 'var(--ember)' : 'none'} stroke={up ? 'none' : 'currentColor'} strokeWidth="1.2" />
        </svg>
        <span className="tabular">{t ? fmtHM(t) : '--:--'}</span>
        {offset !== 0 && <span className="text-ember">preview</span>}
      </button>
      {open && (
        <div ref={panelRef} id="hour-dial-panel" className="panel w-[min(300px,calc(100vw-1.5rem))] rounded-lg p-3.5 shadow-xl">
          <p className="text-xs leading-relaxed text-muted-foreground">
            The colours follow the real sun over Ocean Beach. Slide to see the page at another hour.
          </p>
          <label className="chrome mt-3 flex items-center justify-between" htmlFor="hour-dial-range">
            <span>preview</span>
            <span className="tabular text-foreground">{offset === 0 ? 'now' : `${offset > 0 ? '+' : '−'}${Math.floor(Math.abs(offset) / 60)}h${Math.abs(offset) % 60 ? ` ${Math.abs(offset) % 60}m` : ''}`}</span>
          </label>
          <input
            id="hour-dial-range"
            type="range"
            min={-720}
            max={720}
            step={15}
            value={offset}
            onChange={(e) => set(Number(e.target.value))}
            className="hour-range mt-2 w-full"
            aria-valuetext={t ? `${fmtHM(t)}` : undefined}
          />
          <div className="chrome mt-1 flex justify-between" aria-hidden>
            <span>−12h</span>
            <span>now</span>
            <span>+12h</span>
          </div>
          <button type="button" onClick={() => set(0)} disabled={offset === 0} className="chrome mt-3 rounded-sm border border-border px-2 py-1 text-foreground hover:border-border-strong disabled:opacity-40">
            Back to now
          </button>
        </div>
      )}
    </div>
  );
}
