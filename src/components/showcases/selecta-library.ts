// Eight songs from my library, with the tempo, key and energy Selecta measured.
// `waves.bin` holds their waveforms: for each song 80 beats around one drop,
// then the whole song small. Every column is three bytes: bass, mids, highs.

export interface Song {
  title: string;
  artist: string;
  bpm: number;
  /** A place on the Camelot wheel: 1 to 12, A for minor and B for major */
  key: string;
  energy: number;
}

const song = (title: string, artist: string, bpm: number, key: string, energy: number): Song => ({
  title, artist, bpm, key, energy,
});

export const SONGS: Song[] = [
  song('Daya', 'Lane 8', 123, '5A', 0.09),
  song('How Long', 'Elderbrook', 123, '6A', 0.08),
  song('Something About', 'CRi', 124, '5A', 0.47),
  song('Lark', 'Tourist', 120, '5A', 0.15),
  song('How It Feels', 'Barry Can’t Swim', 124, '4A', 0.23),
  song('Paris City Jazz', 'Bellaire', 125, '4A', 0.52),
  song('Dear Alan', 'Justice', 115, '4A', 0.19),
  song('Solace', 'RÜFÜS DU SOL', 139, '8A', 0.16),
];

/** Playlists that hold both songs, and what that is worth: a short list says more than a long one. */
const TOGETHER: Record<string, [lists: number, weight: number]> = {
  '0-1': [6, 0.49], '0-2': [6, 0.49], '0-3': [6, 0.49], '0-4': [3, 0.08], '0-7': [1, 0.02],
  '1-2': [9, 0.62], '1-3': [6, 0.49], '1-4': [3, 0.08], '1-7': [1, 0.02],
  '2-3': [6, 0.49], '2-4': [3, 0.08], '2-7': [1, 0.02],
  '3-4': [3, 0.08], '3-7': [1, 0.02],
  '4-5': [1, 0.59], '4-7': [1, 0.02],
};

const RELATIONS: Record<string, [label: string, score: number]> = {
  '0': ['same key', 1], '1': ['one key up', 0.88], '-1': ['one key down', 0.88], '2': ['energy lift', 0.5],
};

/** How the next key sits against the one playing. Every song here is minor. */
function relation(from: string, to: string): [label: string, score: number] {
  const raw = (parseInt(to) - parseInt(from) + 12) % 12;
  return RELATIONS[raw > 6 ? raw - 12 : raw] ?? ['keys clash', 0];
}

export interface Fit {
  /** 0 to 1 */
  score: number;
  reasons: string[];
}

/**
 * How well one song would follow another at the tempo that is playing. This is
 * Selecta's own scoring, without the parts these songs never reach (half time,
 * major keys, pairs mixed before).
 */
export function fit(from: number, to: number, bpm: number): Fit {
  const [a, b] = [SONGS[from], SONGS[to]];
  const stretch = bpm / b.bpm - 1;
  // Two percent is nothing, and past ten it can't be saved
  const tempo = Math.max(0, 1 - (Math.max(0, Math.abs(stretch) - 0.02) / 0.08) ** 1.2);
  const [label, key] = relation(a.key, b.key);
  const energy = 1 - Math.min(1, Math.abs(a.energy - b.energy) * 1.4);
  const [lists, weight] = TOGETHER[[from, to].sort().join('-')] ?? [0, 0];
  const taste = 1 - Math.exp(-1.5 * weight);

  const reasons = [
    label,
    Math.abs(stretch) < 0.001
      ? 'same tempo'
      : `tempo ${stretch < 0 ? '−' : '+'}${Math.abs(stretch * 100).toFixed(1)}%`,
  ];
  if (lists > 0) reasons.push(lists === 1 ? 'in a playlist together' : `in ${lists} playlists together`);
  return { score: tempo * (0.36 + 0.28 * key + 0.11 * energy + 0.25 * taste), reasons };
}

/** Hue for a key. Neighbours on the wheel are neighbours in color. */
export const keyHue = (key: string) => (parseInt(key) - 1) * 30 + 20;

/** Beats in a song's window, columns in a beat, and the beat its drop lands on */
export const WINDOW = 80;
export const COLUMNS = 32;
export const DROP = 28;
/** Columns in the picture of the whole song */
export const OVERVIEW = 96;

export interface Waves {
  /** Three bytes a column, `WINDOW * COLUMNS` columns */
  close: Uint8Array;
  whole: Uint8Array;
}

let loading: Promise<Waves[]> | undefined;

export function loadWaves(): Promise<Waves[]> {
  loading ??= fetch('/selecta/waves.bin')
    .then((res) => {
      if (!res.ok) throw new Error(`waves.bin: ${res.status}`);
      return res.arrayBuffer();
    })
    .then((data) => {
      const close = WINDOW * COLUMNS * 3;
      const whole = OVERVIEW * 3;
      return SONGS.map((_, i) => ({
        close: new Uint8Array(data, i * close, close),
        whole: new Uint8Array(data, SONGS.length * close + i * whole, whole),
      }));
    });
  // Try again next time the showcase opens
  loading.catch(() => (loading = undefined));
  return loading;
}
