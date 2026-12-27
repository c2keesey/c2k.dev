// Five tracks from the December 26 sort. Keep this a hand-picked list.
// Each score is the recorded value for one of the six folders shown.
export const GATE = 0.75;

export const FOLDER_IDS = ['alive', 'electronic', 'house', 'funk', 'rock', 'vibes'] as const;
export type FolderId = (typeof FOLDER_IDS)[number];

export const FOLDER_NAMES: Record<FolderId, string> = {
  alive: 'Alive',
  electronic: 'Electronic',
  house: 'House',
  funk: 'Funk Soul',
  rock: 'Rock',
  vibes: 'Vibes',
};

export interface Song {
  title: string;
  artist: string;
  spotifyId: string;
  label: string;
  tag: string;
  caption: string;
  scores: Record<FolderId, number>;
}

export const SOLACE: Song = {
  title: 'Solace',
  artist: 'RÜFÜS DU SOL',
  spotifyId: '0hCjFmHUi6BtJO6FjYgDYf',
  label: 'Rose Avenue/Reprise',
  tag: 'indie dance',
  caption: 'I’ve got RÜFÜS DU SOL tagged as indie dance.',
  scores: { alive: 0.059974, electronic: 0.958607, house: 0.002372, funk: 0.00094, rock: 0.002586, vibes: 0.083083 },
};

export const STARLIGHT: Song = {
  title: 'Starlight',
  artist: 'Muse',
  spotifyId: '3skn2lauGk7Dx6bVIt5DVj',
  label: 'Warner Records',
  tag: 'alternative rock',
  caption: 'I have a Rock folder and a much less specific one called Vibes.',
  scores: { alive: 0.000433, electronic: 0.001886, house: 0.000176, funk: 0.000048, rock: 1, vibes: 1 },
};

export const SONGS: Song[] = [
  {
    title: 'Daya',
    artist: 'Lane 8',
    spotifyId: '2BcrezfmcOST76FOrqpwac',
    label: 'This Never Happened',
    tag: 'melodic house',
    caption: 'The model uses the label, artist tags and 30 seconds of audio.',
    scores: { alive: 1, electronic: 0.032183, house: 0.0028, funk: 0.00222, rock: 0.000153, vibes: 0.00205 },
  },
  {
    title: 'Paris City Jazz',
    artist: 'Bellaire',
    spotifyId: '6MKTyjA17rucsvpN4yK9Uj',
    label: 'AOC Records',
    tag: 'jazz house',
    caption: 'What if a track fits two folders? I keep it in both.',
    scores: { alive: 0.011697, electronic: 0.073037, house: 0.952659, funk: 0.956392, rock: 0.001578, vibes: 0.013905 },
  },
  SOLACE,
  STARLIGHT,
  {
    title: 'Dear Alan',
    artist: 'Justice',
    spotifyId: '7sgHtLlsrOSRUPlYhGkPDD',
    label: 'Genesis',
    tag: 'french house',
    caption: 'Justice has a French house tag. How well does that predict the folder?',
    scores: { alive: 0.12571, electronic: 0.16484, house: 0.546863, funk: 0.555464, rock: 0.007746, vibes: 0.018934 },
  },
];

export function passing(scores: Song['scores']): FolderId[] {
  return FOLDER_IDS.filter((id) => scores[id] >= GATE);
}

export function nearest(scores: Song['scores']): FolderId {
  return FOLDER_IDS.reduce((best, id) => (scores[id] > scores[best] ? id : best));
}
