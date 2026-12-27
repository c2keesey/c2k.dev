import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { LOOP, TRAVEL, type Swell } from '@/lib/voyage';
import type { SwellReport } from '@/pages/api/swells';
import type { Rect } from './frame';
import type { Layout } from './swell-chart';
import type { Line } from './trace';

/** Undefined lights every swell; a name lights that repo's. */
export type Focus = string | undefined;

/**
 * What the chart and the page around it share. The offset and focus change every frame
 * while something moves, so they live outside React and listeners read them.
 */
export interface ChartState {
  report: SwellReport | null;
  loadFailed: boolean;
  swells: Swell[];
  /** ms between the time on the chart and the time now, half a loop either way */
  offset: { current: number };
  focus: { current: Focus };
  /** Whether the swells are coming in by themselves */
  running: { current: boolean };
  setRunning: (running: boolean) => void;
  setOffset: (ms: number) => void;
  /** Let this much time go by, ms. Called for every frame the swells are drawn in. */
  pass: (ms: number) => void;
  setFocus: (focus: Focus) => void;
  /** Where everything on the chart is, once it has been solved */
  layout: Layout | null;
  setLayout: (layout: Layout) => void;
  /** Called after the offset, the focus or the running changes */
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
  };
}

const ChartContext = createContext<ChartState | null>(null);

export const useChart = () => useContext(ChartContext)!;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const NONE: Swell[] = [];

/** An hour on the chart goes by in a second */
const PACE = 3600;
/** The week just gone runs in first, in this long, ms */
const ARRIVAL = 3200;

/** Keep to one loop, centered on now */
const wrap = (ms: number) => ((((ms + TRAVEL) % LOOP) + LOOP) % LOOP) - TRAVEL;

export function ChartProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<SwellReport | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [layout, setLayout] = useState<Layout | null>(null);
  const offset = useRef(0);
  const focus = useRef<Focus>(undefined);
  const running = useRef(true);
  const listeners = useRef(new Set<() => void>());
  const zoom = useRef<ChartState['zoom']>({
    near: false, lent: false, away: false, trace: () => [], back: null,
  }).current;

  const controls = useMemo(() => {
    const tell = () => listeners.current.forEach((listener) => listener());
    /** ms of the arrival still to come */
    let arriving = 0;
    return {
      setOffset(ms: number) {
        arriving = 0;
        offset.current = wrap(ms);
        tell();
      },
      arrive() {
        offset.current = -TRAVEL;
        arriving = ARRIVAL;
      },
      pass(ms: number) {
        let by = running.current ? ms * PACE : 0;
        if (arriving > 0) {
          const left = (at: number) => TRAVEL * (at / ARRIVAL) ** 4;
          const before = arriving;
          arriving = Math.max(0, arriving - ms);
          by += left(before) - left(arriving);
        }
        if (by === 0) return;
        offset.current = wrap(offset.current + by);
        tell();
      },
      setRunning(next: boolean) {
        running.current = next;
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
    let arrived = false;
    if (reducedMotion()) controls.setRunning(false);
    const load = async () => {
      let next = 5 * 60_000;
      try {
        const res = await fetch('/api/swells');
        const body = (await res.json()) as SwellReport;
        // An answer a browser kept from an older version of the site is no use either
        if (!res.ok || !body.surf) throw new Error(`swells ${res.status}`);
        if (!live) return;
        setLoadFailed(false);
        setReport(body);
        if (!body.swells) next = 5_000;
        else if (!arrived) {
          arrived = true;
          if (!reducedMotion()) controls.arrive();
        }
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

  const value = useMemo(
    () => ({
      report, loadFailed, swells: report?.swells ?? NONE, offset, focus, running, layout, setLayout, zoom, ...controls,
    }),
    [report, loadFailed, layout, zoom, controls],
  );
  return <ChartContext.Provider value={value}>{children}</ChartContext.Provider>;
}
