import * as React from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { moonPhaseName } from '@/lib/sky';
import { night } from './engine';
import { sfClock, sfDayDiff, useFrame, useNight } from './hooks';

/**
 * What used to be the dusk / golden-hour toggle. The site has no theme of its own now:
 * it takes the light of the real sky over Ocean Beach. The dial shows the hour the sky is
 * at (sun and moon on a 24-hour ring) and lets a visitor turn it to any other hour of the
 * next or last day, to see the whole place in that light.
 */
const RANGE = 24;

export default function SkyDial() {
  const n = useNight();
  const [open, setOpen] = React.useState(false);
  const timeRef = React.useRef<HTMLSpanElement>(null);
  const sunRef = React.useRef<SVGCircleElement>(null);
  const moonRef = React.useRef<SVGCircleElement>(null);
  const readRef = React.useRef<HTMLSpanElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const last = React.useRef('');

  useFrame((f) => {
    const clock = sfClock(f.T);
    const dd = sfDayDiff(f.T, Date.now());
    const key = clock + dd + f.sky.sun.alt.toFixed(0) + (f.sky.moon.alt > 0);
    if (key === last.current) return;
    last.current = key;
    if (timeRef.current) timeRef.current.textContent = clock;
    if (readRef.current) {
      const day = dd === 0 ? 'today' : dd > 0 ? 'tomorrow' : 'yesterday';
      readRef.current.textContent = `${day} · sun ${f.sky.sun.alt >= 0 ? '+' : '−'}${Math.abs(f.sky.sun.alt).toFixed(0)}° · ${moonPhaseName(f.sky.moon.phase)}`;
    }
    // the ring: noon at the top, midnight at the bottom; sun and moon at their hour angles
    const put = (el: SVGCircleElement | null, ha: number, up: boolean) => {
      if (!el) return;
      const a = ((12 + ha) / 24) * Math.PI * 2 + Math.PI / 2;
      el.setAttribute('cx', (12 - Math.cos(a) * 9).toFixed(2));
      el.setAttribute('cy', (12 - Math.sin(a) * 9).toFixed(2));
      el.style.opacity = up ? '1' : '0.45';
    };
    put(sunRef.current, f.sky.sunHA, f.sky.sun.alt > 0);
    put(moonRef.current, f.sky.moonHA, f.sky.moon.alt > 0);
  });

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const hours = n.hourOffset / 3_600_000;
  const shifted = Math.abs(hours) > 0.01;
  const fmt = (h: number) => {
    const m = Math.round(Math.abs(h) * 60);
    return `${h < 0 ? '−' : '+'}${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
  };

  return (
    <div ref={boxRef} className="fixed right-3 bottom-3 z-40 flex flex-col items-end gap-2 sm:right-5 sm:bottom-5">
      {open && (
        <div role="group" aria-label="Sky time" className="panel flex w-[min(300px,calc(100vw-24px))] flex-col gap-2.5 bg-popover/95 p-3">
          <label htmlFor="sky-hour" className="text-xs text-foreground">
            See the sky at another hour
          </label>
          <input
            id="sky-hour"
            type="range"
            min={-RANGE}
            max={RANGE}
            step={0.25}
            value={hours}
            onChange={(e) => night.setHourOffset(Number(e.target.value) * 3_600_000)}
            aria-valuetext={shifted ? `${fmt(hours)} from now` : 'now'}
            className="w-full accent-[var(--primary)]"
          />
          <div className="chrome flex items-center justify-between">
            <span>−24h</span>
            <span className="text-muted-foreground tabular">{shifted ? fmt(hours) : 'now'}</span>
            <span>+24h</span>
          </div>
          <span ref={readRef} className="chrome" />
          <Button variant="chrome" disabled={!shifted} onClick={() => night.setHourOffset(0)} className="self-start">
            <RotateCcw className="size-3" /> back to now
          </Button>
        </div>
      )}
      <Button
        variant="chrome"
        aria-expanded={open}
        aria-label="Sky time: the page takes the light of this hour over Ocean Beach. Change the hour"
        onClick={() => setOpen((v) => !v)}
        className={cn('gap-2 rounded-full border border-border bg-background/60 pr-3 pl-1.5 backdrop-blur-md', shifted && 'border-[color-mix(in_oklch,var(--primary)_45%,transparent)]')}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="text-foreground">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity={0.25} />
          <line x1="3" y1="12" x2="21" y2="12" stroke="currentColor" strokeOpacity={0.18} />
          <circle ref={sunRef} r="2.4" fill="var(--ember)" />
          <circle ref={moonRef} r="2" fill="none" stroke="currentColor" />
        </svg>
        <span ref={timeRef} className="tabular text-foreground">--:--</span>
        {shifted && <span className="text-primary">{fmt(hours)}</span>}
      </Button>
    </div>
  );
}
