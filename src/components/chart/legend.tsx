import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { useChart } from './chart-state';
import { Campanile, MaiaMark } from './symbols';

/** What a wave of this many commits is drawn with, px */
const WAVES = [
  { commits: '1', width: 0.6 },
  { commits: '5', width: 1.6 },
  { commits: '10 commits', width: 3 },
];

/** What everything on the map is, in a ruled box as on a printed one */
export function Legend() {
  const { swells, report, loadFailed } = useChart();
  const status = loadFailed
    ? 'Couldn’t load my commits.'
    : !report?.swells
      ? 'Loading my commits…'
      : swells.length === 0 && 'No commits in the last two weeks.';

  return (
    <section
      aria-labelledby="legend"
      className="border border-(--chart-coast) bg-background px-3 py-2.5 font-map text-[0.8125rem] leading-[1.35] text-fg-secondary outline-1 outline-offset-2 outline-(--chart-coast) lg:px-4 lg:py-3"
    >
      <div className="flex items-baseline justify-between">
        <h2 id="legend" className="text-[1.0625rem]">
          Legend
        </h2>
        <span role="img" aria-label="North is to the right" className="flex items-center gap-1.5">
          N
          <svg width="20" height="8" aria-hidden="true">
            <path d="M0 4H19M15 1L19 4L15 7" fill="none" stroke="currentColor" />
          </svg>
        </span>
      </div>

      <p className="mt-1">
        <span className="max-lg:hidden">A live map of the surf off San Francisco. </span>
        The waves are my git commits. Each takes a week to reach the beach
        <span className="max-lg:hidden">, and an hour goes by every second</span>.
      </p>
      <div className="mt-1.5 flex gap-2 whitespace-nowrap lg:gap-4" role={status ? 'status' : undefined}>
        {status ||
          WAVES.map(({ commits, width }) => (
            <span key={commits} className="flex items-center gap-1.5">
              <svg width="18" height="10" aria-hidden="true">
                <path d="M1 7Q9 1 17 5" fill="none" stroke="var(--swell-mid)" strokeWidth={width} strokeLinecap="round" />
              </svg>
              {commits}
            </span>
          ))}
      </div>

      <ul className="mt-2 grid gap-x-3 gap-y-0.5 border-t border-(--chart-line) pt-2 lg:grid-flow-col lg:grid-cols-[auto_1fr] lg:grid-rows-4">
        <Entry name="My projects">
          <Web />
        </Entry>
        <Entry name="My company">
          <g transform="translate(0 7) scale(.62)">
            <MaiaMark className="text-cyan-hover" />
          </g>
        </Entry>
        <Entry name="My school">
          <g transform="translate(0 9) scale(.4)">
            <Campanile className="text-(--gold)" />
          </g>
        </Entry>
        <Entry name="Depth in fathoms" className="max-md:hidden">
          <text y="3.5" textAnchor="middle" className="fill-fg-tertiary font-mono text-[10px]">
            17
          </text>
        </Entry>
        <Entry name="Surf spot" shows="wave height">
          <circle r="2.5" fill="none" stroke="var(--orange)" />
        </Entry>
        <Entry name="Buoy" shows="height and period">
          <circle cx="5" r="3.25" fill="none" stroke="var(--orange)" strokeWidth="1.5" />
          <path d="M-6 -5V5M-9 2L-6 5L-3 2" fill="none" stroke="var(--orange)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </Entry>
        <li className="flex items-center gap-2 pl-0.5 max-md:hidden">
          <span aria-hidden="true" className="h-[5px] w-[calc(var(--km)*2)] border border-current bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)]" />
          2 km
        </li>
      </ul>
    </section>
  );
}

/** A symbol, drawn around the middle of its own small sheet, and what it stands for */
function Entry({
  name,
  shows,
  className,
  children,
}: {
  name: string;
  /** What is printed beside it. Left out where the box is narrow. */
  shows?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <li className={cn('flex items-center gap-2 whitespace-nowrap', className)}>
      <svg width="26" height="18" viewBox="-13 -9 26 18" aria-hidden="true" className="shrink-0">
        {children}
      </svg>
      <span>
        {name}
        {shows && <span className="max-lg:hidden">, {shows}</span>}
      </span>
    </li>
  );
}

const DOTS = [
  { x: -10, y: -4, color: 'var(--green)' },
  { x: -7, y: 5, color: 'var(--orange)' },
  { x: -1, y: -2, color: 'var(--purple)' },
  { x: 3, y: 5, color: 'var(--cyan)' },
  { x: 6, y: -5, color: 'var(--red)' },
  { x: 11, y: 1, color: 'var(--purple)' },
];
const LINKS = [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5], [2, 5]];

/** A few projects and what joins them, for the little web at home */
function Web() {
  return (
    <>
      <path
        d={LINKS.map(([a, b]) => `M${DOTS[a].x} ${DOTS[a].y}L${DOTS[b].x} ${DOTS[b].y}`).join('')}
        fill="none"
        stroke="var(--purple-dim)"
        strokeWidth="0.6"
      />
      {DOTS.map(({ x, y, color }) => (
        <circle key={x} cx={x} cy={y} r="1.3" fill={color} />
      ))}
    </>
  );
}
