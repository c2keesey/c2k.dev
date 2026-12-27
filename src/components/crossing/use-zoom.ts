import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';

import { reducedMotion, useChart } from '@/components/chart/chart-state';
import { PROJECTS } from '@/data/projects';
import { useView, type View } from '@/hooks/use-view';
import { createCrossing, type Crossing } from './crossing';
import { drawPlan } from './plan';
import { createStrokes, type Strokes } from './strokes';

/** At rest on one side, or on the way to it */
export type Phase = 'water' | 'in' | 'web' | 'out';

export interface Timing {
  /** When each project lands, ms after the web starts to open */
  arrivals: Record<string, number>;
  /** When the camera stops, ms. Zero if the page opened on the web and there was no way in. */
  settle: number;
}

/** Seconds a connection takes to cool from a swell line into its resting look */
const COOL = 0.8;

/** A link straight to the web skips the zoom, and the projects show one after another */
const DIRECT: Timing = {
  arrivals: Object.fromEntries(PROJECTS.map((p, i) => [p.id, i * 60])),
  settle: 0,
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The web's own connections, on the map and between the cards */
const linesOf = (web: HTMLElement) =>
  web.querySelectorAll<HTMLElement>('[data-slot=web-lines]');

/** Follows the view in the URL, and runs the zoom whenever it changes. */
export function useZoom(refs: {
  water: RefObject<HTMLDivElement | null>;
  web: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
}) {
  const { water, web, canvas } = refs;
  const { view } = useView();
  const { zoom, layout, report } = useChart();

  const [phase, setPhase] = useState<Phase | null>(null);
  const [timing, setTiming] = useState(DIRECT);
  /** How often each side has been opened: text decodes again on every visit */
  const [visits, setVisits] = useState({ water: 1, web: 0 });

  const shown = useRef<View | null>(null);
  const strokes = useRef<Strokes | null>(null);
  const crossing = useRef<Crossing | null>(null);
  /** How far the web's own lines have taken over from the moving ones */
  const cooled = useRef(0);

  /**
   * Put the water where the camera says. It grows past the edges of the page and thins out.
   * While it moves, the browser keeps one picture of it to scale instead of redrawing the
   * coast every frame. Out of sight it waits unscaled, so that picture is made at full size.
   */
  const move = useCallback(
    (e: number, lens?: { x: number; y: number; zoom: number }) => {
      const layer = water.current!;
      const [chart, content] = layer.querySelectorAll<HTMLElement>('[data-sheet]');
      for (const [sheet, opacity] of [
        [chart, 1 - smooth(0.1, 0.6, e)],
        [content, 1 - smooth(0, 0.22, e)],
      ] as const) {
        const { style } = sheet;
        const seen = opacity > 0;
        style.willChange = lens ? 'transform, opacity' : '';
        style.opacity = String(seen || !lens ? opacity : 0.001);
        style.transform = lens && seen ? `scale(${lens.zoom})` : '';
        if (!lens) continue;
        const x = lens.x + layer.scrollLeft - sheet.offsetLeft;
        const y = lens.y + layer.scrollTop - sheet.offsetTop;
        style.transformOrigin = `${x}px ${y}px`;
      }
    },
    [water],
  );

  /** Take the lines off the chart and work out where each one goes */
  const prepare = useCallback(
    (from: 0 | 1) => {
      const layer = water.current!;
      const { clientWidth: w, clientHeight: h, scrollTop: y } = layer;
      strokes.current!.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
      return createCrossing(drawPlan(layer, web.current!, zoom.trace({ x: 0, y, w, h })), from);
    },
    [water, web, zoom],
  );

  // A phone can take the canvas away while the page is in the background. The next zoom
  // starts it afresh.
  useEffect(() => {
    const el = canvas.current!;
    const lost = (e: Event) => {
      e.preventDefault();
      strokes.current = null;
    };
    el.addEventListener('webglcontextlost', lost);
    return () => el.removeEventListener('webglcontextlost', lost);
  }, [canvas]);

  // A dry run, unseen, so the first press does not wait for everything to be compiled
  const ready = layout !== null && report !== null;
  useEffect(() => {
    if (!ready || reducedMotion()) return;
    let raf = 0;
    const timer = setTimeout(() => {
      if (crossing.current || !water.current?.clientWidth) return;
      strokes.current ??= createStrokes(canvas.current!);
      if (!strokes.current) return;
      const run = prepare(0);
      run.turn(1);
      let left = 40;
      raf = requestAnimationFrame(function frame() {
        if (crossing.current) return;
        run.step(1 / 60);
        // Fully cooled, so there is nothing to see
        strokes.current?.draw(run.render(1));
        if (--left > 0) raf = requestAnimationFrame(frame);
        else strokes.current?.clear();
      });
    }, 1200);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [ready, water, canvas, prepare]);

  /** Come to rest on one side */
  const rest = useCallback(
    (side: View) => {
      const goal = side === 'web' ? 1 : 0;
      crossing.current = null;
      cooled.current = goal;
      zoom.lent = zoom.away = goal === 1;
      linesOf(web.current!).forEach((el) => (el.style.opacity = ''));
      move(goal);
      setPhase(side);
    },
    [web, move, zoom],
  );

  const start = useCallback(
    (next: View) => {
      const goal = next === 'web' ? 1 : 0;
      zoom.near = false;
      zoom.away = false;
      strokes.current ??= createStrokes(canvas.current!);
      if (reducedMotion() || !strokes.current) return rest(next);

      let run = crossing.current;
      if (!run) {
        if (goal) web.current!.scrollTop = 0;
        run = crossing.current = prepare(goal ? 0 : 1);
        cooled.current = goal ? 0 : 1;
      }
      // From the next frame on, the chart leaves its lines to us
      zoom.lent = true;
      run.turn(goal);
      if (goal) {
        const ms = (s: number) => Math.round(s * 1000);
        setTiming({
          arrivals: Object.fromEntries(Object.entries(run.arrivals).map(([id, s]) => [id, ms(s)])),
          settle: ms(run.span),
        });
      }
      setPhase(goal ? 'in' : 'out');
    },
    [web, canvas, prepare, rest, zoom],
  );

  useEffect(() => {
    if (view === null || view === shown.current) return;
    const first = shown.current === null;
    shown.current = view;
    if (view === 'web') setVisits((v) => ({ ...v, web: v.web + 1 }));
    if (!first) return start(view);
    zoom.away = view === 'web';
    move(view === 'web' ? 1 : 0);
    delete document.documentElement.dataset.view;
    setPhase(view === 'web' && !reducedMotion() ? 'in' : view);
  }, [view, start, move, zoom]);

  // One frame at a time, starting before the web first shows
  useLayoutEffect(() => {
    if (phase !== 'in' && phase !== 'out') return;
    const goal = phase === 'in' ? 1 : 0;
    const lines = linesOf(web.current!);
    const cool = () => lines.forEach((el) => (el.style.opacity = String(cooled.current)));
    cool();
    const { clientWidth, clientHeight } = water.current!;
    let last: number | null = null;
    let waited = 0;
    let greeted = false;
    let raf = requestAnimationFrame(function frame(now) {
      const run = crossing.current;
      const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      waited += dt;
      run?.step(dt);

      const span = run?.span ?? 0.9;
      const time = run?.time ?? waited;
      const want = goal ? smooth(span - 0.1, span + COOL, time) : 0;
      cooled.current += Math.max(-dt / 0.16, Math.min(dt / 0.3, want - cooled.current));
      cool();

      const resized =
        water.current!.clientWidth !== clientWidth || water.current!.clientHeight !== clientHeight;
      const done = goal ? time > span + COOL + 0.1 : !run || run.atRest();
      if (done || (run && resized)) {
        rest(goal ? 'web' : 'water');
        // The chart needs a frame to pick its lines back up
        requestAnimationFrame(() => strokes.current?.clear());
        return;
      }

      if (run) {
        const camera = run.camera();
        move(camera.e, camera);
        strokes.current?.draw(run.render(cooled.current));
        if (!goal && !greeted && camera.e < 0.3) {
          greeted = true;
          setVisits((v) => ({ ...v, water: v.water + 1 }));
        }
      }
      raf = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(raf);
  }, [phase, water, web, move, rest]);

  return { phase: phase ?? 'water', timing, visits };
}
