// The game behind the All Look Different card. Faces and photos come live from the full game,
// so this never drifts from the real pool or its credits. Left alone, it deals one portrait
// after another and stamps the answer. A visitor's first pick starts a round of five.

export const GAME = 'https://alllookdifferent.c2k.page';
export const ROUND = 5;

export type Nation = 'british' | 'german' | 'french';

export interface Face {
  id: string;
  nationality: Nation;
  name: string;
  born: number;
  image: string;
  author: string;
  license: string;
  /** Not there for the public domain */
  licenseUrl?: string;
  source: string;
}

/** Each nation's ink, "r, g, b" */
export const NATIONS: Record<Nation, { label: string; tint: string }> = {
  british: { label: 'British', tint: '139, 92, 246' },
  german: { label: 'German', tint: '16, 185, 129' },
  french: { label: 'French', tint: '239, 68, 68' },
};
export const NATION_IDS = Object.keys(NATIONS) as Nation[];

/** One passport on the desk */
export interface Page {
  /** Goes up with every deal, so React keeps the one that is leaving apart from the new one */
  turn: number;
  face: Face;
  /** How it came to lie, degrees */
  tilt: number;
  stamp?: { nation: Nation; ok: boolean; tilt: number };
}

export interface GameView {
  /** `demo` deals by itself. `done` has the score up. */
  phase: 'loading' | 'failed' | 'demo' | 'playing' | 'done';
  page: Page | null;
  /** The one on its way off the desk */
  gone: Page | null;
  /** Each guess of this round, right or wrong */
  results: boolean[];
  paused: boolean;
}

/** Seconds each part stays up */
const LOOK = 2.8;
const READ = 3.2;
const RIGHT = 2.4;
/** A miss stays longer, so there is time to read who it was */
const WRONG = 3;
const SCORE = 9;

const photo = (face: Face) => `${GAME}/${face.image}`;
const lean = (most: number) => (Math.random() * 2 - 1) * most;

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Five faces with at least one of each nation, so no round is all one country. */
function newRound(pool: Face[], first?: Face): Face[] {
  const rest = shuffle(pool.filter((f) => f !== first));
  const owed = NATION_IDS.filter((n) => n !== first?.nationality);
  const firsts = owed.flatMap((n) => rest.find((f) => f.nationality === n) ?? []);
  const fill = rest.filter((f) => !firsts.includes(f));
  const others = shuffle([...firsts, ...fill.slice(0, ROUND - firsts.length - (first ? 1 : 0))]);
  return first ? [first, ...others] : others;
}

export class SpotCheck {
  private pool: Face[] = [];
  /** What the demo deals next, or what is left of the round */
  private deck: Face[] = [];
  private photos = new Map<string, Promise<boolean>>();
  private turn = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What the clock is waiting to do, kept for when it is paused */
  private next: { after: number; run: () => void } | null = null;
  private listeners = new Set<() => void>();
  private view: GameView;

  constructor(still: boolean) {
    this.view = { phase: 'loading', page: null, gone: null, results: [], paused: still };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.view;

  start = async () => {
    const turn = ++this.turn;
    this.set({ phase: 'loading' });
    try {
      const res = await fetch('/api/all-look-faces');
      if (!res.ok) throw new Error(String(res.status));
      this.pool = (await res.json()) as Face[];
      if (turn === this.turn) this.demo();
    } catch {
      if (turn === this.turn) this.set({ phase: 'failed' });
    }
  };

  stop = () => {
    this.turn++;
    this.wait(null);
  };

  togglePause = () => {
    this.set({ paused: !this.view.paused });
    this.run();
  };

  guess = (nation: Nation) => {
    const { phase, page } = this.view;
    if (!page) return;
    if (phase === 'demo') {
      // A portrait nobody has stamped yet is the first of the round
      const open = !page.stamp;
      const round = newRound(this.pool, open ? page.face : undefined);
      this.deck = open ? round.slice(1) : round;
      this.set({ phase: 'playing', results: [], paused: false });
      if (!open) return void this.deal();
    } else if (phase !== 'playing' || page.stamp) return;

    const ok = nation === this.view.page!.face.nationality;
    this.stamp(nation, ok);
    this.set({ results: [...this.view.results, ok] });
    this.wait(ok ? RIGHT : WRONG, () => {
      if (this.deck.length) return void this.deal();
      this.set({ phase: 'done' });
      this.wait(SCORE, this.demo);
    });
  };

  again = () => {
    this.deck = newRound(this.pool);
    this.set({ phase: 'playing', results: [], paused: false });
    void this.deal();
  };

  private demo = () => {
    this.set({ phase: 'demo', results: [] });
    this.deck = [];
    void this.deal();
  };

  /** The next passport, once its photo is here. */
  private async deal() {
    const turn = ++this.turn;
    this.wait(null);
    const playing = this.view.phase === 'playing';
    let face: Face;
    for (;;) {
      if (!this.deck.length) this.deck = shuffle(this.pool);
      if (!this.deck.length) return this.set({ phase: 'failed' });
      face = this.deck.shift()!;
      const here = await this.load(face);
      if (turn !== this.turn) return;
      if (here) break;
      // Without its photo, somebody else from the same country stands in
      this.pool = this.pool.filter((f) => f !== face);
      const stand = this.pool.find(
        (f) => f.nationality === face.nationality && !this.deck.includes(f),
      );
      if (stand && playing) this.deck.unshift(stand);
    }
    // The one after it starts loading now
    if (this.deck[0]) void this.load(this.deck[0]);
    this.set({ gone: this.view.page, page: { turn, face, tilt: lean(1.8) } });
    if (!playing)
      this.wait(LOOK, () => {
        this.stamp(face.nationality, true);
        this.wait(READ, () => void this.deal());
      });
  }

  private stamp(nation: Nation, ok: boolean) {
    this.set({ page: { ...this.view.page!, stamp: { nation, ok, tilt: lean(13) } } });
  }

  private load(face: Face): Promise<boolean> {
    let photoHere = this.photos.get(face.id);
    if (!photoHere) {
      const img = new Image();
      img.src = photo(face);
      photoHere = img.decode().then(
        () => true,
        () => false,
      );
      this.photos.set(face.id, photoHere);
    }
    return photoHere;
  }

  private wait(after: number | null, run?: () => void) {
    this.next = after === null ? null : { after, run: run! };
    this.run();
  }

  private run() {
    clearTimeout(this.timer);
    const { next } = this;
    if (!next || this.view.paused) return;
    this.timer = setTimeout(() => {
      this.next = null;
      next.run();
    }, next.after * 1000);
  }

  private set(change: Partial<GameView>) {
    this.view = { ...this.view, ...change };
    for (const listener of this.listeners) listener();
  }
}
