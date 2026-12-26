import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Mic, Volume2, VolumeX } from 'lucide-react';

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

const AGENTS: Record<SessionId, string> = {
  checkout: 'Claude Code',
  search: 'Codex',
  docs: 'Claude Code',
};

// One color per voice, "r, g, b", shared by the buttons, the words and the canvas
const INKS =
  '[--checkout:96,165,250] [--docs:232,121,249] [--search:251,146,60] [--you:228,228,231] warm:[--checkout:29,78,216] warm:[--docs:162,28,175] warm:[--search:180,70,10] warm:[--you:44,37,32]';

const stillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ParleyShowcase() {
  const [loop] = useState(() => new ParleyLoop());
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
    // The first reply lands by itself, to show what the line does
    const opening = stillness()
      ? undefined
      : setTimeout(() => {
          if (loop.mode === 'idle' && !loop.said.length) loop.land('checkout');
        }, 900);
    return () => {
      clearTimeout(opening);
      document.removeEventListener('visibilitychange', onVisibility);
      loop.dispose();
    };
  }, [loop]);

  return (
    <ShowcaseShell tint="59, 130, 246" className={INKS}>
      <ShowcaseHeader name="Parley" badge="open source" />
      <div className="mb-4 flex items-center justify-between gap-4">
        <ShowcaseTagline className="mb-0">
          Three agents, one voice at a time.
        </ShowcaseTagline>
        <SoundToggle sound={state.sound} onClick={() => loop.toggleSound()} />
      </div>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Agent sessions">
        {SESSION_IDS.map((id) => (
          <SessionButton
            key={id}
            id={id}
            state={state.sessions[id]}
            onScreen={state.screen === id}
            onClick={() => loop.land(id)}
          />
        ))}
      </div>

      <canvas
        ref={canvas}
        aria-hidden="true"
        className="mt-3 block h-[118px] w-full [mask-image:linear-gradient(90deg,transparent,#000_7%,#000_93%,transparent)]"
      />

      <Caption {...state} />
      <Band {...state} loop={loop} />

      <ShowcaseFooter className="mt-4">
        <span className="text-[0.7rem] text-fg-tertiary">
          A recorded demo. Your microphone stays off.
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

function sessionLabel(state: SessionState) {
  if (state === 'idle') return 'finish its task';
  if (state === 1) return 'next up';
  if (typeof state === 'number') return state === 2 ? '2nd in line' : '3rd in line';
  return state;
}

function SessionButton({
  id,
  state,
  onScreen,
  onClick,
}: {
  id: SessionId;
  state: SessionState;
  onScreen: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="none"
      type="button"
      onClick={onClick}
      style={{ '--ink': `var(--${id})` } as CSSProperties}
      className={cn(
        'flex min-w-0 flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left font-mono transition-[background,border-color] hover:bg-[rgba(var(--ink),0.08)] max-md:px-2',
        onScreen ? 'border-[rgba(var(--ink),0.55)]' : 'border-[rgba(var(--you),0.12)]',
        state === 'speaking' && 'bg-[rgba(var(--ink),0.12)]',
        FOCUS,
      )}
    >
      <span className="flex w-full items-center justify-between text-[0.8rem] font-semibold text-[rgb(var(--ink))]">
        {id}
        {onScreen && <Mic className="size-3" role="img" aria-label="hears you" />}
      </span>
      <span className="text-[0.65rem] text-fg-tertiary">{AGENTS[id]}</span>
      <span
        className={cn(
          'text-[0.65rem] whitespace-nowrap',
          state === 'speaking' ? 'text-[rgb(var(--ink))]' : 'text-fg-secondary',
        )}
      >
        {sessionLabel(state)}
      </span>
    </Button>
  );
}

/** The words, decoding as they are said. */
function Caption({ caption, spoken, mode, screen }: Snapshot) {
  const text = caption?.words.map((w) => w.text).join(' ');
  return (
    <div className="mt-2 mb-4 min-h-[2.6rem] font-mono text-[0.8rem] leading-[1.6] max-md:min-h-[5.2rem]">
      {caption ? (
        <p
          key={text}
          aria-hidden="true"
          style={{ color: caption.speaker === 'you' ? 'rgb(var(--you))' : 'var(--text-secondary)' }}
          className={cn(caption.speaker === 'you' && 'italic')}
        >
          {caption.words.map((word, i) => (
            <Word key={i} word={word} speaker={caption.speaker} said={i < spoken} />
          ))}
        </p>
      ) : (
        <p className="text-fg-tertiary">
          All quiet. Finish a task to hear its reply, or say “okay computer” to talk to {screen}.
        </p>
      )}
      <span className="sr-only" aria-live="polite">
        {caption && `${caption.speaker === 'you' ? 'You: ' : ''}${text}`}
        {mode === 'sending' && ` Sent to ${screen}.`}
      </span>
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

const MARKS: Record<Snapshot['mode'], { mark: string; label: string; color?: string }> = {
  idle: { mark: '○', label: 'ready' },
  speaking: { mark: '♪', label: 'speaking', color: 'rgb(var(--checkout))' },
  waking: { mark: '○', label: 'ready' },
  stopping: { mark: '○', label: 'ready' },
  listening: { mark: '●', label: 'listening', color: 'var(--red)' },
  sending: { mark: '◑', label: 'sending', color: 'var(--orange)' },
};

/** Parley's status band, and under it the phrases it answers to. */
function Band({
  mode,
  elapsed,
  screen,
  canWake,
  canStop,
  canSend,
  canScratch,
  loop,
}: Snapshot & { loop: ParleyLoop }) {
  const { mark, label, color } = MARKS[mode];
  const dictating = mode === 'listening' || mode === 'sending';
  return (
    <div className="border-t border-[rgba(var(--you),0.12)] pt-3">
      <div className="mb-2 flex items-baseline justify-between gap-3 font-mono text-[0.75rem]">
        <span className="whitespace-nowrap">
          <span style={{ color }} className={cn(!color && 'text-fg-tertiary')}>
            {mark}
          </span>{' '}
          <b className="font-semibold">parley</b>{' '}
          <span style={{ color }} className={cn(!color && 'text-fg-tertiary')}>
            {label}
          </span>
          {mode === 'listening' && (
            <span className="text-fg-tertiary">
              {' '}
              {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
            </span>
          )}
        </span>
        <span className="text-fg-tertiary">
          sends to <span style={{ color: `rgb(var(--${screen}))` }}>{screen}</span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Voice commands">
        <Phrase
          phrase={dictating ? 'send it' : 'okay computer'}
          does={dictating ? 'sends your message' : 'starts your answer'}
          ready={dictating ? canSend : canWake}
          onClick={() => (dictating ? loop.send() : loop.wake())}
        />
        <Phrase
          phrase={dictating ? 'scratch that' : 'stop talking'}
          does={dictating ? 'drops it' : 'skips this reply'}
          ready={dictating ? canScratch : canStop}
          onClick={() => (dictating ? loop.scratch() : loop.stop())}
        />
      </div>
    </div>
  );
}

/** `aria-disabled` rather than `disabled`, so the keyboard keeps its place. */
function Phrase({
  phrase,
  does,
  ready,
  onClick,
}: {
  phrase: string;
  does: string;
  ready: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="none"
      type="button"
      aria-disabled={!ready}
      onClick={onClick}
      className={cn(
        'flex flex-col items-start gap-0.5 rounded-lg border border-[rgba(var(--you),0.3)] px-3 py-2 text-left transition-[background,border-color,opacity] aria-disabled:cursor-default aria-disabled:opacity-40',
        ready && 'hover:bg-[rgba(var(--you),0.08)]',
        FOCUS,
      )}
    >
      <span className="font-mono text-[0.85rem] italic">“{phrase}”</span>
      <span className="text-[0.7rem] text-fg-tertiary">{does}</span>
    </Button>
  );
}
