import { useState } from 'react';

import { cn } from '@/lib/utils';
import { Decoded, PauseToggle, useDemoCanvas, useStepLoop } from './demo-kit';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
} from './kit';
import { INK_NAMES, record } from './spotify-dl-record';
import { clock, createSearchLoop, type Candidate, type Step } from './spotify-dl-search';

// spotify-dl's own green and amber, "r, g, b", shared with the canvas
const INKS =
  '[--pass:74,222,128] [--fail:255,180,84] [--ink:240,240,244] [--ground:14,14,16] warm:[--pass:21,128,61] warm:[--fail:180,83,9] warm:[--ink:27,26,54] warm:[--ground:255,255,255]';

/** What is happening, in a sentence. */
function lineFor({ kind, search, index }: Step) {
  if (kind === 'want') return 'A song in my playlist needs a file.';
  if (kind === 'try') return 'Each ring checks one thing.';
  if (kind === 'verdict') return search.found[index].line;
  if (kind === 'cut') return 'Only now does it download, and only that one.';
  return `Filed under ${search.playlist}, ready with no wifi.`;
}

export function SpotifyDlShowcase() {
  const [loop] = useState(createSearchLoop);
  const { step, paused } = useStepLoop(loop);
  const { kind, search, index } = step;
  const { wanted } = search;
  const canvas = useDemoCanvas(loop, INK_NAMES, (view, still) => record(view, loop, still));
  const done = kind === 'cut' || kind === 'play';

  return (
    <ShowcaseShell tint="74, 222, 128" className={INKS}>
      <ShowcaseHeader name="Spotify DL" badge="open source" />
      <div className="mb-1 flex items-center justify-between gap-4">
        <ShowcaseTagline className="mb-0">Only the real one gets in.</ShowcaseTagline>
        <PauseToggle paused={paused} onClick={loop.togglePause} />
      </div>
      <ShowcaseText aria-hidden="true" className="mb-3 min-h-[1.5em] max-md:min-h-[3em]">
        {lineFor(step)}
      </ShowcaseText>
      <p className="sr-only">
        A demo on a loop. A song from a playlist is searched for, and four results come back. Each is
        checked for artist, length, version and title. A cover, a sped-up copy, a live take, a
        preview and a remix are turned away. The one that passes every check is downloaded and filed
        in its playlist’s folder.
      </p>

      <div
        aria-hidden="true"
        className="grid grid-cols-[264px_1fr] items-center gap-6 max-md:grid-cols-1 max-md:gap-3"
      >
        <canvas ref={canvas} className="block h-[264px] w-full max-md:h-[212px]" />
        <div className="min-w-0 font-mono text-[0.7rem] leading-[1.5]">
          <span className="block text-[0.65rem] text-fg-tertiary">looking for</span>
          <Decoded text={wanted.title} className="block truncate text-[0.95rem] text-fg-secondary" />
          <span className="flex justify-between gap-2 text-fg-tertiary">
            <span className="truncate">{wanted.artist}</span>
            <span>{clock(wanted.seconds)}</span>
          </span>
          <ul className="mt-3 border-t border-[rgba(var(--ink),0.12)] pt-2">
            {search.found.map((result, i) => (
              <Result
                key={`${wanted.title}-${i}`}
                result={result}
                state={
                  i > index ? 'waiting' : i === index && kind === 'try' ? 'trying' : 'judged'
                }
              />
            ))}
          </ul>
          <p
            className={cn(
              'mt-2 truncate text-[0.65rem] text-fg-secondary transition-opacity duration-500',
              done ? 'opacity-100' : 'opacity-0',
            )}
          >
            <span className="text-fg-tertiary">{search.playlist}/</span>
            {wanted.artist} - {wanted.title}.mp3
          </p>
        </div>
      </div>

      <ShowcaseFooter className="mt-4">
        <span className="text-[0.7rem] text-fg-tertiary">Made-up songs, real verdicts.</span>
        <ShowcaseLink
          href="https://github.com/c2keesey/spotify-dl"
          className="text-[0.7rem] text-[rgba(var(--pass),calc(0.85*var(--press)))] hover:text-[rgb(var(--pass))]"
        >
          github/spotify-dl ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}

function Result({
  result: { title, artist, seconds, stops, verdict },
  state,
}: {
  result: Candidate;
  state: 'waiting' | 'trying' | 'judged';
}) {
  const refused = state === 'judged' && stops !== undefined;
  const wrong = (check: Candidate['stops']) =>
    refused && stops === check ? 'text-[rgb(var(--fail))]' : undefined;
  return (
    <li
      className={cn(
        '-mx-2 rounded-md px-2 py-1 transition-[background,opacity] duration-300',
        state === 'waiting' && 'opacity-40',
        state === 'trying' && 'bg-[rgba(var(--ink),0.08)]',
      )}
    >
      <span className="flex justify-between gap-2">
        <span
          className={cn(
            'truncate',
            refused ? 'text-fg-tertiary' : 'text-fg-secondary',
            wrong('title'),
            wrong('version'),
          )}
        >
          {title}
        </span>
        <span
          className={cn(
            'shrink-0 font-semibold',
            refused ? 'text-[rgb(var(--fail))]' : 'text-[rgb(var(--pass))]',
          )}
        >
          {state === 'judged' && verdict}
        </span>
      </span>
      <span className="flex justify-between gap-2 text-[0.65rem] text-fg-tertiary">
        <span className={cn('truncate', wrong('artist'))}>{artist}</span>
        <span className={wrong('length')}>{clock(seconds)}</span>
      </span>
    </li>
  );
}
