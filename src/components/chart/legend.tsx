import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import { Scramble } from '@/components/site/scramble';
import { useType } from '@/hooks/use-type';
import { useChart } from './chart-state';
import fog from './fog.svg?url';

/** Where the sea would have been drawn, when there is nothing to draw on it */
export function NoWaves() {
  const { swells, report, loadFailed } = useChart();
  const why = loadFailed
    ? 'Couldn’t load my commits.'
    : report?.swells && swells.length === 0 && 'No commits in the last two weeks.';
  return (
    <p role="status" className="on-map font-mono text-[0.72rem] whitespace-nowrap text-fg-tertiary halo [--e:-5] [--n:-10]">
      {why}
    </p>
  );
}

/** What the fog makes way for: a landmark, and the card that one opens */
const UNDER = '[data-landmark], [data-slot=dialog-panel]';

/** Whether any of those has come into the corner, by a drag or by opening */
function useLifted(corner: RefObject<HTMLElement | null>) {
  const [lifted, setLifted] = useState(false);
  useEffect(() => {
    const el = corner.current!;
    const port = el.closest('[data-phase]')!.querySelector<HTMLElement>('[data-layer=water]')!;
    const inside = new Set<Element>();
    let watch: IntersectionObserver | undefined;
    const start = () => {
      watch?.disconnect();
      inside.clear();
      const [right, bottom] = [port.clientWidth - el.offsetWidth, port.clientHeight - el.offsetHeight];
      watch = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) inside[isIntersecting ? 'add' : 'delete'](target);
          setLifted(inside.size > 0);
        },
        { root: port, rootMargin: `0px ${-Math.max(0, right)}px ${-Math.max(0, bottom)}px 0px` },
      );
      port.querySelectorAll(UNDER).forEach((under) => watch!.observe(under));
    };
    const size = new ResizeObserver(start);
    size.observe(port);
    size.observe(el);
    const cards = new MutationObserver(start);
    cards.observe(port.querySelector('[data-sheet=marks]')!, { childList: true });
    return () => {
      watch?.disconnect();
      size.disconnect();
      cards.disconnect();
    };
  }, [corner]);
  return lifted;
}

/**
 * What everything on the map is, in a bank of fog in the corner of the window. The fog lifts
 * while a landmark is under it. Narrow windows have it behind its name, over whatever is there,
 * until the map is moved.
 */
export function Legend() {
  const corner = useRef<HTMLElement>(null);
  const lifted = useLifted(corner);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const port = corner.current!.closest('[data-phase]')!.querySelector('[data-layer=water]')!;
    const stop = new AbortController();
    for (const type of ['scroll', 'click']) port.addEventListener(type, () => setOpen(false), { signal: stop.signal });
    return () => stop.abort();
  }, [open]);

  return (
    <aside ref={corner} aria-label="Legend" data-lifted={lifted || undefined} className="group/legend pointer-events-none relative transition-opacity duration-300 xl:data-lifted:opacity-0 font-mono text-[0.66rem] leading-none text-fg-quaternary">
      <Fog />
      <input id="legend" type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="peer sr-only xl:hidden" />
      <label
        htmlFor="legend"
        className="pointer-events-auto absolute top-3 left-2 cursor-pointer p-2 halo peer-checked:text-fg-secondary peer-focus-visible:outline-1 peer-focus-visible:outline-purple xl:hidden"
      >
        <Scramble text="Legend" />
      </label>
      <ul className="relative grid gap-[0.55rem] py-6 pr-16 pl-7 transition-opacity duration-300 max-xl:invisible max-xl:pt-14 max-xl:pl-4 max-xl:opacity-0 max-xl:peer-checked:visible max-xl:peer-checked:opacity-100 max-xl:text-fg-tertiary">
        <Entry name="My git commits, a week to shore">
          <path d="M-11 3Q-3 -4 11 1" stroke="var(--swell-mid)" strokeWidth="1.6" strokeLinecap="round" />
        </Entry>
        <Entry name="Tap the water to name them">
          <circle r="5" stroke="var(--swell-mid)" strokeOpacity="0.6" />
          <circle r="2" fill="var(--foreground)" />
        </Entry>
        <Entry name="My projects">
          <Web />
        </Entry>
        <Entry name="My company">
          <Point color="var(--cyan)" />
        </Entry>
        <Entry name="My school">
          <Point color="var(--gold)" />
        </Entry>
        <Entry name="Surf spot">
          <circle r="2.5" stroke="var(--orange)" />
        </Entry>
        <Entry name="Buoy, swell and period">
          <circle cx="4" r="3" stroke="var(--orange)" strokeWidth="1.4" />
          <path d="M-5 -4V4M-7.5 1.5L-5 4L-2.5 1.5" stroke="var(--orange)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </Entry>
        <Entry name="Depth, fathoms">
          <text y="3.5" textAnchor="middle" fill="currentColor" className="text-[10px]">
            17
          </text>
        </Entry>
        <Entry name="Height, every 200 ft">
          <path d="M-11 5Q-3 -2 11 2M-11 -1Q-3 -8 11 -4" stroke="currentColor" strokeOpacity="0.5" />
          <path d="M-11 2Q-3 -5 11 -1" stroke="currentColor" />
        </Entry>
        <Entry name="North">
          <path d="M-9 0H9M5.5 -3L9 0L5.5 3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
        </Entry>
      </ul>
    </aside>
  );
}

/**
 * Runs off the corner of the window, and is torn along the edge that it creeps in by. Its shape
 * is a picture, so it is worked out once and not on every frame of the water under it.
 */
function Fog() {
  return (
    <div
      style={{ mask: `url("${fog}") 0 0 / 100% 100% no-repeat` }}
      className="absolute top-0 -right-24 -bottom-20 left-0 rotate-180 bg-background opacity-92 transition-opacity duration-300 max-xl:opacity-0 max-xl:group-has-checked/legend:opacity-98"
    />
  );
}

/** A symbol, drawn around the middle of its own small sheet, and what it stands for */
function Entry({ name, children }: { name: string; children: ReactNode }) {
  const typed = useType('JetBrains Mono');
  return (
    <li className="flex items-center gap-2.5 whitespace-nowrap">
      <svg width="24" height="12" viewBox="-12 -6 24 12" fill="none" aria-hidden="true" className="shrink-0 overflow-visible opacity-70">
        <g data-ready={typed} className="resolves">{children}</g>
      </svg>
      <Scramble text={name} />
    </li>
  );
}

function Point({ color }: { color: string }) {
  return (
    <>
      <circle r="5" stroke={color} strokeOpacity="0.5" />
      <circle r="2" fill={color} />
    </>
  );
}

const DOTS = [
  { x: -10, y: -3, color: 'var(--green)' },
  { x: -7, y: 5, color: 'var(--orange)' },
  { x: -1, y: -2, color: 'var(--purple)' },
  { x: 3, y: 5, color: 'var(--cyan)' },
  { x: 6, y: -5, color: 'var(--red)' },
  { x: 10, y: 1, color: 'var(--purple)' },
];
const LINKS = [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5], [2, 5]];

/** A few projects and what joins them, for the little web at home */
function Web() {
  return (
    <>
      <path
        d={LINKS.map(([a, b]) => `M${DOTS[a].x} ${DOTS[a].y}L${DOTS[b].x} ${DOTS[b].y}`).join('')}
        stroke="var(--purple-dim)"
        strokeWidth="0.6"
      />
      {DOTS.map(({ x, y, color }) => (
        <circle key={x} cx={x} cy={y} r="1.2" fill={color} />
      ))}
    </>
  );
}
