import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { COUNT, print, PROGRAM, run, shuffled, type Cycle, type Flight } from './berkeley-cpu';
import { ShowcaseHeader, ShowcaseShell, ShowcaseTagline, ShowcaseText } from './kit';

const CLASSES = [
  { code: 'EECS 151', name: 'Integrated circuits' },
  { code: 'CS 162', name: 'Operating systems' },
  { code: 'CS 161', name: 'Computer security' },
  { code: 'CS 188', name: 'Artificial intelligence' },
  { code: 'CS 170', name: 'Algorithms' },
  { code: 'CS 61C', name: 'Machine structures' },
  { code: 'PHILOS 107', name: 'Moral psychology' },
  { code: 'TIBETAN C114', name: 'Tibetan Buddhism' },
];

/** Clock cycles a second */
const SPEEDS = { Pause: 0, Slow: 1.5, Fast: 24 };
type Speed = keyof typeof SPEEDS;

/** How long the sorted numbers stay up before the next run, ms */
const REST = 2600;

/** Runs the processor over and over, on new numbers each time */
function useProcessor(speed: Speed) {
  const program = useRef<Generator<Cycle, void>>(undefined);
  const [cycle, setCycle] = useState<Cycle>(() => {
    program.current = run(shuffled());
    return program.current.next().value!;
  });
  const [done, setDone] = useState(false);

  const shuffle = () => {
    program.current = run(shuffled());
    setCycle(program.current.next().value!);
    setDone(false);
  };

  useEffect(() => {
    if (!SPEEDS[speed]) return;
    if (done) {
      const timer = setTimeout(shuffle, REST);
      return () => clearTimeout(timer);
    }
    const timer = setInterval(() => {
      const { value } = program.current!.next();
      if (value) setCycle(value);
      else setDone(true);
    }, 1000 / SPEEDS[speed]);
    return () => clearInterval(timer);
  }, [speed, done]);

  return { cycle, done, shuffle };
}

function Processor() {
  const [speed, setSpeed] = useState<Speed>(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Pause' : 'Fast',
  );
  const { cycle, done, shuffle } = useProcessor(speed);
  const { access } = cycle;

  return (
    <div
      data-lit
      className="mb-4 overflow-hidden rounded-lg border border-[rgba(253,181,21,0.2)] bg-[#04182c] font-mono text-foreground"
    >
      <div
        role="img"
        aria-label="Sixteen numbers in memory, drawn as bars, being sorted"
        className="flex h-[84px] items-end gap-[3px] px-3 pt-3"
      >
        {cycle.numbers.map((n, i) => (
          <span
            key={i}
            style={{ height: `${(n / COUNT) * 100}%` }}
            data-on={!done && access?.at === i}
            className={cn(
              'flex-1 rounded-t-[1px] bg-(--gold) opacity-45 data-[on=true]:opacity-100',
              done && 'opacity-90 transition-opacity duration-500',
              !done && access?.at === i && !access.write && 'bg-foreground',
            )}
          />
        ))}
      </div>

      <div className="border-t border-[rgba(253,181,21,0.2)] px-3 pt-2.5 pb-1">
        <Pipeline cycle={cycle} done={done} smooth={speed === 'Slow'} />
      </div>

      <div className="flex items-center justify-between border-t border-[rgba(253,181,21,0.12)] px-3 py-2 text-[0.65rem] text-fg-tertiary">
        <span className="tabular-nums">Cycle {cycle.count}</span>
        <span className="flex gap-3">
          {(Object.keys(SPEEDS) as Speed[]).map((name) => (
            <Button
              key={name}
              variant="ghost"
              size="none"
              aria-pressed={speed === name}
              onClick={() => setSpeed(name)}
              className="transition-colors hover:text-foreground aria-pressed:text-(--gold)"
            >
              {name}
            </Button>
          ))}
          <Button variant="ghost" size="none" onClick={shuffle} className="transition-colors hover:text-foreground">
            Shuffle
          </Button>
        </span>
      </div>
    </div>
  );
}

const STAGES = ['Fetch', 'Execute', 'Memory'] as const;

/** The three stages, each with the instruction it is on, and the two shortcuts between them */
function Pipeline({ cycle, done, smooth }: { cycle: Cycle; done: boolean; smooth: boolean }) {
  const { fetch, execute, memory, taken, forwarded } = cycle;
  const flights = done
    ? []
    : [fetch, execute, memory].flatMap((flight, stage) => (flight ? [{ ...flight, stage }] : []));
  return (
    <div aria-hidden="true" className="relative">
      <div className="grid grid-cols-3 gap-2">
        {STAGES.map((name) => (
          <div key={name} className="h-[46px] rounded-sm border border-[rgba(253,181,21,0.22)] px-1.5 pt-1 text-[0.6rem] text-fg-tertiary">
            {name}
          </div>
        ))}
      </div>
      {flights
        .sort((a, b) => a.id - b.id)
        .map(({ id, line, stage }: Flight & { stage: number }) => (
          <span
            key={id}
            style={{ left: `calc(${stage} * (100% + 8px) / 3 + 7px)` }}
            className={cn(
              'absolute top-[23px] text-[0.625rem] whitespace-nowrap',
              stage === 1 ? 'text-(--gold)' : 'text-fg-secondary',
              stage === 0 && taken && 'text-fg-tertiary line-through',
              smooth && 'transition-[left,color] duration-300 ease-snap',
            )}
          >
            {print(PROGRAM[line])}
          </span>
        ))}
      <svg viewBox="0 0 318 24" className="mt-0.5 block w-full overflow-visible">
        <Shortcut from={148} to={51} on={!done && taken} label="branch" />
        <Shortcut from={267} to={170} on={!done && forwarded} label="forward" />
      </svg>
    </div>
  );
}

/** A wire back to the stage before */
function Shortcut({ from, to, on, label }: { from: number; to: number; on: boolean; label: string }) {
  return (
    <g data-on={on} className="group/wire opacity-35 data-[on=true]:opacity-100">
      <path
        d={`M${from} 0V11H${to}V2M${to - 3} 5L${to} 1.5L${to + 3} 5`}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-foreground group-data-[on=true]/wire:stroke-(--gold)"
      />
      <text
        x={(from + to) / 2}
        y="21"
        textAnchor="middle"
        className="fill-foreground text-[9px] group-data-[on=true]/wire:fill-(--gold)"
      >
        {label}
      </text>
    </g>
  );
}

export function BerkeleyShowcase() {
  return (
    <ShowcaseShell
      tint="253, 181, 21"
      cardClassName="border-[rgba(253,181,21,0.22)] bg-[rgba(0,50,98,0.5)] warm:border-[rgba(0,50,98,0.35)] warm:bg-[#f3f8fd]"
    >
      <ShowcaseHeader
        name="UC Berkeley"
        nameClassName="text-(--gold)"
        badge="2018–2022"
        badgeClassName="text-(--gold)"
      />
      <ShowcaseTagline className="text-balance">B.S. Electrical Engineering & Computer Science</ShowcaseTagline>
      <ShowcaseText>
        The coolest thing I made there was a RISC-V processor, with a partner, in my integrated
        circuits class. Here’s how it sorts 16 numbers.
      </ShowcaseText>
      <Processor />
      <h3 className="mb-1.5 text-[0.8rem] font-semibold text-fg-secondary">Notable classes</h3>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[0.75rem] leading-[1.3] text-fg-secondary">
        {CLASSES.map(({ code, name }) => (
          <li key={code}>
            {name}
            <span className="block font-mono text-[0.6rem] text-fg-tertiary">{code}</span>
          </li>
        ))}
      </ul>
    </ShowcaseShell>
  );
}
