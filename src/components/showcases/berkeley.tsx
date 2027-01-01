import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { run, shuffled, type Cycle } from './berkeley-cpu';
import { Datapath } from './berkeley-datapath';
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
const SPEEDS = { Pause: 0, Slow: 1, Fast: 24 };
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

  const step = () => {
    const { value } = program.current!.next();
    if (value) setCycle(value);
    else setDone(true);
  };

  useEffect(() => {
    if (!SPEEDS[speed]) return;
    if (done) {
      const timer = setTimeout(shuffle, REST);
      return () => clearTimeout(timer);
    }
    const timer = setInterval(step, 1000 / SPEEDS[speed]);
    return () => clearInterval(timer);
  }, [speed, done]);

  return { cycle, done, step: done ? shuffle : step, shuffle };
}

function Processor() {
  const [speed, setSpeed] = useState<Speed>(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Pause' : 'Slow',
  );
  const { cycle, done, step, shuffle } = useProcessor(speed);

  return (
    <div
      data-lit
      className="-mx-4 mb-4 overflow-hidden rounded-lg border border-[rgba(253,181,21,0.2)] bg-[#04182c] font-mono text-foreground"
    >
      <Datapath cycle={cycle} done={done} smooth={speed !== 'Fast'} />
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
          <Button
            variant="ghost"
            size="none"
            onClick={() => {
              setSpeed('Pause');
              step();
            }}
            className="transition-colors hover:text-foreground"
          >
            Step
          </Button>
          <Button variant="ghost" size="none" onClick={shuffle} className="transition-colors hover:text-foreground">
            Shuffle
          </Button>
        </span>
      </div>
    </div>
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
        The coolest thing I made there was a RISC-V processor in my integrated
        circuits class. This is its design, running a sort.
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
