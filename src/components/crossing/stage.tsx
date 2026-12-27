import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { reducedMotion, useChart } from '@/components/chart/chart-state';
import { PanelContext } from '@/components/site/scramble';
import { PROJECTS } from '@/data/projects';
import { useView, type View } from '@/hooks/use-view';
import { createCrossing, type Crossing } from './crossing';
import { drawPlan } from './plan';
import { createStrokes, type Strokes } from './strokes';

/** At rest on one side, or on the way to it */
export type Phase = 'water' | 'in' | 'web' | 'out';

export interface WebState {
  phase: Phase;
  /** When each project lands, ms after the web starts to open */
  arrivals: Record<string, number>;
  /** When the camera stops, ms */
  settle: number;
}

/** For what surrounds the projects: comes up as they land, goes first */
export const RISE =
  'transition-opacity duration-700 ease-out group-data-[phase=water]/web:opacity-0 group-data-[phase=in]/web:delay-(--rise) group-data-[phase=out]/web:opacity-0 group-data-[phase=out]/web:duration-200';

/** Seconds a connection takes to cool from a swell line into its resting look */
const COOL = 0.8;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** When each project shows if the page opens on the web, with no lines to wait for, ms */
const ENTRANCE = Object.fromEntries(PROJECTS.map((p, i) => [p.id, i * 60]));

/**
 * The home page: the water in front, the project web inside it. The two never share the
 * page except during the zoom, which takes the lines off the chart, turns them into the
 * web's connections and moves the camera, all at once.
 */
export function Stage({
  water,
  web,
}: {
  water: ReactNode;
  web: (state: WebState) => ReactNode;
}) {
  const { view } = useView();
  const { zoom } = useChart();
  const panel = useContext(PanelContext);
  const waterLayer = useRef<HTMLDivElement>(null);
  const webLayer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Strokes | null>(null);
  const crossing = useRef<Crossing | null>(null);

  const [phase, setPhase] = useState<Phase | null>(null);
  const [timing, setTiming] = useState({ arrivals: ENTRANCE, settle: 0 });
  const [visits, setVisits] = useState({ water: 1, web: 0 });
  const settled = useRef<View | null>(null);
  /** How far the web's own lines have taken over from the moving ones */
  const ebb = useRef(0);

  /** Put the page where the camera says: the chart grows past its edges and thins out */
  const move = useCallback((e: number, x = 0, y = 0, scale = 1) => {
    const layer = waterLayer.current!;
    const [chart, content] = layer.querySelectorAll<HTMLElement>('[data-sheet]');
    const lens = scale === 1 ? '' : `scale(${scale})`;
    for (const sheet of [chart, content]) {
      sheet.style.transform = lens;
      sheet.style.transformOrigin = `${x + layer.scrollLeft - sheet.offsetLeft}px ${y + layer.scrollTop - sheet.offsetTop}px`;
    }
    chart.style.opacity = String(1 - smooth(0.1, 0.6, e));
    content.style.opacity = String(1 - smooth(0, 0.22, e));
  }, []);

  const cross = useCallback(
    (next: View) => {
      const goal = next === 'web' ? 1 : 0;
      const [layer, inner] = [waterLayer.current!, webLayer.current!];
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
        run = crossing.current = createCrossing(drawPlan(layer, inner, lines), goal ? 0 : 1);
        ebb.current = goal ? 0 : 1;
        strokes.current.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
      }
      run.turn(goal);
      if (goal) {
        setTiming({
          arrivals: Object.fromEntries(Object.entries(run.arrivals).map(([id, s]) => [id, Math.round(s * 1000)])),
          settle: Math.round(run.span * 1000),
        });
      }
      setPhase(goal ? 'in' : 'out');
    },
    [move, zoom],
  );

  useEffect(() => {
    if (view === null || view === settled.current) return;
    const first = settled.current === null;
    settled.current = view;
    setVisits((v) => ({ ...v, [view]: v[view] + (first && view === 'water' ? 0 : 1) }));
    if (!first) return cross(view);
    move(view === 'web' ? 1 : 0);
    // A link straight to the web: it draws itself where it stands
    setPhase(view === 'web' && !reducedMotion() ? 'in' : view);
  }, [view, cross, move]);

  // Run the zoom, one frame at a time
  const moving = phase === 'in' || phase === 'out';
  useEffect(() => {
    if (!moving) return;
    const lines = webLayer.current!.querySelectorAll<HTMLElement>('[data-slot=web-lines]');
    const goal = phase === 'in' ? 1 : 0;
    let last = performance.now();
    let waited = 0;
    let raf = requestAnimationFrame(function frame(now) {
      const run = crossing.current;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      waited += dt;
      run?.step(dt);
      const span = run?.span ?? 0.9;
      const time = run?.time ?? waited;
      const cooled = goal ? smooth(span - 0.1, span + COOL, time) : 0;
      ebb.current += Math.max(-dt / 0.16, Math.min(dt / 0.3, cooled - ebb.current));
      for (const el of lines) el.style.opacity = String(ebb.current);

      if (goal ? time > span + COOL + 0.1 : run!.atRest()) {
        crossing.current = null;
        zoom.lent = goal === 1;
        move(goal);
        setPhase(goal ? 'web' : 'water');
        // The chart needs a frame to pick its lines back up
        requestAnimationFrame(() => strokes.current?.clear());
        return;
      }
      if (run) {
        const { x, y, zoom: scale, e } = run.camera();
        zoom.lent = true;
        move(e, x, y, scale);
        strokes.current!.draw(run.render(ebb.current));
      }
      raf = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(raf);
  }, [moving, phase, move, zoom]);

  const inWeb = phase === 'in' || phase === 'web';
  return (
    <div data-phase={phase ?? 'water'} className="group/stage relative h-full overflow-hidden">
      <div
        ref={waterLayer}
        data-layer="water"
        inert={inWeb}
        className="absolute inset-0 overflow-x-hidden overflow-y-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin] data-[off=true]:invisible"
        data-off={phase === 'web'}
      >
        <PanelContext value={{ active: panel.active && phase !== 'web', visits: visits.water }}>
          {water}
        </PanelContext>
      </div>
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      <div
        ref={webLayer}
        data-layer="web"
        data-phase={phase ?? 'water'}
        inert={!inWeb}
        style={{ '--rise': `${Math.round(timing.settle * 0.6)}ms` } as CSSProperties}
        className="group/web absolute inset-0 overflow-x-hidden overflow-y-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin] data-[phase=water]:invisible lg:overflow-hidden"
      >
        <PanelContext value={{ active: panel.active && inWeb, visits: visits.web }}>
          {web({ phase: phase ?? 'water', ...timing })}
        </PanelContext>
      </div>
    </div>
  );
}
