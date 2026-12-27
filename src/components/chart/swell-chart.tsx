import { useContext, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';

import { PanelContext } from '@/components/site/scramble';
import { DAY, TRAVEL, type Swell } from '@/lib/voyage';
import { isWarmTheme } from '@/lib/theme';
import { namesOn } from './building';
import { reducedMotion, useChart } from './chart-state';
import { readField, solveField, type Field } from './field';
import {
  coast, fathoms, fromLatLon, loadDepths, soundings, toMatrix, toPage, toPath,
  type Frame, type Rect,
} from './frame';
import { createLabels } from './labels';
import { BUOY, HOME, OFFICE, PLACES, type Place } from './places';
import { CALM, createRipples } from './ripple';
import { traceLines } from './trace';
import { createWater, type Water } from './water';

const COAST = toPath(coast, true);
const FATHOMS = Object.entries(fathoms).map(([fm, lines]) => ({ fm: Number(fm), d: toPath(lines) }));

/** Typical for this coast, when the buoy is silent */
const USUAL = { from: 290, period: 13 };

export interface Layout {
  frame: Frame;
  /** Everything on the page, to keep small print clear of */
  blocks: Rect[];
  /** Place names that fit, and the space they and the buoy take up */
  names: (Place & { x: number; y: number; box: Rect })[];
  print: Rect[];
  /** What the names riding in on the swell give way to: the cards, the marks and the land's names */
  solid: Rect[];
  /** What sits on open water, for the swell lines to keep out of */
  clear: Rect[];
  /** The open water that the week's work is named on */
  sea: Rect;
  /** Where the project web and the company sit */
  home: Point;
  office: Point;
  field: Field;
}

interface Point {
  x: number;
  y: number;
}

function measure(root: HTMLElement): Omit<Layout, 'field'> {
  const box = root.getBoundingClientRect();
  const rects = (selector: string) =>
    [...root.querySelectorAll<HTMLElement>(selector)].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height };
    });
  const w = root.offsetWidth;
  const h = root.offsetHeight;
  const blocks = rects('[data-chart-block]');
  // Wide pages read west to east. Narrow ones turn the chart, so scrolling heads for shore.
  const wide = w >= 1280;
  const y = wide ? Math.min(h, 860) * 0.42 : rects('[data-chart-part="city"]')[0].y;
  const frame: Frame = wide
    ? { w, h, scale: 6400 / w, x: w * 0.615, y, up: 'north' }
    : // The Farallones are 43 km out: off the edge of a phone, but behind the name on a tablet.
      // The depths stop 43 km to the north, which is off the edge of both.
      { w, h, scale: w < 640 ? Math.max(4600 / y, 1900 / w) : Math.min(4000 / y, 7300 / w), x: w * 0.42, y, up: 'west' };
  const spot = (place: [number, number]): Point => {
    const [px, py] = toPage(frame, ...place);
    return { x: px, y: py };
  };
  const home = spot(HOME);
  const office = spot(OFFICE);
  const [sea] = rects('[data-chart-part="sea"]');
  const marks = [
    { x: home.x - 26, y: home.y - 32, w: 150, h: 66 },
    { x: office.x - 10, y: office.y - 48, w: 120, h: 58 },
  ];
  const { names, print } = setType(frame, blocks, [...namesOn({ frame, sea }), ...marks]);
  return {
    frame, blocks, names, print, sea, home, office,
    clear: rects('[data-chart-block="afloat"]'),
    solid: [...blocks, ...marks, ...names.filter((n) => !n.water).map((n) => n.box)],
  };
}

/** Whether a point is on the page and off the cards */
const isOpen = (f: Frame, blocks: Rect[], x: number, y: number) =>
  x > 8 && y > 14 && x < f.w - 8 && y < f.h - 8 && !blocks.some((b) => inside(b, x, y, 3));

function setType(frame: Frame, blocks: Rect[], taken: Rect[]): Pick<Layout, 'names' | 'print'> {
  const names: Layout['names'] = [];
  const [bx, by] = toPage(frame, ...BUOY);
  const print: Rect[] = [{ x: bx - 8, y: by - 10, w: 84, h: 20 }, ...taken];
  for (const place of PLACES) {
    const [x, y] = toPage(frame, ...fromLatLon(place.lat, place.lon));
    const w = place.name.length * 6;
    const left = x - { start: 0, middle: w / 2, end: w }[place.anchor ?? 'middle'];
    const box = { x: left - 4, y: y - 14, w: w + 8, h: 20 };
    if (![0, w / 2, w].every((d) => isOpen(frame, blocks, left + d, y))) continue;
    if (print.some((p) => overlaps(p, box))) continue;
    print.push(box);
    names.push({ ...place, x, y, box });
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
    far: token('--purple'),
    mid: token('--swell-mid'),
    near: token('--orange'),
    shallows: token('--purple'),
    ink: warm ? 0.92 : 1,
    tint: warm ? 0.09 : 0.11,
  };
}

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const inside = (r: Rect, x: number, y: number, pad: number) =>
  x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;

const when = (ms: number) =>
  new Date(ms).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric',
  });

const plural = (n: number) => `${n} commit${n === 1 ? '' : 's'}`;

interface Tag {
  x: number;
  y: number;
  swell: Swell;
}

export function SwellChart({ root }: { root: React.RefObject<HTMLDivElement | null> }) {
  const { swells, report, offset, focus, riders, layout, setLayout, zoom, subscribe } = useChart();
  const { active } = useContext(PanelContext);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<SVGGElement>(null);
  const water = useRef<Water | null>(null);
  const picked = useRef(-1);
  const [tag, setTag] = useState<Tag | null>(null);

  const groups = useMemo(() => {
    const names = [...new Set(swells.map((s) => s.repo))];
    return { names, of: swells.map((s) => names.indexOf(s.repo)) };
  }, [swells]);

  const buoy = report?.buoy;
  const from = buoy ? Math.max(215, Math.min(325, buoy.from)) : USUAL.from;
  const period = buoy ? Math.max(8, Math.min(20, buoy.period)) : USUAL.period;

  // Lay the chart out around the page, and again whenever the page changes shape
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let last = '';
    const update = async () => {
      const depths = await loadDepths();
      if (!live || !root.current || root.current.offsetWidth === 0) return;
      const m = measure(root.current);
      const key = JSON.stringify(m);
      if (key === last) return;
      last = key;
      setLayout({ ...m, field: solveField(m.frame, depths, { from, period }) });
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
  }, [root, from, period, setLayout]);

  // Hand everything to the water, then draw while the page is on screen
  useEffect(() => {
    if (!layout) return;
    const { frame, field, clear, home } = layout;
    const still = reducedMotion();
    const ripples = createRipples(home);
    const el = canvas.current!;
    const load = () => {
      const w = (water.current ??= createWater(el));
      if (!w) return;
      w.resize(frame.w, frame.h, Math.min(2, window.devicePixelRatio || 1));
      w.setField(field, clear, period);
      w.setSwells(swells, groups.of);
      w.setInk(inkFromTheme());
    };
    load();

    const landed = (now: number) =>
      swells.reduce((sum, s) => {
        const age = now - s.at - TRAVEL;
        return age > 0 ? sum + (0.25 + s.commits / 14) * Math.exp(-age / (0.35 * DAY)) : sum;
      }, 0);

    const label = createLabels(labels.current!, layout, swells, riders);
    /** What the water is doing this instant, for drawing it and for tracing it */
    const read = () => {
      const clock = still ? 0 : performance.now() / 1000;
      return {
        now: Date.now() + offset.current,
        clock,
        ripple: still ? CALM : ripples.at(clock, zoom.near),
      };
    };
    const draw = () => {
      const moment = read();
      water.current?.draw({
        ...moment,
        focus: focus.current === undefined ? -1 : groups.names.indexOf(focus.current),
        picked: picked.current,
        swash: Math.min(1, landed(moment.now)),
        lines: !zoom.lent,
      });
      label(moment.now);
    };
    zoom.trace = (view) => traceLines({ ...read(), field, clear, period, swells }, view);

    let raf = 0;
    let last = 0;
    let shown = NaN;
    let lent = false;
    // The drift is slow, so half the frames do unless the lines are moving too. During the
    // zoom they are not ours, and the frames are better spent on it.
    const loop = (time = 0) => {
      const lively = !zoom.lent && (offset.current !== shown || ripples.lively);
      const due = lively || zoom.lent !== lent || time - last > 30;
      if (due && !zoom.away) {
        last = time;
        shown = offset.current;
        lent = zoom.lent;
        draw();
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (document.hidden || !active) return;
      if (still) draw();
      else loop();
    };
    start();

    const unsubscribe = still ? subscribe(draw) : undefined;
    const theme = new MutationObserver(() => {
      water.current?.setInk(inkFromTheme());
      if (still) draw();
    });
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    const lost = (e: Event) => {
      e.preventDefault();
      water.current = null;
    };
    const restored = () => {
      load();
      start();
    };
    document.addEventListener('visibilitychange', start);
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', restored);
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe?.();
      theme.disconnect();
      document.removeEventListener('visibilitychange', start);
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', restored);
    };
  }, [layout, swells, groups, period, active, offset, focus, riders, zoom, subscribe]);

  /** The swell whose line runs under the pointer */
  const pick = (e: PointerEvent) => {
    if (!layout) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const [t, depth, grad] = readField(layout.field, x, y);
    const sent = Date.now() + offset.current - t * TRAVEL;
    const reach = (e.pointerType === 'touch' ? 22 : 12) * grad * TRAVEL;
    let best = -1;
    if (depth > 0.5 && t > 0) {
      swells.forEach((s, i) => {
        const d = Math.abs(s.at - sent);
        if (d < reach && (best < 0 || d < Math.abs(swells[best].at - sent))) best = i;
      });
    }
    picked.current = best;
    setTag(best < 0 ? null : { x, y, swell: swells[best] });
  };
  const drop = () => {
    picked.current = -1;
    setTag(null);
  };

  const frame = layout?.frame;
  return (
    <div
      data-sheet="chart"
      className="absolute inset-0 overflow-hidden"
      onPointerMove={(e) => e.pointerType === 'mouse' && pick(e)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && drop()}
      onClick={(e) => pick(e as unknown as PointerEvent)}
    >
      {layout && frame && <Seabed layout={layout} />}
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
      <svg aria-hidden="true" className="absolute inset-0 size-full">
        <g ref={labels} data-slot="swell-names" className="transition-opacity duration-150 group-data-[phase=in]/stage:opacity-0 group-data-[held]/stage:opacity-0 fill-fg-secondary font-mono text-[10px] [paint-order:stroke]" stroke="var(--background)" strokeWidth="4" strokeLinejoin="round" />
      </svg>
      {layout && <Ashore layout={layout} />}
      {tag && layout && <SwellTag tag={tag} width={layout.frame.w} />}
    </div>
  );
}

/** Depth lines, soundings and the graticule: printed under the swell */
function Seabed({ layout: { frame, blocks, print } }: { layout: Layout }) {
  const spots = useMemo(() => {
    const kept: { x: number; y: number; fm: number }[] = [];
    const apart = Math.max(64, frame.w / 18);
    for (let i = 0; i < soundings.length; i += 3) {
      const [x, y] = toPage(frame, soundings[i], soundings[i + 1]);
      if (x < 12 || y < 12 || x > frame.w - 12 || y > frame.h - 12) continue;
      if (blocks.some((b) => inside(b, x, y, 22))) continue;
      if (print.some((p) => inside(p, x, y, 8))) continue;
      if (kept.some((k) => Math.abs(k.x - x) < apart && Math.abs(k.y - y) < apart * 0.72)) continue;
      kept.push({ x, y, fm: soundings[i + 2] });
    }
    return kept;
  }, [frame, blocks, print]);

  return (
    <svg aria-hidden="true" className="absolute inset-0 size-full">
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

/** Type on a chart breaks the lines it crosses */
const HALO = { strokeWidth: 4, strokeLinejoin: 'round', style: { paintOrder: 'stroke' } } as const;

/** Land, place names and the buoy: printed over it */
function Ashore({ layout: { frame, blocks, names } }: { layout: Layout }) {
  const { report } = useChart();
  const buoy = report?.buoy;
  const [bx, by] = toPage(frame, ...BUOY);
  return (
    <svg aria-hidden="true" className="absolute inset-0 size-full">
      <path
        d={COAST}
        transform={`matrix(${toMatrix(frame).join(' ')})`}
        fillRule="evenodd"
        fill="var(--chart-land)"
        stroke="var(--chart-coast)"
        strokeWidth="1.25"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {names.map(({ name, x, y, water, anchor = 'middle' }) => (
          <text
            key={name}
            x={x}
            y={y}
            textAnchor={anchor}
            className={water ? 'fill-fg-quaternary text-[11px] italic' : 'fill-fg-tertiary text-[11px]'}
            {...HALO}
            stroke={water ? 'var(--background)' : 'var(--chart-land)'}
          >
            {name}
          </text>
      ))}
      {isOpen(frame, blocks, bx, by) && (
        <g transform={`translate(${bx} ${by})`} className="text-[10px]">
          <circle r="3" fill="var(--background)" stroke="var(--orange)" strokeWidth="1.5" />
          {buoy && (
            <text
              x="9"
              y="3.5"
              className="fill-fg-secondary font-mono"
              stroke="var(--background)"
              {...HALO}
            >
              {Math.round(buoy.height * 3.281)} ft {Math.round(buoy.period)} s
            </text>
          )}
        </g>
      )}
    </svg>
  );
}

function SwellTag({ tag: { x, y, swell }, width }: { tag: Tag; width: number }) {
  // Beside the pointer, or above the finger where there is no room beside it
  const place =
    width < 640
      ? { left: Math.max(8, Math.min(width - 212, x - 102)), top: y - 24, transform: 'translateY(-100%)' }
      : x > width - 230
        ? { left: x - 14, top: y, transform: 'translate(-100%, -50%)' }
        : { left: x + 14, top: y, transform: 'translateY(-50%)' };
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-md border border-popover-border bg-popover px-2.5 py-1.5 font-mono text-[0.7rem] leading-[1.5] whitespace-nowrap text-fg-tertiary"
      style={place}
    >
      <div className="text-fg-secondary">
        {swell.repo ?? 'private repos'}, {plural(swell.commits)}
      </div>
      <div>sent {when(swell.at)}</div>
      <div>lands {when(swell.at + TRAVEL)}</div>
    </div>
  );
}
