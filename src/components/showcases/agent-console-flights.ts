// The demo's own small Tower: five requests, and the trip each one makes from
// the phone and back. Nothing here talks to the real app.

export type RequestId = 'voice' | 'version' | 'track' | 'bell' | 'light';

export interface Request {
  id: RequestId;
  /** What gets typed into the phone */
  ask: string;
  /** Shown on the card once it is live */
  result: string;
  /** Its moon, the dot on its card and its light on the edge, "r, g, b" */
  color: string;
}

/** Each one changes the phone that asked for it. */
export const REQUESTS: Request[] = [
  {
    id: 'voice',
    ask: 'Let me dictate requests',
    result: 'Added a mic button.',
    color: '192, 132, 252',
  },
  {
    id: 'track',
    ask: 'Show progress on each card',
    result: 'Added a progress bar.',
    color: '96, 165, 250',
  },
  {
    id: 'version',
    ask: 'Show the version up top',
    result: 'Added the version number.',
    color: '45, 212, 191',
  },
  {
    id: 'bell',
    ask: 'Count updates on the bell icon',
    result: 'Added an update counter.',
    color: '251, 146, 60',
  },
  { id: 'light', ask: 'Add a light mode', result: 'Switched to light mode.', color: '244, 114, 182' },
];

export interface Stage {
  label: string;
  text: string;
  /** Where it sits on the orbit, in degrees clockwise from three o'clock */
  angle: number;
  /** How long a request spends in it */
  ms: number;
}

export const STAGES: Stage[] = [
  {
    label: 'Queued',
    text: 'Waiting for a free agent.',
    angle: 198,
    ms: 1000,
  },
  {
    label: 'Building',
    text: 'An agent edits its copy of the app.',
    angle: 270,
    ms: 3400,
  },
  { label: 'Review', text: 'Tests run on the pull request.', angle: 342, ms: 2600 },
  { label: 'Deploying', text: 'The server installs the update.', angle: 414, ms: 2400 },
  { label: 'Live', text: 'The change shows up on my phone.', angle: 486, ms: 1500 },
];

export const BUILDING = 1;
export const LIVE = STAGES.length - 1;
/** Down, and showing on the phone */
const HOME = LIVE + 1;
export const landed = (flight: Flight) => flight.stage === HOME;
/** Agents that can build at once; a third request has to wait. */
const ROOM = 2;
/** Where the orbit passes the phone, in degrees like the stages */
export const PHONE = 162;
/** How long the edge of the card stays lit after a landing, seconds */
export const FLARE = 1.7;
/** Left alone this long, the demo sends the next one, then starts over, ms */
const FIRST = 1800;
const NEXT = 3200;
const AGAIN = 6000;

export interface Flight {
  request: Request;
  stage: number;
  /** When it got to this stage, and how far around it was, on the tower's own clock */
  since: number;
  from: number;
  /** When it came down, on the page's clock */
  down: number;
}

const ease = (t: number) => 1 - (1 - Math.min(1, t)) ** 4;

/**
 * Keeps the time for every flight, so holding it holds them all. React hears about it once a
 * stage; what moves reads `place` every frame.
 */
export class Tower {
  flights: Flight[] = [];
  /** Landings still lighting up the edge of the card */
  flares: { color: string; age: number }[] = [];
  /** Goes up whenever there is something new to draw */
  version = 0;

  private now = 0;
  /** When something was last in the air, or sent */
  private busy = 0;
  private paused = false;
  private listeners = new Set<() => void>();
  private snapshot = { flights: this.flights, paused: false };

  /** With `still`, nothing travels: a request is shown at each stage, and waits to be sent. */
  constructor(private still: boolean) {}

  tick(seconds: number) {
    if (this.paused || seconds === 0) return;
    this.now += seconds * 1000;
    if (this.flares.length) {
      for (const flare of this.flares) flare.age += seconds;
      this.flares = this.flares.filter(({ age }) => age < FLARE);
      this.version++;
    }

    let building = this.flights.filter((f) => f.stage === BUILDING).length;
    let moved = false;
    const next = this.flights.map((flight) => {
      if (flight.stage === HOME || this.now - flight.since < STAGES[flight.stage].ms) return flight;
      if (flight.stage === 0) {
        if (building >= ROOM) return flight;
        building++;
      }
      moved = true;
      const on = {
        ...flight,
        stage: flight.stage + 1,
        since: this.now,
        from: this.angle(flight),
      };
      if (landed(on)) {
        on.down = performance.now();
        if (!this.still) this.flares.push({ color: flight.request.color, age: 0 });
      }
      return on;
    });

    if (!next.every(landed)) {
      this.busy = this.now;
      if (!this.still) this.version++;
    }
    if (moved) this.change(next);
    else if (!this.still) this.carryOn();
  }

  /** Nobody is pressing anything, so the demo goes on by itself. */
  private carryOn() {
    const idle = this.now - this.busy;
    const sent = this.flights.length;
    if (sent === REQUESTS.length) {
      if (idle > AGAIN) this.reset();
    } else if (idle > (sent ? NEXT : FIRST)) this.send();
  }

  private angle({ stage, since, from, request }: Flight): number {
    const t = this.now - since;
    if (stage === HOME) return PHONE + 360;
    if (this.still) return STAGES[stage].angle;
    if (stage === 0) {
      const place = this.flights.filter((f) => f.stage === 0).findIndex((f) => f.request === request);
      return from + (STAGES[0].angle - Math.max(0, place) * 11 - from) * ease(t / 1000);
    }
    // It spends each stage crossing that stage's part of the orbit, so it passes the label midway
    const to = stage === LIVE ? PHONE + 360 : STAGES[stage].angle + 36;
    return from + (to - from) * Math.min(1, t / STAGES[stage].ms);
  }

  /** Where a flight is right now. */
  place(flight: Flight) {
    return { angle: this.angle(flight), opacity: landed(flight) ? 0 : 1 };
  }

  send = () => {
    const request = REQUESTS[this.flights.length];
    if (!request) return;
    this.busy = this.now;
    this.change([...this.flights, { request, stage: 0, since: this.now, from: PHONE, down: 0 }]);
  };

  reset = () => {
    this.busy = this.now;
    this.change([]);
  };

  togglePause = () => {
    this.paused = !this.paused;
    this.emit();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  private change(flights: Flight[]) {
    this.flights = flights;
    this.version++;
    this.emit();
  }

  private emit() {
    this.snapshot = { flights: this.flights, paused: this.paused };
    for (const listener of this.listeners) listener();
  }
}

/** What is happening, in a sentence. */
export function caption(flights: Flight[]): string {
  // The one furthest along, or else the last to come down
  const lead = flights.find((f) => !landed(f));
  if (!lead) {
    const last = flights.at(-1);
    if (!last) return 'I ask for changes to the app from inside the app.';
    if (flights.length === REQUESTS.length) return 'All five changes are live on my phone.';
    return `${last.request.result} The app just changed on my phone.`;
  }
  const { ask } = lead.request;
  return [
    `I asked for a change: “${ask}.”`,
    `An agent is building “${ask}.”`,
    `The tests are running on “${ask}.”`,
    `The server is installing “${ask}.”`,
    `“${ask}” is on its way back to my phone.`,
  ][lead.stage];
}

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const count = (n: number) => ['None', 'One', 'Two', 'Three', 'Four', 'Five'][n];

/** What the chat says when asked how things stand: read off the flights themselves. */
export function report(flights: Flight[]) {
  if (flights.length === 0) return 'Send your first request in Tower.';
  const live = flights.filter(landed).length;
  const flying = flights.filter((f) => !landed(f));
  if (flying.length === 0) {
    return live === REQUESTS.length
      ? 'All five changes are live.'
      : `${count(live)} live. No requests pending.`;
  }
  const stages = ['queued', 'building', 'in review', 'deploying', 'about to land'].flatMap((doing, i) => {
    const n = flying.filter((f) => f.stage === i).length;
    return n > 0 ? [`${count(n).toLowerCase()} ${doing}`] : [];
  });
  const detail = list(stages);
  const pending = `${detail[0].toUpperCase()}${detail.slice(1)}.`;
  return live ? `${pending} ${count(live)} live.` : pending;
}
