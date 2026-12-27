import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSiteData } from '@/hooks/use-site-data';
import { timeAgo } from '@/lib/time';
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
    desc: 'My name decodes in on load, then a quote, whatever I pushed most recently, how the machine serving this page is holding up, and a piece of MAIA.',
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
    desc: 'Every project as a node on a map. Click one to open it, click again for the full thing. The lines between them are real connections.',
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
];

const FEATURES = [
  'Text scramble/decode animations — characters resolve through random glyphs',
  'Glassmorphic design — frosted glass cards, radial vignette, SVG glow filters',
  'Statusline showcase — my Codex status line, each segment explained on hover',
  'Mobile swipe nav — pill-shaped bottom bar with animated icon states',
];

/** The way a page load travels, visitor first. */
const HOSTING: { name: string; desc: string }[] = [
  {
    name: 'Cloudflare',
    desc: 'Your request lands on their edge first. It is the only address c2k.page has.',
  },
  {
    name: 'Tunnel',
    desc: 'cloudflared dials out from my side and requests come back down that connection. No open ports, nothing forwarded.',
  },
  {
    name: 'Container',
    desc: 'Astro on Bun in a Linux container I run, listening on loopback only. systemd brings it back if it falls over.',
  },
  {
    name: 'Agent Console',
    desc: 'Runs in the same container and writes its readings to a file once a minute. The site only ever reads that file. If the readings stop, the page still loads and says so.',
  },
];

const CONSOLE = 'Agent Console';

const CONNECTIONS: { name: string; route: string; desc: string }[] = [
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
    name: CONSOLE,
    route: 'AUTOMATION',
    desc: 'Watches the container this page is served from. The CPU, memory, service and cron numbers here are its readings.',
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

const BOX_DOT = { green: 'bg-[#22c55e]', yellow: 'bg-[#eab308]', red: 'bg-[#ef4444]' };

/** The newest public push, or how much private work there was. */
function BuildingRow() {
  const { activity } = useSiteData();
  const latest = activity?.repos[0];
  const hidden = activity?.private?.repos ?? 0;
  if (activity !== undefined && !latest && !hidden) return null;

  return (
    <div>
      <span className="size-[5px] shrink-0 animate-[c2k-pulse_2s_ease-in-out_infinite] rounded-full bg-purple" />
      <span className="min-w-0 truncate text-fg-quaternary">
        currently building
        {latest && <span className="text-fg-tertiary"> {latest.name}</span>}
        {latest && ` · ${timeAgo(latest.pushedAt)}`}
        {!latest && hidden > 0 && ` · ${hidden} private ${hidden === 1 ? 'repo' : 'repos'}`}
      </span>
      {activity === undefined && <Dots />}
    </div>
  );
}

/** The machine serving this page, as /api/status last reported it. */
function BoxRow() {
  const { link, status } = useSiteData();
  const parts = ['this server'];
  if (link === 'offline') parts.push('no readings');
  else if (link === 'lost') parts.push('no answer');
  else if (status) {
    const { running, total } = status.services;
    parts.push(`${running === total ? total : `${running}/${total}`} services`);
    if (status.cpu !== null) parts.push(`cpu ${status.cpu}%`);
    if (status.memory !== null) parts.push(`mem ${status.memory}%`);
  }

  return (
    <div>
      <span
        className={cn(
          'size-[5px] shrink-0 rounded-full',
          status ? BOX_DOT[status.overall] : 'bg-fg-ghost',
        )}
      />
      <span className="min-w-0 truncate text-fg-quaternary">{parts.join(' · ')}</span>
      {link === 'connecting' && <Dots />}
    </div>
  );
}

export function C2kShowcase() {
  const [page, setPage] = useState(0);
  const { link } = useSiteData();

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
        The public readout of everything I run. Astro SSR in a Linux container I run myself, out
        through a Cloudflare Tunnel. No templates and no generic project cards: every showcase on this page is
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

      <SectionLabel>HOW IT REACHES YOU</SectionLabel>
      <ol className="mb-5 flex flex-col">
        {HOSTING.map(({ name, desc }) => (
          <li
            key={name}
            className="relative pb-3 pl-[0.9rem] before:absolute before:top-[0.6rem] before:bottom-[-0.35rem] before:left-[2px] before:w-px before:bg-[rgba(168,85,247,0.25)] last:pb-0 last:before:hidden"
          >
            <span className="absolute top-[0.35rem] left-0 size-[5px] rounded-full bg-purple" />
            <span className="block font-mono text-[0.7rem] leading-[1rem] font-semibold text-fg-secondary">
              {name}
            </span>
            <p className="text-[0.65rem] leading-[1.4] text-fg-quaternary">{desc}</p>
          </li>
        ))}
      </ol>

      <SectionLabel>SYSTEM CONNECTIONS</SectionLabel>
      <div className="mb-5 flex flex-col gap-2">
        {CONNECTIONS.map(({ name, route, desc }) => (
          <div key={name} className="rounded-md border bg-overlay px-[0.65rem] py-2">
            <div className="mb-[0.2rem] flex items-center gap-[0.4rem]">
              <span
                className={cn(
                  'size-[5px] shrink-0 rounded-full',
                  name === CONSOLE && link !== 'online'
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
        <BuildingRow />
        <BoxRow />
      </div>

      <TechStack items={['Astro', 'TypeScript', 'Bun', 'Cloudflare', 'Tailscale', 'Canvas']} />

      <ShowcaseFooter className="flex-nowrap gap-0">
        <span className="font-mono text-[0.6rem] text-fg-quaternary">self-hosted SSR</span>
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
