import { useEffect, useState, type ReactNode } from 'react';

import { SPOTS, type Spot } from '@/lib/spots';
import type { Breakers, Swell, Tide } from '@/lib/surf';
import { cn } from '@/lib/utils';
import { useChart } from './chart-state';
import { placeAt } from './frame';

const HOUR = 3_600_000;

/** Where each spot's name goes from its point: over the water, except where land is clear */
const SIDE: Record<string, string> = {
  bolinas: 'right-3 -top-1 text-right',
  stinson: 'right-3 top-1 text-right',
  rodeo: 'right-3 top-0 text-right',
  'fort-point': 'left-3 -top-4',
  'ocean-beach': 'left-[52px] -top-[17px] max-md:left-7',
  'linda-mar': 'left-3 -top-2',
  montara: 'left-3 -top-2',
};

/** Buoys on the map, by the name of their data */
const BUOYS = [
  { id: '46026', lat: 37.754, lon: -122.839 },
  { id: '46237', lat: 37.788, lon: -122.634 },
];

const range = ({ low, high }: Breakers) => {
  const [a, b] = [Math.round(low), Math.round(high)];
  if (b < 1) return 'flat';
  return a === b ? `${b} ft` : `${a}–${b} ft`;
};

/** Surf at every spot on the map, the tide at Ocean Beach, and what the buoys feel */
export function Surf() {
  const { report } = useChart();
  if (!report) return null;
  const { spots, buoys, tide } = report.surf;
  return (
    <div className="font-mono text-[0.68rem] whitespace-nowrap">
      {BUOYS.map(({ id, lat, lon }) => buoys[id] && <Buoy key={id} swell={buoys[id]} style={placeAt(lat, lon)} />)}
      {SPOTS.map((spot) => (
        <SpotMark key={spot.id} spot={spot} surf={spots[spot.id]}>
          {spot.id === 'ocean-beach' && tide && <TideLine tide={tide} />}
        </SpotMark>
      ))}
    </div>
  );
}

function SpotMark({ spot, surf, children }: { spot: Spot; surf?: Breakers; children?: ReactNode }) {
  const main = spot.id === 'ocean-beach';
  return (
    <div data-spot={spot.id} style={placeAt(spot.lat, spot.lon)} className="on-map size-0">
      <span className="absolute -top-[3px] -left-[3px] size-1.5 rounded-full border border-orange bg-background" />
      {main && (
        <svg aria-hidden="true" className="absolute size-px overflow-visible">
          <path d="M4 0H164" fill="none" stroke="var(--chart-coast)" />
        </svg>
      )}
      <div data-chart-print className={cn('absolute', SIDE[spot.id])}>
        <span className={cn('text-fg-tertiary', main ? 'halo-land' : 'halo')}>{spot.name}</span>
        {surf && (
          <span
            className={cn(
              'text-foreground',
              main ? 'mt-1.5 block text-[1.05rem] leading-[1.3] font-medium halo-land' : 'ml-1.5 halo',
            )}
          >
            {range(surf)}
          </span>
        )}
        {children}
      </div>
    </div>
  );
}

function Buoy({ swell, style }: { swell: Swell; style: React.CSSProperties }) {
  return (
    <div style={style} className="on-map size-0">
      <span className="absolute -top-1 -left-1 size-2 rounded-full border-[1.5px] border-orange bg-background" />
      <span data-chart-print className="absolute -top-2 left-2.5 flex items-center gap-1.5 text-fg-secondary halo">
        {Math.round(swell.height)} ft {Math.round(swell.period)} s
        {/* The way it is heading */}
        <svg
          viewBox="-6 -6 12 12"
          role="img"
          aria-label={`from ${Math.round(swell.from)}°`}
          style={{ rotate: `${swell.from + 180}deg` }}
          className="size-3 overflow-visible"
        >
          <path d="M0 5V-5M-3 -2L0 -5L3 -2" fill="none" stroke="var(--orange)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </div>
  );
}

/** To a tenth, and never minus nothing */
const feet = (n: number) => (Math.round(n * 10) / 10 || 0).toFixed(1);

const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Between high and low water the tide moves as a cosine, near enough */
function level(turns: Tide['turns'], ms: number): number | null {
  const next = turns.findIndex((t) => t.at > ms);
  if (next < 1) return null;
  const [a, b] = [turns[next - 1], turns[next]];
  const share = (ms - a.at) / (b.at - a.at);
  return a.height + (b.height - a.height) * (0.5 - 0.5 * Math.cos(Math.PI * share));
}

const [BACK, AHEAD] = [5 * HOUR, 15 * HOUR];
const [W, H] = [150, 18];

/** The tide now, and a curve from a few hours back to the next few turns */
function TideLine({ tide: { turns } }: { tide: Tide }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const height = level(turns, now);
  const next = turns.find((t) => t.at > now);
  if (height === null || !next) return null;
  const rising = next.height > height;

  const all = turns.map((t) => t.height);
  const [lo, hi] = [Math.min(...all), Math.max(...all)];
  const x = (ms: number) => ((ms - now + BACK) / (BACK + AHEAD)) * W;
  const y = (height: number) => H - ((height - lo) / (hi - lo)) * H;
  const points = Array.from({ length: 61 }, (_, i) => now - BACK + (i / 60) * (BACK + AHEAD)).flatMap((ms) => {
    const then = level(turns, ms);
    return then === null ? [] : [`${x(ms).toFixed(1)} ${y(then).toFixed(1)}`];
  });
  return (
    <div className="text-fg-tertiary">
      <span className="halo-land">
        Tide <span className="text-fg-secondary">{feet(height)} ft</span>
        <span className="max-md:hidden">, </span>
        <br className="md:hidden" />
        {rising ? 'high' : 'low'} {feet(next.height)} at {clock(next.at)}
      </span>
      <svg aria-hidden="true" width={W} height={H} className="mt-2 block overflow-visible">
        <path d={`M${points.join('L')}`} fill="none" stroke="var(--chart-coast)" strokeWidth="1.25" />
        <circle cx={x(now)} cy={y(height)} r="2.5" fill="var(--orange)" />
      </svg>
    </div>
  );
}
