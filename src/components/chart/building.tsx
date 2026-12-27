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
  if (!activity) return [];
  const company = activity.company ?? { pushes: 0, pushedAt: '' };
  const hidden = activity.private ?? { repos: 0, pushes: 0 };
  const riders: Omit<Rider, 'at'>[] = activity.repos.map((r) => ({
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

/** The newest swells are barely on the page. Their points wait this far in, px. */
const EDGE = 9;

const ramp = (a: number, b: number, x: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

/** Where one rider's point, line and name go. The name's corner is where its rule starts. */
function berth({ frame, sea }: Layout, row: number, rows: number, point: [number, number], width: number) {
  const [x, y] = point;
  if (frame.up === 'north') {
    const left = x + RISE;
    return { left, top: y - RISE, line: `M${x} ${y}L${left} ${y - RISE}H${left + width}` };
  }
  const top = rowAt(sea, row, rows);
  return { left: sea.x, top, line: `M${x} ${y}V${top}H${sea.x}` };
}

/** Below the heading */
const HEAD = 56;
const rowAt = (sea: Rect, row: number, rows: number) =>
  sea.y + HEAD + (row * (sea.h - HEAD)) / Math.max(5, rows);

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
    const { sea } = layout;
    const names = [...list.current!.children] as HTMLElement[];
    const marks = [...lines.current!.children] as SVGGElement[];
    const place = () => {
      const now = Date.now() + offset.current;
      boxes.current = [];
      riders.forEach((r, i) => {
        const time = (now - r.at) / TRAVEL;
        const seen = ramp(-0.004, 0.002, time) * (1 - ramp(0.8, 0.93, time));
        const el = names[i];
        const mark = marks[i];
        el.style.opacity = mark.style.opacity = String(seen);
        el.style.visibility = mark.style.visibility = seen > 0 ? '' : 'hidden';
        if (seen === 0) return;
        const across = wide
          ? rowAt(sea, i, riders.length) + RISE
          : sea.x + sea.w - 10 + (i + 1) * WIRE;
        const point = meet(layout, time, across);
        point[wide ? 0 : 1] = Math.max(EDGE, point[wide ? 0 : 1]);
        const { left, top, line } = berth(layout, i, riders.length, point, el.offsetWidth);
        el.style.transform = `translate(${left}px, ${top}px)`;
        mark.firstElementChild!.setAttribute('d', line);
        mark.lastElementChild!.setAttribute('transform', `translate(${point[0]} ${point[1]})`);
        boxes.current.push({ x: left - 8, y: top - 20, w: el.offsetWidth + 16, h: 42 });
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
  const { sea, frame } = layout;
  const wide = frame.up === 'north';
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
              style={wide ? undefined : { width: sea.w - 10 + (i + 1) * WIRE }}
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
