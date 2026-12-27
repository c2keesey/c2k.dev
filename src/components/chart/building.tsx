import { useEffect, useMemo, useRef } from 'react';

import { useSiteData, type Activity } from '@/hooks/use-site-data';
import { COMPANY } from '@/lib/company';
import { timeAgo } from '@/lib/time';
import { cn } from '@/lib/utils';
import { TRAVEL, type Swell } from '@/lib/voyage';
import { useChart } from './chart-state';
import type { Rect } from './frame';
import { meet } from './labels';
import type { Layout } from './swell-chart';

/** One thing being built, and the swell it is flagged on */
interface Rider {
  /** As the chart knows it. Null for private work. */
  repo: string | null;
  name: string;
  href?: string;
  detail: string;
  at: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Newest first, and private work last. Company work shows as MAIA and private work as
 * counts, never names.
 */
function aboard(activity: Activity | null | undefined, swells: Swell[]): Rider[] {
  // An answer that is an error has none of these
  const company = activity?.company ?? { pushes: 0 };
  const hidden = activity?.private ?? { repos: 0, pushes: 0 };
  const riders: Omit<Rider, 'at'>[] = (activity?.repos ?? []).map((r) => ({
    repo: r.name, name: r.name, href: r.url, detail: r.lastCommit || r.description,
  }));
  if (company.pushes > 0)
    riders.push({ repo: COMPANY, name: COMPANY, detail: `${plural(company.pushes, 'push', 'pushes')} this week` });
  if (hidden.repos > 0)
    riders.push({
      repo: null,
      name: `${riders.length > 0 ? '+ ' : ''}${plural(hidden.repos, 'private repo')}`,
      detail: `${plural(hidden.pushes, 'push', 'pushes')} · names redacted`,
    });
  return riders
    .flatMap((r) => {
      const newest = swells.findLast((s) => s.repo === r.repo);
      return newest ? [{ ...r, at: newest.at }] : [];
    })
    .sort((a, b) => Number(a.repo === null) - Number(b.repo === null) || b.at - a.at);
}

/** Up from the point to the rule its name sits on, px */
const RISE = 18;
/** Between the lines that run down the edge of a narrow page */
const WIRE = 6;
/** The heading over the first name */
const HEAD = 56;
/** A name and its rule, where they stay in a column and there is room to spare */
const COLUMN = 280;
/** The newest swells are barely on the page. Their points wait this far in, px. */
const EDGE = 9;
/** How far a name and what is under it reach, either side of the rule */
const REACH = 20;

const ramp = (a: number, b: number, x: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

/** Fades a name out before it runs into anything in its way */
const clearOf = (box: Rect, others: Rect[]) =>
  others.reduce((least, o) => {
    if (o.y >= box.y + box.h || o.y + o.h <= box.y) return least;
    return Math.min(least, ramp(0, 24, Math.max(o.x - box.x - box.w, box.x - o.x - o.w)));
  }, 1);

/**
 * From one name down to the next. On a wide page they ride in past the clock, so they keep
 * above it: all of them where there is room, and otherwise all but the last.
 */
function pitch({ frame, sea, blocks }: Layout, rows: number) {
  const even = (sea.h - HEAD) / Math.max(5, rows);
  if (frame.up !== 'north') return even;
  const clock = blocks.filter((b) => b.x >= sea.x + sea.w && b.y > sea.y + HEAD).map((b) => b.y);
  const above = (n: number) => (Math.min(...clock) - 2 - REACH - sea.y - HEAD) / Math.max(1, n - 1);
  const least = 2 * REACH - 2;
  return Math.min(even, Math.max(least, above(above(rows) < least ? rows - 1 : rows)));
}

/**
 * Where a name goes. On a wide page its rule rises from the point and rides along with it.
 * On a narrow one the names stay in a column, and a line runs down the edge of the page from
 * each point to its name: on the right of a phone, where the text leaves room, and on the
 * left of anything wider, where there is open water.
 */
function berth(layout: Layout, row: number, rows: number) {
  const { frame, sea } = layout;
  const top = sea.y + HEAD + row * pitch(layout, rows);
  if (frame.up === 'north') {
    return {
      across: top + RISE,
      width: undefined,
      left: (x: number) => x + RISE,
      line: (x: number, y: number, width: number) => `M${x} ${y}l${RISE} ${-RISE}h${width}`,
      top,
    };
  }
  const phone = frame.w < 640;
  const across = phone ? sea.x + sea.w - 10 + (row + 1) * WIRE : sea.x - 12 - row * WIRE;
  const width = phone ? across - sea.x : COLUMN;
  return {
    across,
    width,
    left: () => sea.x,
    line: (x: number, y: number) => `M${x} ${y}V${top}H${phone ? sea.x : sea.x + width}`,
    top,
  };
}

/** Where the names will be, for the chart to print nothing under. Wide pages move theirs. */
export function namesOn({ frame, sea }: Pick<Layout, 'frame' | 'sea'>): Rect[] {
  const heading = { x: sea.x - 4, y: sea.y + 2, w: 250, h: 22 };
  if (frame.up === 'north') return [heading];
  const w = frame.w < 640 ? sea.w + 24 : COLUMN;
  return [heading, { x: sea.x - 4, y: sea.y + HEAD - 22, w: w + 8, h: sea.h - HEAD + 10 }];
}

/**
 * What is being built this week, each flagged on its newest swell and riding in with it:
 * a point on the line, and a name on a rule. Pointing at one lights all its swells.
 */
export function Building() {
  const { activity } = useSiteData();
  const { swells, layout, offset, riders: boxes, setFocus, subscribe } = useChart();
  const riders = useMemo(() => aboard(activity, swells), [activity, swells]);
  const list = useRef<HTMLUListElement>(null);
  const lines = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!layout || riders.length === 0) return;
    const wide = layout.frame.up === 'north';
    const names = [...list.current!.children] as HTMLElement[];
    const marks = [...lines.current!.children] as SVGGElement[];
    const place = () => {
      const now = Date.now() + offset.current;
      boxes.current = [];
      riders.forEach((r, i) => {
        const time = (now - r.at) / TRAVEL;
        const el = names[i];
        const mark = marks[i];
        const { across, left, line, top } = berth(layout, i, riders.length);
        const point = meet(layout, time, across);
        point[wide ? 0 : 1] = Math.max(EDGE, point[wide ? 0 : 1]);
        const x = left(point[0]);
        const width = el.offsetWidth;
        const box = { x: x - 8, y: top - REACH, w: width + 16, h: 2 * REACH };
        const seen =
          ramp(-0.004, 0.002, time) *
          (1 - ramp(0.8, 0.93, time)) *
          (wide ? clearOf(box, layout.solid) : 1);
        el.style.opacity = mark.style.opacity = String(seen);
        el.style.visibility = mark.style.visibility = seen > 0 ? '' : 'hidden';
        if (seen === 0) return;
        el.style.transform = `translate(${x}px, ${top}px)`;
        mark.firstElementChild!.setAttribute('d', line(...point, width));
        mark.lastElementChild!.setAttribute('transform', `translate(${point.join()})`);
        boxes.current.push(box);
      });
    };
    place();
    const unsubscribe = subscribe(place);
    const timer = setInterval(place, 60_000);
    return () => {
      unsubscribe();
      clearInterval(timer);
      boxes.current = [];
    };
  }, [layout, riders, offset, boxes, subscribe]);

  if (!layout || riders.length === 0) return null;
  const { sea } = layout;
  return (
    <>
      <h2
        style={{ left: sea.x, top: sea.y + 6 }}
        className="absolute text-[0.72rem] tracking-[0.32em] whitespace-nowrap text-fg-quaternary uppercase italic halo"
      >
        Currently building
      </h2>
      <svg aria-hidden="true" className="absolute inset-0 size-full">
        <g ref={lines}>
          {riders.map((r) => (
            <g key={r.name}>
              <path fill="none" stroke="var(--chart-coast)" />
              <circle r="3" fill={r.repo === null ? 'var(--orange)' : 'var(--purple)'} stroke="var(--background)" strokeWidth="1.5" />
            </g>
          ))}
        </g>
      </svg>
      <ul ref={list} aria-label="Currently building">
        {riders.map((r, i) => {
          const Name = r.href ? 'a' : 'span';
          return (
            <li
              key={r.name}
              style={{ width: berth(layout, i, riders.length).width }}
              onPointerEnter={() => setFocus(r.repo)}
              onPointerLeave={() => setFocus(undefined)}
              onFocus={() => setFocus(r.repo)}
              onBlur={() => setFocus(undefined)}
              className="group/rider pointer-events-auto absolute top-0 left-0 font-mono will-change-transform"
            >
              <span className="absolute bottom-full left-0 flex w-full items-baseline gap-3 pb-[3px] whitespace-nowrap">
                <Name
                  {...(r.href && { href: r.href, target: '_blank', rel: 'noopener' })}
                  className={cn(
                    'text-[0.75rem] font-medium transition-colors halo',
                    r.repo === null ? 'text-fg-tertiary' : 'text-foreground group-hover/rider:text-purple',
                  )}
                >
                  {r.name}
                </Name>
                <span className="ml-auto pr-1 text-[0.65rem] text-fg-tertiary halo">
                  {timeAgo(new Date(r.at).toISOString())}
                </span>
              </span>
              <span className="block max-w-[230px] truncate pt-1 text-[0.65rem] text-fg-tertiary halo max-xl:max-w-none">
                {r.detail}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
