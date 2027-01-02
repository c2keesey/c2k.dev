// Written by scripts/parley-clips.py. Change the lines there and run it again.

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
  "ask": {"at": 0.1, "length": 2.961, "peaks": "9yzrqpj5kkcvtla5eedeeb67le7gpnggh3jgag95ntpg79545blpkga7a500", "words": [["Why", 0], ["do", 0.13], ["you", 0.23], ["keep", 0.32], ["asking", 0.52], ["me?", 0.86], ["Just", 1.12], ["do", 1.31], ["what", 1.41], ["you", 1.53], ["think", 1.62], ["is", 1.81], ["best.", 1.94], ["Merge.", 2.43]]},
  "answer": {"at": 3.261, "length": 1.885, "peaks": "pzronnmld510grqlc6ook883hookc5ilhec831", "words": [["Merged.", 0.01], ["I'll", 0.56], ["stop", 0.76], ["asking.", 1.16]]},
  "wake": {"at": 5.346, "length": 1.269, "peaks": "ezzv99murj6igb7gmhnkhc8521", "words": [["Okay", 0.02], ["computer.", 0.47]]},
  "send": {"at": 6.815, "length": 0.86, "peaks": "58fzsnjonld9cb8310", "words": [["Send", 0.06], ["it.", 0.37]]},
} satisfies Record<string, Clip>;

export const CUES = {
  "wake": {"at": 7.875, "length": 0.12},
  "send": {"at": 8.195, "length": 0.15},
  "done": {"at": 8.545, "length": 0.132},
} satisfies Record<string, Span>;

export type ClipId = keyof typeof CLIPS;
export type CueId = keyof typeof CUES;
