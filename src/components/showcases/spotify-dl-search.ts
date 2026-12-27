import { StepLoop } from './step-loop';

// Two searches, each with the impostors spotify-dl turns away. The songs are
// made up. The verdicts are not: spotify-dl's own resolver was run on these
// titles, artists and lengths, and it refused and approved the same ones.

/** What a match must get right, in the order the record's rings check it. */
export const CHECKS = ['artist', 'length', 'version', 'title'] as const;
export type Check = (typeof CHECKS)[number];

export interface Track {
  title: string;
  artist: string;
  seconds: number;
}

export interface Candidate extends Track {
  /** The first check it fails; the real one fails none */
  stops?: Check;
  /** Why, in a word or two */
  verdict: string;
  /** Why, in a sentence */
  line: string;
}

export interface Search {
  wanted: Track;
  playlist: string;
  found: Candidate[];
}

const REAL = { verdict: 'match', line: 'Everything lines up. This is the one.' };

const SEARCHES: Search[] = [
  {
    wanted: { title: 'Long Horizon', artist: 'The Salt Canyon', seconds: 241 },
    playlist: 'Trailhead',
    found: [
      {
        title: 'Long Horizon',
        artist: 'Paper Lanterns',
        seconds: 239,
        stops: 'artist',
        verdict: 'a cover',
        line: 'Right song, wrong band. That’s a cover.',
      },
      {
        title: 'Long Horizon',
        artist: 'The Salt Canyon',
        seconds: 193,
        stops: 'length',
        verdict: 'sped up',
        line: 'Right band, but 48 seconds short. Somebody sped it up.',
      },
      {
        title: 'Long Horizon (Live)',
        artist: 'The Salt Canyon',
        seconds: 246,
        stops: 'version',
        verdict: 'live',
        line: 'Right length, but it’s the live take.',
      },
      { title: 'Long Horizon', artist: 'The Salt Canyon', seconds: 242, ...REAL },
    ],
  },
  {
    wanted: { title: 'Burning Avenue', artist: 'Neon Parade', seconds: 312 },
    playlist: 'Peak time',
    found: [
      {
        title: 'Burning Avenue',
        artist: 'Neon Parade',
        seconds: 30,
        stops: 'length',
        verdict: 'a preview',
        line: 'Right band, but it’s only a 30-second preview.',
      },
      {
        title: 'Burning Avenue (Cobalt Remix)',
        artist: 'Neon Parade',
        seconds: 315,
        stops: 'version',
        verdict: 'a remix',
        line: 'Right length, but it’s somebody’s remix.',
      },
      {
        title: 'Burning Evenings',
        artist: 'Neon Parade',
        seconds: 309,
        stops: 'title',
        verdict: 'another song',
        line: 'So close. It’s a different song.',
      },
      { title: 'Burning Avenue', artist: 'Neon Parade', seconds: 312, ...REAL },
    ],
  },
];

export type StepKind =
  /** A song needs a file */
  | 'want'
  /** A result works its way in through the checks */
  | 'try'
  /** It is thrown out, or lands */
  | 'verdict'
  /** The match is downloaded: the blank record gets its groove */
  | 'cut'
  /** The finished record plays */
  | 'play';

export interface Step {
  kind: StepKind;
  seconds: number;
  search: Search;
  /** The result being tried, or the last one that was */
  index: number;
  /** Rings it gets through before it stops, or all of them */
  passes: number;
}

/** Seconds from one ring to the next */
const RING = 0.75;

const STEPS: Step[] = SEARCHES.flatMap((search) => {
  const last = { search, index: search.found.length - 1, passes: CHECKS.length };
  return [
    { kind: 'want', seconds: 2.6, search, index: -1, passes: 0 },
    ...search.found.flatMap(({ stops }, index): Step[] => {
      const passes = stops ? CHECKS.indexOf(stops) : CHECKS.length;
      const at = { search, index, passes };
      return [
        { ...at, kind: 'try', seconds: (passes + 1) * RING },
        { ...at, kind: 'verdict', seconds: stops ? 2.4 : 1.8 },
      ];
    }),
    { ...last, kind: 'cut', seconds: 4 },
    { ...last, kind: 'play', seconds: 3.4 },
  ];
});

export const createSearchLoop = () => new StepLoop(STEPS);
export type SearchLoop = StepLoop<Step>;

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
