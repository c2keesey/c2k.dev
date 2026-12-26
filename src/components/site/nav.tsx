import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react';

import { cn } from '@/lib/utils';
import type { PanelId, PanelSpec } from './panels';
import { ThemeToggle } from './theme-toggle';

export interface NavHandle {
  /** Slide the pill to a fractional panel position, so it tracks a swipe */
  track: (progress: number) => void;
}

interface NavProps {
  panels: PanelSpec[];
  /** Panel index, or null until the client has read the URL */
  active: number;
  onSelect: (index: number) => void;
  ref?: Ref<NavHandle>;
}

export function TopNav({ panels, active, onSelect, ref }: NavProps) {
  const links = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLDivElement>(null);

  const track = useCallback((progress: number) => {
    const pill = indicator.current!;
    const items = links.current!.querySelectorAll('a');
    const from = Math.max(0, Math.min(Math.floor(progress), items.length - 1));
    const to = Math.min(from + 1, items.length - 1);
    const t = progress - from;

    const origin = links.current!.getBoundingClientRect().left;
    const a = items[from].getBoundingClientRect();
    const b = items[to].getBoundingClientRect();
    pill.style.width = `${a.width + (b.width - a.width) * t}px`;
    pill.style.transform = `translateX(${a.left - origin + (b.left - a.left) * t}px)`;
    pill.style.opacity = '1';
  }, []);

  useImperativeHandle(ref, () => ({ track }), [track]);

  return (
    <nav className="sticky top-0 z-100 border-b bg-nav backdrop-blur-[12px]">
      <div className="mx-auto flex h-14 max-w-[720px] items-center justify-between px-6 lg:max-w-[92%]">
        <a
          href="/"
          className="font-heading text-[1.1rem] font-extrabold text-sunset"
          onClick={(e) => {
            e.preventDefault();
            if (active === 0) window.location.href = '/';
            else onSelect(0);
          }}
        >
          C2K
        </a>
        <div ref={links} className="relative flex max-md:hidden">
          {panels.map((panel, i) => (
            <a
              key={panel.id}
              href={panel.id}
              className="relative z-1 cursor-pointer px-3 py-[0.4rem] text-[0.875rem] text-muted-foreground transition-colors hover:text-foreground"
              onClick={(e) => {
                e.preventDefault();
                onSelect(i);
              }}
            >
              {panel.label}
            </a>
          ))}
          <div
            ref={indicator}
            className="pointer-events-none absolute bottom-0 left-0 z-0 h-full rounded-md bg-accent opacity-0"
          />
        </div>
        <ThemeToggle />
      </div>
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
  '/projects': (
    <svg {...ICON}>
      {[
        [8, 4, 4, 10],
        [8, 4, 12, 10],
        [4, 10, 12, 10],
      ].map(([x1, y1, x2, y2]) => (
        <line
          key={`${x1}-${x2}`}
          {...{ x1, y1, x2, y2 }}
          className="opacity-15 transition-opacity duration-300 ease-out group-data-[active=true]/tab:opacity-40"
        />
      ))}
      {[
        [8, 4, ''],
        [4, 10, 'group-data-[active=true]/tab:[animation-delay:0.4s]'],
        [12, 10, 'group-data-[active=true]/tab:[animation-delay:0.8s]'],
      ].map(([cx, cy, delay]) => (
        <circle
          key={cx}
          cx={cx}
          cy={cy}
          r="2"
          {...DOT}
          className={cn(
            'group-data-[active=true]/tab:animate-[node-ping_1.8s_ease-in-out_infinite]',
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

export function BottomNav({ panels, active, onSelect }: NavProps) {
  // The highlight is pure math on the tab count, so nothing is measured. It
  // stays put until the client knows the URL, then lands without sliding.
  const width = panels.length === 4 ? 272 : 218;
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
