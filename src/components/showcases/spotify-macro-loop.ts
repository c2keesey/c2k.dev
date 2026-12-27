import { MORNINGS, nearest, passing, type FolderId, type Song } from './spotify-macro-library';
import { StepLoop } from './step-loop';

// One morning's sort, step by step, then the next morning's.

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

const STEPS: Step[] = MORNINGS.flatMap((songs) => {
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

/** What a step says about itself, for the line above the canvas. */
export type Line =
  | 'arrive'
  | 'listen'
  | 'score'
  | 'filed'
  | 'both'
  | 'held'
  | 'hand'
  | 'learned';

export function lineFor({ kind, index, into }: Step): Line {
  if (kind === 'rest') return 'learned';
  if (kind !== 'settle') return kind;
  if (into.length === 0) return 'held';
  if (into.length > 1) return 'both';
  return index > HELD ? 'learned' : 'filed';
}

/** The folders fill up as the demo runs, so start them over now and then. */
const FULL = 90;

export class SorterLoop extends StepLoop<Step> {
  /** Everything filed so far, oldest first */
  filed: Filing[] = [];

  constructor() {
    super(STEPS, ({ kind, into }) => {
      for (const folder of into) {
        this.filed.push({ folder, byHand: kind === 'hand', also: into.find((f) => f !== folder) });
      }
      if (kind === 'rest' && this.filed.length > FULL) this.filed = [];
    });
  }
}
