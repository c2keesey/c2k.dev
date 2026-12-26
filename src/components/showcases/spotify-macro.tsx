import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Pause, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useCanvas } from '@/hooks/use-canvas';
import { scramble, setIdle } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
} from './kit';
import { culture, readInks } from './spotify-macro-culture';
import {
  FOLDER_IDS,
  FOLDER_NAMES,
  GATE,
  nearest,
  type FolderId,
  type Song,
} from './spotify-macro-library';
import { SorterLoop, type Snapshot } from './spotify-macro-loop';

// One stain per folder, "r, g, b", shared by the canvas and the meters
const INKS =
  '[--night:192,132,252] [--dance:244,114,182] [--guitars:251,146,60] [--outdoors:74,222,128] [--focus:56,189,248] [--ink:240,240,244] [--ground:14,14,16] warm:[--night:126,34,206] warm:[--dance:190,24,93] warm:[--guitars:180,70,10] warm:[--outdoors:21,128,61] warm:[--focus:3,105,161] warm:[--ink:44,37,32] warm:[--ground:242,237,231]';

const stillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What is happening, in a sentence. */
const NOW: Record<Snapshot['line'], string> = {
  arrive: 'Every morning, the songs I liked land in New.',
  listen: 'It reads the label, the tags and 30 seconds of sound.',
  score: 'Every folder scores it. Getting in takes 75%.',
  filed: 'One folder is sure, so in it goes.',
  both: 'Two folders are sure, so it lives in both.',
  held: 'Nobody is sure. It waits outside the closest folder.',
  hand: 'I file that one by hand.',
  learned: 'The next sort learned from it. Same artist, straight in.',
};

export function SpotifyMacroShowcase() {
  const [loop] = useState(() => new SorterLoop());
  const { step, line, paused } = useSyncExternalStore(
    loop.subscribe,
    loop.getSnapshot,
    loop.getSnapshot,
  );
  const { kind, song } = step;

  const canvas = useCanvas((view, el) => {
    const draw = culture(view, loop, stillness());
    let inks = readInks(el);
    const theme = new MutationObserver(() => (inks = readInks(el)));
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    let last: number | undefined;
    return {
      draw: (time) => {
        // A long gap means the page was in the background
        const seconds = Math.min((time - (last ?? time)) / 1000, 0.1);
        last = time;
        loop.tick(seconds);
        draw(seconds, inks);
      },
      cleanup: () => theme.disconnect(),
    };
  });

  const scored = kind === 'score' || kind === 'settle' || kind === 'hand';

  return (
    <ShowcaseShell tint="34, 197, 94" className={INKS}>
      <ShowcaseHeader name="Spotify Macro" badge="automation" />
      <div className="mb-1 flex items-center justify-between gap-4">
        <ShowcaseTagline className="mb-0">My library sorts itself.</ShowcaseTagline>
        <Button
          variant="ghost"
          size="none"
          type="button"
          onClick={() => loop.togglePause()}
          aria-label={paused ? 'Play' : 'Pause'}
          className="grid size-[1.9rem] shrink-0 place-items-center rounded-full border border-[rgba(var(--ink),0.2)] text-fg-tertiary transition-[background,color] hover:bg-[rgba(var(--ink),0.08)] hover:text-fg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--tint))]"
        >
          {paused ? (
            <Play className="size-3.5" aria-hidden="true" />
          ) : (
            <Pause className="size-3.5" aria-hidden="true" />
          )}
        </Button>
      </div>
      <ShowcaseText aria-hidden="true" className="mb-2 min-h-[1.5em] max-md:min-h-[3em]">
        {NOW[line]}
      </ShowcaseText>
      <p className="sr-only">
        A demo on a loop. Songs arrive in a playlist called New. For each one the sorter reads its
        record label, its artist’s tags and 30 seconds of its sound, then scores it against five
        folders. It is filed in every folder that scores it {GATE} or better. A song under that in
        every folder waits to be filed by hand, and the next sort learns from where it was put.
      </p>

      <canvas
        ref={canvas}
        aria-hidden="true"
        className="block h-[300px] w-full max-md:h-[290px]"
      />

      <div aria-hidden="true">
        <NowSorting song={kind === 'arrive' ? null : song} heard={kind !== 'listen'} />
        <div className="grid grid-cols-5 gap-3 max-md:gap-2">
          {FOLDER_IDS.map((id, i) => (
            <Meter
              key={id}
              id={id}
              order={i}
              score={scored ? song.scores[id] : null}
              byHand={kind === 'hand' && id === nearest(song.scores)}
            />
          ))}
        </div>
      </div>

      <ShowcaseFooter className="mt-4">
        <span className="text-[0.7rem] text-fg-tertiary">
          Made-up songs, real rules. My own library stays private.
        </span>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}

/** The song on the stage and what the sorter reads about it. */
function NowSorting({ song, heard }: { song: Song | null; heard: boolean }) {
  return (
    <div className="mt-1 mb-4 flex min-h-[2.4rem] items-end justify-between gap-4 font-mono text-[0.7rem] leading-[1.5]">
      {song && (
        <>
          <div className="min-w-0">
            <Decoded text={song.title} className="block truncate text-[0.8rem] text-fg-secondary" />
            <span className="block truncate text-fg-tertiary">{song.artist}</span>
          </div>
          <div
            key={song.title}
            className={cn(
              'min-w-0 text-right text-fg-tertiary',
              !heard && 'animate-[building-fade-in_0.5s_0.8s_ease-out_backwards] motion-reduce:animate-none',
            )}
          >
            <span className="block truncate">
              <span className="opacity-60">label</span> {song.label}
            </span>
            <span className="block truncate">
              <span className="opacity-60">tags</span> {song.tags}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function Decoded({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // The text is written by the decode, so React leaves the span empty
  useEffect(() => {
    const el = ref.current!;
    if (stillness()) {
      el.textContent = text;
      return;
    }
    setIdle(el, text);
    return scramble(el, text, { duration: 700 });
  }, [text]);
  return <span ref={ref} className={className} />;
}

/** One folder's score, against the gate. */
function Meter({
  id,
  order,
  score,
  byHand,
}: {
  id: FolderId;
  order: number;
  score: number | null;
  byHand: boolean;
}) {
  const passes = score !== null && score >= GATE;
  return (
    <div
      style={{ '--folder': `var(--${id})` } as CSSProperties}
      className="min-w-0 font-mono text-[0.65rem] max-md:text-[0.55rem]"
    >
      <div className="flex justify-between gap-1 whitespace-nowrap max-md:flex-col max-md:gap-0">
        <span className="truncate text-[rgb(var(--folder))]">{FOLDER_NAMES[id]}</span>
        <span className={passes || byHand ? 'text-fg-secondary' : 'text-fg-tertiary'}>
          {byHand ? 'by me' : (score?.toFixed(2).slice(1) ?? '\u00a0')}
        </span>
      </div>
      <div className="relative mt-1.5 h-[5px]">
        <div className="absolute inset-0 overflow-hidden rounded-full bg-[rgba(var(--ink),0.08)]">
          <div
            style={{
              transform: `scaleX(${score ?? 0})`,
              transitionDelay: score === null ? '0ms' : `${order * 120}ms`,
            }}
            className={cn(
              'size-full origin-left transition-transform duration-900 ease-snap motion-reduce:transition-none',
              passes ? 'bg-[rgb(var(--folder))]' : 'bg-[rgba(var(--folder),0.5)]',
            )}
          />
        </div>
        <div
          style={{ left: `${GATE * 100}%` }}
          className="absolute -inset-y-[3px] w-px bg-[rgba(var(--ink),0.7)]"
        />
      </div>
    </div>
  );
}
