import { MORNINGS, nearest, passing, type FolderId, type Song } from './spotify-macro-library';

// The clock behind the demo: one morning's sort, step by step, then the next
// morning's. The canvas reads `step` and `at` every frame; React reads the
// snapshot, which changes once a step.

export type StepKind =
  /** The day's likes land in New */
  | 'arrive'
  /** One song is read: label, tags, sound */
  | 'listen'
  /** Every folder scores it */
  | 'score'
  /** What the scores mean: filed, or held outside the nearest folder */
  | 'settle'
  /** The held song is placed by hand */
  | 'hand'
  | 'rest';

export interface Step {
  kind: StepKind;
  seconds: number;
  /** Position in the morning, and the song there */
  index: number;
  song: Song;
  /** Folders the song goes into during this step */
  into: FolderId[];
}

/** One song put in one folder. */
export interface Filing {
  folder: FolderId;
  byHand: boolean;
  /** The other folder the same song went to */
  also?: FolderId;
}

const HELD = 2;

const STEPS: Step[][] = MORNINGS.map((songs) => {
  const steps: Step[] = [{ kind: 'arrive', seconds: 2.8, index: 0, song: songs[0], into: [] }];
  songs.forEach((song, index) => {
    const at = { index, song };
    steps.push(
      { ...at, kind: 'listen', seconds: 3, into: [] },
      { ...at, kind: 'score', seconds: 2.6, into: [] },
      { ...at, kind: 'settle', seconds: 3.2, into: passing(song.scores) },
    );
    if (index === HELD) {
      steps.push({ ...at, kind: 'hand', seconds: 3.4, into: [nearest(song.scores)] });
    }
  });
  steps.push({ kind: 'rest', seconds: 1.4, index: songs.length, song: songs[3], into: [] });
  return steps;
});

export interface Snapshot {
  step: Step;
  /** What the step says about itself, for the line above the canvas */
  line: 'arrive' | 'listen' | 'score' | 'filed' | 'both' | 'held' | 'hand' | 'learned';
  paused: boolean;
}

function lineFor({ kind, index, into }: Step): Snapshot['line'] {
  if (kind === 'rest') return 'learned';
  if (kind !== 'settle') return kind;
  if (into.length === 0) return 'held';
  if (into.length > 1) return 'both';
  return index > HELD ? 'learned' : 'filed';
}

/** The folders fill up as the demo runs, so start them over now and then. */
const FULL = 90;

export class SorterLoop {
  /** Seconds into the current step */
  at = 0;
  /** Everything filed so far, oldest first */
  filed: Filing[] = [];

  private morning = 0;
  private position = 0;
  private paused = false;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = this.read();

  get step(): Step {
    return STEPS[this.morning][this.position];
  }

  /** How far through the current step, 0 to 1 */
  get progress(): number {
    return Math.min(1, this.at / this.step.seconds);
  }

  tick(seconds: number) {
    if (this.paused) return;
    this.at += seconds;
    if (this.at < this.step.seconds) return;
    this.at -= this.step.seconds;
    this.advance();
    this.emit();
  }

  togglePause() {
    this.paused = !this.paused;
    this.emit();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private advance() {
    const { kind, into } = this.step;
    for (const folder of into) {
      this.filed.push({ folder, byHand: kind === 'hand', also: into.find((f) => f !== folder) });
    }
    if (++this.position < STEPS[this.morning].length) return;
    this.position = 0;
    this.morning = (this.morning + 1) % STEPS.length;
    if (this.filed.length > FULL) this.filed = [];
  }

  private read(): Snapshot {
    return { step: this.step, line: lineFor(this.step), paused: this.paused };
  }

  private emit() {
    this.snapshot = this.read();
    for (const listener of this.listeners) listener();
  }
}
