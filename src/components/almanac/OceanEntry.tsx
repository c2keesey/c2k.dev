import * as React from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ROUTES, Scramble, StatusDot, STATUS_META } from '@/components/system';
import { ProjectFacts, type NetworkLive } from '@/components/network/shared';
import { cn } from '@/lib/utils';
import type { Size } from '@/components/network/layout';
import type { Body } from './orrery';
import { fmtAgo, fmtDays } from './time';

const W = 340;

/**
 * A body opened in ocean mode: its almanac entry, beside it in the orrery. Time has
 * stopped (see Almanac), so the entry stays put next to its body.
 */
export function OceanEntry({ body, at, center, size, live, onClose, onSelect, onOpenShowcase }: {
  body: Body | undefined;
  at: { x: number; y: number } | undefined;
  center: { x: number; y: number } | null;
  size: Size | null;
  live: NetworkLive;
  onClose: () => void;
  onSelect: (id: string) => void;
  onOpenShowcase: () => void;
}) {
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);
  if (!body || !at || !size || !center) return null;
  const p = body.project;
  const r = ROUTES[p.route];
  const status = live.statusOf(p);
  // open on the far side of the body from the centre, kept inside the stage
  const right = at.x >= center.x;
  const left = Math.min(Math.max(right ? at.x + 22 : at.x - 22 - W, 16), size.w - W - 16);
  const maxH = Math.min(560, size.h - 110);
  const top = Math.min(Math.max(at.y - 60, 72), size.h - maxH - 16);

  return (
    <section
      role="region"
      aria-label={`${p.name}, almanac entry`}
      className="panel absolute z-40 flex max-h-[min(560px,calc(100dvh-110px))] flex-col overflow-hidden rounded-lg bg-popover/95 shadow-2xl"
      style={{ left, top, width: W, borderColor: `color-mix(in oklch, ${r.stroke} 40%, transparent)` }}
    >
      <header className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
        <StatusDot status={status} activity={p.activity} />
        <h2 className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble text={p.name} trigger="mount" duration={500} />
        </h2>
        <span className={cn('chrome', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
        <Button ref={closeRef} variant="ghost" size="icon" className="ml-auto size-7" onClick={onClose} aria-label={`Close ${p.name}`}>
          <X className="size-4" />
        </Button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3 pb-3.5">
        <p className="text-xs text-muted-foreground">{p.tagline}</p>
        <RhythmBlock body={body} width={W - 28} />
        <div className="mt-3 border-t border-border pt-3">
          <ProjectFacts project={p} live={live} onSelect={onSelect} />
        </div>
        {p.showcase && (
          <Button variant="outline" size="sm" className="mt-3 w-full" onClick={onOpenShowcase}>
            {p.showcase === 'alldifferent' ? 'Play it here' : 'Open the showcase'}
          </Button>
        )}
      </div>
    </section>
  );
}

export function RhythmBlock({ body: b, width }: { body: Body; width: number }) {
  const r = ROUTES[b.project.route];
  if (b.charted === 'uncharted') {
    return (
      <p className="chrome mt-3 leading-relaxed">
        No public commit history, so this orbit is placed by how often it runs ({b.project.activity === 'none' ? 'idle' : b.project.activity}) and its readings are --.
      </p>
    );
  }
  const win = b.window === '7d' ? 'pushes, last 7 days' : b.window === '12w' ? 'commits, last 12 weeks' : 'commits, last 52 weeks';
  return (
    <div className="mt-3 flex flex-col gap-3">
      <dl className="grid grid-cols-3 gap-2 font-mono">
        <Cell k="rhythm" v={b.intervalDays != null ? `${fmtDays(b.intervalDays)}` : '--'} sub={b.intervalDays != null ? win : 'none this year'} />
        <Cell k="commits / 52w" v={b.commits52 != null ? String(b.commits52) : '--'} sub={b.activeDays52 != null ? `${b.activeDays52} working days` : undefined} />
        <Cell k={b.charted === 'dormant' ? 'last push' : 'last active'} v={b.lastActive ? fmtAgo(Date.now() - b.lastActive) : '--'} />
      </dl>
      {b.weeks && <Weeks weeks={b.weeks.slice(-52)} color={r.stroke} width={width} />}
    </div>
  );
}

function Cell({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-2xs text-faint-foreground">{k}</dt>
      <dd className="text-sm text-foreground tabular">{v}</dd>
      {sub && <dd className="text-2xs leading-tight text-muted-foreground">{sub}</dd>}
    </div>
  );
}

/** commits per week for a year, oldest left; hover any week for its count */
function Weeks({ weeks, color, width }: { weeks: number[]; color: string; width: number }) {
  const [hover, setHover] = React.useState<number | null>(null);
  const max = Math.max(1, ...weeks);
  const Wd = width, H = 44, gap = 1;
  const bw = (Wd - gap * (weeks.length - 1)) / weeks.length;
  const total = weeks.reduce((a, b) => a + b, 0);
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="chrome flex justify-between">
        <span>commits per week</span>
        <span className="tabular text-muted-foreground">{hover != null ? `${weeks.length - 1 - hover === 0 ? 'this week' : `${weeks.length - 1 - hover}w ago`}: ${weeks[hover]}` : `${total} in 52w`}</span>
      </figcaption>
      <svg width={Wd} height={H} role="img" aria-label={`Commits per week over the last year: ${total} in total, most in one week ${max}.`} onPointerLeave={() => setHover(null)}>
        <line x1={0} x2={Wd} y1={H - 0.5} y2={H - 0.5} stroke="var(--border-strong)" />
        {weeks.map((n, i) => {
          const h = n ? Math.max(2, (n / max) * (H - 4)) : 0;
          const x = i * (bw + gap);
          return (
            <g key={i} onPointerEnter={() => setHover(i)}>
              <rect x={x} y={0} width={bw + gap} height={H} fill="transparent" />
              {h > 0 && <rect x={x} y={H - h} width={bw} height={h} rx={Math.min(1.5, bw / 2)} fill={color} opacity={hover == null || hover === i ? 0.9 : 0.4} />}
            </g>
          );
        })}
      </svg>
      <div className="chrome flex justify-between" aria-hidden>
        <span>52w ago</span>
        <span>this week</span>
      </div>
    </figure>
  );
}
