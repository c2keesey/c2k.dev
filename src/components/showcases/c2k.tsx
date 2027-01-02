import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { GitCommitHorizontal } from 'lucide-react';

import { useChart } from '@/components/chart/chart-state';
import { BOUNDS, fathoms, GROUND, toPath, within } from '@/components/chart/frame';
import { Button } from '@/components/ui/button';
import { useSiteData } from '@/hooks/use-site-data';
import { cn } from '@/lib/utils';
import { DAY } from '@/lib/voyage';
import { INK_NAMES, sea, shrink, SPAN, type Places, type Sea } from './c2k-sea';
import { exampleSea, MOST, pickWaves, Voyage, type View } from './c2k-voyage';
import { Decoded, PauseToggle, useDemoCanvas } from './demo-kit';
import { GlassTabs, ShowcaseCaption, ShowcaseFacts, ShowcaseHeader, ShowcaseShell, ShowcaseTitle } from './kit';

const FATHOMS = Object.values(fathoms).map((lines) => toPath(lines)).join('');

/** In the order the map asks them */
const BUOYS = [
  { id: '46026', name: 'A buoy 18 miles out', e: -28.9, n: -0.7 },
  { id: '46214', name: 'The buoy off Point Reyes' },
  { id: '46237', name: 'The buoy near the Golden Gate', e: -10.9, n: 3.1 },
];
const WINDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/** I make them in San Francisco, wherever this is read */
const say = (ms: number, how: Intl.DateTimeFormatOptions) =>
  new Date(ms).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', ...how });
const weekday = (ms: number) => say(ms, { weekday: 'long' });

const count = (n: number) => `${n} commit${n === 1 ? '' : 's'}`;

/** What is happening, in a sentence. */
function lineFor({ kind, wave }: View, buoy: string) {
  const { commits, repo, at, yours, example } = wave;
  if (kind === 'commit' && yours) {
    if (commits === 1) return 'That’s one commit. Press again to make the wave thicker.';
    return commits < MOST ? `That’s ${commits} commits, so the line is thicker.` : 'That’s ten, which is as thick as a wave gets.';
  }
  if (kind === 'commit') {
    if (example) return `Say I make ${count(commits)} to this site.`;
    return `I made ${count(commits)} to ${repo} on ${weekday(at)} at ${say(at, { hour: 'numeric' })}.`;
  }
  if (kind === 'group') {
    if (commits === 1) return 'A single commit makes the thinnest line.';
    if (commits === MOST) return 'Ten is the most in one wave, so this is as thick as a line gets.';
    return 'Commits to one project within 90 minutes of each other share a wave. More of them make it thicker.';
  }
  if (kind === 'sail') return buoy;
  if (kind === 'bend') return 'The shallow parts slow it down first, so it bends as it gets closer to shore.';
  if (yours) return `On ${weekday(at + 7 * DAY)} your wave will reach Ocean Beach.`;
  return 'A week after the last commit, it breaks at Ocean Beach.';
}

/** The real sea and the real commits, from the map this card is in front of. */
function useSea() {
  const { swells, report, known, layout } = useChart();
  const [opened] = useState(() => Date.now());
  return useMemo(() => {
    const real = pickWaves(swells, opened);
    const { waves, sea } = real.length ? { waves: real, sea: swells } : exampleSea(opened);
    const buoy = BUOYS.map((b) => ({ ...b, swell: report?.surf.buoys[b.id] })).find((b) => b.swell);
    const from = buoy?.swell && WINDS[Math.round(buoy.swell.from / 45) % 8];
    return {
      known,
      waves,
      sea,
      buoy,
      wind: buoy?.swell
        ? `It lines up with today’s real swell. ${buoy.name} has it coming from the ${from}, ${Math.round(buoy.swell.period)} seconds apart.`
        : 'No buoy is answering, so it comes from the northwest, as it usually does here.',
      period: buoy?.swell?.period ?? 13,
      field: layout && shrink(layout.field, layout.frame),
    };
  }, [swells, report, known, layout, opened]);
}

export function C2kShowcase() {
  const { waves, sea: water, buoy, wind, period, field, known } = useSea();
  // The commits are asked for again every few minutes. That is no reason to start over.
  const [trip, setTrip] = useState(() => new Voyage(waves));
  const example = waves[0].example;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else setTrip(new Voyage(waves));
  }, [example]);

  const view = useSyncExternalStore(trip.subscribe, trip.getSnapshot, trip.getSnapshot);
  const { kind, wave, day, paused } = view;

  const held = useRef({ trip, sea: {} as Sea });
  held.current = { trip, sea: { field, swells: water, period } };
  const stage = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const gather = useRef<HTMLDivElement>(null);
  const clock = useMemo(() => ({ tick: (seconds: number) => held.current.trip.tick(seconds) }), []);
  const canvas = useDemoCanvas(clock, INK_NAMES, (canvasView, still) => {
    let size = '';
    let places: Places;
    const read = () => {
      const key = `${canvasView.w} ${canvasView.h}`;
      if (key !== size) {
        size = key;
        const box = (el: HTMLElement | null) => within(stage.current!, el!);
        places = { gather: box(gather.current), map: box(map.current) };
      }
      return places;
    };
    return sea(canvasView, () => held.current.trip, () => held.current.sea, read, still);
  });

  const days = Array.from({ length: 8 }, (_, i) => {
    const on = wave.at + i * DAY;
    return { id: String(i), name: weekday(on)[0], title: say(on, { weekday: 'long', month: 'short', day: 'numeric' }) };
  });

  return (
    <ShowcaseShell tint="168, 85, 247" className="[--crest:255,255,255] [--foam:255,236,222] warm:[--crest:27,26,54] warm:[--foam:220,74,12]">
      <ShowcaseHeader name="c2k.page" badge="this site" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={trip.togglePause} />}>
        How a commit becomes a wave
      </ShowcaseTitle>
      <ShowcaseCaption aria-hidden="true" className="min-h-[3em]">
        {known ? lineFor(view, wind) : 'Loading my commits…'}
      </ShowcaseCaption>
      <p className="sr-only">
        Commits to one project gather into a wave, up to ten at a time. It takes a week to cross a
        map of the water off San Francisco. It bends over the shallows and breaks at Ocean Beach.
      </p>

      <div
        ref={stage}
        className="relative grid grid-cols-[336px_1fr] gap-x-6 max-md:grid-cols-1 max-md:gap-y-3"
      >
        <div ref={map} aria-hidden="true" className="aspect-square w-full max-md:order-2">
          <Map lit={kind} buoy={buoy} />
        </div>
        <div className="flex min-w-0 flex-col max-md:contents">
          <div className="max-md:order-1">
            <div ref={gather} className="h-[150px] max-md:h-[64px]" />
            <div className="mt-2 font-mono text-data">
              <Decoded
                text={wave.yours ? 'Your wave' : (wave.repo ?? '')}
                className="block truncate text-title text-fg-secondary"
              />
              <span className="flex flex-wrap justify-between gap-x-3 text-fg-tertiary">
                <span>{count(wave.commits)}</span>
                <span>{say(wave.at + day * DAY, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
              </span>
            </div>
          </div>
          <div className="mt-4 flex flex-col items-start gap-3 max-md:order-3 max-md:mt-0">
            <GlassTabs
              label="Day of the trip"
              options={days}
              value={String(day)}
              onPick={(id) => trip.pickDay(Number(id))}
              className="w-full [&>button]:px-0"
            />
            <Button
              variant="glass"
              size="card"
              type="button"
              disabled={wave.yours && kind === 'commit' && wave.commits === MOST}
              onClick={trip.commit}
            >
              <GitCommitHorizontal className="size-3.5" aria-hidden="true" />
              Make a commit
            </Button>
          </div>
        </div>
        <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      </div>

      <Server />
      <ShowcaseFacts
        made="2026"
        tech={['Astro', 'TypeScript', 'React', 'Canvas', 'Cloudflare']}
        links={[{ href: 'https://github.com/c2keesey/c2k.dev', name: 'GitHub' }]}
        note={example && known ? 'My commits didn’t load, so these waves are made up.' : undefined}
      />
    </ShowcaseShell>
  );
}

const FADE =
  '[mask-image:linear-gradient(90deg,transparent,#000_9%,#000_91%,transparent),linear-gradient(transparent,#000_7%,#000_93%,transparent)] [mask-composite:intersect]';

/** A place on the small map, from kilometers east and north of Ocean Beach */
const on = ({ e, n }: { e: number; n: number }) => {
  const km = SPAN / 100;
  return { left: `${((n - BOUNDS.south) / km) * 100}%`, top: `${((e - BOUNDS.west) / km) * 100}%` };
};

/** The bottom, the coast and the buoy, as on the home page. The water goes between them. */
function Map({ lit, buoy }: { lit: View['kind']; buoy?: { e?: number; n?: number } }) {
  const box = { viewBox: `0 0 ${SPAN} ${SPAN}`, className: 'absolute inset-0 size-full' };
  return (
    <div className="absolute aspect-square w-[336px] max-md:w-full">
      <div className={cn('absolute inset-0', FADE)}>
        <svg {...box}>
          <path
            d={FATHOMS}
            transform={GROUND.matrix}
            fill="none"
            stroke="var(--chart-line)"
            vectorEffect="non-scaling-stroke"
            className={cn('transition-opacity duration-700', lit === 'bend' ? 'opacity-100' : 'opacity-45')}
          />
        </svg>
      </div>
      <div className={cn('absolute inset-0 z-1', FADE)}>
        <svg {...box}>
          <use href="#coast" transform={GROUND.matrix} fill="var(--chart-land)" stroke="var(--chart-coast)" />
        </svg>
      </div>
      <div className="absolute inset-0 z-1 font-mono text-label leading-none whitespace-nowrap">
        {buoy?.e !== undefined && buoy.n !== undefined && (
          <Mark style={on({ e: buoy.e, n: buoy.n })} on={lit === 'sail'} name="Buoy" />
        )}
        <Mark style={on({ e: 0, n: 0 })} on={lit === 'break'} name="Ocean Beach" below />
      </div>
    </div>
  );
}

function Mark({ style, on, name, below }: { style: React.CSSProperties; on: boolean; name: string; below?: boolean }) {
  return (
    <span style={style} className={cn('absolute size-0 transition-colors duration-500', on ? 'text-foreground' : 'text-fg-tertiary')}>
      <span
        className={cn(
          'absolute -top-[3px] -left-[3px] size-1.5 rounded-full border border-orange transition-[background,box-shadow] duration-500',
          on ? 'bg-orange shadow-[0_0_0_5px_rgba(249,115,22,0.22)]' : 'bg-background',
        )}
      />
      <span className={cn('absolute [text-shadow:0_0_4px_var(--background),0_0_4px_var(--background)]', below ? 'top-3 left-2 -translate-x-full' : 'top-[-5px] left-3')}>
        {name}
      </span>
    </span>
  );
}

const DOT = { green: 'bg-[#22c55e]', yellow: 'bg-[#eab308]', red: 'bg-[#ef4444]' };

/** The machine serving this page, as /api/status last reported it. */
function Server() {
  const { link, status } = useSiteData();
  const parts: string[] = [];
  if (status) {
    const { running, total } = status.services;
    parts.push(`${running === total ? total : `${running} of ${total}`} services`);
    if (status.cpu !== null) parts.push(`CPU ${status.cpu}%`);
    if (status.memory !== null) parts.push(`memory ${status.memory}%`);
  } else parts.push(link === 'connecting' ? 'checking…' : 'no reading right now');
  return (
    <p className="mt-4 flex items-center gap-2 font-mono text-label text-fg-tertiary">
      <span aria-hidden="true" className={cn('size-[5px] shrink-0 rounded-full', status ? DOT[status.overall] : 'bg-fg-ghost')} />
      <span className="min-w-0 truncate">This server: {parts.join(', ')}</span>
    </p>
  );
}
