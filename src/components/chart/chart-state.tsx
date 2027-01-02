import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { isOpening } from '@/components/opening/opening';
import { BAY, LOOP, TRAVEL, type Swell } from '@/lib/voyage';
import type { SwellReport } from '@/pages/api/swells';
import type { Rect } from './frame';
import type { Layout } from './swell-chart';
import type { Line } from './trace';
import { FRONT } from './water';

/** Undefined lights every swell; a name lights that repo's. */
export type Focus = string | undefined;

/**
 * What the chart and the page around it share. The offset and focus change every frame
 * while something moves, so they live outside React and listeners read them.
 */
export interface ChartState {
  report: SwellReport | null;
  loadFailed: boolean;
  /** The sea has been heard from, or is not going to be waited for */
  known: boolean;
  swells: Swell[];
  /** ms between the time on the chart and the time now, half a loop either way */
  offset: { current: number };
  focus: { current: Focus };
  /** Let this much time go by, ms. Called for every frame the swells are drawn in. */
  pass: (ms: number) => void;
  /**
   * How far in the swells have come as the map opens, as a share of their trip: none of the
   * way until `arrive`, and without end once they are all in.
   */
  front: { current: number };
  /** Bring them in, from this far along */
  arrive: (from: number) => void;
  /** Put them there with nothing to watch */
  land: () => void;
  /** The map has opened and nothing is on its way in, so there is time for what can wait */
  settled: boolean;
  /** The map can be seen, so what is written on it may start to decode */
  revealed: boolean;
  reveal: () => void;
  setFocus: (focus: Focus) => void;
  /** Where everything on the chart is, once it has been solved */
  layout: Layout | null;
  setLayout: (layout: Layout) => void;
  /** Called after the offset or the focus changes */
  subscribe: (listener: () => void) => () => void;
  /** For the zoom into the project web */
  zoom: {
    /** The pointer is on the little web at home */
    near: boolean;
    /** The lines have left the chart: draw the water without them */
    lent: boolean;
    /** The chart is out of sight, behind the web */
    away: boolean;
    /** The lines in view as they are drawn right now, in page pixels */
    trace: (view: Rect) => Line[];
    /** Called in the frame the chart draws its lines again, for whoever had them */
    back: (() => void) | null;
    /** Put the web on the page now, if it is not there yet. False if its script is still on the way. */
    unfold: () => boolean;
    /** The web is on the page, with its cards to be measured */
    unfolded: boolean;
    /** Called as it gets there, for whoever had to wait for it */
    onUnfold: (() => void) | null;
    /** The zoom has had its dry run, so nothing is left to be compiled */
    rehearsed: boolean;
  };
}

declare global {
  interface Window {
    /** Asked for in the head of the page */
    firstReport?: Promise<Response>;
  }
}

const ChartContext = createContext<ChartState | null>(null);

export const useChart = () => useContext(ChartContext)!;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const NONE: Swell[] = [];

/** An hour on the chart goes by in a second */
export const PACE = 3600;
/** As the map opens, the swells come up from the west to the Bay in this long, ms */
const ARRIVAL = 2600;
/** Where that ends: past the last of them in the Bay */
const ASHORE = BAY[1] + FRONT;
/** They run this much faster than usual at first, and lose it on the way, ms on the chart */
const RUN = 9 * 3_600_000;
/** Whatever else goes wrong, the map counts as open after this long, ms */
const PATIENCE = 6000;
/** Longest the map waits for the sea before it is drawn without, ms. There is no hurry behind the opening picture. */
const LATE = { behind: 3500, bare: 1500 };
/** How soon to ask again for commits the server was still fetching, ms */
const AGAIN = { behind: 700, bare: 5000 };

/** Keep to one loop, centered on now */
const wrap = (ms: number) => ((((ms + TRAVEL) % LOOP) + LOOP) % LOOP) - TRAVEL;

export function ChartProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<SwellReport | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const offset = useRef(0);
  const focus = useRef<Focus>(undefined);
  const listeners = useRef(new Set<() => void>());
  const front = useRef(-1);
  const [settled, setSettled] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const reveal = useCallback(() => setRevealed(true), []);
  const zoom = useRef<ChartState['zoom']>({
    near: false, lent: false, away: false, trace: () => [], back: null,
    unfold: () => false, unfolded: false, onUnfold: null, rehearsed: false,
  }).current;

  const controls = useMemo(() => {
    const tell = () => listeners.current.forEach((listener) => listener());
    /** ms of the arrival still to come */
    let arriving = 0;
    let start = 0;
    const land = () => {
      arriving = 0;
      front.current = Infinity;
      setSettled(true);
    };
    return {
      land,
      arrive(from: number) {
        front.current = start = from;
        offset.current = wrap(offset.current - RUN);
        arriving = ARRIVAL;
      },
      pass(ms: number) {
        let by = ms * PACE;
        if (arriving > 0) {
          const left = (at: number) => RUN * (at / ARRIVAL) ** 3;
          const before = arriving;
          arriving = Math.max(0, arriving - ms);
          by += left(before) - left(arriving);
          front.current = start + (ASHORE - start) * (1 - (arriving / ARRIVAL) ** 2);
          if (arriving === 0) land();
        }
        offset.current = wrap(offset.current + by);
        tell();
      },
      setFocus(next: Focus) {
        focus.current = next;
        tell();
      },
      subscribe(listener: () => void) {
        listeners.current.add(listener);
        return () => void listeners.current.delete(listener);
      },
    };
  }, []);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let next = 5 * 60_000;
      try {
        // The page asks for the first one itself, before any script has loaded
        const asked = window.firstReport;
        window.firstReport = undefined;
        const res = await (asked ?? fetch('/api/swells'));
        const body = (await res.json()) as SwellReport;
        // An answer a browser kept from an older version of the site is no use either
        if (!res.ok || !body.surf) throw new Error(`swells ${res.status}`);
        if (!live) return;
        setLoadFailed(false);
        setReport(body);
        if (!body.swells) next = isOpening() ? AGAIN.behind : AGAIN.bare;
      } catch {
        if (live) setLoadFailed(true);
        next = 60_000;
      }
      if (live) timer = setTimeout(load, next);
    };
    load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [controls]);

  const [late, setLate] = useState(false);
  useEffect(() => {
    const timers = [setTimeout(() => setLate(true), isOpening() ? LATE.behind : LATE.bare), setTimeout(() => setSettled(true), PATIENCE)];
    return () => timers.forEach(clearTimeout);
  }, []);

  const known = report !== null || loadFailed || late;
  const value = useMemo(
    () => ({
      report, loadFailed, known, swells: report?.swells ?? NONE, offset, focus, layout, setLayout, front, settled,
      revealed, reveal, zoom, ...controls,
    }),
    [report, loadFailed, known, layout, settled, revealed, reveal, zoom, controls],
  );
  return <ChartContext.Provider value={value}>{children}</ChartContext.Provider>;
}
