import { useEffect, useState, type ReactNode } from 'react';
import { Database, Zap } from 'lucide-react';

import { useHoverOrTap } from '@/hooks/use-hover-or-tap';
import { cn } from '@/lib/utils';
import { Decoded, PauseToggle, stillness } from './demo-kit';
import {
  GlassTabs,
  ShowcaseCaption,
  ShowcaseFacts,
  ShowcaseHeader,
  ShowcaseLabel,
  ShowcaseShell,
  ShowcaseTitle,
} from './kit';

type Agent = 'claude' | 'codex';

/** Claude Code calls a skill with a slash, Codex with a dollar sign. */
const AGENTS: Record<Agent, { name: string; sigil: string; intro: string }> = {
  claude: {
    name: 'Claude Code',
    sigil: '/',
    intro: 'One script sets up my shell, editor and shortcuts, and teaches Claude Code my commands.',
  },
  codex: { name: 'Codex', sigil: '$', intro: 'Codex gets the same commands and status line.' },
};
const AGENT_TABS = (Object.keys(AGENTS) as Agent[]).map((id) => ({ id, name: AGENTS[id].name }));

const COMMANDS = [
  { name: 'sync', does: 'get my latest settings', about: 'Pulls my latest settings, so all my machines are set up the same way.' },
  { name: 'mix', does: 'build a playlist', about: 'I describe a Spotify playlist and it picks the songs, then orders them by tempo and key.' },
  { name: 'build-iterate', does: 'try a few designs', about: 'Builds several working versions of an idea at once so I can pick one.' },
  { name: 'llm-council', does: 'get five opinions', about: 'Five advisors answer separately, review each other and settle on a verdict.' },
  { name: 'podscript', does: 'read a podcast', about: 'Gets the transcript of an episode so I can ask questions about it.' },
  { name: 'garmin', does: 'look up my runs', about: 'Reads my runs and rides from my Garmin watch.' },
  { name: 'wut', does: 'say it more simply', about: 'Explains the last thing again in simpler words. I can keep asking.' },
];

/* My week, for pacing: a weekend day counts half as much as a weekday */
const DAYS = [
  { name: 'Monday', weight: 1 },
  { name: 'Tuesday', weight: 1 },
  { name: 'Wednesday', weight: 1 },
  { name: 'Thursday', weight: 1 },
  { name: 'Friday', weight: 1 },
  { name: 'Saturday', weight: 0.5 },
  { name: 'Sunday', weight: 0.5 },
];
const WEEK = DAYS.reduce((sum, day) => sum + day.weight, 0);
/** Any earlier and the pace says nothing yet */
const START = 0.5;

/** Share of the weekly limit that is gone, % */
const USED = 30;
const CONTEXT = 34;

/** The day it is once this much of the week has been worked */
function dayAt(worked: number) {
  let end = 0;
  return DAYS.find((day) => worked <= (end += day.weight)) ?? DAYS[DAYS.length - 1];
}

/** The status line's own steps, for anything out of 100 */
function heat(percent: number) {
  if (percent >= 90) return 'text-(--hot)';
  if (percent >= 80) return 'text-(--warm)';
  if (percent >= 60) return 'text-(--gold)';
  return 'text-(--cool)';
}
/** A pace of 1.5× is as hot as it gets */
const paceHeat = (pace: number) => heat((pace / 1.5) * 100);

/* My Ghostty colors. It follows the computer between light and dark, and so does this. */
const GHOSTTY = cn(
  '[--term:#011116] [--text:#cccccc] [--dim:#66757f] [--rule:#16303a] [--pick:#0b2a31]',
  '[--cool:#2aea5e] [--gold:#c29a1b] [--warm:#e8732a] [--hot:#ff5a5a] [--machine:#00a941] [--name:#61d5ba] [--clay:#d97757] [--effort:#ffd700]',
  'warm:[--term:#e9f2ef] warm:[--text:#15333a] warm:[--dim:#5e7370] warm:[--rule:#c9dcd7] warm:[--pick:#d3e7e2]',
  'warm:[--cool:#0f7b58] warm:[--gold:#805b18] warm:[--warm:#a44716] warm:[--hot:#b2302d] warm:[--machine:#42665e] warm:[--name:#18708f] warm:[--clay:#a84a28] warm:[--effort:#805b18]',
);

interface Segment {
  text: ReactNode;
  about: string;
}

/** Four slanted cells, a quarter each. Drawn, since few fonts have the characters. */
function Gauge({ percent }: { percent: number }) {
  const filled = Math.round(percent / 25);
  return (
    <span className={cn('inline-flex gap-[0.15em] align-[0.02em]', heat(percent))}>
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn(
            'h-[0.55em] w-[0.75em] -skew-x-20 border',
            i < filled ? 'border-current bg-current' : 'border-(--dim)',
          )}
        />
      ))}
    </span>
  );
}

/** What each agent shows under the prompt, a row at a time. */
function statusLine(agent: Agent, pace: number): Segment[][] {
  const model: Segment =
    agent === 'claude'
      ? {
          text: (
            <>
              <span className="text-(--clay)">Opus 5.6</span> <span className="mx-[0.2ch] inline-block size-[0.55em] rotate-45 bg-(--effort) align-[0.08em]" />
            </>
          ),
          about: 'The model. The diamond fills in as I ask it to think harder.',
        }
      : { text: 'gpt-6-astra medium', about: 'The model and how hard I’ve asked it to think.' };
  const session: Segment = {
    text: <span className="text-(--name)">new-homepage_5af</span>,
    about: 'The name of this session, since I have several open at once.',
  };
  const changes: Segment = {
    text: (
      <>
        <span className="text-(--cool)">+128</span> <span className="text-(--hot)">-40</span>
      </>
    ),
    about: 'Lines added and removed.',
  };
  const context: Segment = {
    text: <b className={heat(CONTEXT)}>{CONTEXT}%</b>,
    about: 'How full the chat is. It turns red before the agent has to summarize and start over.',
  };
  const week: Segment = {
    text: (
      <>
        {agent === 'claude' ? (
          <b className="bg-(--clay) px-[0.5ch] text-(--term)">C</b>
        ) : (
          <span className="text-(--dim)">7d</span>
        )}{' '}
        <Gauge percent={USED} /> <b className={heat(USED)}>{USED}%</b>{' '}
        <b className={paceHeat(pace)}>⇡{pace.toFixed(1)}×</b>
      </>
    ),
    about: 'How much of my weekly limit I’ve used, and my pace. Above 1× I’ll run out early.',
  };
  const machine: Segment = {
    text: (
      <span className="text-(--machine)">
        <Zap aria-label="CPU" className="inline size-[0.9em] align-[-0.1em]" />
        42 <Database aria-label="Memory" className="inline size-[0.9em] align-[-0.1em]" />
        32
      </span>
    ),
    about: 'CPU and memory use, in percent.',
  };
  return agent === 'claude'
    ? [[model, session, changes], [context, week, machine]]
    : [[model, changes], [context, week, machine, session]];
}

/** How long the tour stays on each thing, and on the week, ms */
const STAY = 2800;
const SWEEP = 7000;
/** How long it leaves the week alone after somebody drags it, ms */
const HANDS_OFF = 6000;
/** Where the day rests, in days worked */
const TODAY = 2.6;

/**
 * Goes through everything on the card by itself: the intro (-1), each command, each part of the
 * status line, and then the week. Then the same for the other agent.
 */
function useTour(stops: number, held: boolean, onWeek: (worked: number) => void, onEnd: () => void) {
  const [at, setAt] = useState(-1);
  useEffect(() => {
    if (held) return;
    if (at < stops) {
      const timer = setTimeout(() => setAt(at + 1), STAY);
      return () => clearTimeout(timer);
    }
    let start: number | undefined;
    let frame = requestAnimationFrame(function sweep(now) {
      start ??= now;
      const t = Math.min((now - start) / SWEEP, 1);
      // Out to the start of the week, through to its end, and back to today
      const swing = TODAY + Math.sin(t * 2 * Math.PI) * -(t < 0.5 ? TODAY - START : WEEK - TODAY);
      onWeek(swing);
      if (t < 1) frame = requestAnimationFrame(sweep);
      else {
        setAt(-1);
        onEnd();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [at, stops, held]);
  return [at, setAt] as const;
}

export function DotfilesShowcase() {
  const [agent, setAgent] = useState<Agent>('claude');
  const [worked, setWorked] = useState(TODAY);
  const [paused, setPaused] = useState(stillness);
  const [dragged, setDragged] = useState(0);
  const { active, bind } = useHoverOrTap();

  const expected = (worked / WEEK) * 100;
  const pace = USED / expected;
  const rows = statusLine(agent, pace);
  const abouts = [...COMMANDS, ...rows.flat()].map((item) => item.about);
  const { sigil, intro } = AGENTS[agent];

  useEffect(() => {
    if (!dragged) return;
    const timer = setTimeout(() => setDragged(0), HANDS_OFF);
    return () => clearTimeout(timer);
  }, [dragged]);

  const [at, setAt] = useTour(
    abouts.length,
    paused || active !== null || dragged > 0,
    setWorked,
    () => setAgent((a) => (a === 'claude' ? 'codex' : 'claude')),
  );
  const lit = active ?? at;
  const typed = lit >= 0 && lit < COMMANDS.length ? COMMANDS[lit].name : '';
  const line =
    dragged > 0 || lit >= abouts.length
      ? pace > 1
        ? 'At this pace I’d run out before the week is over.'
        : 'At this pace my weekly limit lasts.'
      : (abouts[lit] ?? intro);

  /** Hover, focus and tap for one stop, lit when the tour is on it too */
  const stop = (i: number) => ({ ...bind(i), 'data-active': lit === i, 'aria-description': abouts[i] });

  return (
    <ShowcaseShell tint="168, 85, 247">
      <ShowcaseHeader name="Dotfiles" badge="tooling" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={() => setPaused(!paused)} />}>
        My commands and status line
      </ShowcaseTitle>
      <ShowcaseCaption>{line}</ShowcaseCaption>

      <GlassTabs
        label="Coding agent"
        options={AGENT_TABS}
        value={agent}
        onPick={(next) => {
          setAgent(next);
          setAt(-1);
        }}
        className="mb-3"
      />

      <div className={GHOSTTY}>
        <div className="overflow-hidden rounded-lg border border-(--rule) bg-(--term) font-mono text-data leading-[1.6] text-(--text)">
          <div className="px-2 pt-2.5">
            {COMMANDS.map(({ name, does }, i) => (
              <button
                key={name}
                type="button"
                {...stop(i)}
                className="grid w-full cursor-default grid-cols-[16ch_1fr] rounded-xs px-2 py-px text-left outline-none transition-[background] duration-200 focus-visible:bg-(--pick) data-[active=true]:bg-(--pick)"
              >
                <Decoded text={sigil + name} className="text-(--name)" />
                <span className="truncate text-(--dim)">{does}</span>
              </button>
            ))}
          </div>

          <div aria-hidden="true" className="mx-4 my-2.5 border-y border-(--rule) py-1">
            <span className="text-(--dim)">{agent === 'claude' ? '❯' : '›'}</span> {sigil}
            <Decoded text={typed} />
            <span className="animate-[blink_1s_step-end_infinite] motion-reduce:animate-none">▊</span>
          </div>

          <div className="px-3.5 pb-3">
            {rows.map((row, r) => (
              <div key={r} className="flex flex-wrap items-center">
                {row.map(({ text }, i) => (
                  <span key={i} className="flex whitespace-pre">
                    {i > 0 && <span className="text-(--dim)">│</span>}
                    <button
                      type="button"
                      {...stop(COMMANDS.length + (r ? rows[0].length : 0) + i)}
                      className="cursor-default rounded-xs px-[0.5ch] outline-none transition-[background] duration-200 focus-visible:bg-(--pick) data-[active=true]:bg-(--pick)"
                    >
                      {text}
                    </button>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <WeekPace
          worked={worked}
          expected={expected}
          onChange={(next) => {
            setWorked(next);
            setDragged(Date.now());
          }}
        />
      </div>

      <ShowcaseFacts
        made="2026"
        tech={['Zsh', 'tmux', 'Ghostty', 'Helix', 'Claude Code', 'Codex', 'Go']}
        links={[{ href: 'https://github.com/c2keesey/codex-statusline', name: 'Status line on GitHub' }]}
      />
    </ShowcaseShell>
  );
}

/**
 * The week, each day as wide as its share of the limit, so one bar holds both what is used and
 * what should be by now. Drag through it to see the pace change.
 */
function WeekPace({
  worked,
  expected,
  onChange,
}: {
  worked: number;
  expected: number;
  onChange: (worked: number) => void;
}) {
  const pace = USED / expected;
  const today = dayAt(worked).name;
  return (
    <div className="mt-4">
      <ShowcaseLabel>How it works out my pace</ShowcaseLabel>
      <div className="relative">
        <div aria-hidden="true" className="flex font-mono text-label text-fg-tertiary">
          {DAYS.map(({ name, weight }) => (
            <span
              key={name}
              style={{ flexGrow: weight }}
              className={cn('basis-0 pb-1 text-center', name === today && 'text-foreground')}
            >
              {name[0]}
            </span>
          ))}
        </div>
        <div aria-hidden="true" className="relative flex h-5 overflow-hidden rounded-xs border">
          <div
            style={{ width: `${USED}%` }}
            className={cn('absolute inset-y-0 left-0 bg-current opacity-45 transition-colors', paceHeat(pace))}
          />
          {DAYS.map(({ name, weight }) => (
            <span key={name} style={{ flexGrow: weight }} className="basis-0 not-first:border-l" />
          ))}
        </div>
        <input
          type="range"
          aria-label="Day of the week"
          aria-valuetext={`${today}, pace ${pace.toFixed(1)}×`}
          min={0}
          max={WEEK}
          step={0.05}
          value={worked}
          onChange={(e) => onChange(Math.max(START, Number(e.target.value)))}
          className="peer absolute inset-0 m-0 size-full cursor-ew-resize touch-pan-y appearance-none opacity-0 [&::-moz-range-thumb]:w-px [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-px [&::-webkit-slider-thumb]:appearance-none"
        />
        <span
          aria-hidden="true"
          style={{ left: `${expected}%` }}
          className="pointer-events-none absolute -bottom-1 h-7 w-0.5 -translate-x-1/2 rounded-full bg-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-purple"
        >
          <span className="absolute top-1/2 left-1/2 size-3 -translate-1/2 rounded-full border-2 border-foreground bg-background" />
        </span>
      </div>
      <p className="mt-2.5 font-mono text-data text-fg-tertiary">
        {USED}% used ÷ {Math.round(expected)}% of the week ={' '}
        <b className={paceHeat(pace)}>{pace.toFixed(1)}×</b>
      </p>
      <p className="mt-1 text-data text-fg-tertiary">
        Drag through the week. A weekend day counts half, because I work less then.
      </p>
    </div>
  );
}
