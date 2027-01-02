import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import { Scramble } from '@/components/site/scramble';
import { SPOTS, type Spot } from '@/lib/spots';
import type { Breakers, Swell, Tide } from '@/lib/surf';
import { cn } from '@/lib/utils';
import { useChart } from './chart-state';
import { placeAt } from './frame';

const HOUR = 3_600_000;
/** Which way north is on the page, degrees */
const NORTH = 90;

/**
 * Where each spot's name goes from its point: ashore, where contours run on behind it, or over the
 * water with a halo. Bolinas has its lagoon on the land side, and San Francisco is full enough
 * without its two.
 */
const SIDE: Record<string, string> = {
  bolinas: 'right-3 -top-3.5 text-right halo',
  stinson: 'left-3 -top-2',
  rodeo: 'left-3 -top-2',
  'fort-point': 'left-2.5 top-0.5 halo',
  'ocean-beach': '-left-[168px] -top-[205px] halo',
  'linda-mar': 'right-3 -top-1 text-right',
  montara: 'right-0 top-2 text-right',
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

/**
 * Surf at every spot on the map, the tide at Ocean Beach, and what the buoys feel. All of it has
 * its place from the start, and decodes once it has been heard from.
 */
export function Surf() {
  const { report, loadFailed } = useChart();
  if (!report && loadFailed) return null;
  const surf = report?.surf;
  return (
    <div className="font-mono text-[0.68rem] whitespace-nowrap">
      {BUOYS.map(({ id, lat, lon }) => (!surf || surf.buoys[id]) && <Buoy key={id} swell={surf?.buoys[id]} style={placeAt(lat, lon)} />)}
      {SPOTS.map((spot) => (
        <SpotMark key={spot.id} spot={spot} ready={!!surf} surf={surf?.spots[spot.id]}>
          {spot.id === 'ocean-beach' && (surf ? surf.tide && <TideLine tide={surf.tide} /> : <TideText />)}
        </SpotMark>
      ))}
    </div>
  );
}

function SpotMark({ spot, ready, surf, children }: { spot: Spot; ready: boolean; surf?: Breakers; children?: ReactNode }) {
  const main = spot.id === 'ocean-beach';
  return (
    <div data-spot={spot.id} style={placeAt(spot.lat, spot.lon)} className="on-map size-0">
      <span data-ready={ready} className="resolves absolute -top-[3px] -left-[3px] size-1.5 rounded-full border border-orange bg-background" />
      {main && (
        <>
          {/* Out past the breakers, where the swell lines are further apart */}
          <svg aria-hidden="true" data-ready={ready} className="resolves absolute size-px overflow-visible">
            <path d="M0 -4V-178L-10 -188H-168" fill="none" stroke="var(--chart-coast)" />
          </svg>
          {/* The names on the swells keep off that line */}
          <span data-chart-print className="absolute -top-[178px] -left-2.5 h-[172px] w-5" />
        </>
      )}
      <div data-chart-print className={cn('absolute', SIDE[spot.id])}>
        <Scramble text={spot.name} ready={ready} className="block text-fg-tertiary" />
        {(surf || !ready) && (
          <Scramble
            text={surf ? range(surf) : '00–00 ft'}
            ready={ready}
            delay={80}
            className={cn(
              'text-foreground',
              main ? 'mt-1.5 block text-[1.05rem] leading-[1.3] font-medium' : 'block',
            )}
          />
        )}
        {children}
      </div>
    </div>
  );
}

function Buoy({ swell, style }: { swell?: Swell; style: React.CSSProperties }) {
  const ready = !!swell;
  return (
    <div style={style} className="on-map size-0">
      <span data-ready={ready} className="resolves absolute -top-1 -left-1 size-2 rounded-full border-[1.5px] border-orange bg-background" />
      <span data-chart-print className="absolute -top-2 right-2.5 flex items-center gap-1.5 text-fg-secondary halo">
        <Scramble text={swell ? `${Math.round(swell.height)} ft · ${Math.round(swell.period)} s` : '00 ft · 00 s'} ready={ready} />
        {/* The way it is heading. On this map north is a quarter turn to the right. */}
        <svg
          viewBox="-6 -6 12 12"
          role="img"
          aria-label={swell && `Swell from ${Math.round(swell.from)}°`}
          data-ready={ready}
          style={{ rotate: `${(swell?.from ?? 270) + 180 + NORTH}deg` }}
          className="resolves size-3 overflow-visible"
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
const [W, H] = [130, 18];

/** What the tide is doing, and what it does next. Without either it only holds their place. */
function TideText({ now, next, children }: { now?: string; next?: string; children?: ReactNode }) {
  return (
    <div className="text-fg-tertiary">
      <Scramble text="Tide" ready={!!now} delay={120} /> <Scramble text={now ?? '0.0 ft'} ready={!!now} delay={120} className="text-fg-secondary" />
      <Scramble text={next ?? 'High 0.0 ft at 0:00 PM'} ready={!!next} delay={180} className="block" />
      {children}
    </div>
  );
}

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
    <TideText now={`${feet(height)} ft`} next={`${rising ? 'High' : 'Low'} ${feet(next.height)} ft at ${clock(next.at)}`}>
      <svg aria-hidden="true" data-ready style={{ '--at': '300ms' } as CSSProperties} width={W} height={H} className="resolves mt-2 block overflow-visible">
        <path d={`M${points.join('L')}`} fill="none" stroke="var(--chart-coast)" strokeWidth="1.25" />
        <circle cx={x(now)} cy={y(height)} r="2.5" fill="var(--orange)" />
      </svg>
    </TideText>
  );
}
