// Written by scripts/parley-clips.py. Change the lines there and run it again. voice.mp3 still has
// a few lines that the card no longer says.

export interface Span {
  /** Seconds into voice.mp3 */
  at: number;
  length: number;
}

export interface Clip extends Span {
  /** Loudness, one base-36 digit per 1/20 s */
  peaks: string;
  /** Each word and the second it starts */
  words: [text: string, start: number][];
}

export const PEAKS_PER_SECOND = 20;

export const CLIPS = {
  "ask": {"at": 8.021, "length": 2.961, "peaks": "hzsosc7oplecb9igf517in9jigc6hoklon3000pn5jmb3kmbj43lfcac6700", "words": [["Run", 0], ["the", 0.21], ["whole", 0.31], ["suite,", 0.57], ["and", 0.96], ["if", 1.09], ["it's", 1.2], ["green,", 1.37], ["open", 1.9], ["a", 2.17], ["pull", 2.23], ["request.", 2.43]]},
  "answer": {"at": 11.182, "length": 5.006, "peaks": "vzng9fnlfc9763000000000000wm9summr99lmkfa9mi6nxk5jgb5110pqytrtpjbghgenpmmefigd98anie67bd69rrn88ea9310", "words": [["All", 0], ["green.", 0.27], ["The", 1.25], ["pull", 1.42], ["request", 1.66], ["is", 2.13], ["open,", 2.28], ["with", 2.76], ["a", 2.96], ["note", 3.05], ["on", 3.3], ["why", 3.43], ["the", 3.7], ["old", 3.83], ["test", 4.01], ["was", 4.3], ["flaky.", 4.46]]},
  "wake": {"at": 43.47, "length": 0.811, "peaks": "tzfctn4fd5lksp700", "words": [["Okay", 0], ["computer.", 0.34]]},
  "send": {"at": 44.481, "length": 0.457, "peaks": "bgzyklnb10", "words": [["Send", 0], ["it.", 0.32]]},
} satisfies Record<string, Clip>;

export const CUES = {
  "wake": {"at": 47.653, "length": 0.12},
  "send": {"at": 47.973, "length": 0.15},
  "done": {"at": 49.063, "length": 0.132},
} satisfies Record<string, Span>;

export type ClipId = keyof typeof CLIPS;
export type CueId = keyof typeof CUES;
