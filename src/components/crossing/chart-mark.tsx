import { useContext, useEffect, useRef } from 'react';

import { reducedMotion, useChart } from '@/components/chart/chart-state';
import { readField } from '@/components/chart/field';
import { coast, toMatrix, toPath, type Frame, type Rect } from '@/components/chart/frame';
import { CALM } from '@/components/chart/knot';
import { inkFromTheme, type Layout } from '@/components/chart/swell-chart';
import { POINTS, traceLines } from '@/components/chart/trace';
import { PanelContext } from '@/components/site/scramble';
import { useView } from '@/hooks/use-view';
import { TRAVEL } from '@/lib/voyage';
import { cn } from '@/lib/utils';

const W = 92;
const H = 52;
/** Lines in the picture, and seconds each takes to roll up to the next */
const LINES = 8;
const ROLL = 2.6;

/** The part of the chart worth showing: the web's place and the coast it is off */
function crop({ frame, knot }: Layout): Rect {
  const wide = frame.up === 'north';
  const w = wide ? frame.w * 0.62 : frame.w;
  const h = (w * H) / W;
  return wide
    ? { x: Math.min(knot.x - w * 0.42, frame.w - w), y: knot.y - h * 0.56, w, h }
    : { x: 0, y: frame.y - h * 0.62, w, h };
}

/** Evenly spaced fronts, sea to shore, as points in the picture */
function fronts(layout: Layout, view: Rect): Float32Array[] {
  const times: number[] = [];
  for (let i = 0; i < 400; i++) {
    const at = [view.x + (((i % 20) + 0.5) * view.w) / 20, view.y + ((Math.floor(i / 20) + 0.5) * view.h) / 20];
    const [t, depth] = readField(layout.field, at[0], at[1]);
    if (depth > 1) times.push(t);
  }
  const sea = Math.min(...times);
  const step = (Math.min(1.05, Math.max(...times)) - sea) / LINES;
  const swells = Array.from({ length: LINES + 2 }, (_, i) => ({
    from: 0, at: -(sea + (LINES - i) * step) * TRAVEL, commits: 1, repo: null,
  }));
  const found = traceLines(
    {
      field: layout.field, clear: [], period: 12, swells, now: 0, clock: 0,
      knot: { x: -1e6, y: 0, rx: 1, ry: 1 }, ripple: CALM,
    },
    view,
  );
  const longest = new Map<number, (typeof found)[number]>();
  const span = (l: (typeof found)[number]) =>
    Math.hypot(l.points[0] - l.points[POINTS * 2 - 2], l.points[1] - l.points[POINTS * 2 - 1]);
  for (const line of found) {
    const best = longest.get(line.time);
    if (!best || span(line) > span(best)) longest.set(line.time, line);
  }
  const along = layout.frame.up === 'north' ? 1 : 0;
  return [...longest.values()]
    .sort((a, b) => a.time - b.time)
    .map(({ points }) => {
      const back = points[along] > points[POINTS * 2 - 2 + along];
      return points.map((_, i) => {
        const at = back ? POINTS * 2 - 2 - (i - (i % 2)) + (i % 2) : i;
        return ((points[at] - (i % 2 ? view.y : view.x)) * W) / view.w;
      });
    });
}

function drawLand(ctx: CanvasRenderingContext2D, frame: Frame, view: Rect) {
  const css = getComputedStyle(document.documentElement);
  const k = W / view.w;
  const land = new Path2D();
  land.addPath(new Path2D(toPath(coast, true)), new DOMMatrix([k, 0, 0, k, -view.x * k, -view.y * k]).multiply(new DOMMatrix(toMatrix(frame))));
  ctx.fillStyle = css.getPropertyValue('--chart-land');
  ctx.fill(land, 'evenodd');
  ctx.strokeStyle = css.getPropertyValue('--chart-coast');
  ctx.lineWidth = 0.75;
  ctx.stroke(land);
}

/**
 * The water, seen from inside the web, still rolling in. The twin of the web's mark: press
 * it to zoom back out.
 */
export function ChartMark({ className }: { className?: string }) {
  const { go } = useView();
  const { layout } = useChart();
  const { active } = useContext(PanelContext);
  const canvas = useRef<HTMLCanvasElement>(null);
  const near = useRef(false);

  useEffect(() => {
    if (!active || !layout) return;
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    el.width = W * dpr;
    el.height = H * dpr;
    const view = crop(layout);
    const lines = fronts(layout, view);
    const still = reducedMotion();

    let land: HTMLCanvasElement;
    let ink: ReturnType<typeof inkFromTheme>;
    const paint = () => {
      ink = inkFromTheme();
      land = document.createElement('canvas');
      land.width = el.width;
      land.height = el.height;
      const c = land.getContext('2d')!;
      c.scale(dpr, dpr);
      drawLand(c, layout.frame, view);
    };
    paint();

    let roll = 0;
    let last = performance.now();
    const draw = (now: number) => {
      roll = (roll + ((near.current ? 3.2 : 1) * Math.min(100, now - last)) / 1000 / ROLL) % 1;
      last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineJoin = 'round';
      for (let i = 0; i + 1 < lines.length; i++) {
        const [a, b] = [lines[i], lines[i + 1]];
        const t = (i + roll) / (lines.length - 1);
        const [from, to, u] = t < 0.6 ? [ink.far, ink.mid, t / 0.6] : [ink.mid, ink.near, (t - 0.6) / 0.4];
        const rgb = from.map((v, c) => Math.round(255 * (v + (to[c] - v) * u)));
        ctx.strokeStyle = `rgba(${rgb}, ${Math.min(1, t * 7, (1 - t) * 9)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let k = 0; k < POINTS * 2; k += 2) {
          ctx.lineTo(a[k] + (b[k] - a[k]) * roll, a[k + 1] + (b[k + 1] - a[k + 1]) * roll);
        }
        ctx.stroke();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(land, 0, 0);
    };

    let raf = 0;
    if (still) draw(last);
    else
      raf = requestAnimationFrame(function loop(now) {
        draw(now);
        raf = requestAnimationFrame(loop);
      });
    const theme = new MutationObserver(() => {
      paint();
      if (still) draw(last);
    });
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      cancelAnimationFrame(raf);
      theme.disconnect();
    };
  }, [active, layout]);

  return (
    <button
      type="button"
      data-slot="chart-mark"
      data-header
      onClick={() => go('water')}
      onPointerEnter={() => (near.current = true)}
      onPointerLeave={() => (near.current = false)}
      className={cn(
        'group/back flex cursor-zoom-out items-end gap-3 text-left outline-none [-webkit-tap-highlight-color:transparent] max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-glass-border max-lg:bg-glass-heavy max-lg:p-1 max-lg:pr-4 max-lg:backdrop-blur-[12px]',
        className,
      )}
    >
      <canvas
        ref={canvas}
        style={{ width: W, height: H }}
        aria-hidden="true"
        className="rounded-[50%] border border-(--chart-line) bg-background transition-[border-color,scale] duration-200 ease-snap group-hover/back:scale-105 group-hover/back:border-(--chart-coast) group-focus-visible/back:border-purple"
      />
      {/* A short window has no room for it above the first project */}
      <span className="pb-1 font-mono text-[0.625rem] whitespace-nowrap text-fg-tertiary transition-colors group-hover/back:text-foreground group-focus-visible/back:text-foreground max-lg:pb-0 lg:[@media(max-height:770px)]:sr-only">
        back to the water
      </span>
    </button>
  );
}
