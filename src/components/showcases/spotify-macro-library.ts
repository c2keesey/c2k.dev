// The library the demo sorts. Every folder, song, artist and label here is made
// up, most of them borrowed from spotify-macro's own demo library, so nothing
// from the real one is on the page. The gate is the sorter's real one.

/** A song is filed in every folder it scores this or better in. */
export const GATE = 0.75;

export const FOLDER_IDS = ['night', 'dance', 'guitars', 'outdoors', 'focus'] as const;
export type FolderId = (typeof FOLDER_IDS)[number];

export const FOLDER_NAMES: Record<FolderId, string> = {
  night: 'Late night',
  dance: 'Dancefloor',
  guitars: 'Guitars',
  outdoors: 'Outdoors',
  focus: 'Head down',
};

export interface Song {
  title: string;
  artist: string;
  /** What the sorter reads, besides the sound */
  label: string;
  tags: string;
  scores: Record<FolderId, number>;
}

const song = (
  title: string,
  artist: string,
  label: string,
  tags: string,
  [night, dance, guitars, outdoors, focus]: [number, number, number, number, number],
): Song => ({ title, artist, label, tags, scores: { night, dance, guitars, outdoors, focus } });

/**
 * One morning's songs, in the order the story needs them: one folder passes,
 * two pass, none pass, and then a second song by the artist nobody passed.
 */
export type Morning = [one: Song, both: Song, held: Song, learned: Song];

export const MORNINGS: Morning[] = [
  [
    song('Slow Fever', 'Mara Okafor', 'Low Tide', 'smoky, downtempo', [0.94, 0.22, 0.05, 0.11, 0.31]),
    song('Long Horizon', 'The Salt Canyon', 'Fernway', 'folk rock, open road', [0.08, 0.04, 0.84, 0.91, 0.12]),
    song('Paper Machines', 'Glass Meridian', 'Halfstep', 'minimal, looping', [0.33, 0.41, 0.03, 0.09, 0.62]),
    song('Empty Rooms II', 'Glass Meridian', 'Halfstep', 'minimal, looping', [0.24, 0.29, 0.02, 0.07, 0.83]),
  ],
  [
    song('Burning Avenue', 'Neon Parade', 'Basement 9', 'house, peak time', [0.27, 0.96, 0.03, 0.06, 0.14]),
    song('Borrowed Light', 'Iris Lindqvist', 'Low Tide', 'ambient, nocturnal', [0.88, 0.09, 0.04, 0.21, 0.79]),
    song('Stolen Weather', 'The Rust Foxes', 'Garage Door', 'fuzz, lo-fi', [0.19, 0.12, 0.66, 0.38, 0.05]),
    song('Heavy Animals', 'The Rust Foxes', 'Garage Door', 'fuzz, lo-fi', [0.11, 0.1, 0.87, 0.29, 0.04]),
  ],
];

export function passing(scores: Song['scores']): FolderId[] {
  return FOLDER_IDS.filter((id) => scores[id] >= GATE);
}

export function nearest(scores: Song['scores']): FolderId {
  return FOLDER_IDS.reduce((best, id) => (scores[id] > scores[best] ? id : best));
}
