import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Mic, Pause, Play, Volume2, VolumeX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useCanvas } from '@/hooks/use-canvas';
import { scramble, setIdle } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
} from './kit';
import {
  ParleyLoop,
  SESSION_IDS,
  type Block,
  type SessionId,
  type SessionState,
  type Snapshot,
  type Sound,
} from './parley-engine';
import { drawTrace, readInks } from './parley-trace';

// One color per voice, "r, g, b", shared by the sessions, the words and the canvas
const INKS =
  '[--checkout:96,165,250] [--docs:232,121,249] [--search:251,146,60] [--you:228,228,231] warm:[--checkout:29,78,216] warm:[--docs:162,28,175] warm:[--search:180,70,10] warm:[--you:44,37,32]';

const stillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ParleyShowcase() {
  const [loop] = useState(() => new ParleyLoop(stillness()));
  const state = useSyncExternalStore(loop.subscribe, loop.getSnapshot, loop.getSnapshot);

  const canvas = useCanvas((view, el) => {
    const still = stillness();
    let inks = readInks(el);
    const theme = new MutationObserver(() => (inks = readInks(el)));
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    let last: number | undefined;
    return {
      draw: (time) => {
        // A long gap means the page was in the background, where nothing plays
        loop.tick(Math.min((time - (last ?? time)) / 1000, 0.25));
        last = time;
        drawTrace(view, loop, inks, still);
      },
      cleanup: () => theme.disconnect(),
    };
  });

  useEffect(() => {
    const onVisibility = () => loop.setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      loop.dispose();
    };
  }, [loop]);

  return (
    <ShowcaseShell tint="59, 130, 246" className={INKS}>
      <ShowcaseHeader name="Parley" badge="open source" />
      <div className="mb-2 flex items-center justify-between gap-4">
        <ShowcaseTagline className="mb-0">Three Claude Code sessions, one voice.</ShowcaseTagline>
        <div className="flex shrink-0 gap-2">
          <SoundToggle sound={state.sound} onClick={() => loop.toggleSound()} />
          <PauseToggle paused={state.paused} onClick={() => loop.togglePause()} />
        </div>
      </div>
      <ShowcaseText aria-hidden="true" className="mb-4 min-h-[1.5em]">
        {NOW[state.mode]}
      </ShowcaseText>
      <p className="sr-only">
        A demo on a loop. Three sessions finish and their replies are read aloud one at a time. You
        say “okay computer” to interrupt and dictate an answer, “send it” to type it into the
        session, and “stop talking” to skip a reply.
      </p>

      <div className="grid grid-cols-3 gap-2" aria-hidden="true">
        {SESSION_IDS.map((id) => (
          <SessionTile
            key={id}
            id={id}
            state={state.sessions[id]}
            onScreen={state.screen === id}
          />
        ))}
      </div>

      <canvas
        ref={canvas}
        aria-hidden="true"
        className="mt-3 block h-[118px] w-full max-md:h-[104px] [mask-image:linear-gradient(90deg,transparent,#000_7%,#000_93%,transparent)]"
      />

      <Caption {...state} />
      <ClaudeCode {...state} />

      <ShowcaseFooter className="mt-4">
        <span className="text-[0.7rem] text-fg-tertiary">
          Recorded demo. Your mic stays off.
        </span>
        <ShowcaseLink
          href="https://github.com/c2keesey/parley"
          className="text-[0.7rem] text-[rgba(var(--checkout),0.85)] hover:text-[rgb(var(--checkout))]"
        >
          github/parley ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--checkout))]';

/** What is happening, in a sentence. */
const NOW: Record<Snapshot['mode'], string> = {
  idle: 'Finished sessions read their replies aloud.',
  speaking: 'Replies wait in line, one voice at a time.',
  waking: '“Okay computer” pauses it and opens the mic.',
  listening: 'You dictate your answer. The line waits.',
  sending: '“Send it” types your answer into Claude Code.',
  stopping: '“Stop talking” skips to the next reply.',
};

const SOUND_LABEL: Record<Sound, string> = {
  off: 'Turn sound on',
  loading: 'Loading sound',
  on: 'Sound is on',
  failed: 'Sound failed, retry',
};

function SoundToggle({ sound, onClick }: { sound: Sound; onClick: () => void }) {
  const Icon = sound === 'on' ? Volume2 : VolumeX;
  return (
    <Button
      variant="ghost"
      size="none"
      type="button"
      onClick={onClick}
      aria-pressed={sound === 'on'}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-full border border-[rgba(var(--checkout),0.4)] px-3 py-1.5 text-[0.75rem] whitespace-nowrap text-[rgb(var(--checkout))] transition-[background] hover:bg-[rgba(var(--checkout),0.12)]',
        sound === 'on' && 'bg-[rgba(var(--checkout),0.16)]',
        FOCUS,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {SOUND_LABEL[sound]}
    </Button>
  );
}

function PauseToggle({ paused, onClick }: { paused: boolean; onClick: () => void }) {
  const Icon = paused ? Play : Pause;
  return (
    <Button
      variant="ghost"
      size="none"
      type="button"
      onClick={onClick}
      aria-label={paused ? 'Play' : 'Pause'}
      className={cn(
        'grid size-[1.9rem] place-items-center rounded-full border border-[rgba(var(--you),0.2)] text-fg-tertiary transition-[background,color] hover:bg-[rgba(var(--you),0.08)] hover:text-fg-secondary',
        FOCUS,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

function sessionLabel(state: SessionState) {
  if (state === 1) return 'next up';
  if (typeof state === 'number') return state === 2 ? '2nd in line' : '3rd in line';
  return state;
}

function SessionTile({
  id,
  state,
  onScreen,
}: {
  id: SessionId;
  state: SessionState;
  onScreen: boolean;
}) {
  return (
    <div
      style={{ '--ink': `var(--${id})` } as CSSProperties}
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-lg border px-3 py-2 font-mono transition-[background,border-color] max-md:px-2',
        onScreen ? 'border-[rgba(var(--ink),0.55)]' : 'border-[rgba(var(--you),0.12)]',
        state === 'speaking' && 'bg-[rgba(var(--ink),0.12)]',
      )}
    >
      <span className="flex items-center justify-between text-[0.8rem] font-semibold text-[rgb(var(--ink))]">
        {id}
        {onScreen && <Mic className="size-3" />}
      </span>
      <span
        className={cn(
          'text-[0.65rem] whitespace-nowrap',
          state === 'speaking' ? 'text-[rgb(var(--ink))]' : 'text-fg-secondary',
          (state === 'working' || state === 'done') && 'text-fg-tertiary',
        )}
      >
        {sessionLabel(state)}
      </span>
    </div>
  );
}

/** The words, decoding as they are said. */
function Caption({ caption, spoken }: Snapshot) {
  const text = caption?.words.map((w) => w.text).join(' ');
  return (
    <div
      aria-hidden="true"
      className="mt-2 mb-4 min-h-[2.6rem] font-mono text-[0.8rem] leading-[1.6] max-md:min-h-[5.2rem]"
    >
      {caption ? (
        <p
          key={text}
          style={{ color: caption.speaker === 'you' ? 'rgb(var(--you))' : 'var(--text-secondary)' }}
          className={cn(caption.speaker === 'you' && 'italic')}
        >
          {caption.words.map((word, i) => (
            <Word key={i} word={word} speaker={caption.speaker} said={i < spoken} />
          ))}
        </p>
      ) : (
        <p className="text-fg-tertiary">
          All three are working. Nobody is talking yet.
        </p>
      )}
    </div>
  );
}

function Word({
  word,
  speaker,
  said,
}: {
  word: Block['words'][number];
  speaker: Block['speaker'];
  said: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const before = useRef<boolean | null>(null);

  // The text is written by the decode, so React leaves the span empty
  useEffect(() => {
    const el = ref.current!;
    const fresh = before.current === null;
    before.current = said;
    if (!said) setIdle(el, word.text);
    else if (fresh || stillness()) el.textContent = word.text;
    else return scramble(el, word.text, { duration: 240 });
  }, [said, word.text]);

  return (
    <>
      <span
        ref={ref}
        className="whitespace-nowrap"
        style={word.announce ? { color: `rgb(var(--${speaker}))` } : undefined}
      />{' '}
    </>
  );
}

/** Counts quarter seconds while `running`, the rate Parley's band redraws at. */
function useTicks(running: boolean) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setTick(0);
    if (!running || stillness()) return;
    const timer = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(timer);
  }, [running]);
  return tick;
}

/** One mark and its space. Fallback fonts draw these glyphs at their own widths. */
const CELL = 'inline-block w-[2.4ch] text-[0.83em]';

const SPARKLE = ['·', '✢', '✳', '✶', '✻', '✽'];

/** The foot of a Claude Code session: Parley's band, the prompt, the mode line. */
function ClaudeCode({ mode, elapsed, screen, typed, busy }: Snapshot) {
  const tick = useTicks(busy);
  return (
    <div
      aria-hidden="true"
      className={cn(
        // Text sits on the bottom edge, so a long message grows into the spare line
        'flex min-h-[8.1rem] flex-col justify-end rounded-lg border border-[rgba(var(--you),0.12)] bg-[var(--cc-bg)] px-3 py-2.5 font-mono text-[0.75rem] leading-[1.35rem] text-[var(--cc-text)] max-md:min-h-[8.2rem] max-md:px-2.5 max-md:text-[0.7rem]',
        CLAUDE_CODE_THEME,
      )}
    >
      {busy && (
        <div className="text-[var(--cc-claude)]">
          <span className={CELL}>{SPARKLE[tick % SPARKLE.length]}</span>Cogitating…
        </div>
      )}
      <ParleyBand mode={mode} elapsed={elapsed} />
      <div className="mt-1 flex items-center gap-2 text-[0.65rem] leading-none text-[var(--cc-dim)]">
        <span className="h-px flex-1 bg-current opacity-60" />
        {screen}
        <span className="h-px w-3 bg-current opacity-60" />
      </div>
      <div className="flex py-0.5">
        <span className="w-[2ch] shrink-0">❯</span>
        <span>
          {typed}
          <span className="bg-[var(--cc-text)] text-[var(--cc-bg)]">{typed ? ' ' : 'T'}</span>
          {!typed && <span className="text-[var(--cc-dim)]">ry "fix lint errors"</span>}
        </span>
      </div>
      <div className="h-px bg-[var(--cc-dim)] opacity-60" />
      <div className="mt-0.5 pl-[2ch] whitespace-nowrap">
        <span className="text-[var(--cc-warning)]">⏵⏵ auto mode on</span>{' '}
        <span className="text-[var(--cc-dim)]">(shift+tab to cycle)</span>
      </div>
    </div>
  );
}

// Claude Code's own dark and light theme colors
const CLAUDE_CODE_THEME =
  '[--cc-bg:#181818] [--cc-claude:rgb(215,119,87)] [--cc-dim:rgb(153,153,153)] [--cc-error:rgb(255,107,128)] [--cc-permission:rgb(177,185,249)] [--cc-text:#e6e6e6] [--cc-warning:rgb(255,193,7)] warm:[--cc-bg:#fff] warm:[--cc-claude:rgb(190,90,55)] warm:[--cc-dim:rgb(102,102,102)] warm:[--cc-error:rgb(171,43,63)] warm:[--cc-permission:rgb(87,105,247)] warm:[--cc-text:#1a1a1a] warm:[--cc-warning:rgb(150,108,30)]';

const TURNING = ['◐', '◓', '◑', '◒'];

/** The band Parley's Claude Code mod draws, as `claude_mod/hooks/register.tsx` draws it. */
function ParleyBand({ mode, elapsed }: Pick<Snapshot, 'mode' | 'elapsed'>) {
  const live = mode === 'listening' || mode === 'sending';
  const tick = useTicks(live);
  if (mode !== 'speaking' && !live) {
    return (
      <div className="whitespace-nowrap">
        <span className="text-[var(--cc-dim)]">
          <span className={CELL}>○</span>parley{'\u00a0 '}say{' '}
        </span>
        <i>okay computer</i>
      </div>
    );
  }
  const { mark, color, phrase, does } = {
    speaking: { mark: '♪', color: 'permission', phrase: 'stop talking', does: 'skips' },
    listening: { mark: '●', color: 'error', phrase: 'send it', does: 'sends' },
    sending: { mark: TURNING[tick % 4], color: 'warning', phrase: '', does: '' },
  }[mode];
  return (
    <div className="whitespace-nowrap">
      <span style={{ color: `var(--cc-${color})` }}>
        <span className={cn(CELL, mode === 'listening' && tick % 4 >= 2 && 'opacity-50')}>
          {mark}
        </span>
        <b className="text-[var(--cc-text)]">parley</b> {mode}
      </span>
      <span className="text-[var(--cc-dim)]">
        {mode === 'listening' &&
          ` ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`}
        {'\u00a0 '}
        <i className="text-[var(--cc-text)]">{phrase}</i> {does}
      </span>
    </div>
  );
}
