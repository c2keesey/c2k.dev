import { useEffect, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

const DOT = { fill: 'currentColor', stroke: 'none' } as const;

const PAGES: { name: string; desc: string; icon: ReactNode }[] = [
  {
    name: 'Home',
    desc: 'My name decodes in on load, then whatever I pushed most recently and how the box is holding up.',
    icon: (
      <>
        <circle cx="8" cy="8" r="2" {...DOT} />
        <path d="M4.5 4.5a5 5 0 0 1 7 0" strokeLinecap="round" />
        <path d="M4.5 11.5a5 5 0 0 0 7 0" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: 'Projects',
    desc: 'Every project as a node on a map. Click one to open it, click again for the full thing. The lines between them are real dependencies.',
    icon: (
      <>
        <line x1="8" y1="4" x2="4" y2="10" />
        <line x1="8" y1="4" x2="12" y2="10" />
        <line x1="4" y1="10" x2="12" y2="10" />
        <circle cx="8" cy="4" r="2" {...DOT} />
        <circle cx="4" cy="10" r="2" {...DOT} />
        <circle cx="12" cy="10" r="2" {...DOT} />
      </>
    ),
  },
  {
    name: 'About',
    desc: 'Who is running all this. The stack, the hardware, and why it lives on a mini PC instead of somewhere sensible.',
    icon: (
      <>
        <path d="M3 5l4 3-4 3" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="9" y1="12" x2="13" y2="12" strokeLinecap="round" />
      </>
    ),
  },
  {
    name: 'Lab',
    desc: 'Where a feature gets tried before it is allowed onto a real page. Accept or deny it; the survivors get merged.',
    icon: (
      <>
        <path
          d="M6 2v4L3 12a1 1 0 001 1h8a1 1 0 001-1l-3-6V2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="5" y1="2" x2="11" y2="2" strokeLinecap="round" />
        <circle cx="7" cy="10" r="1" {...DOT} />
      </>
    ),
  },
];

const FEATURES = [
  'Text scramble/decode animations — characters resolve through random glyphs',
  'Glassmorphic design — frosted glass cards, radial vignette, SVG glow filters',
  'Statusline showcase — interactive Claude Code statusline configurator',
  'Feature Lab — experimental components with expand/scramble/stagger animations',
  'Mobile swipe nav — pill-shaped bottom bar with animated icon states',
  '3-environment deploy — production, staging, feature branches on separate ports',
];

const CONNECTIONS: { name: string; route: string; desc: string; standby?: boolean }[] = [
  {
    name: 'Conductor',
    route: 'CORE STACK',
    desc: 'Orchestrates agent-deck sessions that build and deploy this site. Every feature starts as a conductor task.',
  },
  {
    name: 'Agent Deck',
    route: 'AUTOMATION',
    desc: 'Claude Code sessions in managed terminals. Each feature branch gets its own worktree so nothing steps on anything.',
  },
  {
    name: 'Beads',
    route: 'AUTOMATION',
    desc: 'Git-backed issue tracker. Tasks, bugs, and features for this site are tracked as beads with dependency chains.',
  },
  {
    name: 'OptiPlex Dashboard',
    route: 'HARDWARE',
    desc: 'The host machine. CPU, memory, service health. This page reads its status API for the footer telemetry.',
    standby: true,
  },
  {
    name: 'Feature Lab',
    route: 'CORE STACK',
    desc: 'Where new components live until they earn a spot on a real page.',
  },
  {
    name: 'Dotfiles',
    route: 'CONFIG',
    desc: 'Claude settings, skills, hooks, shell config. Symlinked out of one repo so every machine matches.',
  },
];

function SectionLabel({ children }: { children: string }) {
  return (
    <div className="mb-2 pl-[0.1rem] font-mono text-[0.55rem] tracking-[0.12em] text-fg-quaternary uppercase">
      {children}
    </div>
  );
}

/** Small copy of the site nav that steps through the pages, or follows the mouse. */
function MiniNav({ active, onSelect }: { active: number; onSelect: (i: number) => void }) {
  const links = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const [pill, setPill] = useState<{ left: number; width: number }>();

  useEffect(() => {
    const { offsetLeft: left, offsetWidth: width } = links.current!.children[active] as HTMLElement;
    setPill({ left, width });
  }, [active]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!paused.current) onSelect((active + 1) % PAGES.length);
    }, 2500);
    return () => clearInterval(timer);
  }, [active, onSelect]);

  return (
    <div
      className="mb-4 rounded-xl border bg-overlay px-3 py-2"
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
    >
      <div className="flex items-center gap-3">
        <span className="shrink-0 font-heading text-[0.75rem] font-extrabold text-sunset">C2K</span>
        <div ref={links} className="relative flex flex-1">
          {PAGES.map(({ name }, i) => (
            <span
              key={name}
              onMouseEnter={() => onSelect(i)}
              className={cn(
                'relative z-1 cursor-pointer px-2 py-1 font-mono text-[0.6rem] tracking-[0.04em] uppercase transition-colors hover:text-foreground',
                i === active ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {name}
            </span>
          ))}
          <div
            className="pointer-events-none absolute -bottom-0.5 z-0 h-full rounded-sm bg-purple-bg-subtle transition-[left,width,opacity] duration-[250ms,250ms,150ms] ease-[cubic-bezier(.2,.8,.2,1),cubic-bezier(.2,.8,.2,1),ease-out]"
            style={{ ...pill, opacity: pill ? 1 : 0 }}
          />
        </div>
      </div>
    </div>
  );
}

function Dots() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCount((c) => (c + 1) % 4), 500);
    return () => clearInterval(timer);
  }, []);
  return <span className="text-fg-quaternary">{'.'.repeat(count || 1)}</span>;
}

export function C2kShowcase() {
  const [page, setPage] = useState(0);

  return (
    <ShowcaseShell tint="168, 85, 247" className="mb-0" cardClassName="border-glass-border">
      <ShowcaseHeader
        name="C2K.page"
        nameClassName="font-heading font-extrabold text-foreground text-sunset"
        badge="this site"
        badgeClassName="bg-purple-bg text-purple"
      />
      <ShowcaseTagline>System monitor for my life</ShowcaseTagline>
      <ShowcaseText className="mb-4">
        The public readout of everything I run. Astro SSR on an OptiPlex micro, out through a
        Cloudflare Tunnel. No templates and no generic project cards: every showcase on this page is
        its own component.
      </ShowcaseText>

      <MiniNav active={page} onSelect={setPage} />

      <div className="mb-5 flex flex-col gap-[0.35rem]">
        {PAGES.map(({ name, desc, icon }, i) => (
          <div
            key={name}
            data-active={i === page}
            className="group/page flex flex-col gap-[0.2rem] rounded-md border border-transparent px-[0.6rem] py-[0.45rem] transition-[background,border-color] ease-out data-[active=true]:border-[rgba(168,85,247,0.08)] data-[active=true]:bg-purple-bg-subtle"
          >
            <div className="flex items-center gap-[0.4rem]">
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                className="shrink-0 text-fg-quaternary transition-colors group-data-[active=true]/page:text-purple"
              >
                {icon}
              </svg>
              <span className="font-mono text-[0.7rem] font-semibold tracking-[0.04em] text-fg-tertiary uppercase transition-colors group-data-[active=true]/page:text-fg-secondary">
                {name}
              </span>
            </div>
            <p className="pl-[1.15rem] text-[0.7rem] leading-[1.45] text-fg-quaternary transition-colors group-data-[active=true]/page:text-fg-tertiary">
              {desc}
            </p>
          </div>
        ))}
      </div>

      <SectionLabel>FEATURES</SectionLabel>
      <div className="mb-5 flex flex-col gap-[0.4rem]">
        {FEATURES.map((text) => (
          <div key={text} className="flex items-start gap-2">
            <span className="mt-[0.35rem] size-1 shrink-0 rounded-full bg-purple opacity-60" />
            <span className="text-[0.7rem] leading-[1.4] text-fg-tertiary">{text}</span>
          </div>
        ))}
      </div>

      <SectionLabel>SYSTEM CONNECTIONS</SectionLabel>
      <div className="mb-5 flex flex-col gap-2">
        {CONNECTIONS.map(({ name, route, desc, standby }) => (
          <div key={name} className="rounded-md border bg-overlay px-[0.65rem] py-2">
            <div className="mb-[0.2rem] flex items-center gap-[0.4rem]">
              <span
                className={cn(
                  'size-[5px] shrink-0 rounded-full',
                  standby
                    ? 'bg-orange shadow-[0_0_4px_rgba(249,115,22,0.4)]'
                    : 'bg-green shadow-[0_0_4px_var(--green-glow)]',
                )}
              />
              <span className="font-mono text-[0.7rem] font-semibold text-fg-secondary">{name}</span>
              <span className="ml-auto rounded-xs bg-code px-[0.35rem] py-[0.05rem] font-mono text-[0.5rem] tracking-[0.06em] text-fg-quaternary uppercase">
                {route}
              </span>
            </div>
            <p className="pl-[0.9rem] text-[0.65rem] leading-[1.4] text-fg-quaternary">{desc}</p>
          </div>
        ))}
      </div>

      <SectionLabel>LIVE STATUS</SectionLabel>
      <div className="mb-4 flex flex-col gap-[0.3rem] rounded-lg border bg-overlay px-[0.8rem] py-[0.6rem] font-mono text-[0.7rem] *:flex *:items-center *:gap-2">
        <div>
          <span className="font-bold text-sunset">C2K</span>
          <span className="text-fg-quaternary">CTO, context engineer</span>
        </div>
        <div>
          <span className="size-[5px] shrink-0 animate-[c2k-pulse_2s_ease-in-out_infinite] rounded-full bg-purple" />
          <span className="text-fg-quaternary">currently building</span>
          <Dots />
        </div>
        <div>
          <span className="size-[5px] shrink-0 rounded-full bg-green" />
          <span className="text-fg-quaternary">optiplex · 8 services · cpu 12%</span>
        </div>
      </div>

      <TechStack items={['Astro', 'TypeScript', 'Bun', 'Cloudflare', 'Tailscale', 'Canvas']} />

      <ShowcaseFooter className="flex-nowrap gap-0">
        <span className="font-mono text-[0.6rem] text-fg-quaternary">v3.2 · self-hosted SSR</span>
        <ShowcaseLink
          href="https://c2k.page"
          className="text-purple-dim hover:text-purple"
        >
          c2k.page ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
