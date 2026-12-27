import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';

import { cn } from '@/lib/utils';
import { Decoded, PauseToggle, stillness, useDemoCanvas } from './demo-kit';
import { ShowcaseHeader, ShowcaseShell, ShowcaseTagline, ShowcaseText } from './kit';
import {
  fit,
  keyHue,
  loadWaves,
  OVERVIEW,
  SONGS,
  type Fit,
  type Song,
  type Waves,
} from './selecta-library';
import { Mix, TAPE, type MixView } from './selecta-mix';
import { INK_NAMES, scope, tape } from './selecta-scope';

// Selecta's own colors, "r, g, b". Its display is dark in both themes, as in the
// app; the list under it follows the page.
const INKS =
  '[--well:13,14,16] [--legend:242,242,244] [--hot:237,92,23] [--signal:255,178,36] [--pale:255,239,200] [--intent:98,221,228] [--ink:240,240,244] [--amber:255,178,36] [--cyan:98,221,228] [--high:255,239,200] [--key-l:0.78] warm:[--ink:27,26,54] warm:[--amber:160,78,0] warm:[--cyan:14,116,144] warm:[--high:122,60,0] warm:[--key-l:0.46]';

const ROW = 37;
const SEGMENTS = 16;

const bpmText = (bpm: number) => (Number.isInteger(bpm) ? String(bpm) : bpm.toFixed(1));

/** What is happening, in a sentence. */
function lineFor({ phase, current, next, replay, joins }: MixView) {
  const title = (song: number) => SONGS[song].title;
  if (phase === 'replay' && replay !== null) {
    const { from, to } = joins[replay];
    return `Going back over ${title(from)} into ${title(to)}.`;
  }
  if (phase === 'done') return 'That’s the end of the mix. It’s saved, and a new one is about to start.';
  if (phase === 'blending') return `Mixing into ${title(current)}.`;
  if (phase === 'loaded' && next !== null) return `${title(next)} is up next. You can still pick another one.`;
  return `${title(current)} is playing. Pick the next song, or it goes with the best match.`;
}

export function SelectaShowcase() {
  const [mix] = useState(() => new Mix());
  const view = useSyncExternalStore(mix.subscribe, mix.getSnapshot, mix.getSnapshot);
  const waves = useRef<Waves[] | null>(null);
  const [loaded, setLoaded] = useState<Waves[] | null>(null);

  useEffect(() => {
    // Nothing moves by itself for people who asked for that. Play still works.
    if (stillness()) mix.togglePause();
    let here = true;
    loadWaves().then(
      (all) => {
        if (!here) return;
        waves.current = all;
        setLoaded(all);
      },
      // The display keeps its flat lines, and the rest works without
      () => {},
    );
    return () => {
      here = false;
    };
  }, [mix]);

  const scopeRef = useDemoCanvas(mix, INK_NAMES, (canvas) => scope(canvas, mix, () => waves.current));
  const tapeRef = useDemoCanvas({ tick: () => {} }, INK_NAMES, (canvas) =>
    tape(canvas, mix, () => waves.current),
  );

  const { current, next, bpm, played, joins } = view;
  const ranked = SONGS.map((_, i) => ({ i, fit: fit(current, i, bpm) }))
    .filter(({ i }) => i !== current)
    .sort((a, b) => b.fit.score - a.fit.score);

  return (
    <ShowcaseShell tint="255, 178, 36" className={INKS}>
      <ShowcaseHeader
        name="Selecta"
        nameClassName="text-[rgb(var(--amber))]"
        badge="mac app"
        badgeClassName="bg-[rgba(var(--amber),0.14)] text-[rgb(var(--amber))]"
      />
      <div className="mb-1 flex items-center justify-between gap-4">
        <ShowcaseTagline className="mb-0">Rekordbox felt old, so I’m building my own.</ShowcaseTagline>
        <PauseToggle paused={view.paused} onClick={mix.togglePause} />
      </div>
      <ShowcaseText className="mb-3 min-h-[1.5em] max-md:min-h-[3em]">
        {lineFor(view)}
      </ShowcaseText>

      <div className="overflow-hidden rounded-xl border border-[rgba(var(--ink),0.12)] bg-[rgb(var(--well))]">
        <DeckRow deck={0} view={view} />
        <canvas ref={scopeRef} aria-hidden="true" className="block h-[132px] w-full max-md:h-[112px]" />
        <DeckRow deck={1} view={view} />
      </div>

      <div className="mt-4 mb-1 flex justify-between gap-3 font-mono text-[0.65rem] text-fg-tertiary">
        <span className="truncate">Best to play after {SONGS[current].title}</span>
        <span className="max-md:hidden">how well it fits</span>
      </div>
      <ul className="relative" style={{ height: ranked.length * ROW }}>
        {SONGS.map((song, i) => {
          const rank = ranked.findIndex((row) => row.i === i);
          return (
            <SongRow
              key={song.title}
              song={song}
              rank={rank}
              fit={rank < 0 ? null : ranked[rank].fit}
              wave={loaded?.[i].whole}
              next={next === i}
              played={played.includes(i)}
              onPick={() => mix.pick(i)}
            />
          );
        })}
      </ul>

      <div className="mt-3 mb-1.5 flex justify-between gap-3 font-mono text-[0.65rem] text-fg-tertiary">
        <span>This mix so far</span>
        <span className={cn('transition-opacity', joins.length === 0 && 'opacity-0')}>
          Pick a transition to see it again
        </span>
      </div>
      <div className="relative overflow-hidden rounded-lg border border-[rgba(var(--ink),0.12)]">
        <canvas ref={tapeRef} aria-hidden="true" className="block h-[58px] w-full" />
        {joins.map(({ start, end, from, to }, i) => (
          <button
            key={start}
            type="button"
            onClick={() => mix.replay(i)}
            aria-pressed={view.replay === i}
            aria-label={`See ${SONGS[from].title} into ${SONGS[to].title} again`}
            title={`${SONGS[from].title} into ${SONGS[to].title}`}
            style={{ left: `${(start / TAPE) * 100}%`, width: `${((end - start) / TAPE) * 100}%` }}
            className={cn(
              'absolute inset-y-0 cursor-pointer border-x border-[rgba(var(--intent),0.35)] transition-colors hover:bg-[rgba(var(--intent),0.18)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[rgb(var(--intent))]',
              view.replay === i && 'border-[rgb(var(--intent))]',
            )}
          />
        ))}
      </div>
    </ShowcaseShell>
  );
}

/** What is on one deck. The number lights up while the room can hear it. */
function DeckRow({ deck, view }: { deck: 0 | 1; view: MixView }) {
  const on = view.decks[deck];
  const song = on === null ? null : SONGS[on];
  const audible = view.audible[deck];
  return (
    <div className="flex h-[34px] items-center gap-3 px-3 font-mono text-[0.7rem] text-[rgba(var(--legend),0.6)]">
      <span
        className={cn(
          'grid size-5 shrink-0 place-items-center rounded-sm text-[0.65rem] font-bold transition-colors duration-300',
          audible
            ? 'bg-[rgb(var(--signal))] text-[rgb(var(--well))]'
            : 'bg-[rgba(var(--legend),0.12)] text-[rgb(var(--legend))]',
        )}
      >
        {deck + 1}
      </span>
      {song ? (
        <>
          <span className="flex min-w-0 flex-1 items-baseline gap-2">
            <Decoded text={song.title} className="truncate text-[0.8rem] font-semibold text-[rgb(var(--legend))]" />
            <span className="truncate max-md:hidden">{song.artist}</span>
          </span>
          <span className="tabular-nums">{bpmText(view.bpm)}</span>
          <Key name={song.key} light={0.78} />
        </>
      ) : (
        <span>nothing loaded</span>
      )}
    </div>
  );
}

function Key({ name, light }: { name: string; light?: number }) {
  return (
    <span
      style={{ '--hue': keyHue(name), ...(light && { '--key-l': light }) } as CSSProperties}
      className="w-8 shrink-0 rounded-sm bg-[oklch(var(--key-l)_0.14_var(--hue)/0.14)] py-0.5 text-center text-[0.65rem] font-semibold text-[oklch(var(--key-l)_0.14_var(--hue))]"
    >
      {name}
    </span>
  );
}

function SongRow({
  song,
  rank,
  fit: match,
  wave,
  next,
  played,
  onPick,
}: {
  song: Song;
  /** Place in the list, or -1 for the song that is playing */
  rank: number;
  fit: Fit | null;
  wave?: Uint8Array;
  next: boolean;
  played: boolean;
  onPick: () => void;
}) {
  // The playing song leaves from wherever it was, and comes back in at its new place
  const place = useRef(rank);
  if (rank >= 0) place.current = rank;
  const shown = useRef(match);
  if (match) shown.current = match;
  const { score, reasons } = shown.current ?? { score: 0, reasons: [] };
  const lit = Math.round(score * SEGMENTS);

  return (
    <li
      style={{ height: ROW, transform: `translateY(${Math.max(0, place.current) * ROW}px)` }}
      className={cn(
        'absolute inset-x-0 top-0 transition-[transform,opacity] duration-500 ease-snap motion-reduce:transition-none',
        rank < 0 && 'pointer-events-none opacity-0',
      )}
    >
      <button
        type="button"
        onClick={onPick}
        disabled={rank < 0}
        aria-label={`Mix in ${song.title} by ${song.artist}. ${reasons.join(', ')}`}
        className={cn(
          'grid size-full cursor-pointer grid-cols-[minmax(0,1fr)_96px_2.2rem_2rem_10.5rem] items-center gap-3 rounded-md border-l-2 border-transparent px-2 text-left font-mono text-[0.7rem] text-fg-tertiary transition-colors hover:bg-[rgba(var(--ink),0.06)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[rgb(var(--amber))] max-md:grid-cols-[minmax(0,1fr)_2rem_6.2rem] max-md:gap-2',
          next && 'border-[rgb(var(--cyan))] bg-[rgba(var(--cyan),0.1)] hover:bg-[rgba(var(--cyan),0.14)]',
        )}
      >
        <span className="min-w-0 leading-[1.35]">
          <span className={cn('block truncate text-[0.75rem]', played ? 'text-fg-tertiary' : 'text-fg-secondary')}>
            {song.title}
          </span>
          <span className="block truncate text-[0.62rem]">{song.artist}</span>
        </span>
        <span className="max-md:hidden">{wave && <Overview wave={wave} />}</span>
        <span className="text-right tabular-nums max-md:hidden">{bpmText(song.bpm)}</span>
        <Key name={song.key} />
        <span className="min-w-0">
          {/* Sixteen LEDs, cut out of one bar */}
          <span
            aria-hidden="true"
            style={{ maskSize: `calc((100% + 2px) / ${SEGMENTS}) 100%` }}
            className="block h-[7px] overflow-hidden bg-[rgba(var(--ink),0.1)] mask-[linear-gradient(90deg,#000_calc(100%-2px),transparent_0)] mask-repeat-x"
          >
            <span
              style={{ transform: `scaleX(${lit / SEGMENTS})` }}
              className={cn(
                'block size-full origin-left bg-[rgb(var(--amber))] transition-[transform,opacity] duration-500 ease-snap motion-reduce:transition-none',
                score < 0.5 && 'opacity-50',
              )}
            />
          </span>
          <span className="mt-1 block truncate text-[0.6rem] leading-[1.2]">
            {reasons[0]}
            <span className="max-md:hidden">, {reasons[1]}</span>
          </span>
        </span>
      </button>
    </li>
  );
}

/** The whole song, small. */
function Overview({ wave }: { wave: Uint8Array }) {
  const band = (b: number, reach: number) => {
    const tall = (i: number) => (wave[i * 3 + b] / 255) * reach * 10;
    const columns = Array.from({ length: OVERVIEW }, (_, i) => i);
    const top = columns.map((i) => `${i} ${(10 - tall(i)).toFixed(1)}`);
    const bottom = columns.toReversed().map((i) => `${i} ${(10 + tall(i)).toFixed(1)}`);
    return `M${[...top, ...bottom].join('L')}Z`;
  };
  return (
    <svg viewBox="0 0 95 20" preserveAspectRatio="none" aria-hidden="true" className="block h-5 w-full">
      <path d={band(0, 1)} fill="rgb(var(--hot))" opacity="0.85" />
      <path d={band(1, 0.72)} fill="rgb(var(--signal))" />
      <path d={band(2, 0.42)} fill="rgb(var(--high))" />
    </svg>
  );
}
