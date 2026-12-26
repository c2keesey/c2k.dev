import { Fragment, useState } from 'react';

import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Scramble } from './scramble';

/** Rows with a `delay` decode when the panel opens. */
const READOUT: { key: string; value: string; delay?: number; href?: string }[][] = [
  [
    { key: 'name', value: 'Christopher Keesey', delay: 100 },
    { key: 'handle', value: 'C2K', delay: 150 },
    { key: 'role', value: 'CTO · context engineer', delay: 200 },
    { key: 'company', value: 'MAIA Analytics', delay: 250, href: 'https://maia-analytics.com' },
    { key: 'location', value: 'Outer Sunset, SF', delay: 300 },
  ],
  [
    { key: 'editor', value: 'Claude Code' },
    { key: 'terminal', value: 'Ghostty + Tmux' },
    { key: 'keyboard', value: 'Corne 42-key split' },
    { key: 'host', value: 'Linux container · Ubuntu' },
    { key: 'network', value: 'Tailscale + Cloudflare Tunnel' },
    { key: 'whip', value: 'Maroon Honda Odyssey' },
  ],
  [
    { key: 'languages', value: 'Natural Language · TypeScript · Python · Go' },
    { key: 'frontend', value: 'React · Astro · Tailwind' },
    { key: 'backend', value: 'FastAPI · Node · Postgres' },
    { key: 'infra', value: 'GCP · Docker · systemd · Cloudflare' },
    { key: 'ai', value: 'Claude Code · MCP · Pydantic AI' },
  ],
];

const SWATCHES = [
  ['#a855f7', 'purple'],
  ['#f97316', 'orange'],
  ['#22c55e', 'green'],
  ['#3b82f6', 'blue'],
  ['#ef4444', 'red'],
  ['#eab308', 'yellow'],
  ['#06b6d4', 'cyan'],
  ['#e4e4e7', 'zinc'],
];

const BLURB = [
  'CTO at MAIA Analytics. The pitch is that you ask a question about a property and get a map back. The reality is a lot of LLM orchestration and a lot of data pipelines that have to be right, because a map that is confidently wrong is worse than no map.',
  "Outside of that I solder things that don't need to exist. A 300-LED gauntlet. A cloud that generates its own lightning. A keyboard with 42 keys, which is fewer than you think you need and turns out to be enough. Most of my week is Claude Code in a terminal. The rest is Ocean Beach, backcountry when there's snow, and more time mixing drum and bass than I'd defend in public.",
  'This site runs in a Linux container I look after myself. The status bar at the bottom of the page reports on a different box, the used OptiPlex micro under my desk, and it is real. If it goes red, something in my apartment is actually broken.',
];

const PROFILES = [
  ['GitHub', 'https://github.com/c2keesey'],
  ['X', 'https://x.com/c2keesey'],
  ['LinkedIn', 'https://linkedin.com/in/c2keesey'],
];

function Swatch({ hex, name }: { hex: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        aria-label={`${name[0].toUpperCase()}${name.slice(1)} ${hex}`}
        style={{ background: hex }}
        className="relative size-4 rounded-xs text-black transition-[transform,box-shadow] duration-150 ease-out hover:transform-[scale(1.3)] hover:shadow-[0_0_8px_currentColor] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-fg-quaternary"
        // Touch has no hover, so a tap toggles the label
        onClick={(e) => {
          e.preventDefault();
          setOpen((o) => !o);
        }}
      />
      {/* Sized to match the swatch, which grows 1.3x on hover */}
      <TooltipContent
        sideOffset={5.6}
        arrowSize={5.2}
        className="flex flex-col items-center gap-[1.3px] rounded-[7.8px] border-[1.3px] px-[0.65rem] py-[0.39rem] text-[0.78rem]"
      >
        <span className="font-medium text-fg-secondary">{hex}</span>
        <span className="text-[0.715rem] tracking-[0.04em] text-fg-quaternary uppercase">{name}</span>
      </TooltipContent>
    </Tooltip>
  );
}

export function AboutPanel() {
  return (
    <div className="mx-auto max-w-[720px] px-6 py-12 lg:max-w-[min(1100px,85%)]">
      <section className="pt-8 pb-10">
        <Scramble
          as="h1"
          always
          text="About"
          className="mb-2 font-mono text-[clamp(1.1rem,2.5vw,1.4rem)] font-medium tracking-[0.14em] text-fg-tertiary uppercase [text-shadow:0_0_12px_var(--purple-glow)]"
        />
      </section>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[1fr_1fr] lg:items-start lg:gap-8">
        <div className="min-w-0">
          {/* Fastfetch-style readout */}
          <Card className="px-6 py-5 font-mono text-[0.8rem] max-[500px]:p-4">
            {READOUT.map((block, i) => (
              <Fragment key={i}>
                {i > 0 && <div className="my-[0.7rem] h-px bg-border" />}
                <div className="flex flex-col gap-[0.3rem]">
                  {block.map(({ key, value, delay, href }) => (
                    <div key={key} className="flex items-baseline gap-3">
                      <span className="min-w-[90px] shrink-0 font-medium text-purple max-[500px]:min-w-[72px] max-[500px]:text-[0.7rem]">
                        {key}
                      </span>
                      {href ? (
                        <span className="text-fg-tertiary max-[500px]:text-[0.7rem]">
                          <Scramble
                            as="a"
                            text={value}
                            delay={delay}
                            href={href}
                            target="_blank"
                            rel="noopener"
                            className="text-cyan transition-colors hover:text-cyan-hover"
                          />
                        </span>
                      ) : delay ? (
                        <Scramble
                          text={value}
                          delay={delay}
                          className="text-fg-tertiary max-[500px]:text-[0.7rem]"
                        />
                      ) : (
                        <span className="text-fg-tertiary max-[500px]:text-[0.7rem]">{value}</span>
                      )}
                    </div>
                  ))}
                </div>
              </Fragment>
            ))}
            <div className="mt-3 flex gap-1.5 pt-2">
              {SWATCHES.map(([hex, name]) => (
                <Swatch key={name} hex={hex} name={name} />
              ))}
            </div>
          </Card>
        </div>

        <div className="min-w-0">
          <div className="mt-6 flex flex-col gap-3 text-[0.85rem] leading-[1.7] text-fg-tertiary">
            {BLURB.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
          <div className="mt-6 flex gap-2">
            {PROFILES.map(([name, href]) => (
              <Card
                key={name}
                asChild
                className="flex flex-1 flex-col items-center gap-[0.2rem] px-2 py-3 transition-[background,border-color,box-shadow] hover:border-purple-glow hover:bg-purple-bg-subtle"
              >
                <a href={href} target="_blank" rel="noopener">
                  <span className="font-mono text-[0.75rem] font-semibold text-fg-secondary">
                    {name}
                  </span>
                  <span className="font-mono text-[0.65rem] text-fg-quaternary">c2keesey</span>
                </a>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
