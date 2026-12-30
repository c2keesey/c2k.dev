import type { ReactNode } from 'react';

import { useChart } from './chart-state';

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

/**
 * What everything on the map is, in a bank of fog in the corner. It keeps to the window, so it
 * is out of the way wherever the map is dragged. Narrow windows have it behind its name.
 */
export function Legend() {
  return (
    <aside aria-label="Legend" className="group/legend pointer-events-none relative font-mono text-[0.66rem] leading-none text-fg-quaternary">
      <Fog />
      <input id="legend" type="checkbox" className="peer sr-only xl:hidden" />
      <label
        htmlFor="legend"
        className="pointer-events-auto absolute right-4 bottom-3 cursor-pointer p-2 peer-checked:text-fg-secondary peer-focus-visible:outline-1 peer-focus-visible:outline-purple xl:hidden"
      >
        Legend
      </label>
      <ul className="relative grid gap-[0.55rem] py-6 pr-7 pl-16 transition-opacity duration-300 max-xl:invisible max-xl:pb-12 max-xl:opacity-0 max-xl:peer-checked:visible max-xl:peer-checked:opacity-100 max-xl:text-fg-tertiary">
        <Entry name="My git commits, a week to shore">
          <path d="M-11 3Q-3 -4 11 1" stroke="var(--swell-mid)" strokeWidth="1.6" strokeLinecap="round" />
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

/** Runs off the corner of the window, and is torn along the edge that it creeps in by */
function Fog() {
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full overflow-visible transition-opacity will-change-transform duration-300 max-xl:opacity-0 max-xl:group-has-checked/legend:opacity-100"
    >
      <filter id="torn" x="-60%" y="-60%" width="220%" height="220%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.009 0.016" numOctaves="3" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="120" xChannelSelector="R" yChannelSelector="G" />
        <feGaussianBlur stdDeviation="20" />
      </filter>
      <rect x="8%" y="0" width="130%" height="130%" className="fill-background opacity-92 max-xl:opacity-98" filter="url(#torn)" />
    </svg>
  );
}

/** A symbol, drawn around the middle of its own small sheet, and what it stands for */
function Entry({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 whitespace-nowrap">
      <svg width="24" height="12" viewBox="-12 -6 24 12" fill="none" aria-hidden="true" className="shrink-0 overflow-visible opacity-70">
        {children}
      </svg>
      {name}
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
