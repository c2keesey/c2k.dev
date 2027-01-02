import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useCanvas } from '@/hooks/use-canvas';
import { scramble, setIdle } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { PauseToggle, stillness } from './demo-kit';
import { ShowcaseCaption, ShowcaseFacts, ShowcaseHeader, ShowcaseShell, ShowcaseTitle } from './kit';
import { ParleyLoop, type Snapshot, type Sound } from './parley-engine';
import { drawTrace, readInks } from './parley-trace';

// One color per voice, "r, g, b", shared by the words and the canvas
const INKS = '[--claude:96,165,250] [--you:228,228,231] warm:[--claude:29,78,216] warm:[--you:27,26,54]';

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
      <ShowcaseTitle
        controls={
          <>
            <SoundToggle sound={state.sound} onClick={() => loop.toggleSound()} />
            <PauseToggle paused={state.paused} onClick={() => loop.togglePause()} />
          </>
        }
      >
        Hands-free Claude Code while I do my laundry
      </ShowcaseTitle>
      <ShowcaseCaption aria-hidden="true">{NOW[state.mode]}</ShowcaseCaption>
      <p className="sr-only">
        In this recording I say “okay computer”, ask Claude Code to run the tests and say “send it”.
        Parley reads the answer aloud.
      </p>

      <canvas
        ref={canvas}
        aria-hidden="true"
        className="mt-2 block h-[104px] w-full [mask-image:linear-gradient(90deg,transparent,#000_10%)]"
      />

      <Caption {...state} />
      <ClaudeCode {...state} />

      <ShowcaseFacts
        made="2026"
        tech={['Python', 'Claude Code', 'Codex', 'OpenAI', 'whisper.cpp', 'tmux']}
        links={[{ href: 'https://github.com/c2keesey/parley', name: 'GitHub' }]}
        note="This is a recorded conversation."
      />
    </ShowcaseShell>
  );
}

/** What is happening, in a sentence. */
const NOW: Record<Snapshot['mode'], string> = {
  idle: 'I can talk to Claude Code without touching the keyboard.',
  waking: 'I say “okay computer” to start.',
  listening: 'I say what I want, then “send it.”',
  sending: 'Parley types it into the prompt for me.',
  working: 'Claude gets to work.',
  speaking: 'Parley reads the answer aloud.',
};

const SOUND_LABEL: Record<Sound, string> = {
  off: 'Listen',
  loading: 'Loading…',
  on: 'Mute',
  failed: 'Retry audio',
};

function SoundToggle({ sound, onClick }: { sound: Sound; onClick: () => void }) {
  const Icon = sound === 'on' ? Volume2 : VolumeX;
  return (
    <Button
      variant="glass"
      size="card"
      type="button"
      onClick={onClick}
      aria-pressed={sound === 'on'}
      // On a phone the title needs the room, so the icon stands alone
      aria-label={SOUND_LABEL[sound]}
      className="max-md:w-[30px] max-md:px-0"
    >
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="max-md:hidden">{SOUND_LABEL[sound]}</span>
    </Button>
  );
}

/** The words, decoding as they are said. */
function Caption({ caption, spoken }: Snapshot) {
  return (
    <div
      aria-hidden="true"
      className="mt-2 mb-4 min-h-[1.6em] font-mono text-body leading-[1.6] max-md:min-h-[4.8em]"
    >
      {caption && (
        <p
          key={caption.text}
          className={caption.speaker === 'you' ? 'text-[rgb(var(--you))] italic' : 'text-fg-secondary'}
        >
          {caption.clip.words.map(([word], i) => (
            <Word key={i} text={word} said={i < spoken} />
          ))}
        </p>
      )}
    </div>
  );
}

function Word({ text, said }: { text: string; said: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const before = useRef<boolean | null>(null);

  // The text is written by the decode, so React leaves the span empty
  useEffect(() => {
    const el = ref.current!;
    const fresh = before.current === null;
    before.current = said;
    if (!said) setIdle(el, text);
    else if (fresh || stillness()) el.textContent = text;
    else return scramble(el, text, { duration: 240 });
  }, [said, text]);

  return (
    <>
      <span ref={ref} className="whitespace-nowrap" />{' '}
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
function ClaudeCode({ mode, elapsed, typed }: Snapshot) {
  const busy = mode === 'working';
  const tick = useTicks(busy);
  return (
    <div
      aria-hidden="true"
      className={cn(
        // Text sits on the bottom edge, so a long message grows into the spare line
        'flex min-h-[8.4rem] flex-col justify-end rounded-lg border border-[rgba(var(--you),0.12)] bg-[var(--cc-bg)] px-3 py-2.5 font-mono text-[0.75rem] leading-[1.35rem] text-[var(--cc-text)] max-md:min-h-[8.4rem] max-md:px-2.5 max-md:text-[0.7rem]',
        CLAUDE_CODE_THEME,
      )}
    >
      {busy && (
        <div className="text-[var(--cc-claude)]">
          <span className={CELL}>{SPARKLE[tick % SPARKLE.length]}</span>Cogitating…
        </div>
      )}
      <ParleyBand mode={mode} elapsed={elapsed} />
      <div className="mt-1 flex items-center gap-2 text-label leading-none text-[var(--cc-dim)]">
        <span className="h-px flex-1 bg-current opacity-60" />
        checkout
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
