import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSiteData } from '@/hooks/use-site-data';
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
    name: 'Swells',
    desc: 'Drag the timeline a week ahead to see when today’s work reaches Ocean Beach.',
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
    desc: 'Zoom in on the Outer Sunset and the lines connect projects. I soldered both the keyboard and the gauntlet, so they get a line.',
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
  'I group up to ten commits on the same project into a wave. More commits make a thicker line.',
  'The San Francisco Bar buoy gives me the swell direction and the time between waves.',
  'The shallow parts slow a wave down first. That’s why the lines bend as they get closer to shore.',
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

/** The machine serving this page, as /api/status last reported it. */
function BoxRow() {
  const { link, status } = useSiteData();
  const parts = ['this server'];
  if (link === 'offline') parts.push('stats unavailable');
  else if (link === 'lost') parts.push('couldn’t load stats');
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

  return (
    <ShowcaseShell tint="168, 85, 247" className="mb-0" cardClassName="border-glass-border">
      <ShowcaseHeader
        name="c2k.page"
        nameClassName="font-heading font-extrabold text-foreground text-sunset"
        badge="this site"
        badgeClassName="bg-purple-bg text-purple"
      />
      <ShowcaseTagline>A week of work off Ocean Beach</ShowcaseTagline>
      <ShowcaseText className="mb-4">
        I live in the Outer Sunset. I wanted to see what it would look like if the code I
        wrote came rolling in from the Pacific a week later.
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

      <SectionLabel>How I draw the waves</SectionLabel>
      <div className="mb-5 flex flex-col gap-[0.4rem]">
        {FEATURES.map((text) => (
          <div key={text} className="flex items-start gap-2">
            <span className="mt-[0.35rem] size-1 shrink-0 rounded-full bg-purple opacity-60" />
            <span className="text-[0.7rem] leading-[1.4] text-fg-tertiary">{text}</span>
          </div>
        ))}
      </div>

      <SectionLabel>Where the site runs</SectionLabel>
      <ShowcaseText>
        I run Astro in a Linux container behind a Cloudflare Tunnel. Agent Console checks
        the machine once a minute.
      </ShowcaseText>
      <div className="mb-4 flex flex-col gap-[0.3rem] rounded-lg border bg-overlay px-[0.8rem] py-[0.6rem] font-mono text-[0.7rem] *:flex *:items-center *:gap-2">
        <BoxRow />
      </div>

      <TechStack items={['Astro', 'TypeScript', 'Bun', 'Cloudflare', 'Tailscale', 'Canvas']} />

      <ShowcaseFooter className="flex-nowrap gap-0">
        <ShowcaseLink
          href="https://c2k.page"
          className="text-purple-dim hover:text-purple"
        >
          Open the chart ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
