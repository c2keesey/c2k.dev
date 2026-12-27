import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { TRAVEL, type Swell } from '@/lib/voyage';
import type { SwellReport } from '@/pages/api/swells';
import type { Rect } from './frame';
import type { Layout } from './swell-chart';
import type { Line } from './trace';

/** Undefined lights every swell; null lights the private ones; a name lights that repo's. */
export type Focus = string | null | undefined;

/**
 * What the chart and the page around it share. The offset and focus change every frame
 * while something moves, so they live outside React and listeners read them.
 */
export interface ChartState {
  report: SwellReport | null;
  swells: Swell[];
  /** ms between the time on the chart and the time now */
  offset: { current: number };
  focus: { current: Focus };
  setOffset: (ms: number) => void;
  /** Run the clock to an offset */
  runTo: (ms: number, duration?: number) => void;
  setFocus: (focus: Focus) => void;
  /** Where everything on the chart is, once it has been solved */
  layout: Layout | null;
  setLayout: (layout: Layout) => void;
  /** The space taken by names riding in on the swells */
  riders: { current: Rect[] };
  /** Called after the offset or focus changes */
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
  };
}

const ChartContext = createContext<ChartState | null>(null);

export const useChart = () => useContext(ChartContext)!;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const NONE: Swell[] = [];

export function ChartProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<SwellReport | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const offset = useRef(0);
  const focus = useRef<Focus>(undefined);
  const riders = useRef<Rect[]>([]);
  const listeners = useRef(new Set<() => void>());
  const zoom = useRef<ChartState['zoom']>({
    near: false, lent: false, away: false, trace: () => [],
  }).current;
  const frame = useRef(0);

  const controls = useMemo(() => {
    const tell = () => listeners.current.forEach((listener) => listener());
    const set = (ms: number) => {
      offset.current = ms;
      tell();
    };
    return {
      setOffset(ms: number) {
        cancelAnimationFrame(frame.current);
        set(ms);
      },
      runTo(ms: number, duration = 900) {
        cancelAnimationFrame(frame.current);
        if (reducedMotion()) return set(ms);
        const from = offset.current;
        const start = performance.now();
        const step = (now: number) => {
          const p = Math.min(1, Math.max(0, (now - start) / duration));
          set(from + (ms - from) * (1 - (1 - p) ** 4));
          if (p < 1) frame.current = requestAnimationFrame(step);
        };
        frame.current = requestAnimationFrame(step);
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
    const load = async () => {
      let next = 5 * 60_000;
      try {
        const res = await fetch('/api/swells');
        const body = (await res.json()) as SwellReport;
        if (!live) return;
        setReport(body);
        if (!body.swells) next = 5_000;
        else if (!arrived) {
          // The week just gone runs in, and comes to rest at now
          arrived = true;
          controls.setOffset(reducedMotion() ? 0 : -TRAVEL);
          controls.runTo(0, 3200);
        }
      } catch {
        next = 60_000;
      }
      if (live) timer = setTimeout(load, next);
    };
    load();
    return () => {
      live = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame.current);
    };
  }, [controls]);

  const value = useMemo(
    () => ({
      report, swells: report?.swells ?? NONE, offset, focus, riders, layout, setLayout, zoom, ...controls,
    }),
    [report, layout, zoom, controls],
  );
  return <ChartContext.Provider value={value}>{children}</ChartContext.Provider>;
}
