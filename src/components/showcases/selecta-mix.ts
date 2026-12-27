import { DROP, fit, SONGS } from './selecta-library';

// A mix that plays itself: a song is on, the next one is loaded and brought in
// over four bars, and so on. Everything is timed in beats, and what is on the
// decks at any beat follows from the list of plays, so a transition can be seen
// again by moving the playhead back to it.

/** Beats a transition takes */
export const BLEND = 16;
/** Beats a song has to itself, unless somebody picks sooner */
const SOLO = 20;
/** Beats into that before the best match is loaded */
const LOAD = 8;
/** Beats a change of mind can add to it, before the song runs out */
const LATE = 4;
/** Songs in a mix, and the most beats they can take */
const LENGTH = 6;
export const TAPE = (LENGTH - 1) * (SOLO + LATE + BLEND) + LOAD;
/** Seconds a finished mix stays before the next one */
const REST = 4;

export interface Play {
  song: number;
  deck: 0 | 1;
  /** Beat of the mix it was put on the deck, and the one it starts at */
  loaded: number;
  start: number;
  /** Beat of its own window it starts from */
  enter: number;
  /** When the next song starts coming in, and when this one is gone */
  leave?: number;
  end?: number;
}

export type Phase = 'playing' | 'loaded' | 'blending' | 'replay' | 'done';

export interface MixView {
  phase: Phase;
  paused: boolean;
  bpm: number;
  /** What each deck holds, and whether the room hears it */
  decks: [song: number | null, song: number | null];
  audible: [boolean, boolean];
  /** The song the next one has to follow, and the one lined up */
  current: number;
  next: number | null;
  /** Songs in this mix so far */
  played: number[];
  /** Transitions so far, in beats of the mix */
  joins: { start: number; end: number; from: number; to: number }[];
  /** The transition being shown again */
  replay: number | null;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** Fader and bass of a play at a beat of the mix, 0 to 1. The bass changes hands halfway through. */
export function levels(play: Play, at: number) {
  const opener = play.start === 0;
  const up = opener ? 1 : clamp((at - play.start) / (BLEND * 0.7));
  const lowUp = opener ? 1 : clamp(at - play.start - BLEND / 2);
  const down = play.leave === undefined ? 1 : clamp(1 - (at - play.leave - BLEND * 0.3) / (BLEND * 0.7));
  const lowDown = play.leave === undefined ? 1 : clamp(1 - (at - play.leave - BLEND / 2));
  return { fader: Math.min(up, down), bass: Math.min(lowUp, lowDown) };
}

/** Where a play is in its own window. It waits at its start, and stops once it is mixed out. */
export const placeOf = (play: Play, at: number) =>
  play.enter + Math.max(0, Math.min(at, play.end ?? Infinity) - play.start);

export class Mix {
  plays: Play[] = [];
  bpm = 0;

  private now = 0;
  private next: Play | null = null;
  /** Picked while the last pick was still coming in */
  private wanted: number | null = null;
  private replayed: { join: number; at: number } | null = null;
  private resting = 0;
  private paused = false;
  private listeners = new Set<() => void>();
  private view: MixView;

  constructor(opener = 0) {
    this.open(opener);
    this.view = this.look();
  }

  /** The beat on screen */
  get head() {
    return this.replayed?.at ?? this.now;
  }

  /** Where the mix itself has got to, also while a transition is shown again */
  get time() {
    return this.now;
  }

  get replaying() {
    return this.replayed?.join ?? null;
  }

  private get current() {
    return this.plays[this.plays.length - 1];
  }

  private get full() {
    return this.current.start === 0 ? 0 : this.current.start + BLEND;
  }

  /** What a deck holds at the beat on screen. */
  on(deck: 0 | 1): Play | undefined {
    const all = this.next ? [...this.plays, this.next] : this.plays;
    return all.findLast((play) => play.deck === deck && play.loaded <= this.head);
  }

  tick(seconds: number) {
    if (this.paused) return;
    const beats = (seconds * this.bpm) / 60;
    if (this.replayed) {
      this.replayed.at += beats;
      if (this.replayed.at > this.plays[this.replayed.join].end! + 4) this.replayed = null;
    } else if (this.resting > 0) {
      this.resting -= seconds;
      if (this.resting <= 0) this.open((this.plays[0].song + 1) % 5);
    } else {
      this.now += beats;
      this.play();
    }
    this.emit();
  }

  private play() {
    if (this.next && this.now >= this.next.start) {
      const last = this.current;
      last.leave = this.next.start;
      last.end = this.next.start + BLEND;
      this.plays.push(this.next);
      this.next = null;
    }
    if (this.next || this.now < this.full) return;
    if (this.plays.length === LENGTH) {
      if (this.now >= this.full + LOAD) this.resting = REST;
    } else if (this.wanted !== null) {
      this.load(this.wanted, true);
    } else if (this.now >= this.full + LOAD) {
      this.load(this.best(), false);
    }
  }

  private open(song: number) {
    this.now = 0;
    this.resting = 0;
    this.next = null;
    this.wanted = null;
    this.replayed = null;
    this.bpm = SONGS[song].bpm;
    this.plays = [{ song, deck: 0, loaded: 0, start: 0, enter: DROP }];
  }

  /** The best match that has not been in this mix */
  private best() {
    const played = this.plays.map((play) => play.song);
    const from = this.current.song;
    return SONGS.map((_, i) => i)
      .filter((i) => !played.includes(i))
      .reduce((a, b) => (fit(from, b, this.bpm).score > fit(from, a, this.bpm).score ? b : a));
  }

  private load(song: number, byHand: boolean) {
    const bar = Math.ceil((this.now + 3) / 4) * 4;
    const start = byHand
      ? Math.min(Math.max(bar, this.full + 4), this.full + SOLO + LATE)
      : this.full + SOLO;
    this.wanted = null;
    this.next = {
      song, start, loaded: this.now, enter: DROP - BLEND, deck: this.current.deck === 0 ? 1 : 0,
    };
  }

  /** Bring this song in next. */
  pick = (song: number) => {
    this.replayed = null;
    this.paused = false;
    if (this.resting > 0 || this.plays.length === LENGTH) this.open(song);
    else if (song === this.current.song) return;
    else if (this.now < this.full) this.wanted = song;
    else this.load(song, true);
    this.emit();
  };

  /** Show a transition again, or go back to the mix if it is showing. */
  replay = (join: number) => {
    this.paused = false;
    this.replayed = this.replayed?.join === join ? null : { join, at: this.plays[join].leave! - 4 };
    this.emit();
  };

  togglePause = () => {
    this.paused = !this.paused;
    this.emit();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.view;

  private look(): MixView {
    const { head } = this;
    const decks = [this.on(0), this.on(1)] as const;
    const heard = (play?: Play) => !!play && play.start <= head && head < (play.end ?? Infinity);
    const phase: Phase = this.replayed
      ? 'replay'
      : this.resting > 0
        ? 'done'
        : this.now < this.full
          ? 'blending'
          : this.next
            ? 'loaded'
            : 'playing';
    return {
      phase,
      paused: this.paused,
      bpm: this.bpm,
      decks: [decks[0]?.song ?? null, decks[1]?.song ?? null],
      audible: [heard(decks[0]), heard(decks[1])],
      current: this.current.song,
      next: this.wanted ?? this.next?.song ?? null,
      played: this.plays.map((play) => play.song),
      // A transition can be seen again once it is over
      joins: this.plays.slice(0, -1).flatMap((play, i) =>
        play.end! <= this.now
          ? [{ start: play.leave!, end: play.end!, from: play.song, to: this.plays[i + 1].song }]
          : [],
      ),
      replay: this.replaying,
    };
  }

  /** Tell React, when something it shows has changed. */
  private emit() {
    const view = this.look();
    if (JSON.stringify(view) === JSON.stringify(this.view)) return;
    this.view = view;
    for (const listener of this.listeners) listener();
  }
}
