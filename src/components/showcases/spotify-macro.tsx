import { useState, type CSSProperties } from 'react';

import { cn } from '@/lib/utils';
import { Decoded, PauseToggle, useDemoCanvas, useStepLoop } from './demo-kit';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
} from './kit';
import { culture, INK_NAMES } from './spotify-macro-culture';
import {
  FOLDER_IDS,
  FOLDER_NAMES,
  GATE,
  nearest,
  SONGS,
  passing,
  type FolderId,
  type Song,
} from './spotify-macro-library';
import { SorterLoop, type Step } from './spotify-macro-loop';

// One stain per folder, "r, g, b", shared by the canvas and the meters
const INKS =
  '[--night:192,132,252] [--dance:244,114,182] [--guitars:251,146,60] [--outdoors:74,222,128] [--focus:56,189,248] [--ink:240,240,244] [--ground:14,14,16] warm:[--night:126,34,206] warm:[--dance:190,24,93] warm:[--guitars:180,70,10] warm:[--outdoors:21,128,61] warm:[--focus:3,105,161] warm:[--ink:44,37,32] warm:[--ground:242,237,231]';

function caption({ kind, song, into }: Step) {
  if (kind === 'arrive') return 'The songs I like on Spotify go into a playlist called New.';
  if (kind === 'listen') return 'The model uses the label, artist tags and 30 seconds of audio.';
  if (kind === 'score') return `A song goes into every folder where it scores ${GATE * 100}% or higher.`;
  if (into.length) return `${song.title} went into ${into.map((id) => FOLDER_NAMES[id]).join(' and ')}.`;
  const best = nearest(song.scores);
  return `${FOLDER_NAMES[best]} came closest at ${Math.round(song.scores[best] * 100)}%. This one stayed in New.`;
}

export function SpotifyMacroShowcase() {
  const [loop] = useState(() => new SorterLoop());
  const { step, paused } = useStepLoop(loop);
  const { kind, song } = step;
  const canvas = useDemoCanvas(loop, INK_NAMES, (view, still) => culture(view, loop, still));

  const scored = kind === 'score' || kind === 'settle';

  return (
    <ShowcaseShell tint="34, 197, 94" className={INKS}>
      <ShowcaseHeader name="Spotify Macro" badge="automation" />
      <div className="mb-1 flex items-center justify-between gap-4">
        <ShowcaseTagline className="mb-0">How I sort my liked songs</ShowcaseTagline>
        <PauseToggle paused={paused} onClick={loop.togglePause} />
      </div>
      <ShowcaseText aria-hidden="true" className="mb-2 min-h-[1.5em] max-md:min-h-[3em]">
        {caption(step)}
      </ShowcaseText>
      <p className="sr-only">
        The sorter puts each song in every folder that scores at least {GATE * 100}%.
        {SONGS.map((track) => {
          const folders = passing(track.scores).map((id) => FOLDER_NAMES[id]);
          return ` ${track.title} by ${track.artist} ${folders.length ? 'went into ' + folders.join(' and ') : 'stayed in New'}.`;
        })}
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
            <Meter key={id} id={id} order={i} score={scored ? song.scores[id] : null} />
          ))}
        </div>
      </div>

      <ShowcaseFooter className="mt-4">
        <span className="text-[0.7rem] text-fg-tertiary">
          I sort the leftovers by hand. The model learns from those picks.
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
              <span className="opacity-60">tag</span> {song.tags}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

/** One folder's score, against the gate. */
function Meter({
  id,
  order,
  score,
}: {
  id: FolderId;
  order: number;
  score: number | null;
}) {
  const passes = score !== null && score >= GATE;
  return (
    <div
      style={{ '--folder': `var(--${id})` } as CSSProperties}
      className="min-w-0 font-mono text-[0.65rem] max-md:text-[0.55rem]"
    >
      <div className="flex justify-between gap-1 whitespace-nowrap max-md:flex-col max-md:gap-0">
        <span className="truncate text-[rgb(var(--folder))]">{FOLDER_NAMES[id]}</span>
        <span className={passes ? 'text-fg-secondary' : 'text-fg-tertiary'}>
          {score === null ? '\u00a0' : `${Math.round(score * 100)}%`}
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
