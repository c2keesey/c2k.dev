import { SOLACE, STARLIGHT, type Song } from './spotify-macro-library';
import { StepLoop } from './step-loop';

// A selection from two saved matches. The rings show one reason for skipping
// a recording, with an explicit version mismatch ahead of a time difference.
export const CHECKS = ['artist', 'version', 'length', 'title'] as const;
export type Check = (typeof CHECKS)[number];

interface Track {
  title: string;
  artist: string;
  seconds: number;
}

export interface Candidate extends Track {
  stops?: Check;
  verdict: string;
  line: string;
}

interface Search {
  wanted: Track & Pick<Song, 'spotifyId'>;
  playlist: string;
  found: Candidate[];
}

const SEARCHES: Search[] = [
  {
    wanted: { ...SOLACE, seconds: 217 },
    playlist: 'Electronic',
    found: [
      {
        title: 'TERR Remix',
        artist: SOLACE.artist,
        seconds: 402,
        stops: 'version',
        verdict: 'remix',
        line: 'The TERR remix runs 3 minutes and 5 seconds longer.',
      },
      {
        title: 'Lastlings Remix',
        artist: SOLACE.artist,
        seconds: 355,
        stops: 'version',
        verdict: 'remix',
        line: 'Lastlings remixed this one. I saved the original.',
      },
      {
        title: 'Live from Joshua Tree',
        artist: SOLACE.artist,
        seconds: 292,
        stops: 'version',
        verdict: 'live',
        line: 'This is the live recording from Joshua Tree.',
      },
      {
        title: SOLACE.title,
        artist: SOLACE.artist,
        seconds: 218,
        verdict: 'match',
        line: 'The original runs just one second longer than Spotify lists.',
      },
    ],
  },
  {
    wanted: { ...STARLIGHT, seconds: 240 },
    playlist: 'Rock',
    found: [
      {
        title: 'AOL Session',
        artist: STARLIGHT.artist,
        seconds: 272,
        stops: 'length',
        verdict: 'too long',
        line: 'The AOL session runs 32 seconds longer.',
      },
      {
        title: 'Live at Wembley',
        artist: STARLIGHT.artist,
        seconds: 254,
        stops: 'version',
        verdict: 'live',
        line: 'The Wembley recording is close in length, but it’s live.',
      },
      {
        title: 'Live in Rome',
        artist: STARLIGHT.artist,
        seconds: 268,
        stops: 'version',
        verdict: 'live',
        line: 'Muse played this one at Rome’s Olympic Stadium.',
      },
      {
        title: STARLIGHT.title,
        artist: STARLIGHT.artist,
        seconds: 244,
        verdict: 'match',
        line: 'The right version is four seconds longer than Spotify lists.',
      },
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
