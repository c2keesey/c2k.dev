import * as React from 'react';
import { cn } from '@/lib/utils';

type Mode = 'ocean' | 'graph';

/**
 * Orbits ⇄ network. Click either side to switch; or take hold of the knob and drag it to
 * wind and unwind the almanac by hand. The knob tracks the real progress of the switch,
 * so it sweeps across while the orbits unwind.
 */
export function ModeSwitch({ mode, uRef, onMode, onDrag, onRelease, compact = false }: { mode: Mode; uRef: React.RefObject<number>; onMode: (m: Mode) => void; onDrag: (v: number) => void; onRelease: () => void; compact?: boolean }) {
  const track = React.useRef<HTMLDivElement>(null);
  const knob = React.useRef<HTMLSpanElement>(null);
  const drag = React.useRef<{ x0: number; moved: boolean } | null>(null);

  React.useEffect(() => {
    let raf = 0;
    const loop = () => {
      const el = knob.current;
      if (el) el.style.setProperty('--u', String(uRef.current ?? 0));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [uRef]);

  const valueAt = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left - r.width * 0.25) / (r.width * 0.5)));
  };

  return (
    <div className={cn('z-40 flex flex-col items-center gap-1', compact ? 'relative self-start' : 'absolute top-4 left-1/2 -translate-x-1/2')}>
      <div
        ref={track}
        role="group"
        aria-label="How to see the projects"
        className="mode-switch relative flex items-center rounded-full border border-border bg-background/70 p-0.5 backdrop-blur-md"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          drag.current = { x0: e.clientX, moved: false };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (!d.moved && Math.abs(e.clientX - d.x0) < 5) return;
          d.moved = true;
          onDrag(valueAt(e.clientX));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d?.moved) onRelease();
          else {
            const v = valueAt(e.clientX);
            onMode(v > 0.5 ? 'graph' : 'ocean');
          }
        }}
        onPointerCancel={() => {
          if (drag.current?.moved) onRelease();
          drag.current = null;
        }}
      >
        <span
          ref={knob}
          aria-hidden
          className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full border border-border-strong bg-surface-2"
          style={{ transform: 'translateX(calc(var(--u, 0) * 100%))' }}
        />
        {(['ocean', 'graph'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={(e) => {
              // pointer clicks are handled by the track (so a drag can't also click)
              if (e.detail === 0) onMode(m);
            }}
            className={cn(
              'chrome relative z-10 w-24 rounded-full text-center transition-colors duration-200', compact ? 'py-2.5' : 'py-1.5',
              mode === m ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {m === 'ocean' ? 'orbits' : 'network'}
          </button>
        ))}
      </div>
      {!compact && <span className="chrome text-faint-foreground">drag to wind</span>}
    </div>
  );
}
