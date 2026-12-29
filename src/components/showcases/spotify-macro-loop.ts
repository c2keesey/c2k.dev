import { SONGS, passing, type FolderId, type Song } from './spotify-macro-library';
import { StepLoop } from './step-loop';

export interface Step {
  kind: 'arrive' | 'listen' | 'score' | 'settle';
  seconds: number;
  index: number;
  song: Song;
  into: FolderId[];
}

interface Filing {
  folder: FolderId;
  /** The other folder the same song went to */
  also?: FolderId;
}

const STEPS: Step[] = [{ kind: 'arrive', seconds: 2.8, index: 0, song: SONGS[0], into: [] }];
SONGS.forEach((song, index) => {
  STEPS.push(
    { song, index, kind: 'listen', seconds: 3, into: [] },
    { song, index, kind: 'score', seconds: 2.6, into: [] },
    { song, index, kind: 'settle', seconds: 3.2, into: passing(song.scores) },
  );
});

export class SorterLoop extends StepLoop<Step> {
  filed: Filing[] = [];

  constructor() {
    super(STEPS, ({ index, kind, into }) => {
      if (kind !== 'settle') return;
      // Replaying the same batch shouldn't add duplicate songs.
      if (index === SONGS.length - 1) {
        this.filed = [];
        return;
      }
      for (const folder of into) {
        this.filed.push({ folder, also: into.find((f) => f !== folder) });
      }
    });
  }
}
