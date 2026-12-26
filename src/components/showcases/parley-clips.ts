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
  "checkout-name": {"at": 0.1, "length": 1.111, "peaks": "cezsgehggagsk8hgec78310", "words": [["Session", 0], ["checkout.", 0.49]]},
  "checkout-report": {"at": 1.411, "length": 6.409, "peaks": "jwcmzre8cb8esfapk92elkfa756ng94qn926a5600000000000vnmrheqrmacljdc4frnj6730006cusqi88snojb4cnlljdevknokkc12ersinkccb6dmnmfb9aaa300", "words": [["The", 0], ["flaky", 0.13], ["checkout", 0.54], ["test", 0.96], ["is", 1.32], ["fixed.", 1.53], ["It", 2.47], ["was", 2.64], ["racing", 2.82], ["the", 3.19], ["clock,", 3.3], ["so", 3.82], ["I", 4.02], ["froze", 4.13], ["time", 4.51], ["and", 4.82], ["ran", 4.98], ["it", 5.17], ["two", 5.3], ["hundred", 5.52], ["times.", 5.84]]},
  "checkout-ask": {"at": 8.021, "length": 2.961, "peaks": "hzsosc7oplecb9igf517in9jigc6hoklon3000pn5jmb3kmbj43lfcac6700", "words": [["Run", 0], ["the", 0.21], ["whole", 0.31], ["suite,", 0.57], ["and", 0.96], ["if", 1.09], ["it's", 1.2], ["green,", 1.37], ["open", 1.9], ["a", 2.17], ["pull", 2.23], ["request.", 2.43]]},
  "checkout-answer": {"at": 11.182, "length": 5.006, "peaks": "vzng9fnlfc9763000000000000wm9summr99lmkfa9mi6nxk5jgb5110pqytrtpjbghgenpmmefigd98anie67bd69rrn88ea9310", "words": [["All", 0], ["green.", 0.27], ["The", 1.25], ["pull", 1.42], ["request", 1.66], ["is", 2.13], ["open,", 2.28], ["with", 2.76], ["a", 2.96], ["note", 3.05], ["on", 3.3], ["why", 3.43], ["the", 3.7], ["old", 3.83], ["test", 4.01], ["was", 4.3], ["flaky.", 4.46]]},
  "search-name": {"at": 16.388, "length": 1.008, "peaks": "cfzridjdddffec94cc500", "words": [["Session", 0], ["search.", 0.46]]},
  "search-report": {"at": 17.595, "length": 5.742, "peaks": "bcvwqf78c0jpveun91fhvpk988da5qpnicabecca9400000000000bwzpcbl9h8fomkklkfetmnkkjeffdmrnnka9jecdfdlsiqpmlnppdcb746a920", "words": [["Search", 0], ["is", 0.48], ["about", 0.64], ["twice", 0.91], ["as", 1.29], ["fast", 1.43], ["now.", 1.8], ["Most", 2.69], ["of", 2.96], ["the", 3.06], ["time", 3.18], ["was", 3.44], ["going", 3.59], ["into", 3.84], ["one", 4.12], ["query", 4.4], ["with", 4.77], ["no", 4.97], ["index.", 5.17]]},
  "search-ask": {"at": 23.537, "length": 2.149, "peaks": "ayzpnwj2jnb8fchgfdcbc6e100dli67hcdiaffjhd61", "words": [["Write", 0], ["up", 0.28], ["what", 0.42], ["changed,", 0.61], ["and", 1.27], ["keep", 1.49], ["it", 1.73], ["short.", 1.84]]},
  "search-answer": {"at": 25.886, "length": 2.93, "peaks": "ouzrrfcb7100axhg8dxsjchytd9igadrje2fwteof8jsmnnmomlc2fbb720", "words": [["Done.", 0], ["It's", 0.6], ["three", 0.84], ["sentences", 1.09], ["and", 1.73], ["a", 1.89], ["before", 1.97], ["and", 2.32], ["after.", 2.46]]},
  "docs-name": {"at": 29.016, "length": 0.954, "peaks": "bdzthelieaef92ad9400", "words": [["Session", 0], ["docs.", 0.49]]},
  "docs-report": {"at": 30.17, "length": 6.47, "peaks": "7jemxn99d8frrmgnjid82npmlulad7dcallfc96400000000000002587uwkmscqdonjakb54rpkfca95510001ozviddk7d66lpmbb6jac9ed3nqpneb9cebceedbb610", "words": [["The", 0], ["docs", 0.16], ["rewrite", 0.53], ["is", 1.05], ["ready", 1.2], ["to", 1.51], ["read.", 1.66], ["I", 2.83], ["cut", 2.98], ["about", 3.2], ["a", 3.48], ["third", 3.58], ["of", 3.88], ["it,", 3.97], ["mostly", 4.36], ["the", 4.76], ["parts", 4.87], ["that", 5.19], ["explained", 5.35], ["themselves.", 5.81]]},
  "docs-ask": {"at": 36.84, "length": 1.781, "peaks": "grz8qv9pkdfkje7cd8ipjh78pnid6jlje820", "words": [["Check", 0], ["every", 0.26], ["link", 0.52], ["before", 0.77], ["you", 1.05], ["call", 1.17], ["it", 1.38], ["done.", 1.47]]},
  "docs-answer": {"at": 38.821, "length": 4.45, "peaks": "afyqc2554000000000bdznlpmia9agpebqmjga62000amnournmolea9me77inonec5o9irpme8ai8adefkkib940", "words": [["Checked.", 0], ["Two", 0.89], ["links", 1.17], ["were", 1.46], ["dead,", 1.64], ["and", 2.13], ["one", 2.38], ["went", 2.57], ["to", 2.76], ["a", 2.9], ["page", 2.98], ["that", 3.34], ["only", 3.51], ["said", 3.75], ["hello.", 3.98]]},
  "wake": {"at": 43.47, "length": 0.811, "peaks": "tzfctn4fd5lksp700", "words": [["Okay", 0], ["computer.", 0.34]]},
  "send": {"at": 44.481, "length": 0.457, "peaks": "bgzyklnb10", "words": [["Send", 0], ["it.", 0.32]]},
  "scratch": {"at": 45.138, "length": 0.585, "peaks": "8bmzje9dgb20", "words": [["Scratch", 0], ["that.", 0.35]]},
  "stop": {"at": 45.923, "length": 1.53, "peaks": "mymarq9hf7fmkicapzp2duyp2cb7810", "words": [["Okay", 0], ["computer,", 0.35], ["stop", 0.75], ["talking.", 1.04]]},
} satisfies Record<string, Clip>;

export const CUES = {
  "wake": {"at": 47.653, "length": 0.12},
  "send": {"at": 47.973, "length": 0.15},
  "stop": {"at": 48.323, "length": 0.12},
  "cancel": {"at": 48.643, "length": 0.22},
  "done": {"at": 49.063, "length": 0.132},
} satisfies Record<string, Span>;

export type ClipId = keyof typeof CLIPS;
export type CueId = keyof typeof CUES;
