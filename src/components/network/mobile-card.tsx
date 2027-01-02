import type { CSSProperties } from 'react';

import { SHOWCASES } from '@/components/showcases';
import { FeaturedRest } from '@/components/showcases/featured-rest';
import { Scramble } from '@/components/site/scramble';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { Project, ProjectStatus } from '@/data/projects';
import { CONNECTIONS } from '@/lib/mobile-network';
import { inkOf } from '@/lib/network';
import { cn } from '@/lib/utils';
import { SmallMarks } from './small-marks';

const STATUS: Record<ProjectStatus, { dot: string; label: string }> = {
  ONLINE: {
    dot: 'bg-[rgb(34,197,94)] warm:bg-green shadow-[0_0_6px_var(--green-glow)]',
    label: 'text-green-dim',
  },
  DEPLOYING: {
    dot: 'bg-[rgb(234,179,8)] shadow-[0_0_6px_var(--yellow-glow)]',
    label: 'text-yellow-dim',
  },
  STANDBY: {
    dot: 'bg-fg-faint shadow-[0_0_4px_var(--text-ghost)]',
    label: 'text-fg-ghost warm:text-fg-faint',
  },
};

/* Three projects get a surface of their own. An opening card brightens its
   border; these keep theirs until the showcase is open. */
const SURFACE: Record<string, string> = {
  maia: 'border-[rgba(6,182,160,0.18)] warm:border-[rgba(14,116,144,0.6)] bg-[rgba(6,182,140,0.06)] warm:bg-[#def4f4] data-[expanded=true]:border-[rgba(6,182,160,0.18)]',
  c2k: 'border-t-transparent bg-[linear-gradient(var(--bg-glass-heavy),var(--bg-glass-heavy)),linear-gradient(90deg,var(--purple-glow),rgba(217,70,239,0.15),rgba(249,115,22,0.1))] bg-origin-border [background-clip:padding-box,border-box] data-[expanded=true]:border-t-transparent',
};

/* This one keeps its own frame when it opens inside a card. The others drop it,
   since the project card already has a header and a border. */
const KEEPS_FRAME = new Set(['alldifferent']);

const FRAMELESS =
  '*:m-0 [&_[data-slot=card]]:rounded-none [&_[data-slot=card]]:border-none [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:px-[0.85rem] [&_[data-slot=card]]:py-2 [&_[data-slot=showcase-header]]:hidden';

const LABEL =
  'rounded-xs bg-[rgba(var(--tint),0.1)] px-[0.35rem] py-[0.08rem] text-[0.52rem] tracking-[0.06em] text-[rgba(var(--tint),calc(0.7*var(--press)))]';

export interface ProjectCardProps {
  project: Project;
  /** When it lands, ms after the web starts to open */
  arrival: number;
  expanded: boolean;
  /** Its showcase is open */
  focused: boolean;
  /** Another project is open and this one is not connected to it */
  dimmed: boolean;
  /** Outlives `focused`, so the showcase stays while the card closes */
  showcaseMounted: boolean;
}

/** One project in the stack: a compact row, then its detail, then its showcase. */
export function ProjectCard({
  project: p,
  arrival,
  expanded,
  focused,
  dimmed,
  showcaseMounted,
}: ProjectCardProps) {
  const Showcase = SHOWCASES[p.id];

  return (
    <Card
      data-slot="project-card"
      data-project={p.id}
      data-expanded={expanded}
      data-focused={focused}
      data-dimmed={dimmed}
      className={cn(
        'warm:[--tint:var(--tint-warm)]!',
        'group/card relative mt-3 cursor-pointer overflow-hidden border-[rgba(var(--tint),calc(0.12*var(--press)))] bg-glass-heavy shadow-none backdrop-blur-[10px] first:mt-0 warm:shadow-rest',
        'transition-[border-color,box-shadow,opacity] duration-[200ms,200ms,300ms] ease-out',
        // Lands when its connections reach it
        'group-data-[phase=water]/stage:translate-y-2 group-data-[phase=water]/stage:opacity-0 group-data-[phase=in]/stage:[transition:opacity_0.35s_ease-out_var(--arrival),translate_0.35s_cubic-bezier(.2,.8,.2,1)_var(--arrival)] group-data-[phase=out]/stage:translate-y-2 group-data-[phase=out]/stage:opacity-0 group-data-[phase=out]/stage:[transition:opacity_0.18s_ease-in,translate_0.22s_ease-in]',
        'data-[expanded=true]:border-[rgba(var(--tint),calc(0.3*var(--press)))] data-[expanded=true]:shadow-[0_0_20px_rgba(var(--tint),0.06),0_0_40px_rgba(var(--tint),0.03)]',
        SURFACE[p.id],
        'data-[dimmed=true]:opacity-25',
        'data-[focused=true]:border-[rgba(var(--tint),calc(0.4*var(--press)))]! data-[focused=true]:shadow-[0_0_30px_rgba(var(--tint),0.1),0_0_60px_rgba(var(--tint),0.05)]',
        'group-data-[focus=true]/network:data-[focused=false]:opacity-10 group-data-[focus=true]/network:data-[focused=false]:transition-opacity group-data-[focus=true]/network:data-[focused=false]:duration-300',
      )}
      style={
        {
          '--tint': p.color,
          '--tint-warm': inkOf(p),
          '--arrival': `${arrival}ms`,
        } as CSSProperties
      }
    >
      {/* The showcase lights this edge itself once it is open */}
      <FeaturedRest
        id={p.id}
        className="transition-opacity duration-300 group-data-[focused=true]/card:opacity-0"
      />
      <div className="flex flex-col gap-[0.1rem] px-[0.85rem] py-[0.65rem]">
        <div className="flex items-center gap-[0.35rem]">
          <span
            className={cn(
              'size-1.5 shrink-0 animate-[mn-pulse_var(--pulse-rate)_ease-in-out_infinite] rounded-full',
              STATUS[p.status].dot,
            )}
            style={{ '--pulse-rate': `${p.pulseRate}s` } as CSSProperties}
          />
          <Scramble
            text={p.name}
            delay={arrival + 60}
            pace={32}
            always
            className={cn(
              'font-mono text-[0.85rem] font-semibold text-[rgba(var(--tint),calc(0.85*var(--press)))]',
              p.hero === 'flux' && 'text-sunset',
            )}
          />
          <span
            className={cn(
              'ml-auto font-mono text-[0.45rem] tracking-[0.1em]',
              STATUS[p.status].label,
            )}
          >
            {p.status}
          </span>
        </div>
        <div className="flex items-center gap-[0.4rem]">
          <span className="font-mono text-[0.65rem] text-fg-faint">{p.tagline}</span>
          <div className="flex max-w-0 gap-1 overflow-hidden opacity-0 transition-[max-width,opacity] duration-[300ms,250ms] ease-out group-data-[expanded=true]/card:max-w-[120px] group-data-[expanded=true]/card:opacity-100">
            <Badge className={LABEL}>{p.badge}</Badge>
            {p.wip && <Badge className={cn(LABEL, 'bg-yellow-bg text-yellow-dim')}>WIP</Badge>}
          </div>
        </div>
        {p.id === 'small' && <SmallMarks />}
      </div>

      <div className="max-h-0 overflow-hidden px-[0.85rem] opacity-0 transition-[max-height,opacity,padding] duration-[300ms,250ms,300ms] ease-[cubic-bezier(.2,.8,.2,1),ease-out,ease-out] group-data-[expanded=true]/card:max-h-[400px] group-data-[expanded=true]/card:pb-3 group-data-[expanded=true]/card:opacity-100 group-data-[focused=true]/card:max-h-0 group-data-[focused=true]/card:p-0 group-data-[focused=true]/card:opacity-0">
        <p className="mb-2 font-mono text-[0.7rem] leading-[1.7] text-fg-quaternary">
          {p.description}
        </p>
        <div className="mb-2 flex flex-wrap gap-[0.2rem]">
          {p.tech.map((t) => (
            <Badge key={t} variant="tech" className="px-[0.35rem] py-[0.08rem] text-[0.55rem]">
              {t}
            </Badge>
          ))}
        </div>
        <div className="mb-2 flex flex-wrap gap-1">
          {CONNECTIONS[p.id].map(({ project, label }) => (
            <Badge
              key={project.id}
              variant="note"
              className="warm:[--tint:var(--tint-warm)]! inline-flex items-center gap-1 rounded-xs border-[rgba(var(--tint),calc(0.08*var(--press)))] bg-[rgba(var(--tint),0.06)] px-[0.4rem] py-[0.12rem] text-[0.5rem] tracking-normal"
              style={
                {
                  '--tint': project.color,
                  '--tint-warm': inkOf(project),
                } as CSSProperties
              }
            >
              {project.name}
              <span className="text-[0.42rem] text-fg-faint">{label}</span>
            </Badge>
          ))}
        </div>
        {p.link && (
          <a
            href={p.link}
            target="_blank"
            rel="noopener"
            className="block font-mono text-[0.62rem] text-[rgba(var(--tint),calc(0.5*var(--press)))] transition-opacity duration-150 hover:opacity-80"
          >
            {p.linkText || p.link.replace('https://', '')} ↗
          </a>
        )}
        {Showcase && (
          <div className="mt-[0.4rem] flex translate-y-1 items-center justify-center gap-[0.3rem] border-t border-[rgba(var(--tint),calc(0.06*var(--press)))] pt-[0.4rem] opacity-0 transition-[opacity,translate] delay-150 duration-250 ease-out group-data-[expanded=true]/card:translate-y-0 group-data-[expanded=true]/card:opacity-100">
            <span className="font-mono text-[0.52rem] tracking-[0.08em] text-[rgba(var(--tint),calc(0.35*var(--press)))] uppercase">
              {p.action ?? 'Open demo'}
            </span>
            <span className="animate-[mn-hint-nudge_1.5s_ease-in-out_infinite] font-mono text-[0.55rem] text-[rgba(var(--tint),calc(0.35*var(--press)))]">
              →
            </span>
          </div>
        )}
      </div>

      {Showcase && (
        <div
          data-slot="card-showcase"
          className={cn(
            'max-h-0 overflow-hidden opacity-0 transition-[max-height,opacity] duration-[350ms,300ms] ease-[cubic-bezier(.2,.8,.2,1),ease-out] group-data-[focused=true]/card:max-h-[1200px] group-data-[focused=true]/card:opacity-100',
            !KEEPS_FRAME.has(p.id) && FRAMELESS,
          )}
        >
          {showcaseMounted && <Showcase />}
        </div>
      )}
    </Card>
  );
}
