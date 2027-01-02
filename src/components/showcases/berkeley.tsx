import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { run, shuffled, type Cycle } from './berkeley-cpu';
import { Datapath } from './berkeley-datapath';
import { PauseToggle, stillness } from './demo-kit';
import {
  GlassTabs,
  ShowcaseCaption,
  ShowcaseHeader,
  ShowcaseLabel,
  ShowcaseScreen,
  ShowcaseShell,
  ShowcaseTitle,
} from './kit';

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
const SPEEDS = { slow: 1, fast: 24 };
type Speed = keyof typeof SPEEDS;

/** How long the sorted numbers stay up before the next run, ms */
const REST = 2600;

/** Runs the processor over and over, on new numbers each time */
function useProcessor(speed: Speed, paused: boolean) {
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
    if (paused) return;
    if (done) {
      const timer = setTimeout(shuffle, REST);
      return () => clearTimeout(timer);
    }
    const timer = setInterval(step, 1000 / SPEEDS[speed]);
    return () => clearInterval(timer);
  }, [speed, paused, done]);

  return { cycle, done, step: done ? shuffle : step, shuffle };
}

export function BerkeleyShowcase() {
  const [speed, setSpeed] = useState<Speed>('slow');
  const [paused, setPaused] = useState(stillness);
  const { cycle, done, step, shuffle } = useProcessor(speed, paused);

  return (
    <ShowcaseShell
      tint="253, 181, 21"
      className="warm:[--tint-ink:138,90,0]!"
      cardClassName="border-[rgba(253,181,21,0.22)] bg-[rgba(0,50,98,0.5)] warm:border-[rgba(0,50,98,0.35)] warm:bg-[#f3f8fd]"
    >
      <ShowcaseHeader name="UC Berkeley" badge="2018–2022" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={() => setPaused(!paused)} />}>
        B.S. Electrical Engineering & Computer Science
      </ShowcaseTitle>
      <ShowcaseCaption className="min-h-[4.5em]">
        {done
          ? `Sorted in ${cycle.count} cycles.`
          : 'The coolest thing I made there was a RISC-V processor in my integrated circuits class. This is its design, running a sort.'}
      </ShowcaseCaption>

      <ShowcaseScreen className="-mx-4 bg-[#04182c] font-mono">
        <Datapath cycle={cycle} done={done} smooth={speed === 'slow'} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(var(--tint),0.12)] px-3 py-2 text-label text-fg-tertiary">
          <span className="tabular-nums">Cycle {cycle.count}</span>
          <span className="flex items-center gap-2">
            <GlassTabs
              label="Speed"
              options={[
                { id: 'slow', name: 'Slow' },
                { id: 'fast', name: 'Fast' },
              ]}
              value={speed}
              onPick={(next) => {
                setSpeed(next);
                setPaused(false);
              }}
            />
            <Button
              variant="glass"
              size="card"
              onClick={() => {
                setPaused(true);
                step();
              }}
            >
              Step
            </Button>
            <Button variant="glass" size="card" onClick={shuffle}>
              Shuffle
            </Button>
          </span>
        </div>
      </ShowcaseScreen>

      <ShowcaseLabel className="mt-4">Notable classes</ShowcaseLabel>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-body leading-[1.3] text-fg-secondary">
        {CLASSES.map(({ code, name }) => (
          <li key={code}>
            {name}
            <span className="block font-mono text-label text-fg-tertiary">{code}</span>
          </li>
        ))}
      </ul>
    </ShowcaseShell>
  );
}
