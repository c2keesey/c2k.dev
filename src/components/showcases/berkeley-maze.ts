export const COLS = 11;
export const ROWS = 6;

/** Cells are numbered along the rows. Each has the cells it opens onto. */
export interface Maze {
  open: number[][];
  start: number;
  /** Where the gummy is */
  goal: number;
}

export const colOf = (cell: number) => cell % COLS;
export const rowOf = (cell: number) => Math.floor(cell / COLS);

const pick = <T>(from: T[]) => from[Math.floor(Math.random() * from.length)];

function beside(cell: number): number[] {
  const [c, r] = [colOf(cell), rowOf(cell)];
  return [
    c > 0 ? cell - 1 : -1,
    c < COLS - 1 ? cell + 1 : -1,
    r > 0 ? cell - COLS : -1,
    r < ROWS - 1 ? cell + COLS : -1,
  ].filter((other) => other >= 0);
}

/** The cells between two, both ends included. There is only ever one way. */
function wayTo(open: number[][], from: number, to: number): number[] {
  const back = new Map([[from, from]]);
  const queue = [from];
  for (const cell of queue) {
    if (cell === to) break;
    for (const next of open[cell]) {
      if (back.has(next)) continue;
      back.set(next, cell);
      queue.push(next);
    }
  }
  const way = [to];
  while (way[0] !== from) way.unshift(back.get(way[0])!);
  return way;
}

/** Every cell can be reached and there are no loops. The gummy is at the far end of a dead end. */
export function createMaze(): Maze {
  const open: number[][] = Array.from({ length: COLS * ROWS }, () => []);
  const start = Math.floor(ROWS / 2) * COLS;
  const growing = [start];
  const reached = new Set(growing);
  while (growing.length) {
    // On from the newest cell makes halls, on from any makes forks
    const cell = Math.random() < 0.6 ? growing[growing.length - 1] : pick(growing);
    const next = pick(beside(cell).filter((other) => !reached.has(other)));
    if (next === undefined) {
      growing.splice(growing.indexOf(cell), 1);
      continue;
    }
    open[cell].push(next);
    open[next].push(cell);
    reached.add(next);
    growing.push(next);
  }
  const ends = open.flatMap((ways, cell) => (ways.length === 1 && cell !== start ? [cell] : []));
  const far = ends
    .map((cell) => ({ cell, steps: wayTo(open, start, cell).length }))
    .sort((a, b) => b.steps - a.steps);
  return { open, start, goal: pick(far.slice(0, 4)).cell };
}

/** Straight on down a hall there is nothing to choose */
export const isChoice = (maze: Maze, cell: number) => maze.open[cell].length !== 2;

/**
 * Whether a depth-first search could have made this move, as the study counted it: into a cell
 * it has not been in while there is one, and otherwise back toward the last fork it left open.
 */
export function isDepthFirst(maze: Maze, trail: number[], to: number): boolean {
  const been = new Set(trail);
  const at = trail[trail.length - 1];
  const isNew = (cell: number) => !been.has(cell);
  if (maze.open[at].some(isNew)) return isNew(to);
  const fork = trail.findLast((cell) => maze.open[cell].some(isNew));
  return fork === undefined || wayTo(maze.open, at, fork)[1] === to;
}
