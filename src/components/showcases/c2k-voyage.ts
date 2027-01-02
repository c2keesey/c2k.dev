import { DAY, TRAVEL, type Swell } from '@/lib/voyage';

// The clock behind the card: one swell at a time, from its first commit to the beach. A canvas
// reads `t` and the commits every frame; React reads the snapshot, which changes now and then.

export type Kind =
  /** Commits fall onto a line, and each makes it thicker */
  | 'commit'
  /** All of them are in */
  | 'group'
  /** It sets off from the edge of the map */
  | 'sail'
  /** It gets to shallow water */
  | 'bend'
  /** It is at the beach */
  | 'break';

export interface Wave extends Swell {
  /** Made by whoever is looking at the card */
  yours?: boolean;
  /** Made up, because the real ones are not here */
  example?: boolean;
}

export interface View {
  kind: Kind;
  wave: Wave;
  /** Whole days since the last commit, 0 to 7 */
  day: number;
  paused: boolean;
}

/** As many as the site puts in one swell */
export const MOST = 10;

/** Between one commit and the next, and how long each takes to fall, seconds */
const APART = 0.24;
export const FALL = 0.5;
const GROUP = 4;
/** How long your own wave waits for another commit */
const PATIENCE = 2.4;

/** Where it gets to shallow water, to the beach, and has worn down, as shares of the trip */
const SHOALS = 0.46;
const SURF = 0.94;
const GONE = 1.1;
/** Shares of the trip a second. It slows down for the end. */
const PACE = 0.082;
const LAST = 0.033;

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/**
 * Three to show: a few commits, as many as fit, and a single one. They come from the week before
 * last, so all of their trip has really happened, with everything I did after them behind them.
 */
export function pickWaves(swells: Swell[], now: number): Wave[] {
  const done = swells.filter((s) => s.repo && now - s.at > TRAVEL && now - s.at < 2 * TRAVEL - DAY);
  const picked: Wave[] = [];
  for (const [low, high] of [[4, 8], [MOST, MOST], [1, 1]]) {
    const fits = done.filter((s) => s.commits >= low && s.commits <= high && !picked.includes(s));
    const fresh = fits.filter((s) => !picked.some((p) => p.repo === s.repo));
    const best = (fresh.length ? fresh : fits).at(-1);
    if (best) picked.push(best);
  }
  return picked;
}

/** For when GitHub has not answered: the same three sizes, on a sea with a few more */
export function exampleSea(now: number): { waves: Wave[]; sea: Swell[] } {
  const sizes = [6, 10, 1];
  const waves = sizes.map((commits, i) => {
    const at = now - TRAVEL - (3 - i) * 0.9 * DAY;
    return { from: at, at, commits, repo: 'c2k.page', example: true };
  });
  const rest = Array.from({ length: 34 }, (_, i) => {
    const at = now - (2 * TRAVEL * (i + 0.5)) / 34;
    return { from: at, at, commits: 1 + ((i * 7) % MOST), repo: null };
  });
  return { waves, sea: [...waves, ...rest].sort((a, b) => a.at - b.at) };
}

export class Voyage {
  /** How far along the trip the wave is: 0 the edge of the map, 1 Ocean Beach */
  t = 0;
  /** Seconds since this wave began, and when each of its commits started to fall */
  at = 0;
  drops: number[] = [];
  /** Seconds since it set off, or -1 */
  sailed = -1;

  private turn = 0;
  private wave: Wave;
  private kind: Kind = 'commit';
  private paused = false;
  /** A day someone asked for, as a share of the trip */
  private goal: number | null = null;
  private listeners = new Set<() => void>();
  private snapshot: View;

  constructor(private waves: Wave[]) {
    this.wave = waves[0];
    this.begin(this.wave);
    this.snapshot = this.look();
  }

  /** The moment on the map, ms */
  get now() {
    // While it gathers, the hours before it go by
    const before = this.sailed < 0 ? Math.max(0, 1 - this.at / 3) * 0.03 * TRAVEL : 0;
    return this.wave.at + this.t * TRAVEL - before;
  }

  get current() {
    return this.wave;
  }

  /** How much of the sea shows: it goes dark while one week is changed for another */
  get light() {
    return clamp(this.at / 0.7) * (1 - clamp((this.t - GONE + 0.03) / 0.03));
  }

  tick(seconds: number) {
    if (this.paused) return;
    this.at += seconds;
    if (this.sailed < 0) {
      const last = this.drops.at(-1)! + FALL;
      if (this.wave.yours) {
        if (this.at > last + PATIENCE) this.sail();
      } else if (this.at > last + 1.1 + GROUP) this.sail();
      else this.turnTo(this.at > last + 1.1 ? 'group' : 'commit');
      return;
    }
    // Sent to a day while it was still gathering, it hurries
    this.sailed += this.goal === null ? seconds : seconds * 4;
    if (this.goal !== null) {
      this.t += (this.goal - this.t) * (1 - Math.exp(-seconds * 7));
      if (Math.abs(this.goal - this.t) < 0.003) this.goal = null;
    } else this.t += seconds * (this.t > SURF - 0.04 ? LAST : PACE);

    if (this.t >= GONE) {
      this.turn = (this.turn + 1) % this.waves.length;
      this.begin(this.waves[this.turn]);
      this.emit();
    } else this.turnTo(this.t < SHOALS ? 'sail' : this.t < SURF ? 'bend' : 'break');
  }

  /** One more commit to your wave. The first one starts it, whatever else is going on. */
  commit = () => {
    this.paused = false;
    if (!this.wave.yours || this.sailed >= 0) {
      const now = Date.now();
      this.begin({ from: now, at: now, commits: 1, repo: 'yours', yours: true });
    } else if (this.wave.commits < MOST) {
      this.wave = { ...this.wave, commits: this.wave.commits + 1 };
      this.drops.push(Math.max(this.at, this.drops.at(-1)! + 0.08));
    }
    this.emit();
  };

  /** Go to a day of the trip */
  pickDay = (day: number) => {
    if (this.sailed < 0) this.sail();
    // Just inside the day, so that it is the one that lights up
    this.goal = day === 7 ? SURF + 0.005 : (day + 0.06) / 7;
    if (this.paused) {
      this.t = this.goal;
      this.goal = null;
      this.sailed = 9;
    }
    this.turnTo(this.t < SHOALS ? 'sail' : this.t < SURF ? 'bend' : 'break');
    this.emit();
  };

  togglePause = () => {
    this.paused = !this.paused;
    this.emit();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private begin(wave: Wave) {
    this.wave = wave;
    this.kind = 'commit';
    this.t = 0;
    this.at = 0;
    this.sailed = -1;
    this.goal = null;
    this.drops = Array.from({ length: wave.commits }, (_, i) => (wave.yours ? 0 : 0.5 + i * APART));
  }

  private sail() {
    this.sailed = 0;
    this.turnTo('sail');
  }

  private turnTo(kind: Kind) {
    this.kind = kind;
    if (kind !== this.snapshot.kind || this.day !== this.snapshot.day) this.emit();
  }

  private get day() {
    return this.t >= SURF ? 7 : Math.floor(this.t * 7);
  }

  private look(): View {
    return { kind: this.kind, wave: this.wave, day: this.day, paused: this.paused };
  }

  private emit() {
    this.snapshot = this.look();
    for (const listener of this.listeners) listener();
  }
}
