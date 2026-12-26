import { useEffect, useRef, useState, type ReactNode } from 'react';

import { MOOD } from '@/components/site/status-footer';
import { decodeStat } from '@/components/site/systems-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHoverOrTap } from '@/hooks/use-hover-or-tap';
import { useSiteData, type OnlineStatus } from '@/hooks/use-site-data';
import { cn } from '@/lib/utils';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

// The machine's own board, with one live reading on each part. Everything lit
// comes from /api/status; when the box is off, nothing is lit.

const MEMORY_GB = 16;
const LAMP: Record<OnlineStatus['overall'], string> = {
  green: 'var(--green)',
  yellow: 'rgb(234, 179, 8)',
  red: 'var(--red)',
};

interface Part {
  id: string;
  label: string;
  /** Hit area: x, y, width, height */
  box: [number, number, number, number];
  /** Its trace to the network port, unless it is the port */
  trace?: string;
  value: (s: OnlineStatus, roundTrip: number | null) => string;
  detail: (s: OnlineStatus, roundTrip: number | null) => string;
}

type Point = [number, number];

/** A trace through `points`, with its corners cut at 45 degrees. */
function route(...points: Point[]) {
  const cut = 2;
  const toward = ([x, y]: Point, [tx, ty]: Point): Point => [
    x + Math.sign(tx - x) * Math.min(cut, Math.abs(tx - x) / 2),
    y + Math.sign(ty - y) * Math.min(cut, Math.abs(ty - y) / 2),
  ];
  const path = points.flatMap((p, i) =>
    i === 0 || i === points.length - 1
      ? [p]
      : [toward(p, points[i - 1]), toward(p, points[i + 1])],
  );
  return `M${path.map((p) => p.join(' ')).join('L')}`;
}

/** Lanes run side by side to the port. A higher lane turns later, so none cross. */
function lane(i: number, ...from: Point[]) {
  const y = 132 + i * 2.4;
  const turn = 298 - i * 2.4;
  const pin = 149.5 + i * 3;
  return route(...from, [from.at(-1)![0], y], [turn, y], [turn, pin], [308, pin]);
}

function parseUptime(uptime: string | null) {
  const read = (unit: string) => Number(uptime?.match(new RegExp(`(\\d+)\\s*${unit}`))?.[1] ?? 0);
  return { days: read('d'), hours: read('h') };
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function running({ running, total }: { running: number; total: number }, whose: string, what: string) {
  if (total === 0) return `No ${what} reported.`;
  return running === total
    ? `All ${total} of ${whose} ${what} are running.`
    : `${running} of ${whose} ${total} ${what} are running.`;
}

const PARTS: Part[] = [
  {
    id: 'memory',
    label: 'MEMORY',
    box: [119, 26, 228, 104],
    trace: lane(0, [122, 38.5], [114, 38.5]),
    value: (s) => (s.memory === null ? '--' : `${s.memory}%`),
    detail: (s) =>
      s.memory === null
        ? 'No memory reading this time.'
        : `About ${((s.memory / 100) * MEMORY_GB).toFixed(1)} of ${MEMORY_GB} GB in use. One stick, and three slots still empty.`,
  },
  {
    id: 'cpu',
    label: 'CPU',
    box: [12, 26, 92, 104],
    trace: lane(1, [100, 72], [107, 72]),
    value: (s) => (s.cpu === null ? '--' : `${s.cpu}%`),
    detail: (s) =>
      s.cpu === null
        ? 'No CPU reading this time.'
        : `Six cores, ${s.cpu}% busy. Each lit square is one percent.`,
  },
  {
    id: 'uptime',
    label: 'UP',
    box: [12, 144, 98, 47],
    trace: lane(2, [38, 147]),
    value: (s) => s.uptime ?? '--',
    detail: (s) => {
      if (!s.uptime) return 'No uptime reading this time.';
      const { days, hours } = parseUptime(s.uptime);
      return `${plural(days, 'day')} and ${plural(hours, 'hour')} since it last started. The ring goes around once a day.`;
    },
  },
  {
    id: 'services',
    label: 'SERVICES',
    box: [120, 147, 53, 44],
    trace: lane(3, [147, 151]),
    value: (s) => `${s.services.running}/${s.services.total}`,
    detail: (s) => running(s.services, 'my', 'services'),
  },
  {
    id: 'system',
    label: 'SYSTEM',
    box: [175, 147, 53, 44],
    trace: lane(4, [202, 151]),
    value: (s) => `${s.system.running}/${s.system.total}`,
    detail: (s) => running(s.system, 'the', 'system services under them'),
  },
  {
    id: 'crons',
    label: 'CRONS',
    box: [229, 147, 53, 44],
    trace: lane(5, [256, 151]),
    value: (s) => (s.crons.total === 0 ? 'none' : `${s.crons.ok}/${s.crons.total}`),
    detail: ({ crons }) => {
      if (crons.total === 0) return 'No scheduled jobs on it right now.';
      const failed = crons.error > 0 ? ` ${crons.error} failed.` : '';
      return `${crons.ok} of ${plural(crons.total, 'scheduled job')} finished clean last time.${failed}`;
    },
  },
  {
    id: 'link',
    label: 'LINK',
    box: [303, 144, 44, 47],
    value: (_, roundTrip) => (roundTrip === null ? '--' : `${roundTrip}ms`),
    detail: (_, roundTrip) =>
      `Every reading leaves here. The last one took ${roundTrip} ms from your browser to the OptiPlex and back.`,
  },
];

const TRACED = PARTS.filter((part) => part.trace);

const cell = 'transition-[fill-opacity] duration-500 ease-out';

/** A hundred squares, one lit per percent. A new reading lights a new scatter. */
function Processor({ percent, shuffle }: { percent: number; shuffle: number }) {
  return (
    <>
      <rect x="16" y="30" width="84" height="84" rx="3" className="fill-code stroke-fg-ghost" />
      {Array.from({ length: 100 }, (_, i) => {
        const x = i % 10;
        const y = Math.floor(i / 10);
        // 37 shares no factor with 100, so this visits every square once
        const lit = (i * 37 + shuffle * 13) % 100 < percent;
        return (
          <rect
            key={i}
            x={22.6 + x * 7.2}
            y={36.6 + y * 7.2}
            width="6"
            height="6"
            rx="1"
            fill="rgb(var(--tint))"
            fillOpacity={lit ? 0.95 : 0.09}
            className={cell}
            style={{ transitionDelay: `${(x + y) * 20}ms` }}
          />
        );
      })}
    </>
  );
}

/** Four slots, one stick, a hundred chips on it: again one per percent. */
function Memory({ percent }: { percent: number }) {
  return (
    <>
      {[0, 1, 2, 3].map((slot) => (
        <rect
          key={slot}
          x="122"
          y={30 + slot * 22.3}
          width="222"
          height="17"
          rx="2"
          className={slot === 0 ? 'fill-code stroke-fg-faint' : 'fill-none stroke-fg-ghost'}
          strokeDasharray={slot === 0 ? undefined : '2 2'}
        />
      ))}
      {Array.from({ length: 100 }, (_, i) => {
        const column = Math.floor(i / 2);
        return (
          <rect
            key={i}
            x={125.8 + column * 4.3}
            y={33 + (i % 2) * 6}
            width="3.2"
            height="5"
            rx="0.6"
            fill="rgb(var(--tint))"
            fillOpacity={i < percent ? 0.95 : 0.09}
            className={cell}
            style={{ transitionDelay: `${column * 8}ms` }}
          />
        );
      })}
    </>
  );
}

/** The clock battery. Its ring is the hours into the current day of uptime. */
function Battery({ uptime }: { uptime: string | null }) {
  const { days, hours } = parseUptime(uptime);
  return (
    <>
      <circle cx="38" cy="167" r="20" className="fill-code stroke-fg-ghost" />
      <circle
        cx="38"
        cy="167"
        r="16"
        fill="none"
        stroke="rgb(var(--tint))"
        strokeWidth="2"
        strokeLinecap="round"
        pathLength="24"
        strokeDasharray={`${hours} 24`}
        strokeOpacity={hours > 0 ? 0.9 : 0}
        transform="rotate(-90 38 167)"
        className="transition-[stroke-dasharray] duration-700 ease-snap"
      />
      <text x="38" y="170.5" textAnchor="middle" className="fill-fg-secondary text-[10px] font-semibold">
        {uptime ? days : ''}
      </text>
    </>
  );
}

/** A row of pins, one per thing counted: lit when it is well, red when it failed. */
function Pins({ x, ok, bad, total }: { x: number; ok: number; bad: number; total: number }) {
  const width = 46;
  const pitch = Math.min(8, width / Math.max(total, 1));
  return (
    <>
      <rect x={x - 2} y="151" width={width + 4} height="11" rx="2" className="fill-code stroke-fg-ghost" />
      {Array.from({ length: total }, (_, i) => (
        <rect
          key={i}
          x={x + i * pitch + pitch * 0.15}
          y="154"
          width={pitch * 0.7}
          height="5"
          rx="1"
          fill={i >= ok && i < ok + bad ? 'var(--red)' : 'rgb(var(--tint))'}
          fillOpacity={i < ok + bad ? 0.9 : 0.12}
          className={cell}
          style={{ transitionDelay: `${i * 50}ms` }}
        />
      ))}
    </>
  );
}

/** The network port: one light for the link, one for a question in flight. */
function Port({ up, asking }: { up: boolean; asking: boolean }) {
  return (
    <>
      <rect x="306" y="146" width="38" height="20" rx="2" className="fill-surface stroke-fg-faint" />
      <rect x="313" y="149.5" width="24" height="13" rx="1" className="fill-code stroke-fg-ghost" />
      <circle cx="319" cy="156" r="1.8" fill={up ? 'var(--green)' : 'var(--text-ghost)'} />
      <circle
        cx="331"
        cy="156"
        r="1.8"
        fill={asking ? 'rgb(var(--tint))' : 'var(--text-ghost)'}
        className="transition-[fill]"
      />
    </>
  );
}

/** A value that decodes with every reading, and goes blank when there is none. */
function Reading({ value, delay, ...props }: { value?: string; delay: number } & React.ComponentProps<'text'>) {
  const ref = useRef<SVGTextElement>(null);
  const { readings } = useSiteData();
  useEffect(() => {
    const el = ref.current!;
    if (value !== undefined) return decodeStat(el, value, delay);
    el.textContent = '--';
    el.style.color = 'var(--text-faint)';
  }, [value, delay, readings]);
  return (
    <text ref={ref} fill="currentColor" className="text-[9px] font-semibold" {...props}>
      --
    </text>
  );
}

/** Where each part's name and reading are printed. */
const PRINT: Record<
  string,
  { label: Point; value: Point; end?: boolean; stacked?: boolean }
> = {
  cpu: { label: [16, 125], value: [100, 125], end: true },
  memory: { label: [122, 125], value: [344, 125], end: true },
  uptime: { label: [66, 163], value: [66, 175] },
  services: { label: [122, 173], value: [122, 185] },
  system: { label: [178, 173], value: [178, 185] },
  crons: { label: [232, 173], value: [232, 185] },
  link: { label: [344, 173], value: [344, 185], end: true, stacked: true },
};

/** Light running along the traces: out from the port with a question, back with an answer. */
function usePulses() {
  const ref = useRef<SVGGElement>(null);
  const { asking, readings } = useSiteData();

  const run = (from: number, to: number, duration: number) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    Array.from(ref.current!.children, (path, i) =>
      path.animate(
        [
          { strokeDashoffset: from, opacity: 1 },
          { strokeDashoffset: to, opacity: 1 },
        ],
        { duration, delay: i * 60, easing: 'cubic-bezier(.4, 0, .2, 1)' },
      ),
    );
  };

  useEffect(() => {
    if (asking) run(-1, 0.12, 450);
  }, [asking]);
  useEffect(() => {
    if (readings > 0) run(0.12, -1, 800);
  }, [readings]);

  return ref;
}

function Board({ active, bind }: Pick<ReturnType<typeof useHoverOrTap>, 'active' | 'bind'>) {
  const { link, status, readings, asking, roundTrip } = useSiteData();
  const pulses = usePulses();
  const lit = active === null ? undefined : PARTS[active];

  const drawing: Record<string, ReactNode> = {
    cpu: <Processor percent={status?.cpu ?? 0} shuffle={readings} />,
    memory: <Memory percent={status?.memory ?? 0} />,
    uptime: <Battery uptime={status?.uptime ?? null} />,
    services: <Pins x={124} {...pins(status?.services)} />,
    system: <Pins x={180} {...pins(status?.system)} />,
    crons: (
      <Pins
        x={234}
        ok={status?.crons.ok ?? 0}
        bad={status?.crons.error ?? 0}
        total={status?.crons.total ?? 0}
      />
    ),
    link: <Port up={status !== null} asking={asking} />,
  };

  return (
    <svg
      viewBox="0 0 360 200"
      strokeWidth="0.75"
      className="block w-full font-mono select-none"
      role="group"
      aria-label="Live readings from the OptiPlex, drawn on its board"
    >
      <text x="16" y="19" className="fill-fg-tertiary text-[7px] tracking-[0.14em]">
        OPTIPLEX
      </text>
      <text x="334" y="19" textAnchor="end" className="fill-fg-tertiary text-[7px] tracking-[0.08em]">
        {status ? MOOD[status.overall].label : link === 'connecting' ? 'CONNECTING' : 'NO READING'}
      </text>
      <circle
        cx="341"
        cy="16.5"
        r="2.5"
        fill={status ? LAMP[status.overall] : 'var(--text-faint)'}
        className={status ? 'animate-[c2k-pulse_3s_ease-in-out_infinite]' : undefined}
      />

      <g fill="none" stroke="rgb(var(--tint))" strokeLinejoin="round">
        {TRACED.map((part) => (
          <path
            key={part.id}
            d={part.trace}
            className="transition-[stroke-opacity]"
            strokeOpacity={!status ? 0.1 : !lit ? 0.3 : lit === part || !lit.trace ? 0.9 : 0.12}
          />
        ))}
      </g>
      <g
        ref={pulses}
        fill="none"
        stroke="rgb(var(--tint))"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {TRACED.map((part) => (
          <path key={part.id} d={part.trace} pathLength="1" strokeDasharray="0.1 2" opacity="0" />
        ))}
      </g>

      {PARTS.map((part, i) => {
        const [x, y, width, height] = part.box;
        const print = PRINT[part.id];
        const { onClick, ...hover } = bind(i);
        return (
          <g
            key={part.id}
            role="button"
            tabIndex={0}
            aria-label={status ? `${part.label}. ${part.detail(status, roundTrip)}` : `${part.label}. No reading`}
            className="group/part cursor-pointer outline-none"
            {...hover}
            onClick={onClick}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onClick();
            }}
          >
            <rect
              x={x}
              y={y}
              width={width}
              height={height}
              rx="4"
              fill="rgb(var(--tint))"
              fillOpacity="0"
              className="transition-[fill-opacity] group-focus-visible/part:[fill-opacity:0.1] group-data-[active=true]/part:[fill-opacity:0.07]"
            />
            {drawing[part.id]}
            <text
              x={print.label[0]}
              y={print.label[1]}
              textAnchor={print.stacked ? 'end' : 'start'}
              className="fill-fg-tertiary text-[7px] tracking-[0.05em] transition-[fill] group-data-[active=true]/part:fill-[rgba(var(--tint),0.9)]"
            >
              {part.label}
            </text>
            <Reading
              x={print.value[0]}
              y={print.value[1]}
              textAnchor={print.end ? 'end' : 'start'}
              value={status ? part.value(status, roundTrip) : undefined}
              delay={i * 70}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** For services, one that is not running is down. */
function pins(count?: { running: number; total: number }) {
  const { running = 0, total = 0 } = count ?? {};
  return { ok: running, bad: total - running, total };
}

/** Seconds until `at`, counting down. */
function useCountdown(at: number | null) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [at]);
  return at === null ? null : Math.max(0, Math.ceil((at - now) / 1000));
}

function Machine() {
  const { link, status, asking, roundTrip, nextPoll, refresh } = useSiteData();
  const { active, bind } = useHoverOrTap();
  const next = useCountdown(nextPoll);

  let line = 'Pick a part to read it.';
  if (link === 'connecting') line = 'Asking the OptiPlex.';
  else if (link === 'offline') line = 'The OptiPlex is off or out of reach, so there is nothing to show.';
  else if (link === 'lost') line = 'This site did not answer, so there is nothing to show.';
  else if (status && active !== null) line = PARTS[active].detail(status, roundTrip);

  return (
    <div className="mb-3 overflow-hidden rounded-lg border bg-overlay">
      <Board active={active} bind={bind} />
      <div className="flex min-h-12 items-center justify-between gap-3 border-t px-3 py-2">
        <p
          className={cn(
            'text-[0.7rem] leading-[1.4]',
            status && active !== null ? 'text-fg-secondary' : 'text-fg-tertiary',
          )}
        >
          {line}
        </p>
        <Button
          variant="ghost"
          size="none"
          onClick={refresh}
          className="flex shrink-0 flex-col items-end gap-px rounded-md border border-[rgba(var(--tint),0.2)] px-[0.6rem] py-[0.35rem] font-mono text-[0.65rem] text-[rgba(var(--tint),0.85)] transition-colors hover:border-[rgba(var(--tint),0.45)] hover:bg-[rgba(var(--tint),0.08)]"
        >
          ask it now
          <span className="text-[0.55rem] text-fg-quaternary tabular-nums">
            {asking || next === null ? 'asking' : `or wait ${next}s`}
          </span>
        </Button>
      </div>
    </div>
  );
}

export function OptiplexDashboardShowcase() {
  return (
    <ShowcaseShell tint="224, 122, 95">
      <ShowcaseHeader name="optiplex-dashboard" badge="infra" />
      <ShowcaseTagline>The OptiPlex, from my phone</ShowcaseTagline>
      <ShowcaseText>
        A home-screen app for checking on the machine at home: load, memory, disk, network, services, and
        which Claude sessions are running. It stays on my private network. This site is allowed to
        ask it for the totals, and these are the real ones.
      </ShowcaseText>

      <Machine />

      <TechStack items={['Astro', 'TypeScript', 'systeminformation', 'SQLite', 'Tailscale']} />

      <ShowcaseFooter>
        <Badge variant="note">runs on the machine it watches · 2026</Badge>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
