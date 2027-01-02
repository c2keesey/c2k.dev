import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { reducedMotion, useChart } from '@/components/chart/chart-state';
import { isOpening } from '@/components/opening/opening';
import { PROJECTS } from '@/data/projects';
import { useView, type View } from '@/hooks/use-view';
import { createCrossing, type Crossing } from './crossing';
import { watchHand } from './hand';
import { drawPlan } from './plan';
import { whenIdle } from '@/lib/utils';
import { createStrokes, prepareStrokes, type Strokes } from './strokes';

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

/**
 * Let go with everything a third smaller, or half as large again, and the zoom goes on by
 * itself. Short of that it springs back. The natural log of the change in size.
 */
const ENOUGH = 0.42;
/** Where there can only be a cut there is nothing to look at first, so one notch of a wheel will do */
const CUT = 0.3;

/** A link straight to the web skips the zoom, and the projects show one after another */
const DIRECT: Timing = {
  arrivals: Object.fromEntries(PROJECTS.map((p, i) => [p.id, i * 60])),
  settle: 0,
};
/** and its connections after them, ms */
const DIRECT_LINES = 1700;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const other = (side: View): View => (side === 'web' ? 'water' : 'web');

/** The web's own connections, on the map and between the cards */
const linesOf = (web: HTMLElement) =>
  web.querySelectorAll<HTMLElement>('[data-slot=web-lines]');

/** Follows the view in the URL, and runs the zoom whenever it changes or a hand pulls at it. */
export function useZoom(refs: {
  stage: RefObject<HTMLDivElement | null>;
  water: RefObject<HTMLDivElement | null>;
  web: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
}) {
  const { stage, water, web, canvas } = refs;
  const { view, go } = useView();
  const { zoom, layout, settled } = useChart();

  const [phase, setPhase] = useState<Phase | null>(null);
  const [held, setHeld] = useState(false);
  const [timing, setTiming] = useState(DIRECT);
  /** How often each side has been opened: text decodes again on every visit */
  const [visits, setVisits] = useState({ water: 1, web: 0 });

  /** The side it rests on, or is on its way to */
  const shown = useRef<View | null>(null);
  const strokes = useRef<Strokes | null>(null);
  const crossing = useRef<Crossing | null>(null);
  /** Where the camera was when a hand last took hold of it */
  const grip = useRef<number | null>(null);
  /** A hand has let go of the crossing for good, and the view is about to change */
  const parted = useRef(false);
  /** How far the web's own lines have taken over from the moving ones */
  const cooled = useRef(0);
  const raf = useRef(0);
  const ready = layout !== null;
  const charted = useRef(ready);
  charted.current = ready;

  /**
   * Put the water where the camera says. It grows past the edges of the page and thins out.
   * While it moves, the browser keeps one picture of it to scale instead of redrawing the
   * coast every frame. Out of sight it waits unscaled, so that picture is made at full size.
   *
   * It is never quite solid until it stops. The moment it is, Chrome moves the water's canvas
   * onto a layer of its own, and everything stands still for up to a third of a second.
   */
  const move = useCallback(
    (e: number, lens?: ReturnType<Crossing['camera']>) => {
      const layer = water.current!;
      for (const sheet of layer.querySelectorAll<HTMLElement>('[data-sheet]')) {
        const opacity = 1 - (sheet.dataset.sheet === 'chart' ? smooth(0.1, 0.62, e) : smooth(0, 0.2, e));
        const { style } = sheet;
        const seen = opacity > 0;
        style.willChange = lens ? 'transform, opacity' : '';
        style.opacity = String(lens ? Math.max(0.001, Math.min(0.999, opacity)) : opacity);
        style.transform =
          lens && seen
            ? `translate(${lens.slide.map((d) => `${d * lens.zoom}px`).join()}) scale(${lens.zoom})`
            : '';
        if (!lens) continue;
        const x = lens.x + layer.scrollLeft - sheet.offsetLeft;
        const y = lens.y + layer.scrollTop - sheet.offsetTop;
        style.transformOrigin = `${x}px ${y}px`;
      }
    },
    [water],
  );

  /** On the way out the projects go with the camera, and thin out. Coming in, they land in place. */
  const trail = useCallback(
    (run: Crossing | null) => {
      const { style } = web.current!;
      const out = run?.start === 1;
      style.transform = out ? `matrix(${run.web().join()})` : '';
      style.transformOrigin = out ? '0 0' : '';
      style.opacity = out ? String(smooth(0.72, 0.97, run.camera().e)) : '';
    },
    [web],
  );

  /** Take the lines off the chart and work out where each one goes */
  const prepare = useCallback(
    (from: 0 | 1) => {
      const layer = water.current!;
      strokes.current!.resize(layer.clientWidth, layer.clientHeight, Math.min(2, window.devicePixelRatio || 1));
      return createCrossing(drawPlan(layer, web.current!, (view) => zoom.trace(view)), from);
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

  // A dry run, unseen, so the first press does not wait for everything to be compiled. It is
  // not worth holding up the swells for as they come in, so it waits until they have. The web is
  // put on the page at about the same time, and on a phone its cards are where the lines go, so
  // it waits for that too. Behind the opening picture none of it is in the way, and the map
  // waits for it.
  useEffect(() => {
    const hidden = isOpening();
    if (!ready || !(settled || hidden) || zoom.rehearsed || reducedMotion()) return;
    let live = true;
    let dry = 0;
    let cancel = () => {};
    const rehearse = async () => {
      if (crossing.current || !water.current?.clientWidth) return;
      const made = strokes.current ?? (await prepareStrokes(canvas.current!));
      if (!live || crossing.current) return;
      strokes.current ??= made;
      if (!strokes.current) return void (zoom.rehearsed = true);
      const run = prepare(0);
      run.turn(1);
      let left = hidden ? 10 : 40;
      dry = requestAnimationFrame(function frame() {
        if (crossing.current) return;
        run.step(1 / 60);
        // Fully cooled, so there is nothing to see
        strokes.current?.draw(run.render(1));
        if (--left > 0) dry = requestAnimationFrame(frame);
        else {
          strokes.current?.clear();
          zoom.rehearsed = true;
        }
      });
    };
    const begin = () => {
      zoom.onUnfold = null;
      if (hidden) rehearse();
      else cancel = whenIdle(rehearse);
    };
    if (zoom.unfolded) begin();
    else zoom.onUnfold = begin;
    return () => {
      live = false;
      zoom.onUnfold = null;
      cancel();
      cancelAnimationFrame(dry);
    };
  }, [ready, settled, water, canvas, prepare, zoom]);

  /** Come to rest on one side */
  const rest = useCallback(
    (side: View) => {
      const goal = side === 'web' ? 1 : 0;
      cancelAnimationFrame(raf.current);
      crossing.current = null;
      parted.current = false;
      zoom.lent = zoom.away = goal === 1;
      linesOf(web.current!).forEach((el) => (el.style.opacity = ''));
      move(goal);
      trail(null);
      // Unseen from now on, though the page only hears of it a frame later
      if (!goal) web.current!.style.opacity = '0';
      setHeld(false);
      setPhase(side);
      // Ours go in the very frame the chart draws its own again. A frame with both is a flash.
      zoom.back = () => {
        zoom.back = null;
        if (!crossing.current) strokes.current?.clear();
      };
      if (goal) zoom.back();
    },
    [web, move, trail, zoom],
  );

  /** Leave the side it is resting on. Null where there can be no zoom, only a cut. */
  const leave = useCallback(
    (side: View) => {
      if (!zoom.unfold()) return null;
      strokes.current ??= createStrokes(canvas.current!);
      if (reducedMotion() || !strokes.current || !charted.current) return null;
      zoom.near = false;
      zoom.away = false;
      if (side === 'water') web.current!.scrollTop = 0;
      const run = (crossing.current = prepare(side === 'web' ? 1 : 0));
      // From the next frame on, the chart leaves its lines to us
      zoom.lent = true;

      const lines = linesOf(web.current!);
      cooled.current = run.start;
      const cool = () => lines.forEach((el) => (el.style.opacity = String(cooled.current)));
      cool();
      const { clientWidth, clientHeight, scrollLeft: waterLeft, scrollTop: waterTop } = water.current!;
      const { scrollTop: webTop } = web.current!;
      let last: number | null = null;
      // The water's text decodes as it comes back, if it was ever out of sight
      let gone = side === 'web';
      let greeted = false;
      raf.current = requestAnimationFrame(function frame(now) {
        const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
        last = now;
        run.step(dt);

        const want = run.held
          ? run.start * (1 - smooth(0, 0.4, run.pulled()))
          : run.goal * Math.max(cooled.current, smooth(run.span - 0.1, run.span + COOL, run.time));
        cooled.current += Math.max(-dt / 0.16, Math.min(dt / 0.3, want - cooled.current));
        cool();

        const resized =
          water.current!.clientWidth !== clientWidth || water.current!.clientHeight !== clientHeight;
        const done = run.goal ? run.time > run.span + COOL + 0.1 : run.atRest();
        if (resized || (done && !run.held)) return rest(shown.current!);

        const camera = run.camera();
        move(camera.e, camera);
        // Either side can be scrolled before the lines are home, and they go with it
        const [x, y] = run.goal
          ? [0, webTop - web.current!.scrollTop]
          : [waterLeft - water.current!.scrollLeft, waterTop - water.current!.scrollTop].map((d) => d * camera.zoom);
        canvas.current!.style.translate = `${x}px ${y}px`;
        trail(run);
        strokes.current?.draw(run.render(cooled.current));
        gone ||= camera.e > 0.2;
        if (gone && !run.goal && !run.held && !greeted && camera.e < 0.3) {
          greeted = true;
          setVisits((v) => ({ ...v, water: v.water + 1 }));
        }
        raf.current = requestAnimationFrame(frame);
      });
      return run;
    },
    [water, web, canvas, move, trail, prepare, rest, zoom],
  );
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const start = useCallback(
    (next: View) => {
      const goal = next === 'web' ? 1 : 0;
      const run = crossing.current ?? leave(other(next));
      if (!run) return rest(next);
      run.turn(goal);
      parted.current = false;
      setHeld(false);
      if (goal) {
        const ms = (s: number) => Math.round(s * 1000);
        setTiming({
          arrivals: Object.fromEntries(Object.entries(run.arrivals).map(([id, s]) => [id, ms(s)])),
          settle: ms(run.span),
        });
      }
      setPhase(goal ? 'in' : 'out');
    },
    [leave, rest],
  );

  useEffect(() => {
    if (view === null || view === shown.current) return;
    const first = shown.current === null;
    shown.current = view;
    if (view === 'web') setVisits((v) => ({ ...v, web: v.web + 1 }));
    if (!first) return start(view);
    delete document.documentElement.dataset.view;
    zoom.away = view === 'web';
    move(view === 'web' ? 1 : 0);
    if (view === 'water' || reducedMotion()) return setPhase(view);
    setPhase('in');
    for (const el of linesOf(web.current!)) {
      el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], DIRECT_LINES);
    }
    const timer = setTimeout(() => setPhase((p) => (p === 'in' ? 'web' : p)), DIRECT_LINES);
    return () => clearTimeout(timer);
  }, [view, start, move, web, zoom]);

  // Scroll or pinch, and the zoom goes with the hand: a little way and it springs back, far
  // enough and it goes on by itself
  const now = useRef(phase);
  now.current = phase;
  useEffect(
    () =>
      watchHand(stage.current!, {
        way: () => (parted.current ? null : now.current === 'web' ? 'out' : now.current === 'water' ? 'in' : null),
        leaving: () => crossing.current !== null && now.current === 'out',
        pull(amount) {
          const side = shown.current!;
          if (parted.current || now.current !== side) return;
          // What is left of a scroll that has got across already is not a pull back
          if (side === 'web' ? amount > 0 : amount < 0) return;
          const run = crossing.current ?? leave(side);
          const far = run ? run.pulled() >= 1 : Math.abs(amount) > CUT;
          if (far) {
            parted.current = true;
            return go(other(side));
          }
          if (!run) return;
          // Taking hold again while it springs back carries on from there, so a wheel turned
          // slowly gets somewhere too
          grip.current ??= run.camera().e;
          run.hold(grip.current + amount / Math.log(run.zoom));
          setHeld(true);
        },
        drop() {
          grip.current = null;
          const run = crossing.current;
          if (!run?.held || parted.current) return;
          if (run.reached() * Math.log(run.zoom) > ENOUGH) {
            parted.current = true;
            return go(other(shown.current!));
          }
          run.turn(run.start);
          setHeld(false);
        },
      }),
    [stage, leave, go],
  );

  return { phase: phase ?? 'water', held, timing, visits };
}
