import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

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

/** Follows the view in the URL, and runs the zoom whenever it changes. */
export function useZoom(refs: {
  water: RefObject<HTMLDivElement | null>;
  web: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
}) {
  const { water, web, canvas } = refs;
  const { view } = useView();
  const { zoom } = useChart();

  const [phase, setPhase] = useState<Phase | null>(null);
  const [timing, setTiming] = useState(DIRECT);
  /** How often each side has been opened: text decodes again on every visit */
  const [visits, setVisits] = useState({ water: 1, web: 0 });

  const shown = useRef<View | null>(null);
  const strokes = useRef<Strokes | null>(null);
  const crossing = useRef<Crossing | null>(null);
  /** How far the web's own lines have taken over from the moving ones */
  const cooled = useRef(0);

  /** Put the water where the camera says. It grows past the edges of the page and thins out. */
  const move = useCallback(
    (e: number, lens?: { x: number; y: number; zoom: number }) => {
      const layer = water.current!;
      const [chart, content] = layer.querySelectorAll<HTMLElement>('[data-sheet]');
      for (const sheet of [chart, content]) {
        sheet.style.transform = lens ? `scale(${lens.zoom})` : '';
        if (!lens) continue;
        const x = lens.x + layer.scrollLeft - sheet.offsetLeft;
        const y = lens.y + layer.scrollTop - sheet.offsetTop;
        sheet.style.transformOrigin = `${x}px ${y}px`;
      }
      chart.style.opacity = String(1 - smooth(0.1, 0.6, e));
      content.style.opacity = String(1 - smooth(0, 0.22, e));
    },
    [water],
  );

  const start = useCallback(
    (next: View) => {
      const goal = next === 'web' ? 1 : 0;
      const layer = water.current!;
      zoom.near = false;
      strokes.current ??= createStrokes(canvas.current!);
      if (reducedMotion() || !strokes.current) {
        move(goal);
        setPhase(next);
        return;
      }

      let run = crossing.current;
      if (!run) {
        const { clientWidth: w, clientHeight: h, scrollTop: y } = layer;
        const lines = zoom.trace({ x: 0, y, w, h });
        run = crossing.current = createCrossing(drawPlan(layer, web.current!, lines), goal ? 0 : 1);
        cooled.current = goal ? 0 : 1;
        strokes.current.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
      }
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
    [water, web, canvas, move, zoom],
  );

  useEffect(() => {
    if (view === null || view === shown.current) return;
    const first = shown.current === null;
    shown.current = view;
    if (view === 'web') setVisits((v) => ({ ...v, web: v.web + 1 }));
    if (!first) return start(view);
    move(view === 'web' ? 1 : 0);
    setPhase(view === 'web' && !reducedMotion() ? 'in' : view);
  }, [view, start, move]);

  // One frame at a time
  useEffect(() => {
    if (phase !== 'in' && phase !== 'out') return;
    const goal = phase === 'in' ? 1 : 0;
    const lines = web.current!.querySelectorAll<HTMLElement>('[data-slot=web-lines]');
    const { clientWidth, clientHeight } = water.current!;
    let last = performance.now();
    let waited = 0;
    let greeted = false;
    let raf = requestAnimationFrame(function frame(now) {
      const run = crossing.current;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      waited += dt;
      run?.step(dt);

      const span = run?.span ?? 0.9;
      const time = run?.time ?? waited;
      const want = goal ? smooth(span - 0.1, span + COOL, time) : 0;
      cooled.current += Math.max(-dt / 0.16, Math.min(dt / 0.3, want - cooled.current));
      for (const el of lines) el.style.opacity = String(cooled.current);

      const resized =
        water.current!.clientWidth !== clientWidth || water.current!.clientHeight !== clientHeight;
      const done = goal ? time > span + COOL + 0.1 : !run || run.atRest();
      if (done || (run && resized)) {
        crossing.current = null;
        zoom.lent = goal === 1;
        cooled.current = goal;
        for (const el of lines) el.style.opacity = String(goal);
        move(goal);
        setPhase(goal ? 'web' : 'water');
        // The chart needs a frame to pick its lines back up
        requestAnimationFrame(() => strokes.current?.clear());
        return;
      }

      if (run) {
        const camera = run.camera();
        zoom.lent = true;
        move(camera.e, camera);
        strokes.current!.draw(run.render(cooled.current));
        if (!goal && !greeted && camera.e < 0.3) {
          greeted = true;
          setVisits((v) => ({ ...v, water: v.water + 1 }));
        }
      }
      raf = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(raf);
  }, [phase, water, web, move, zoom]);

  return { phase: phase ?? 'water', timing, visits };
}
