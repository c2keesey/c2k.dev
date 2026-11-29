import * as React from 'react';
import { useFrame, sfClock } from './hooks';

/**
 * The time-lapse, made legible: as the page scrolls past nightfall this reads the sky
 * time it is showing, and where the sun is. Real readings only.
 */
export default function DuskClock() {
  const timeRef = React.useRef<HTMLSpanElement>(null);
  const sunRef = React.useRef<HTMLSpanElement>(null);
  const last = React.useRef('');
  useFrame((f) => {
    const t = sfClock(f.T);
    const s = `sun ${f.sky.sun.alt >= 0 ? '+' : '−'}${Math.abs(f.sky.sun.alt).toFixed(1)}°`;
    const key = t + s;
    if (key === last.current) return;
    last.current = key;
    if (timeRef.current) timeRef.current.textContent = t;
    if (sunRef.current) sunRef.current.textContent = s;
  });
  return (
    <p data-sky-text="dusk" className="flex flex-col items-center gap-1 text-center" aria-hidden="true">
      <span ref={timeRef} data-sky-box className="font-display text-5xl text-foreground tabular sm:text-6xl">--:--</span>
      <span data-sky-box className="chrome">
        sky over ocean beach · <span ref={sunRef}>sun --</span>
      </span>
    </p>
  );
}
