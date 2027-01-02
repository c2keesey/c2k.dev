import { useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

import { PanelContext } from '@/components/site/scramble';
import { ageOf, BAY, DAY, rounds, TRAVEL, type Swell } from '@/lib/voyage';
import { isWarmTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { reducedMotion, useChart } from './chart-state';
import { readField, readTime, type Field } from './field';
import {
  contours, fathoms, frameOf, fromLatLon, GROUND, lakes, soundings, toGround, toMatrix, toPage, toPath, within,
  type Frame, type Rect,
} from './frame';
import { createLabels } from './labels';
import { PLACES, type Place } from './places';
import { CALM, createRipples } from './ripple';
import { solve } from './solver';
import { traceLines } from './trace';
import { SLACK } from './use-pan';
import { createWater, LIT, type Water } from './water';

const FATHOMS = Object.entries(fathoms).map(([fm, lines]) => ({ fm: Number(fm), d: toPath(lines) }));
/** Every fifth contour is printed heavier, so a hill can be read at a glance */
const isIndex = (feet: string) => Number(feet) % 1000 === 0;
const CONTOURS = [false, true].map((index) => ({
  index,
  d: Object.entries(contours).filter(([ft]) => isIndex(ft) === index).map(([, lines]) => toPath(lines)).join(''),
}));

/**
 * Each sheet of the map is a layer of its own for the browser. The names on the swells move all
 * the time, and on a shared one every hill would be drawn again with them.
 */
const SHEET = 'absolute inset-0 size-full will-change-transform';

/** Typical for this coast, when no buoy answers */
const USUAL = { from: 290, period: 13 };

/** The most the canvas is drawn at, in device pixels. Past this a big screen is drawn softer. */
const MOST = 14_000_000;
const sharpness = (w: number, h: number) => Math.min(2, window.devicePixelRatio || 1, Math.sqrt(MOST / (w * h)));
/** Drawn beyond the edge of the window, for a drag to uncover, px */
const MARGIN = 280;
/** A pointer that has not moved for this long is not pointing at anything, ms */
const IDLE = 5000;

export interface Layout {
  frame: Frame;
  /** Everything set on the map, to keep small print clear of */
  blocks: Rect[];
  /** Place names that fit, and the space they and the surf report take up */
  names: (Place & { x: number; y: number })[];
  print: Rect[];
  /** The lakes with nothing printed over them, as a path */
  openLakes: string;
  /** What sits on open water, for the swell lines to fade behind */
  clear: Rect[];
  /** Where ripples start */
  home: { x: number; y: number };
  field: Field;
}

/** What can be put on the map before the field is solved */
type Ground = Omit<Layout, 'field'>;

function measure(root: HTMLElement): Ground {
  const rects = (selector: string) =>
    [...root.querySelectorAll<HTMLElement>(selector)].map((el) => within(root, el));
  const frame = frameOf(root.offsetWidth, root.offsetHeight);
  const blocks = rects('[data-chart-block]');
  const [web] = rects('[data-slot=web-picture]');
  return {
    frame, blocks,
    home: { x: web.x + web.w / 2, y: web.y + web.h / 2 },
    clear: rects('[data-chart-block="afloat"]'),
    ...setType(frame, blocks, rects('[data-chart-print]')),
    openLakes: clearOf(frame, blocks),
  };
}

/** The lakes, less any that would run under a panel */
function clearOf(frame: Frame, blocks: Rect[]): string {
  return toPath(
    lakes.filter((line) => {
      let [e, n] = [0, 0];
      const points: [number, number][] = [];
      for (let i = 0; i < line.length; i += 2) points.push(toPage(frame, (e += line[i]), (n += line[i + 1])));
      return !points.some(([x, y]) => blocks.some((b) => inside(b, x, y, 6)));
    }),
    true,
  );
}

function setType(frame: Frame, blocks: Rect[], taken: Rect[]): Pick<Layout, 'names' | 'print'> {
  const names: Layout['names'] = [];
  const print = [...taken];
  for (const place of PLACES) {
    const [x, y] = toPage(frame, ...fromLatLon(place.lat, place.lon));
    const w = place.name.length * 6;
    const left = x - { start: 0, middle: w / 2, end: w }[place.anchor ?? 'middle'];
    const box = { x: left - 4, y: y - 14, w: w + 8, h: 20 };
    if ([...blocks, ...print].some((p) => overlaps(p, box))) continue;
    print.push(box);
    names.push({ ...place, x, y });
  }
  return { names, print };
}

/** `rgb()` or hex token to 0..1 */
function token(name: string): [number, number, number] {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const hex = parseInt(ctx.fillStyle.slice(1), 16);
  return [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export function inkFromTheme() {
  const warm = isWarmTheme();
  return {
    far: token('--swell-far'),
    mid: token('--swell-mid'),
    near: token('--swell-near'),
    shallows: token('--chart-shoal'),
    // Orange light over blue water goes gray
    haze: warm ? 0.5 : 1,
    tint: warm ? 0.54 : 0.11,
  };
}

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const inside = (r: Rect, x: number, y: number, pad: number) =>
  x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;

/** Move part of the way to a goal, however long the frame was */
const ease = (from: number, to: number, seconds: number, over: number) =>
  Math.abs(to - from) < 0.004 ? to : from + (to - from) * (1 - Math.exp(-seconds / over));

/**
 * The swells drawn on the map's canvas. Whatever is pointed at lights up slowly and goes out
 * slowly, and nothing else changes, so running the pointer over a lot of lines is calm.
 */
export function SwellChart({ root }: { root: React.RefObject<HTMLDivElement | null> }) {
  const {
    swells, report, loadFailed, known, settled, offset, focus, front, arrive, land, layout, setLayout, zoom, pass, subscribe,
  } = useChart();
  const { active } = useContext(PanelContext);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<SVGGElement>(null);
  /** Undefined until the shader is built, null if it cannot be */
  const [water, setWater] = useState<Water | null>();
  const [ground, setGround] = useState<Ground | null>(null);
  /** What has been seen to come in, so that it does so once */
  const opened = useRef({ sea: false, swells: false });
  /** The commits are still on their way, and it has not been so long that the sea is shown without */
  const awaited = useRef(true);
  awaited.current = !report?.swells && !loadFailed && !settled;
  /** The bottom comes up behind the first front, and stays */
  const floor = useRef(-1);
  /** Where the pointer is in the window, and when it last moved */
  const pointer = useRef<{ x: number; y: number; at: number } | null>(null);
  /** The float: put on the water by a tap, and every swell that passes it is named. On the ground, so it stays put. */
  const afloat = useRef<[number, number] | null>(null);
  const float = useRef<HTMLDivElement>(null);
  /** Seconds the sea has been moving. It holds still while its lines are away, so they come
      back to where they left. */
  const sea = useRef(0);
  const tag = useRef<HTMLDivElement>(null);
  const [named, setNamed] = useState<Swell | null>(null);

  const repos = useMemo(() => [...new Set(swells.map((s) => s.repo))], [swells]);

  const buoys = report?.surf.buoys;
  const swell = buoys?.['46026'] ?? buoys?.['46214'] ?? buoys?.['46237'];
  const from = swell ? Math.max(200, Math.min(330, swell.from)) : USUAL.from;
  const period = swell ? Math.max(8, Math.min(20, swell.period)) : USUAL.period;

  // Get the graphics chip going first, while there is nothing on the page to hold up
  useEffect(() => {
    const el = canvas.current!;
    let live = true;
    const { offsetWidth: w, offsetHeight: h } = root.current!;
    const begin = async () => {
      // The size it will be, so that it is not made twice
      el.width = Math.round(w * sharpness(w, h));
      el.height = Math.round(h * sharpness(w, h));
      const made = await createWater(el);
      if (live) setWater(made);
    };
    const lost = (e: Event) => {
      e.preventDefault();
      setWater(undefined);
    };
    begin();
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', begin);
    return () => {
      live = false;
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', begin);
    };
  }, [root]);

  // Lay the chart out around what is on it, and again whenever the map changes size. What is
  // printed needs nothing else. The swell waits for what the buoys say: solving for the usual
  // one and then again for theirs would jump.
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let last = '';
    const update = async () => {
      if (!root.current?.offsetWidth) return;
      const m = measure(root.current);
      const key = JSON.stringify(m);
      if (key === last) return;
      last = key;
      setGround((was) => (was && JSON.stringify(was) === key ? was : m));
      if (!known) return;
      const field = await solve({ frame: m.frame, from, period });
      if (live && key === last) setLayout({ ...m, field });
    };
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(update, last ? 120 : 0);
    });
    observer.observe(root.current!);
    root.current!.querySelectorAll('[data-chart-block]').forEach((el) => observer.observe(el));
    return () => {
      live = false;
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [root, from, period, known, setLayout]);

  // The land is there to be seen as soon as what is printed on it is
  useEffect(() => {
    if (ground) window.cover?.land();
  }, [ground]);

  // Hand everything to the water, then draw while the map is on screen
  useEffect(() => {
    if (!layout || water === undefined) return;
    const { frame, field, clear, home } = layout;
    const still = reducedMotion();
    const ripples = createRipples(home);
    const port = root.current!.closest<HTMLElement>('[data-layer=water]')!;
    const all = rounds(swells, Date.now());
    if (water) {
      water.resize(frame.w, frame.h, sharpness(frame.w, frame.h));
      water.setField(field, clear, period);
      water.setSwells(all.map((r) => r.swell), all.map((r) => repos.indexOf(r.swell.repo)), all.map((r) => r.id));
      water.setInk(inkFromTheme());
    }

    const landed = (now: number) =>
      swells.reduce((sum, s) => {
        const age = ageOf(s.at, now) - TRAVEL;
        return age > 0 ? sum + (0.25 + s.commits / 14) * Math.exp(-age / (0.35 * DAY)) : sum;
      }, 0);

    // ── What the pointer is on ──
    let on = -1;
    let left = 0;
    const lights = new Map<number, number>();
    /** One is on its way up or down, so every frame counts */
    let turning = false;
    const lit = new Float32Array(LIT * 2);
    const point = (now: number, seconds: number) => {
      const p = pointer.current;
      // Nothing is being asked about while the map is dragged, or once the pointer has gone idle
      const asking = p && !port.dataset.dragging && performance.now() - p.at < IDLE;
      const corner = port.getBoundingClientRect();
      // The pointer comes first, and then the float
      const spot = afloat.current && toPage(frame, ...afloat.current);
      const at = asking
        ? { x: p.x - corner.x + port.scrollLeft, y: p.y - corner.y + port.scrollTop, above: false }
        : spot && { x: spot[0], y: spot[1], above: true };
      let near = -1;
      if (at) {
        const [t, depth, grad] = readField(field, at.x, at.y);
        const reach = at.above ? 14 : 11;
        /** How far off a swell's line is, px. The one already lit is let go of last. */
        const off = (i: number) =>
          Math.abs(ageOf(swells[i].at, now) / TRAVEL - t) / grad - (i === on ? 5 : 0);
        if (depth > 0.5 && t > 0) {
          let best = reach;
          for (let i = 0; i < swells.length; i++) {
            const d = off(i);
            if (d < best) [best, near] = [d, i];
          }
        }
      }
      // Between two lines the last one stays up for a moment
      left = near < 0 ? left + seconds : 0;
      const next = near >= 0 ? near : left < 0.22 ? on : -1;
      if (next !== on) {
        on = next;
        if (on >= 0) setNamed(swells[on]);
      }
      if (on >= 0 && !lights.has(on)) lights.set(on, 0);
      turning = false;
      for (const [i, light] of lights) {
        const now = ease(light, i === on ? 1 : 0, seconds, i === on ? 0.1 : 0.22);
        if (now === 0 && i !== on) lights.delete(i);
        else lights.set(i, now);
        turning ||= now < 1;
      }
      lit.fill(-1);
      [...lights].sort((a, b) => b[1] - a[1]).slice(0, LIT).forEach((l, i) => lit.set(l, i * 2));
      const box = tag.current;
      if (box) {
        // The float may have been left behind, and its tag with it
        const seen = at && at.x > port.scrollLeft && at.x < port.scrollLeft + port.clientWidth
          && at.y > port.scrollTop && at.y < port.scrollTop + port.clientHeight;
        box.style.opacity = on >= 0 && seen ? '1' : '0';
        if (seen) placeTag(box, at, port);
      }
      const mark = float.current;
      if (mark && spot) {
        mark.style.transform = `translate(${spot[0]}px, ${spot[1]}px)`;
        // It rides up as a swell goes under it
        mark.style.setProperty('--lift', String(at && at.above && on >= 0 ? (lights.get(on) ?? 0) : 0));
      }
    };

    const label = createLabels(labels.current!, layout, swells);
    let before = performance.now();
    /** What the water is doing this instant, for drawing it and for tracing it */
    const read = () => {
      const now = performance.now();
      if (!still && !zoom.lent) sea.current += (now - before) / 1000;
      before = now;
      const clock = sea.current;
      return {
        now: Date.now() + offset.current,
        clock,
        ripple: still ? CALM : ripples.at(clock, zoom.near),
      };
    };
    let focused = 0;
    let group = -1;
    const draw = (seconds: number) => {
      const moment = read();
      point(moment.now, seconds);
      const wanted = focus.current === undefined ? -1 : repos.indexOf(focus.current);
      if (wanted >= 0) group = wanted;
      focused = ease(focused, wanted >= 0 ? 1 : 0, seconds, 0.12);
      floor.current = Math.max(floor.current, front.current);
      water?.draw({
        ...moment,
        focus: group,
        focused,
        lit,
        swash: Math.min(1, landed(moment.now)),
        lines: !zoom.lent,
        front: [front.current, floor.current],
        view: {
          x: port.scrollLeft - MARGIN,
          y: port.scrollTop - MARGIN,
          w: port.clientWidth + 2 * MARGIN,
          h: port.clientHeight + 2 * MARGIN,
        },
      });
      // Hidden while the lines are away, and moving them would have the coast drawn again too
      if (!zoom.lent) label(moment.now, front.current);
    };
    const sorted = all.map((r) => r.swell);
    zoom.trace = (view) => traceLines({ ...read(), field, clear, period, swells: sorted }, view);

    let raf = 0;
    let last = 0;
    let shown = NaN;
    let lent = false;
    // The first picture takes the graphics chip a while, and all of the page waits with it. So
    // it is drawn with nothing on it, and the swells set off once that is over.
    let waking = !opened.current.sea || (!opened.current.swells && swells.length > 0);
    const wake = () => {
      if (zoom.lent || zoom.away) {
        land(); // looking at the web, or on the way out of it
        window.cover?.end();
      } else {
        if (water && !water.caughtUp()) return;
        // The sea stays covered until the commits are in, or are not going to be
        if (awaited.current) return;
        const top = port.scrollTop;
        const across = Array.from({ length: 9 }, (_, i) => port.scrollLeft + (port.clientWidth * i) / 8);
        arrive(Math.max(0, Math.min(...across.map((x) => readTime(field, x, top)))));
        window.cover?.sea((x, y) => readTime(field, x, y), () => front.current);
      }
      waking = false;
      opened.current = { sea: true, swells: swells.length > 0 };
    };
    // The swells come in slowly, so half the frames do unless something quicker is going on.
    // During the zoom the lines are not ours, and the frames are better spent on it.
    const loop = (time = 0) => {
      if (waking && last) wake();
      if (waking && last) {
        raf = requestAnimationFrame(loop);
        return;
      }
      // Anyone who goes to the web before they are all in finds them there on the way back
      if (zoom.lent && front.current < Infinity) {
        land();
        window.cover?.end();
      }
      const gone = Math.min(100, time - last);
      const lively = !zoom.lent && (front.current < Infinity || ripples.lively || turning);
      const due = lively || zoom.lent !== lent || gone > 30;
      if (due && !zoom.away) {
        if (last && !zoom.lent && !waking) pass(gone);
        last = time;
        shown = offset.current;
        lent = zoom.lent;
        draw(gone / 1000);
        if (!lent) zoom.back?.();
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (document.hidden || !active) return;
      if (still) {
        land();
        draw(1);
        if (!awaited.current) window.cover?.sea(() => 0, () => Infinity);
      } else loop();
    };
    start();

    const redraw = () => draw(1);
    const unsubscribe = still ? subscribe(redraw) : undefined;
    // A tap is heard by the page after it is by the map
    const redrawSoon = () => requestAnimationFrame(redraw);
    if (still) {
      port.addEventListener('scroll', redraw);
      port.addEventListener('click', redrawSoon);
    }
    const theme = new MutationObserver(() => {
      water?.setInk(inkFromTheme());
      if (still) redraw();
    });
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', start);
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe?.();
      port.removeEventListener('scroll', redraw);
      port.removeEventListener('click', redrawSoon);
      theme.disconnect();
      document.removeEventListener('visibilitychange', start);
    };
  }, [root, water, layout, swells, repos, period, active, offset, focus, front, arrive, land, zoom, pass, subscribe]);

  const move = (e: PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY, at: performance.now() };
  };

  /** Put the float where the water was tapped. Tapped itself, or on land, it is taken in. */
  const pressed = useRef({ x: 0, y: 0 });
  const tap = (e: MouseEvent) => {
    // Letting go of the map after a drag is a click as well
    if (!layout || Math.hypot(e.clientX - pressed.current.x, e.clientY - pressed.current.y) > SLACK) return;
    const { frame, field } = layout;
    const map = root.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - map.x, e.clientY - map.y];
    const [t, depth] = readField(field, x, y);
    const wet = depth > 0.5 && t > 0 && t < BAY[1];
    const was = afloat.current && toPage(frame, ...afloat.current);
    const again = was && Math.hypot(was[0] - x, was[1] - y) < 16;
    afloat.current = wet && !again ? toGround(frame, x, y) : null;
    const mark = float.current!;
    mark.dataset.afloat = String(afloat.current !== null);
    if (!afloat.current) return;
    mark.style.transform = `translate(${x}px, ${y}px)`;
    const inks = ['var(--swell-far)', 'var(--swell-mid)', 'var(--swell-near)'];
    const along = Math.min(1.999, 2 * t);
    const [a, b] = inks.slice(Math.floor(along));
    mark.style.color = `color-mix(in oklab, ${b} ${Math.round(100 * (along % 1))}%, ${a})`;
    // Drops in again wherever it goes
    for (const part of mark.children) part.getAnimations().forEach((a) => (a.cancel(), a.play()));
  };

  return (
    <div
      data-sheet="chart"
      className="absolute inset-0 overflow-hidden"
      onPointerMove={(e) => e.pointerType === 'mouse' && move(e)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && (pointer.current = null)}
      onPointerDown={(e) => (pressed.current = { x: e.clientX, y: e.clientY })}
      onClick={tap}
    >
      {ground && <Seabed layout={ground} />}
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
      <svg aria-hidden="true" className={SHEET}>
        <g ref={labels} data-slot="swell-names" className="transition-opacity duration-150 group-data-[phase=in]/stage:opacity-0 group-data-[phase=out]/stage:opacity-0 group-data-[held]/stage:opacity-0 fill-fg-secondary font-mono text-[10px] [paint-order:stroke] *:transition-opacity *:duration-500" stroke="var(--background)" strokeWidth="4" strokeLinejoin="round" />
      </svg>
      <Land />
      {ground && <Ashore layout={ground} />}
      <div
        ref={float}
        data-slot="float"
        aria-hidden="true"
        className="group/float pointer-events-none absolute top-0 left-0 z-10 size-0 opacity-0 transition-opacity duration-200 data-[afloat=true]:opacity-100"
      >
        <span className="absolute -top-[7px] -left-[7px] size-3.5 animate-in rounded-full border border-current opacity-[calc(0.45+0.55*var(--lift,0))] duration-500 ease-snap zoom-in-300 fade-in-0 scale-[calc(1+0.35*var(--lift,0))] motion-reduce:animate-none" />
        <span className="absolute -top-[2.5px] -left-[2.5px] size-[5px] animate-in rounded-full bg-foreground shadow-[0_0_0_1.5px_var(--background)] duration-300 ease-snap zoom-in-0 translate-y-[calc(-2.5px*var(--lift,0))] motion-reduce:animate-none" />
      </div>
      <div
        ref={tag}
        className="pointer-events-none absolute top-0 left-0 z-10 rounded-md border border-popover-border bg-popover px-2.5 py-1 font-mono text-[0.7rem] whitespace-nowrap text-fg-secondary opacity-0 transition-opacity duration-200"
      >
        {named && (
          <>
            {named.repo ?? 'Private project'} <span className="text-fg-tertiary">{commits(named.commits)}, {when(named.at)}</span>
          </>
        )}
      </div>
    </div>
  );
}

const commits = (n: number) => `${n} commit${n === 1 ? '' : 's'}`;

const when = (ms: number) =>
  new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric' });

/** Beside the pointer, on whichever side has room, or above the float */
function placeTag(tag: HTMLElement, { x, y, above }: { x: number; y: number; above: boolean }, port: HTMLElement) {
  const { offsetWidth: w, offsetHeight: h } = tag;
  const right = port.scrollLeft + port.clientWidth;
  const left = above
    ? Math.max(port.scrollLeft + 8, Math.min(right - w - 8, x - w / 2))
    : x + 14 + w > right - 8 ? x - 14 - w : x + 14;
  tag.style.transform = `translate(${left}px, ${above ? y - h - 14 : y - h / 2}px)`;
}

/** Depth lines and soundings: printed under the swell */
function Seabed({ layout: { frame, blocks, print } }: { layout: Ground }) {
  const spots = useMemo(() => {
    const kept: { x: number; y: number; fm: number }[] = [];
    const apart = 84;
    for (let i = 0; i < soundings.length; i += 3) {
      const [x, y] = toPage(frame, soundings[i], soundings[i + 1]);
      if (x < 12 || y < 12 || x > frame.w - 12 || y > frame.h - 12) continue;
      if (blocks.some((b) => inside(b, x, y, 14))) continue;
      if (print.some((p) => inside(p, x, y, 8))) continue;
      if (kept.some((k) => Math.abs(k.x - x) < apart && Math.abs(k.y - y) < apart * 0.72)) continue;
      kept.push({ x, y, fm: soundings[i + 2] });
    }
    return kept;
  }, [frame, blocks, print]);

  return (
    <svg aria-hidden="true" className={SHEET}>
      <g transform={`matrix(${toMatrix(frame).join(' ')})`} fill="none" stroke="var(--chart-line)">
        {FATHOMS.map(({ fm, d }) => (
          <path
            key={fm}
            d={d}
            vectorEffect="non-scaling-stroke"
            strokeWidth="1"
            strokeDasharray={fm > 20 ? '1 5' : fm > 5 ? '5 4' : undefined}
            strokeLinecap="round"
          />
        ))}
      </g>
      <g className="fill-fg-faint font-mono text-[10px]" textAnchor="middle">
        {spots.map(({ x, y, fm }) => (
          <text key={`${x},${y}`} x={x} y={y + 3}>
            {fm}
          </text>
        ))}
      </g>
    </svg>
  );
}

/** The edge of the map, ticked in minutes of latitude and longitude */
function Border({ frame }: { frame: Frame }) {
  const { w, h } = frame;
  const { ticks, words } = useMemo(() => {
    const words: { x: number; y: number; text: string; turned: boolean }[] = [];
    const name = (m: number, side: string) => `${Math.floor(m / 60)}°${String(m % 60).padStart(2, '0')}′${side}`;
    let ticks = '';
    // Every minute the map covers, counted from the whole degree
    for (let m = 37 * 60; m < 38 * 60 + 10; m++) {
      const [x] = toPage(frame, ...fromLatLon(m / 60, -122.51));
      if (x < 0 || x > w) continue;
      const size = m % 5 ? 5 : 10;
      ticks += `M${x} 0v${size}M${x} ${h}v${-size}`;
      if (m % 5 || x < 40 || x > w - 40) continue;
      for (const y of [22, h - 15]) words.push({ x, y, text: name(m, 'N'), turned: false });
    }
    for (let m = 122 * 60; m < 123 * 60; m++) {
      const [, y] = toPage(frame, ...fromLatLon(37.76, -m / 60));
      if (y < 0 || y > h) continue;
      const size = m % 5 ? 5 : 10;
      ticks += `M0 ${y}h${size}M${w} ${y}h${-size}`;
      if (m % 5 || y < 40 || y > h - 40) continue;
      for (const x of [15, w - 15]) words.push({ x, y, text: name(m, 'W'), turned: true });
    }
    return { ticks, words };
  }, [frame, w, h]);
  return (
    <>
      <path d={`M.5 .5H${w - 0.5}V${h - 0.5}H.5Z${ticks}`} fill="none" stroke="var(--chart-coast)" />
      <g className="fill-fg-quaternary font-mono text-[9px]" textAnchor="middle" stroke="var(--background)" strokeWidth="3" strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>
        {words.map(({ x, y, text, turned }) => (
          <text key={`${x} ${y}`} transform={`translate(${x} ${y})${turned ? ` rotate(${x < w / 2 ? -90 : 90})` : ''}`} dy={turned ? 3 : 0}>
            {text}
          </text>
        ))}
      </g>
    </>
  );
}

/** Land, over the swell. The page has its outline in it, so this is there before any script. */
function Land() {
  return (
    <svg aria-hidden="true" viewBox={GROUND.viewBox} preserveAspectRatio="none" className={SHEET}>
      <use href="#coast" transform={GROUND.matrix} fill="var(--chart-land)" stroke="var(--chart-coast)" strokeWidth="1.1" />
    </svg>
  );
}

/** What is printed on the land: hills, lakes, the names of places and the edge of the map */
function Ashore({ layout: { frame, names, openLakes } }: { layout: Ground }) {
  const matrix = `matrix(${toMatrix(frame).join(' ')})`;
  return (
    <svg aria-hidden="true" className={SHEET}>
      <g data-slot="contours" transform={matrix} fill="none" strokeLinejoin="round">
        {CONTOURS.map(({ index, d }) => (
          <path
            key={String(index)}
            d={d}
            stroke={index ? 'var(--chart-hill-index)' : 'var(--chart-hill)'}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
      <g transform={matrix} strokeLinejoin="round">
        <path
          d={openLakes}
          fill="var(--chart-lake)"
          stroke="var(--chart-line)"
          vectorEffect="non-scaling-stroke"
        />
      </g>
      {names.map(({ name, x, y, water, offshore, anchor = 'middle' }) => (
        <text
          key={name}
          x={x}
          y={y}
          textAnchor={anchor}
          className={cn('fill-fg-quaternary text-[11px]', water && 'italic')}
          // Type breaks the swell it crosses. The contours are faint enough to run on behind it.
          strokeWidth="4"
          strokeLinejoin="round"
          style={{ paintOrder: 'stroke' }}
          stroke={water || offshore ? 'var(--background)' : 'none'}
        >
          {name}
        </text>
      ))}
      <Border frame={frame} />
    </svg>
  );
}
