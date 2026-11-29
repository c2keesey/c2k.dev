import * as React from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Readout, RelativeTime, ROUTES, Scramble, StatusBadge, StatusDot, STATUS_META, type Route } from '@/components/system';
import { cn } from '@/lib/utils';
import { EDGES, EDGES_BY_NODE, PROJECTS, PROJECT_BY_ID, ROUTE_ORDER, type Project } from '@/data/projects';
import { ProjectFacts, useShowcaseMount, type NetworkLive } from '@/components/network/shared';
import type { TideData } from '@/lib/ocean';
import { tideAt } from '@/lib/ocean';
import { worldNow } from '@/lib/daylight';
import type { Mount, Survey } from './terrain';

/**
 * Ocean mode's chart furniture, drawn over the WebGL seabed: the title block, the
 * notes and light list, a label at every summit (name, sounding, light), cable names
 * along lit cables, and the survey callout for a selected seamount.
 */

export const LIGHT: Record<Project['activity'], string> = { active: 'Fl 2s', periodic: 'Fl 5s', dormant: 'Fl 8s', none: 'unlit' };

/* ───────────── summit labels ───────────── */

export interface LabelHandle {
  el: HTMLElement | null;
}

export function SummitLabels({
  mounts,
  live,
  hovered,
  selected,
  routeFocus,
  hidden,
  onHover,
  onSelect,
  registerLabel,
  registerCable,
  litEdges,
}: {
  mounts: Mount[];
  live: NetworkLive;
  hovered: string | null;
  selected: string | null;
  routeFocus: Route | null;
  hidden: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  registerLabel: (i: number, el: HTMLElement | null) => void;
  registerCable: (i: number, el: HTMLElement | null) => void;
  litEdges: Set<number> | null;
}) {
  const focus = selected ?? hovered;
  return (
    <div className={cn('seamount-labels pointer-events-none absolute inset-0', hidden && 'is-hidden')}>
      {/* reading order for the keyboard: across the chart row by row, as the network lays them out */}
      {mounts
        .map((m, i) => ({ m, i }))
        .sort((a, b) => a.m.project.y - b.m.project.y || a.m.project.x - b.m.project.x)
        .map(({ m, i }) => {
        const p = m.project;
        const r = ROUTES[p.route];
        const status = live.statusOf(p);
        const lit = focus ? focus === p.id || EDGES_BY_NODE[focus].some((k) => EDGES[k].from === p.id || EDGES[k].to === p.id) : routeFocus ? p.route === routeFocus : null;
        const open = focus === p.id;
        const sat = p.kind === 'satellite';
        return (
          <button
            key={p.id}
            ref={(el) => registerLabel(i, el)}
            type="button"
            data-seamount={p.id}
            aria-pressed={selected === p.id}
            aria-label={`${p.name}, ${p.tagline}. ${STATUS_META[status].label}. ${m.commits != null ? `${m.commits} commits in the last 52 weeks` : 'unsurveyed, no public commit data'}. ${EDGES_BY_NODE[p.id].length} cables.`}
            onPointerEnter={() => onHover(p.id)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(p.id)}
            onBlur={() => onHover(null)}
            onClick={() => onSelect(p.id)}
            className={cn(
              'seamount pointer-events-auto absolute top-0 left-0 flex flex-col items-center text-center will-change-transform',
              sat && 'is-knoll',
              lit === false && 'is-dim',
              open && 'is-open',
            )}
            style={{ ['--route' as string]: r.stroke }}
          >
            <span className="seamount-card">
              <span className={cn('seamount-name font-mono font-medium whitespace-nowrap', r.text)}>
                <Scramble text={p.name} trigger="manual" replayKey={hidden ? undefined : 'in'} duration={700} delay={i * 30} />
              </span>
              <span className="seamount-figs chrome flex items-baseline justify-center gap-1.5 whitespace-nowrap">
                <span className="sounding tabular">{m.commits != null ? m.commits : '--'}</span>
                <span className={STATUS_META[status].text}>{LIGHT[p.activity]}</span>
              </span>
              <span className="seamount-more chrome whitespace-nowrap">
                {p.tagline}
                {p.repo && live.pushedAt[p.repo] ? <> · pushed <RelativeTime date={live.pushedAt[p.repo]} tick={60_000} /></> : null}
              </span>
            </span>
            <span className="seamount-tick" aria-hidden />
          </button>
        );
      })}
      {EDGES.map((e, i) => (
        <span
          key={i}
          ref={(el) => registerCable(i, el)}
          aria-hidden
          className={cn('cable-name chrome absolute top-0 left-0 whitespace-nowrap', litEdges?.has(i) && 'is-lit')}
        >
          {e.label}
        </span>
      ))}
    </div>
  );
}

/* ───────────── chart furniture ───────────── */

export function TitleBlock({ live, mounts, hidden }: { live: NetworkLive; mounts: Mount[]; hidden: boolean }) {
  const { online, total } = live.nominal;
  const surveyed = mounts.filter((m) => m.surveyed).length;
  return (
    <div className={cn('chart-furniture pointer-events-none absolute top-5 left-6 z-30 flex max-w-[22rem] flex-col gap-1.5 max-lg:top-16 max-lg:left-4', hidden && 'is-hidden')}>
      <h2 id="stage-title" tabIndex={-1} className="font-display text-2xl text-foreground outline-none">
        <Scramble text="Project seafloor" trigger="manual" replayKey={hidden ? undefined : 'in'} />
      </h2>
      <p className="chart-note text-sm text-muted-foreground">Soundings in commits, last 52 weeks</p>
      <div className="chrome pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge status={online === total ? 'online' : 'deploying'}>{`${online}/${total} NOMINAL`}</StatusBadge>
        <span>
          surveyed <span className="text-muted-foreground tabular">{mounts.length ? `${surveyed}/${mounts.length}` : '--'}</span>
        </span>
      </div>
    </div>
  );
}

export function ChartReadouts({ live, tide, hidden }: { live: NetworkLive; tide: TideData | null; hidden: boolean }) {
  const now = tide ? tideAt(tide, worldNow()) : null;
  const pushes = live.activity ? live.activity.totalPushes : null;
  return (
    <aside aria-label="Conditions" className={cn('chart-furniture absolute top-5 right-6 z-30 flex flex-col items-end gap-2 max-lg:hidden', hidden && 'is-hidden')}>
      <div className="flex items-start gap-5">
        <Readout
          label={now ? `tide, ${now.rising ? 'rising' : 'falling'}` : 'tide'}
          value={now ? now.ft.toFixed(1) : null}
          unit="ft"
          size="sm"
        />
        <Readout label="pushes / 7d" value={pushes} size="sm" />
        <Readout label="cables" value={EDGES.length} size="sm" />
      </div>
      <p className="chrome">{tide ? `tide at the ${tide.place}, NOAA ${tide.station}` : 'tide station unreachable'}</p>
    </aside>
  );
}

export function ChartLegend({ routeFocus, onRouteFocus, hidden }: { routeFocus: Route | null; onRouteFocus: (r: Route | null) => void; hidden: boolean }) {
  return (
    <nav aria-label="Cables by route" className={cn('chart-furniture absolute bottom-4 left-6 z-30 flex flex-col gap-2 max-lg:hidden', hidden && 'is-hidden')}>
      <ul className="flex flex-wrap items-center gap-1">
        {ROUTE_ORDER.map((route) => {
          const r = ROUTES[route];
          const on = routeFocus === route;
          return (
            <li key={route}>
              <Button variant="chrome" aria-pressed={on} data-state={on ? 'on' : 'off'} onClick={() => onRouteFocus(on ? null : route)} className="gap-1.5">
                <span className="h-0.5 w-3.5 rounded-full" style={{ background: r.stroke }} aria-hidden />
                <span className={on ? r.text : undefined}>{r.name}</span>
                <span className="text-faint-foreground tabular">{PROJECTS.filter((p) => p.route === route).length}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      <dl className="chrome flex flex-wrap items-center gap-x-4 gap-y-1 pl-2">
        <div className="flex items-center gap-1.5">
          <dt className="sounding text-muted-foreground">139</dt>
          <dd>commits at the summit</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="flex gap-1" aria-label="Light characteristics">
            <span className="text-muted-foreground">Fl 2s</span>/<span className="text-muted-foreground">5s</span>/<span className="text-muted-foreground">8s</span>
          </dt>
          <dd>how often it runs</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt><span className="inline-block w-5 border-t border-dotted border-muted-foreground align-middle" aria-hidden /></dt>
          <dd>unsurveyed: no public data</dd>
        </div>
        <div className="flex items-center gap-1.5">
          <dt className="text-muted-foreground">vents</dt>
          <dd>commits this week</dd>
        </div>
      </dl>
    </nav>
  );
}

/* ───────────── the survey callout ───────────── */

export function SurveyCallout({
  mount,
  survey,
  live,
  side,
  onClose,
  onSelect,
  onShowcase,
  inline = false,
}: {
  inline?: boolean;
  mount: Mount;
  survey: Survey | null;
  live: NetworkLive;
  side: 'left' | 'right';
  onClose: () => void;
  onSelect: (id: string) => void;
  onShowcase: () => void;
}) {
  const p = mount.project;
  const r = ROUTES[p.route];
  const status = live.statusOf(p);
  const weeks = p.repo ? survey?.weeks[p.repo] : undefined;
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => closeRef.current?.focus({ preventScroll: true }), [p.id]);
  // phones open the showcase inside the callout instead of a side dock
  const [inlineOpen, setInlineOpen] = React.useState(false);
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  React.useEffect(() => setInlineOpen(false), [p.id]);
  useShowcaseMount(inline && inlineOpen ? p.showcase : undefined, host);
  return (
    <section
      role="region"
      aria-label={`${p.name} survey`}
      key={p.id}
      className={cn(
        'survey-callout absolute top-32 z-40 flex max-h-[calc(100dvh-14rem)] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border bg-popover/92 shadow-2xl backdrop-blur-md',
        side === 'right' ? 'right-6' : 'left-6',
        'max-lg:inset-x-3 max-lg:top-auto max-lg:bottom-3 max-lg:max-h-[62dvh] max-lg:w-auto',
      )}
      style={{ borderColor: `color-mix(in oklch, ${r.stroke} 35%, transparent)` }}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <StatusDot status={status} activity={p.activity} />
        <h2 className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble text={p.name} trigger="mount" duration={500} />
        </h2>
        <span className={cn('chrome', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
        <span className={cn('chrome ml-auto', r.text)}>{r.name}</span>
        <Button ref={closeRef} variant="ghost" size="icon" className="size-7" onClick={onClose} aria-label="Close survey">
          <X className="size-4" />
        </Button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-4">
        <SurveyLine weeks={weeks} from={survey?.from ?? null} color={r.stroke} />
        <div className="mt-3 grid grid-cols-4 gap-3">
          <Readout label="in 52 wk" value={mount.commits} size="sm" />
          <Readout label="this week" value={mount.week} size="sm" />
          <Readout label="cables" value={EDGES_BY_NODE[p.id].length} size="sm" />
          <Readout label="light" value={LIGHT[p.activity]} size="sm" />
        </div>
        <div className="mt-4 border-t border-border pt-3">
          <ProjectFacts project={p} live={live} onSelect={onSelect} />
        </div>
        {p.showcase && !(inline && inlineOpen) && (
          <Button variant="outline" size="sm" className="mt-3 w-full" onClick={inline ? () => setInlineOpen(true) : onShowcase}>
            {p.showcase === 'alldifferent' ? 'Play it here' : 'Open the showcase'}
          </Button>
        )}
        {inline && inlineOpen && <div ref={setHost} className="showcase-host mt-3 -mx-1" />}
      </div>
    </section>
  );
}

/** The seamount in profile: the real weekly commits it was built from, oldest at the rim. */
function SurveyLine({ weeks, from, color }: { weeks: number[] | undefined; from: number | null; color: string }) {
  if (!weeks) {
    return (
      <figure className="flex h-[58px] flex-col justify-end">
        <div className="h-px w-full border-t border-dotted border-muted-foreground/60" />
        <figcaption className="chrome mt-1.5">unsurveyed: no public commit data for this one</figcaption>
      </figure>
    );
  }
  const max = Math.max(1, ...weeks);
  const n = weeks.length;
  const W = 340, H = 40;
  const bw = W / n;
  const start = from ? new Date(from).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : null;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[40px] w-full" role="img" aria-label={`Commits per week for the last ${n} weeks, ${weeks.reduce((a, b) => a + b, 0)} in all, most in one week ${max}`}>
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="currentColor" className="text-border-strong" />
        {weeks.map((v, i) =>
          v > 0 ? <rect key={i} x={i * bw + 0.5} y={H - 1 - (v / max) * (H - 4)} width={Math.max(1, bw - 1.2)} height={(v / max) * (H - 4)} fill={color} opacity={0.85} rx={0.5} /> : null,
        )}
      </svg>
      <figcaption className="chrome mt-1 flex justify-between">
        <span>{start ? `from ${start}` : '52 weeks ago'}</span>
        <span>commits per week, peak {max}</span>
        <span>now</span>
      </figcaption>
    </figure>
  );
}

export function projectIndex(id: string) {
  return PROJECTS.findIndex((p) => p.id === id);
}
export { PROJECT_BY_ID };
