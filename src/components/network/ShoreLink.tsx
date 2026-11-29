import * as React from 'react';
import { surface } from '@/lib/voyage';
import { BASE } from '@/lib/site';

/**
 * The way back from the network: a strip of water with the shore in it. Clicking it
 * (or Esc with nothing open on the map) runs the dive in reverse: the network falls
 * away into the horizon and the shore settles back in.
 */
export default function ShoreLink({ inline = false }: { inline?: boolean }) {
  const ref = React.useRef<SVGPathElement>(null);

  React.useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const tick = (now: number) => {
      const t = now / 1000;
      let d = '';
      for (let x = 0; x <= 120; x += 4) {
        const y = 7 + 2.2 * Math.sin(x * 0.11 + t * 1.6) + 1.1 * Math.sin(x * 0.27 - t * 0.9);
        d += `${x ? 'L' : 'M'}${x} ${y.toFixed(2)}`;
      }
      ref.current?.setAttribute('d', d);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <a
      href={`${BASE}/`}
      onClick={(e) => {
        e.preventDefault();
        surface();
      }}
      className={
        inline
          ? 'group/shore pointer-events-auto -ml-1 flex w-fit items-center gap-2.5 rounded-sm px-1 py-0.5 font-mono text-xs whitespace-nowrap text-muted-foreground transition-colors duration-200 hover:text-foreground'
          : 'group/shore panel fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 px-3 py-2 font-mono text-xs whitespace-nowrap text-muted-foreground transition-colors duration-200 hover:text-foreground'
      }
      aria-label="Back to the shore (home)"
    >
      <svg width={inline ? 72 : 56} height="14" viewBox="0 0 120 14" preserveAspectRatio="none" aria-hidden className="text-primary/70 transition-colors duration-200 group-hover/shore:text-primary">
        <path ref={ref} d="M0 7 L120 7" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      <span>
        <span className="inline-block transition-transform duration-200 ease-snap group-hover/shore:-translate-x-0.5">←</span> back to shore
      </span>
      {inline && <kbd className="chrome rounded-xs border border-border px-1">esc</kbd>}
    </a>
  );
}
