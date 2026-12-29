import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import { SHOWCASES } from '@/components/showcases';
import { PanelContext, Scramble } from '@/components/site/scramble';
import { Badge } from '@/components/ui/badge';
import type { Project, ProjectStatus } from '@/data/projects';
import { inkOf } from '@/lib/network';
import { cn } from '@/lib/utils';

// Every node is in one of three views, on `data-view`:
//   card      a project at rest
//   point     a small build at rest: a diamond with a label under it
//   expanded  either kind, opened in place

const DOT: Record<ProjectStatus, string> = {
  ONLINE: 'bg-[rgb(34,197,94)] warm:bg-green shadow-[0_0_6px_var(--green-glow)]',
  DEPLOYING: 'bg-[rgb(234,179,8)] shadow-[0_0_6px_var(--yellow-glow)]',
  STANDBY: 'bg-fg-faint shadow-[0_0_4px_var(--text-ghost)]',
};

const STATUS_TEXT: Record<ProjectStatus, string> = {
  ONLINE: 'text-status-online',
  DEPLOYING: 'text-status-deploying',
  STANDBY: 'text-fg-tertiary',
};

/** Upgraded nodes glow harder. Index is the game level. */
const LEVEL_GLOW = [
  '',
  'shadow-[inset_0_1px_0_var(--dash-dot-grid),0_0_12px_rgba(var(--node-color),0.06)]',
  'shadow-[inset_0_1px_0_var(--dash-dot-grid),0_0_20px_rgba(var(--node-color),0.1),0_0_40px_rgba(var(--node-color),0.04)]',
  'border-[rgba(var(--node-color),0.25)] shadow-[inset_0_1px_0_var(--glass-highlight),0_0_24px_rgba(var(--node-color),0.14),0_0_48px_rgba(var(--node-color),0.06)]',
];

function StatusDot({ status, className }: { status: ProjectStatus; className?: string }) {
  return (
    <span
      data-status={status}
      className={cn(
        'size-1.5 shrink-0 animate-[status-pulse_var(--pulse-rate,3s)_ease-in-out_infinite] rounded-full',
        DOT[status],
        className,
      )}
    />
  );
}

/** Types itself out each time the web opens, after the node has landed. */
function StatusLabel({ status, delay }: { status: ProjectStatus; delay: number }) {
  const [chars, setChars] = useState(0);
  const { active, visits } = useContext(PanelContext);
  useEffect(() => {
    setChars(0);
    if (!active) return;
    let tick: ReturnType<typeof setInterval>;
    const start = setTimeout(() => {
      let n = 0;
      tick = setInterval(() => {
        setChars(++n);
        if (n >= status.length) clearInterval(tick);
      }, 45);
    }, delay);
    return () => {
      clearTimeout(start);
      clearInterval(tick);
    };
  }, [active, visits, status, delay]);

  return (
    <span
      className={cn(
        'absolute -top-[1.1rem] right-0 font-mono text-[0.625rem] tracking-[0.1em] whitespace-nowrap group-data-[view=point]/node:hidden',
        STATUS_TEXT[status],
      )}
    >
      {status.slice(0, chars)}
    </span>
  );
}

const EDGE_GAP = 14;
/** Below the title and the way back to the water, with room for the status over the card */
const HEADER_GAP = 24;

/**
 * Open a node without letting it hang off the map. Nodes sit at fixed percent
 * positions, so one near an edge would be clipped. Measure the open box once
 * with transitions off, then replay the opening with the offset that keeps it
 * inside, so growth and shift are one movement.
 */
function openInside(el: HTMLElement, resting: string) {
  const map = el.parentElement!;
  const shift = (x: number, y: number) => {
    el.style.setProperty('--clamp-x', `${x}px`);
    el.style.setProperty('--clamp-y', `${y}px`);
  };

  shift(0, 0);
  el.toggleAttribute('data-measuring', true);
  el.dataset.view = 'expanded';
  const box = el.getBoundingClientRect();
  const area = map.getBoundingClientRect();

  // How far the box hangs past each side. One too big for the map keeps its
  // top left corner in view.
  const left = area.left + EDGE_GAP - box.left;
  const right = box.right - (area.right - EDGE_GAP);
  const x = left > 0 ? left : right > 0 ? -right : 0;
  let ceiling = area.top + EDGE_GAP;
  for (const bar of el.closest('[data-phase]')!.querySelectorAll('[data-header]')) {
    const { right: end, bottom: low } = bar.getBoundingClientRect();
    if (box.left + x < end) ceiling = Math.max(ceiling, low + HEADER_GAP);
  }
  const top = ceiling - box.top;
  const bottom = box.bottom - (area.bottom - EDGE_GAP);

  el.dataset.view = resting;
  void el.offsetWidth;
  el.toggleAttribute('data-measuring', false);

  shift(Math.round(x), Math.round(top > 0 ? top : bottom > 0 ? -bottom : 0));
  el.dataset.view = 'expanded';
}

export interface ProjectNodeProps {
  project: Project;
  /** When it lands, ms after the web starts to open */
  arrival: number;
  expanded: boolean;
  /** Not connected to the highlighted project */
  dimmed: boolean;
  /** Some other node is open */
  behind: boolean;
  /** Game level and output; null until the game wakes */
  game: { level: number; rate: number } | null;
  onHighlight: (id: string) => void;
  onUnhighlight: () => void;
  onSelect: (id: string) => void;
  onUpgrade: (id: string, e: React.MouseEvent) => void;
}

export function ProjectNode({
  project: p,
  arrival,
  expanded,
  dimmed,
  behind,
  game,
  onHighlight,
  onUnhighlight,
  onSelect,
  onUpgrade,
}: ProjectNodeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const satellite = p.kind === 'satellite';
  const hasShowcase = p.id in SHOWCASES;
  const resting = satellite ? 'point' : 'card';
  const level = game?.level ?? 0;
  const maia = p.hero === 'maia';

  useLayoutEffect(() => {
    if (!expanded) return;
    const el = ref.current!;
    openInside(el, resting);

    // Percent positions move on resize, so the offset has to be found again
    let timer: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => openInside(el, resting), 120);
    };
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      el.style.setProperty('--clamp-x', '0px');
      el.style.setProperty('--clamp-y', '0px');
    };
  }, [expanded, resting]);

  return (
    <div
      ref={ref}
      data-slot="project-node"
      data-project={p.id}
      data-node-type={p.kind ?? 'project'}
      data-view={expanded ? 'expanded' : resting}
      role="button"
      tabIndex={0}
      aria-label={`${p.name}: ${p.tagline}. ${p.status}`}
      aria-expanded={expanded}
      style={
        {
          left: `${p.x}%`,
          top: `${p.y}%`,
          '--arrival': `${arrival}ms`,
          '--node-color': p.color,
          '--node-color-warm': inkOf(p),
          '--pulse-rate': `${p.pulseRate}s`,
        } as CSSProperties
      }
      onMouseEnter={() => onHighlight(p.id)}
      onMouseLeave={onUnhighlight}
      onFocus={(e) => e.target === e.currentTarget && onHighlight(p.id)}
      onBlur={(e) => e.target === e.currentTarget && onUnhighlight()}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        onSelect(p.id);
      }}
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest('a')) onSelect(p.id);
      }}
      onContextMenu={(e) => onUpgrade(p.id, e)}
      className={cn(
        'warm:[--node-color:var(--node-color-warm)]!',
        'group/node absolute z-6 mt-(--clamp-y,0px) ml-(--clamp-x,0px) w-[185px] transform-[translate(-50%,-50%)] cursor-pointer rounded-xl border border-[rgba(var(--node-color),calc(0.15*var(--press)))] bg-node text-left shadow-rest backdrop-blur-[12px]',
        'motion-reduce:[transition:none]!',
        // Lands when its connections reach it, and folds back into a dot on the way out
        'group-data-[phase=water]/stage:transform-[translate(-50%,-50%)_scale(0.3)] group-data-[phase=water]/stage:opacity-0 group-data-[phase=out]/stage:transform-[translate(-50%,-50%)_scale(0.3)] group-data-[phase=out]/stage:opacity-0 group-data-[phase=in]/stage:[transition:opacity_0.25s_ease-out_var(--arrival),transform_0.5s_cubic-bezier(.2,.8,.2,1)_var(--arrival)] group-data-[phase=out]/stage:[transition:opacity_0.18s_ease-in,transform_0.22s_ease-in]',
        '[transition:border-color_0.2s_ease-out,transform_0.2s_cubic-bezier(.2,.8,.2,1),box-shadow_0.2s_ease-out,opacity_0.15s_ease-out,width_0.3s_cubic-bezier(.2,.8,.2,1),margin_0.3s_cubic-bezier(.2,.8,.2,1)] data-measuring:transition-none! data-measuring:**:transition-none!',
        'focus-visible:z-9 focus-visible:outline-2 focus-visible:outline-offset-5 focus-visible:outline-[rgba(var(--node-color),0.8)]',

        'data-[view=expanded]:z-10 data-[view=expanded]:w-80 data-[view=expanded]:transform-[translate(-50%,-50%)_scale(1)] data-[view=expanded]:focus-visible:z-9',
        !maia && 'data-[view=expanded]:bg-node-expanded',
        !maia && level < 3 && 'data-[view=expanded]:border-[rgba(var(--node-color),calc(0.35*var(--press)))]',
        !maia &&
          level === 0 &&
          'data-[view=expanded]:shadow-[inset_0_1px_0_var(--glass-highlight),0_0_30px_rgba(var(--node-color),0.08),0_0_60px_rgba(var(--node-color),0.04)]',
        // A second click opens the showcase, so the open card answers the cursor
        hasShowcase &&
          'data-[view=expanded]:hover:border-[rgba(var(--node-color),calc(0.5*var(--press)))] data-[view=expanded]:hover:shadow-[inset_0_1px_0_var(--glass-highlight),0_0_20px_rgba(var(--node-color),0.12),0_0_50px_rgba(var(--node-color),0.06)]',

        !dimmed &&
          'data-[view=card]:hover:z-8 data-[view=card]:hover:transform-[translate(-50%,-50%)_scale(1.03)] data-[view=card]:hover:border-[rgba(var(--node-color),calc(0.4*var(--press)))] data-[view=card]:hover:shadow-[inset_0_1px_0_var(--glass-highlight),0_0_24px_rgba(var(--node-color),0.08),0_0_48px_rgba(var(--node-color),0.03)]',

        'data-[view=point]:h-14 data-[view=point]:w-[148px] data-[view=point]:rounded-md data-[view=point]:bg-transparent data-[view=point]:backdrop-blur-none data-[view=point]:hover:border-transparent data-[view=point]:hover:shadow-none data-[view=point]:focus-visible:border-transparent data-[view=point]:focus-visible:shadow-none',
        level < 3 && 'data-[view=point]:border-transparent',
        level === 0 && 'data-[view=point]:shadow-none',

        maia &&
          'border-[rgba(6,182,160,0.18)] warm:border-[rgba(14,116,144,0.6)] bg-[rgba(6,182,140,0.06)] warm:bg-[#def4f4] shadow-[inset_0_1px_0_rgba(6,182,160,0.04),0_0_20px_rgba(6,182,160,0.04)]',
        LEVEL_GLOW[level],

        dimmed && 'pointer-events-none opacity-20',
        // An open card overlaps its neighbours, so nothing legible sits under it
        behind && (dimmed ? 'opacity-12' : 'opacity-28'),
      )}
    >
      {satellite && (
        <span
          aria-hidden="true"
          className="absolute top-1/2 left-1/2 hidden size-4 transform-[translate(-50%,-50%)_rotate(45deg)] place-items-center border border-[rgba(var(--node-color),calc(0.55*var(--press)))] bg-node shadow-[0_0_16px_rgba(var(--node-color),0.12)] transition-[border-color,box-shadow] group-hover/node:border-[rgb(var(--node-color))] group-hover/node:shadow-[0_0_0_5px_rgba(var(--node-color),0.08),0_0_24px_rgba(var(--node-color),0.2)] group-focus-visible/node:border-[rgb(var(--node-color))] group-focus-visible/node:shadow-[0_0_0_5px_rgba(var(--node-color),0.08),0_0_24px_rgba(var(--node-color),0.2)] group-data-[view=point]/node:grid motion-reduce:transition-none"
        >
          <StatusDot status={p.status} className="size-1 transform-[rotate(-45deg)]" />
        </span>
      )}
      <StatusLabel status={p.status} delay={arrival + 450} />

      <div className="flex flex-col gap-[0.15rem] px-[0.85rem] py-[0.6rem] group-data-[view=point]/node:absolute group-data-[view=point]/node:top-[calc(50%+14px)] group-data-[view=point]/node:left-1/2 group-data-[view=point]/node:transform-[translateX(-50%)] group-data-[view=point]/node:items-center group-data-[view=point]/node:gap-1 group-data-[view=point]/node:p-0">
        <div className="flex items-center gap-[0.35rem]">
          <StatusDot status={p.status} className="group-data-[view=point]/node:hidden" />
          <Scramble
            text={p.name}
            delay={arrival + 60}
            pace={32}
            always
            className={cn(
              'font-mono text-[0.85rem] font-semibold whitespace-nowrap text-[rgba(var(--node-color),calc(0.85*var(--press)))] group-data-[view=point]/node:rounded-xs group-data-[view=point]/node:bg-node group-data-[view=point]/node:px-[5px] group-data-[view=point]/node:py-0.5 group-data-[view=point]/node:text-[0.68rem] group-data-[view=point]/node:font-medium',
              p.hero === 'flux' && 'text-sunset',
            )}
          />
        </div>
        <span className="truncate font-mono text-[0.65rem] text-fg-tertiary group-data-[view=point]/node:max-w-[190px] group-data-[view=point]/node:bg-node group-data-[view=point]/node:px-[5px] group-data-[view=point]/node:py-0.5 group-data-[view=point]/node:text-[0.625rem] group-data-[view=point]/node:opacity-0 group-data-[view=point]/node:transition-opacity group-data-[view=point]/node:group-hover/node:opacity-100 group-data-[view=point]/node:group-focus-visible/node:opacity-100">
          {p.tagline}
        </span>
        <span
          className={cn(
            'mt-[0.1rem] font-mono text-[0.625rem] leading-none tracking-[0.05em] text-[rgba(var(--node-color),calc(0.7*var(--press)))] transition-opacity duration-300 ease-out',
            game ? 'opacity-100' : 'opacity-0',
          )}
        >
          {`${(game?.rate ?? 0).toFixed(1)}/s`}
        </span>
      </div>

      <div className="max-h-0 overflow-hidden px-[0.8rem] opacity-0 [transition:max-height_0.3s_cubic-bezier(.2,.8,.2,1),opacity_0.25s_ease-out,padding_0.3s_ease-out] group-data-[view=expanded]/node:max-h-[300px] group-data-[view=expanded]/node:pb-[0.7rem] group-data-[view=expanded]/node:opacity-100 group-data-[view=point]/node:hidden">
        <div className="mb-[0.4rem] flex gap-1 border-t border-[rgba(var(--node-color),calc(0.08*var(--press)))] pt-[0.3rem]">
          <Badge className="rounded-xs bg-[rgba(var(--node-color),0.1)] px-[0.35rem] py-[0.08rem] text-[0.625rem] tracking-[0.06em] text-[rgba(var(--node-color),calc(0.7*var(--press)))]">
            {p.badge}
          </Badge>
          {p.wip && (
            <Badge className="rounded-xs bg-yellow-bg px-[0.35rem] py-[0.08rem] text-[0.625rem] tracking-[0.06em] text-status-deploying">
              WIP
            </Badge>
          )}
        </div>
        <p className="mb-2 font-mono text-[0.68rem] leading-[1.7] text-fg-tertiary">
          {p.description}
        </p>
        <div className="mb-2 flex flex-wrap gap-[0.2rem]">
          {p.tech.map((t) => (
            <Badge key={t} variant="tech" className="px-[0.35rem] py-[0.08rem] text-[0.625rem] text-fg-tertiary">
              {t}
            </Badge>
          ))}
        </div>
        {p.link && (
          <a
            href={p.link}
            target="_blank"
            rel="noopener"
            className="block font-mono text-[0.625rem] text-[rgba(var(--node-color),calc(0.75*var(--press)))] transition-opacity duration-150 hover:opacity-80"
          >
            {p.linkText || p.link.replace('https://', '')} ↗
          </a>
        )}
        {hasShowcase && (
          <div className="mt-2 flex transform-[translateY(4px)] items-center justify-center gap-[0.35rem] border-t border-[rgba(var(--node-color),calc(0.06*var(--press)))] pt-[0.45rem] opacity-0 *:font-mono *:text-[rgba(var(--node-color),calc(0.7*var(--press)))] transition-[opacity,transform] delay-150 duration-250 ease-out group-data-[view=expanded]/node:transform-[translateY(0)] group-data-[view=expanded]/node:opacity-100">
            <span className="text-[0.625rem] tracking-[0.08em] uppercase">{p.action ?? 'Open demo'}</span>
            <span className="animate-[hint-nudge_1.5s_ease-in-out_infinite] text-[0.625rem]">→</span>
          </div>
        )}
      </div>
    </div>
  );
}
