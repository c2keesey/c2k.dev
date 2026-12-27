import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';
import type { PanelId, PanelSpec } from './panels';

/** Private builds' other panels, in the status bar of a wide screen */
export function Tabs({
  panels,
  active,
  onSelect,
}: {
  panels: PanelSpec[];
  active: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav className="ml-auto flex gap-1 font-mono text-[0.7rem]">
      {panels.map((panel, i) => (
        <a
          key={panel.id}
          href={panel.id}
          aria-current={i === active ? 'page' : undefined}
          className="cursor-pointer rounded px-2 py-0.5 text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
          onClick={(e) => {
            e.preventDefault();
            onSelect(i);
          }}
        >
          {panel.label}
        </a>
      ))}
    </nav>
  );
}

const ICON = {
  className: 'size-4 shrink-0',
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: '1.2',
} as const;

const DOT = { fill: 'currentColor', stroke: 'none' } as const;

/* Each icon comes alive on the active tab (`group-data-[active=true]/tab`). */
const ICONS: Record<PanelId, React.ReactNode> = {
  '/': (
    <svg {...ICON}>
      <circle cx="8" cy="8" r="2" {...DOT} />
      {[
        ['M4.5 4.5a5 5 0 0 1 7 0', ''],
        ['M2.5 2.5a8 8 0 0 1 11 0', 'group-data-[active=true]/tab:[animation-delay:0.3s]'],
        ['M4.5 11.5a5 5 0 0 0 7 0', ''],
        ['M2.5 13.5a8 8 0 0 0 11 0', 'group-data-[active=true]/tab:[animation-delay:0.3s]'],
      ].map(([d, delay]) => (
        <path
          key={d}
          d={d}
          strokeLinecap="round"
          className={cn(
            'opacity-15 transition-opacity duration-300 ease-out group-data-[active=true]/tab:animate-[beacon-pulse_2s_ease-in-out_infinite]',
            delay,
          )}
        />
      ))}
    </svg>
  ),
  '/about': (
    <svg {...ICON}>
      <path d="M3 5l4 3-4 3" strokeLinecap="round" strokeLinejoin="round" />
      <line
        x1="9"
        y1="12"
        x2="13"
        y2="12"
        strokeLinecap="round"
        className="transition-opacity duration-300 ease-out group-data-[active=true]/tab:animate-[cursor-blink_1s_step-end_infinite]"
      />
    </svg>
  ),
  '/lab': (
    <svg {...ICON}>
      <path
        d="M6 2v4L3 12a1 1 0 001 1h8a1 1 0 001-1l-3-6V2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="5" y1="2" x2="11" y2="2" strokeLinecap="round" />
      <circle cx="7" cy="10" r="1" {...DOT} />
      <circle cx="9.5" cy="11" r="0.7" {...DOT} />
    </svg>
  ),
};

const PADDING = 4;
const ACTIVE_FLEX = 2.2;

export function BottomNav({
  panels,
  active,
  onSelect,
}: {
  panels: PanelSpec[];
  active: number;
  onSelect: (index: number) => void;
}) {
  // The highlight is pure math on the tab count, so nothing is measured. It
  // stays put until the client knows the URL, then lands without sliding.
  const width = 218;
  const unit = (width - PADDING * 2) / (panels.length - 1 + ACTIVE_FLEX);

  const settled = useRef(false);
  const highlight = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      settled.current = true;
      if (highlight.current) highlight.current.style.transition = '';
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-100 flex justify-center pb-[calc(36px+env(safe-area-inset-bottom,0px))] md:hidden">
      <div
        className="pointer-events-auto relative flex items-center rounded-xl border border-glass-border bg-glass-heavy p-1 shadow-[inset_0_1px_0_0_var(--glass-highlight)] backdrop-blur-[12px]"
        style={{ width }}
      >
        <div
          ref={highlight}
          className="pointer-events-none absolute top-1 h-[calc(100%-8px)] rounded-[7px] border border-glass-border bg-purple-bg-subtle transition-[left,width] duration-300 ease-in-out will-change-[left,width]"
          style={{
            left: PADDING + active * unit,
            width: unit * ACTIVE_FLEX,
            transition: settled.current ? undefined : 'none',
          }}
        />
        {panels.map((panel, i) => (
          <button
            key={panel.id}
            aria-label={panel.label}
            data-active={i === active}
            onClick={() => onSelect(i)}
            className="group/tab relative z-1 flex h-[38px] min-w-0 flex-[1_1_0] items-center justify-center gap-1.5 rounded-[7px] text-muted-foreground transition-[color,flex] duration-[250ms,300ms] ease-[ease-out,cubic-bezier(.4,0,.2,1)] [-webkit-tap-highlight-color:transparent] data-[active=true]:flex-[2.2_1_0] data-[active=true]:text-purple"
          >
            {ICONS[panel.id]}
            <span className="max-w-0 overflow-hidden font-mono text-[0.55rem] font-medium tracking-[0.06em] whitespace-nowrap uppercase opacity-0 transition-[max-width,opacity] duration-[300ms,120ms] ease-[cubic-bezier(.4,0,.2,1),ease-out] group-data-[active=true]/tab:max-w-[70px] group-data-[active=true]/tab:opacity-100 group-data-[active=true]/tab:duration-[300ms,250ms] group-data-[active=true]/tab:ease-[cubic-bezier(.4,0,.2,1),ease-in-out] group-data-[active=true]/tab:delay-[0ms,60ms]">
              {panel.tab}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}
