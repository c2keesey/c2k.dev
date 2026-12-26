import { useEffect, useState } from 'react';

// The demo's own small Tower: five requests, and the trip each one makes from
// the phone and back. Nothing here talks to the real app.

export type RequestId = 'voice' | 'version' | 'track' | 'bell' | 'light';

export interface Request {
  id: RequestId;
  /** What gets typed into the phone */
  ask: string;
  /** Shown on the card once it is live */
  result: string;
  /** Its moon, and the dot on its card */
  color: string;
}

/** Each one changes the phone that asked for it. */
export const REQUESTS: Request[] = [
  {
    id: 'voice',
    ask: 'Let me say it instead of typing',
    result: 'Send work has a microphone.',
    color: '#c084fc',
  },
  {
    id: 'track',
    ask: 'Show how far along each one is',
    result: 'Cards show all five steps.',
    color: '#60a5fa',
  },
  {
    id: 'version',
    ask: 'Put the version up top',
    result: 'The version sits by the title.',
    color: '#2dd4bf',
  },
  {
    id: 'bell',
    ask: 'Ring a bell when something lands',
    result: 'A bell counts what landed.',
    color: '#fb923c',
  },
  { id: 'light', ask: 'Give it a light mode', result: 'Lights on.', color: '#f472b6' },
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
    text: 'Filed as an issue. It starts when the machine has room.',
    angle: 198,
    ms: 1000,
  },
  {
    label: 'Building',
    text: 'An agent makes the change in its own copy of the code.',
    angle: 270,
    ms: 3400,
  },
  { label: 'Review', text: 'It opens a pull request. The tests have to pass.', angle: 342, ms: 2600 },
  { label: 'Deploying', text: 'Merged. The tested build goes to the server.', angle: 414, ms: 2400 },
  { label: 'Live', text: 'The app in my hand is now the new one.', angle: 486, ms: 1800 },
];

export const BUILDING = 1;
export const LIVE = STAGES.length - 1;
/** Landed a moment ago, and no longer news */
const HOME = LIVE + 1;
export const landed = (flight: Flight) => flight.stage >= LIVE;
/** Still worth watching: flying, or only just down */
export const inView = (flight: Flight) => flight.stage < HOME;
/** Agents that can build at once; a third request has to wait. */
const ROOM = 2;

export interface Flight {
  request: Request;
  stage: number;
  /** When it got to this stage, on the performance clock. Kept from landing on. */
  since: number;
}

/** Move every flight that is due. Returns the same array when none is. */
function advance(flights: Flight[], now: number): Flight[] {
  let building = flights.filter((f) => f.stage === BUILDING).length;
  let moved = false;
  const next = flights.map((flight) => {
    if (flight.stage === HOME || now - flight.since < STAGES[flight.stage].ms) return flight;
    if (flight.stage === 0) {
      if (building >= ROOM) return flight;
      building++;
    }
    moved = true;
    if (flight.stage === LIVE) return { ...flight, stage: HOME };
    return { ...flight, stage: flight.stage + 1, since: now };
  });
  return moved ? next : flights;
}

export function useFlights() {
  const [flights, setFlights] = useState<Flight[]>([]);
  const running = flights.some(inView);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setFlights((f) => advance(f, performance.now())), 100);
    return () => clearInterval(timer);
  }, [running]);

  return {
    flights,
    /** The request waiting in the composer */
    draft: REQUESTS.at(flights.length) as Request | undefined,
    send: () =>
      setFlights((f) =>
        f.length < REQUESTS.length
          ? [...f, { request: REQUESTS[f.length], stage: 0, since: performance.now() }]
          : f,
      ),
    reset: () => setFlights([]),
  };
}

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const count = (n: number) => ['None', 'One', 'Two', 'Three', 'Four', 'Five'][n];

/** What the chat says when asked how things stand: read off the flights themselves. */
export function report(flights: Flight[]) {
  if (flights.length === 0) return 'Nothing yet. Tower is empty.';
  const live = flights.filter(landed).length;
  const flying = flights.filter((f) => !landed(f));
  if (flying.length === 0) {
    return live === REQUESTS.length
      ? 'All five are live. This is the app you asked for.'
      : `${count(live)} live, nothing in the air.`;
  }
  const stages = ['queued', 'building', 'in review', 'deploying'].flatMap((doing, i) => {
    const n = flying.filter((f) => f.stage === i).length;
    return n > 0 ? [`${count(n).toLowerCase()} ${doing}`] : [];
  });
  const detail = flying.length === 1 ? `, ${stages[0].replace('one ', '')}` : `: ${list(stages)}`;
  return `${count(flying.length)} in the air${detail}. ${count(live)} live so far.`;
}
