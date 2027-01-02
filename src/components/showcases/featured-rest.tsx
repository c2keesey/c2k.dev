import type { CSSProperties } from 'react';

import { toInk } from '@/lib/network';
import { cn } from '@/lib/utils';

// The two featured cards at rest, on the map and in the phone's stack: the edge their showcase
// has, holding still or nearly.

/** Spotify Macro's folders, and where each has stained the rim. As in its showcase. */
const STAINS: [rgb: string, paper: string, at: string][] = [
  ['192,132,252', '126,34,206', '0% 88%'],
  ['244,114,182', '190,24,93', '0% 12%'],
  ['251,146,60', '180,70,10', '33% 0%'],
  ['74,222,128', '21,128,61', '67% 0%'],
  ['56,189,248', '3,105,161', '100% 12%'],
  ['250,204,21', '146,86,0', '100% 88%'],
];
const RIM = STAINS.map(([, , at], i) => `radial-gradient(56px 30px at ${at}, rgba(var(--s${i}), 0.65), transparent)`).join();
const RIM_COLORS = Object.fromEntries(
  STAINS.flatMap(([rgb, paper], i) => [
    [`--d${i}`, rgb],
    [`--p${i}`, paper],
  ]),
);
/** Only the edge of a box, as wide as its padding */
const HOLLOW = '[mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)]';

const MOON = '192, 132, 252';

/** Goes inside a card that is `relative` or `absolute`, and covers its border when `over` is set. */
export function FeaturedRest({ id, over, className }: { id: string; over?: boolean; className?: string }) {
  const box = cn('pointer-events-none absolute rounded-[inherit]', over ? '-inset-px' : 'inset-0', className);
  if (id === 'spotify') {
    return (
      <span
        aria-hidden="true"
        style={{ ...RIM_COLORS, backgroundImage: RIM } as CSSProperties}
        className={cn(
          box,
          HOLLOW,
          'p-px',
          '[--s0:var(--d0)] [--s1:var(--d1)] [--s2:var(--d2)] [--s3:var(--d3)] [--s4:var(--d4)] [--s5:var(--d5)]',
          'warm:[--s0:var(--p0)] warm:[--s1:var(--p1)] warm:[--s2:var(--p2)] warm:[--s3:var(--p3)] warm:[--s4:var(--p4)] warm:[--s5:var(--p5)]',
        )}
      />
    );
  }
  if (id !== 'console') return null;
  return (
    <span
      aria-hidden="true"
      style={{ '--moon': MOON, '--moon-paper': toInk(MOON) } as CSSProperties}
      className={cn(box, 'warm:[--moon:var(--moon-paper)]!')}
    >
      {/* One request, a long way out. A browser that cannot send it around leaves it out. */}
      {Array.from({ length: 12 }, (_, i) => (
        <span
          key={i}
          style={{ animationDelay: `${-16 + i * 0.045}s`, opacity: (1 - i / 12) ** 2 }}
          className={cn(
            'absolute top-0 left-0 hidden size-[3px] rounded-full bg-[rgb(var(--moon))] [offset-path:rect(0.75px_calc(100%_-_0.75px)_calc(100%_-_0.75px)_0.75px_round_9px)] supports-[offset-path:rect(0_100%_100%_0)]:block',
            'animate-[outer-orbit_16s_linear_infinite] motion-reduce:[animation-play-state:paused]',
            i === 0 && 'size-[5px] shadow-[0_0_10px_1px_rgba(var(--moon),0.7)] warm:shadow-none',
          )}
        />
      ))}
      <style>{'@keyframes outer-orbit{from{offset-distance:0%}to{offset-distance:100%}}'}</style>
    </span>
  );
}
