import * as React from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Readout, RelativeTime, ROUTES, Scramble, Sparkline, StatusDot, STATUS_META } from '@/components/system';
import { cn } from '@/lib/utils';
import { EDGES_BY_NODE, type Project } from '@/data/projects';
import { ProjectFacts, useShowcaseMount, type NetworkLive } from '@/components/network/shared';
import { magnitudeOf, night } from './engine';

/** The readings a star carries: how bright, from what, and how recently it moved. */
export function StarReadings({ project, live }: { project: Project; live: NetworkLive }) {
  const weeks = night.weeks[project.id];
  const mag = magnitudeOf(weeks);
  const c12 = weeks ? weeks.slice(-12).reduce((s, n) => s + n, 0) : null;
  const pushed = project.repo ? live.pushedAt[project.repo] : undefined;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-3 gap-3">
        <Readout label="magnitude" value={mag != null ? mag.toFixed(1) : null} size="sm" />
        <Readout label="12 wk commits" value={c12} size="sm" />
        <Readout label="links" value={EDGES_BY_NODE[project.id].length} size="sm" />
      </div>
      {weeks && weeks.length > 0 && (
        <div className="flex items-end gap-2">
          <Sparkline values={weeks} width={220} height={18} label={`${weeks.reduce((s, n) => s + n, 0)} commits in the last 52 weeks`} />
          <span className="chrome leading-none">52 wk</span>
        </div>
      )}
      {project.repo && (
        <p className="chrome">
          last push <span className="text-muted-foreground">{pushed ? <RelativeTime date={pushed} tick={60_000} /> : '--'}</span>
        </p>
      )}
    </div>
  );
}

/** The detail that rises beside a star (chart) or its reflection (sea). Inline, never a modal. */
export const DetailCard = React.forwardRef<
  HTMLElement,
  { project: Project; live: NetworkLive; onClose: () => void; onSelect: (id: string) => void; onShowcase: () => void; mode: 'ocean' | 'chart' }
>(function DetailCard({ project, live, onClose, onSelect, onShowcase, mode }, ref) {
  const r = ROUTES[project.route];
  const status = live.statusOf(project);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => closeRef.current?.focus({ preventScroll: true }), [project.id]);
  return (
    <section
      ref={ref}
      role="region"
      aria-label={project.name}
      className="detail-resolve pointer-events-auto absolute top-0 left-0 z-30 flex w-[360px] flex-col overflow-hidden rounded-lg border bg-popover/92 shadow-2xl backdrop-blur-md will-change-transform"
      style={{ borderColor: `color-mix(in oklch, ${r.stroke} 40%, transparent)` }}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <StatusDot status={status} activity={project.activity} />
        <h3 className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble key={project.id} text={project.name} trigger="mount" duration={600} />
        </h3>
        <span className={cn('chrome', STATUS_META[status].text)}>{STATUS_META[status].label}</span>
        <Button ref={closeRef} variant="ghost" size="icon" className="ml-auto size-7" onClick={onClose} aria-label={`Close ${project.name}`}>
          <X className="size-4" />
        </Button>
      </header>
      <div className="flex max-h-[min(560px,calc(100svh-220px))] flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-3 pb-4">
        <p className="text-sm text-foreground">{project.tagline}</p>
        <StarReadings project={project} live={live} />
        <div className="border-t border-border pt-3">
          <ProjectFacts project={project} live={live} onSelect={onSelect} />
        </div>
        {project.showcase && (
          <Button variant="outline" size="sm" className="w-full" onClick={onShowcase}>
            {project.showcase === 'alldifferent' ? 'Play it here' : 'Open the showcase'}
          </Button>
        )}
        <p className="chrome">
          {mode === 'ocean' ? 'its light on the water' : `${r.name.toLowerCase()} constellation`}
        </p>
      </div>
    </section>
  );
});

/** The bespoke showcase, docked beside the sky or the sea. */
export function ShowcaseDock({ project, side, live, onClose, onSelect }: { project: Project; side: 'left' | 'right'; live: NetworkLive; onClose: () => void; onSelect: (id: string) => void }) {
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  useShowcaseMount(project.showcase, host);
  React.useEffect(() => closeRef.current?.focus(), [project.id]);
  const r = ROUTES[project.route];
  const status = live.statusOf(project);
  return (
    <section
      role="region"
      aria-label={`${project.name} showcase`}
      className={cn(
        'pointer-events-auto fixed top-20 bottom-20 z-40 flex w-[min(700px,54%)] flex-col overflow-hidden rounded-lg border bg-popover/95 shadow-2xl backdrop-blur-md',
        side === 'right' ? 'right-6' : 'left-6',
      )}
      style={{ borderColor: `color-mix(in oklch, ${r.stroke} 35%, transparent)` }}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <StatusDot status={status} activity={project.activity} />
        <h3 className={cn('font-mono text-sm font-medium', r.text)}>
          <Scramble text={project.name} trigger="mount" duration={500} />
        </h3>
        <span className="chrome">{project.tagline}</span>
        <Button ref={closeRef} variant="ghost" size="icon" className="ml-auto size-7" onClick={onClose} aria-label="Close showcase">
          <X className="size-4" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div ref={setHost} className="showcase-host p-4" />
        <div className="border-t border-border px-4 py-4">
          <ProjectFacts project={project} live={live} onSelect={onSelect} />
        </div>
      </div>
    </section>
  );
}

/** Phones: the same detail (and showcase) in the sheet's body. */
export function SheetBody({ project, live, onSelect }: { project: Project; live: NetworkLive; onSelect: (id: string) => void }) {
  const [host, setHost] = React.useState<HTMLDivElement | null>(null);
  useShowcaseMount(project.showcase, host);
  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <div className="flex flex-col gap-3 px-4 pt-3 pb-4">
        <p className="text-sm text-foreground">{project.tagline}</p>
        <StarReadings project={project} live={live} />
      </div>
      {project.showcase && <div ref={setHost} className="showcase-host border-y border-border p-3" />}
      <div className="px-4 pt-4 pb-8">
        <ProjectFacts project={project} live={live} onSelect={onSelect} showStatus />
      </div>
    </div>
  );
}
