import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { COLS, colOf, createMaze, isChoice, isDepthFirst, ROWS, rowOf } from './berkeley-maze';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
} from './kit';

/** How often the kids' choices were a depth-first search's while they looked for the gummy */
const KIDS = 96;
const STUDY = 'https://arxiv.org/abs/2005.02880';

/** Size of a cell in the drawing, and how long a step takes, ms */
const CELL = 30;
const STEP = 70;

const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

const middle = (cell: number) => [(colOf(cell) + 0.5) * CELL, (rowOf(cell) + 0.5) * CELL];

/** The sides of a cell that do not open */
function walls(cell: number, open: number[]): string {
  const [x, y] = [colOf(cell) * CELL, rowOf(cell) * CELL];
  return [
    open.includes(cell - 1) ? '' : `M${x} ${y}v${CELL}`,
    open.includes(cell + 1) ? '' : `M${x + CELL} ${y}v${CELL}`,
    open.includes(cell - COLS) ? '' : `M${x} ${y}h${CELL}`,
    open.includes(cell + COLS) ? '' : `M${x} ${y + CELL}h${CELL}`,
  ].join('');
}

/**
 * The lab's maze, seen from above and in the dark: walk it to find the gummy, and see how much
 * you searched like the algorithm the kids were compared with.
 */
function Maze() {
  const [maze, setMaze] = useState(createMaze);
  const [trail, setTrail] = useState([maze.start]);
  const [choices, setChoices] = useState({ made: 0, same: 0 });
  /** Where the hall leads next, while walking down one */
  const [ahead, setAhead] = useState<number | null>(null);
  const board = useRef<HTMLDivElement>(null);

  const here = trail[trail.length - 1];
  const found = here === maze.goal;
  const resting = ahead === null && !found;

  const restart = () => {
    const next = createMaze();
    setMaze(next);
    setTrail([next.start]);
    setChoices({ made: 0, same: 0 });
    setAhead(null);
  };

  /** Down a hall to its next fork or its end */
  useEffect(() => {
    if (ahead === null) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => {
      setTrail((was) => [...was, ahead]);
      const on = maze.open[ahead].find((cell) => cell !== here);
      setAhead(ahead === maze.goal || isChoice(maze, ahead) ? null : on!);
    }, still ? 0 : STEP);
    return () => clearTimeout(timer);
  }, [ahead, here, maze]);

  /** Whichever way out of here is nearest to that direction */
  const walk = (dx: number, dy: number) => {
    if (!resting) return;
    const toward = (cell: number) => (colOf(cell) - colOf(here)) * dx + (rowOf(cell) - rowOf(here)) * dy;
    const [to] = maze.open[here].filter((cell) => toward(cell) > 0).sort((a, b) => toward(b) - toward(a));
    if (to === undefined) return;
    if (isChoice(maze, here)) {
      const same = isDepthFirst(maze, trail, to);
      setChoices((was) => ({ made: was.made + 1, same: was.same + Number(same) }));
    }
    setAhead(to);
  };

  // The arrows work as soon as the card is open, wherever in it the focus is
  const latest = useRef(walk);
  latest.current = walk;
  useEffect(() => {
    const card = board.current!.closest<HTMLElement>('[role=dialog]') ?? board.current!;
    const press = (e: KeyboardEvent) => {
      const way = KEYS[e.key];
      if (!way || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      latest.current(...way);
    };
    card.addEventListener('keydown', press);
    return () => card.removeEventListener('keydown', press);
  }, []);

  const been = useMemo(() => new Set(trail), [trail]);
  const [x, y] = middle(here);
  const [gx, gy] = middle(maze.goal);
  const matched = choices.made ? Math.round((choices.same / choices.made) * 100) : 0;

  return (
    <>
      <div
        ref={board}
        tabIndex={0}
        role="group"
        aria-label="A maze with a gummy in it. Walk with the arrow keys."
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const cell = box.width / COLS;
          walk(e.clientX - box.x - (colOf(here) + 0.5) * cell, e.clientY - box.y - (rowOf(here) + 0.5) * cell);
        }}
        className="mb-3 cursor-pointer touch-manipulation outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-(--gold)"
      >
        <svg viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`} aria-hidden="true" className="block w-full overflow-visible">
          {maze.open.map((open, cell) => {
            const [cx, cy] = middle(cell);
            return (
              <g key={cell}>
                <circle cx={cx} cy={cy} r="1" className="fill-fg-faint" />
                <path
                  d={walls(cell, open)}
                  fill="none"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  data-seen={been.has(cell)}
                  data-over={found}
                  className="stroke-(--gold) opacity-0 transition-opacity duration-300 data-[over=true]:opacity-25 data-[seen=true]:opacity-80"
                />
              </g>
            );
          })}
          <polyline
            points={trail.map((cell) => middle(cell).join(' ')).join(' ')}
            fill="none"
            stroke="var(--gold)"
            strokeOpacity="0.35"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {resting &&
            maze.open[here].map((cell) => {
              const [dx, dy] = [colOf(cell) - colOf(here), rowOf(cell) - rowOf(here)];
              return (
                <path
                  key={cell}
                  d="M10 -3L13 0L10 3"
                  transform={`translate(${x} ${y}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
                  fill="none"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-foreground"
                />
              );
            })}
          {found && <Gummy x={gx} y={gy} />}
          {!found && (
            <circle
              r="5"
              style={{ transform: `translate(${x}px, ${y}px)`, transitionDuration: `${STEP}ms` }}
              className="fill-foreground transition-transform ease-linear motion-reduce:transition-none"
            />
          )}
        </svg>
      </div>

      <p role="status" className="mb-3 min-h-[3em] text-[0.8rem] leading-[1.5] text-fg-secondary">
        {found ? (
          <>
            You moved like a depth-first search {matched}% of the time. The kids in the study did {KIDS}%.
          </>
        ) : (
          <>
            There’s a gummy in here. Find it{' '}
            <span className="pointer-coarse:hidden">with the arrow keys, or by clicking where to go.</span>
            <span className="hidden pointer-coarse:inline">by tapping where to go.</span>
          </>
        )}
      </p>

      <ShowcaseFooter>
        <Button variant="link" size="none" className="text-[0.75rem]" onClick={restart}>
          New maze
        </Button>
        <ShowcaseLink href={STUDY} className="text-(--gold) hover:text-foreground">
          Read the study ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </>
  );
}

/** A gummy bear */
function Gummy({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="var(--red)">
      <g className="origin-center animate-in duration-300 ease-snap zoom-in-0 [transform-box:fill-box] motion-reduce:animate-none">
        <circle cx="-3.6" cy="-8.6" r="2" />
        <circle cx="3.6" cy="-8.6" r="2" />
        <circle cy="-5.4" r="4.4" />
        <ellipse cy="3" rx="5" ry="6" />
        <circle cx="-5" cy="0.6" r="2.1" />
        <circle cx="5" cy="0.6" r="2.1" />
        <circle cx="-3.4" cy="8.4" r="2.5" />
        <circle cx="3.4" cy="8.4" r="2.5" />
      </g>
    </g>
  );
}

export function BerkeleyShowcase() {
  return (
    <ShowcaseShell
      tint="253, 181, 21"
      cardClassName="border-[rgba(253,181,21,0.22)] bg-[rgba(0,50,98,0.5)] warm:border-[rgba(0,50,98,0.35)] warm:bg-[#f3f8fd]"
    >
      <ShowcaseHeader name="UC Berkeley" nameClassName="text-(--gold)" badge="2018–2022" badgeClassName="text-(--gold)" />
      <ShowcaseTagline className="text-balance">B.S. Electrical Engineering & Computer Science</ShowcaseTagline>
      <ShowcaseText>
        I was also a research assistant in the Cognitive Development & Learning Lab. We had kids
        explore a virtual maze and compared how they searched it with how algorithms do.
      </ShowcaseText>
      <Maze />
    </ShowcaseShell>
  );
}
