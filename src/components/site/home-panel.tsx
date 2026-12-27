import { useEffect, useRef } from 'react';

import { MaiaShowcase } from '@/components/showcases/maia';
import { Button } from '@/components/ui/button';
import { useCommits, type CommitsResponse } from '@/hooks/use-commits';
import { idleText, scramble } from '@/lib/scramble';
import { timeAgo } from '@/lib/time';
import { cn } from '@/lib/utils';
import { BuildingCard } from './building-card';
import { Ridgelines } from './ridge-field';
import { RotatingQuote } from './rotating-quote';
import { Scramble } from './scramble';
import { SystemsCard } from './systems-card';

const NAME = 'CHRISTOPHER CARSON KEESEY';

const LINKS = [
  { text: 'github', href: 'https://github.com/c2keesey' },
  { text: 'x', href: 'https://x.com/c2keesey' },
  { text: 'linkedin', href: 'https://linkedin.com/in/c2keesey' },
];

/** The name decodes on every load, whichever panel the page opens on. */
function HeroTitle() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => scramble(ref.current!, NAME, { glyphs: '0123456789ABCDEF~!@#$%^&*()+=_' }), []);

  return (
    <h1
      ref={ref}
      className="mb-3 font-heading text-[clamp(1.15rem,3.8vw,2.6rem)] font-semibold tracking-[0.03em] whitespace-nowrap text-sunset"
    >
      {idleText(NAME)}
    </h1>
  );
}

const WEEK = 7 * 24 * 60;

/** How to read the lines, and the week's count */
function Legend({ commits }: { commits: CommitsResponse | null | undefined }) {
  const now = Date.now() / 60_000;
  const week = commits?.commits.filter(([minute]) => now - minute < WEEK).length;
  const count =
    commits === undefined ? 'counting commits' : commits ? `${week} commits this week` : 'no commit count right now';

  return (
    <div data-opening className="w-[248px] font-mono">
      <Scramble as="p" key={count} text={count} className="text-[0.8rem] text-fg-secondary" />
      <p className="mt-2 text-[0.7rem] leading-[1.65] text-fg-tertiary">
        Every line is an hour, :00 to :59. It rises where I committed, sinks as it ages, and breaks
        after seven days.
      </p>
      {commits && commits.commits.length > 0 && (
        <p className="mt-2 text-[0.7rem] text-fg-quaternary">
          last one {timeAgo(new Date(commits.commits[0][0] * 60_000).toISOString())}
        </p>
      )}
    </div>
  );
}

function Broken({ commits }: { commits: CommitsResponse }) {
  const now = Date.now() / 60_000;
  const broken = commits.commits.filter(
    ([minute]) => now - minute >= WEEK && now - minute < WEEK + 24 * 60,
  ).length;
  return `${broken} ${broken === 1 ? 'commit' : 'commits'} broke in the past day`;
}

/** The cards give up their frames here: the lines around them are the frame. */
const UNFRAMED =
  '*:data-[slot=card]:mb-0 *:data-[slot=card]:rounded-none *:data-[slot=card]:border-0 *:data-[slot=card]:bg-transparent *:data-[slot=card]:shadow-none *:data-[slot=card]:backdrop-blur-none *:data-[slot=card]:before:hidden';

export function HomePanel() {
  const commits = useCommits();

  return (
    <Ridgelines commits={commits} className="min-h-full">
      <div className="pointer-events-none relative flex flex-col gap-[150px] px-6 pt-[104px] pb-[230px] *:pointer-events-auto lg:gap-[110px] lg:pt-[132px] lg:pr-[190px] lg:pl-[7vw]">
        <section data-opening className="w-fit max-w-full">
          <HeroTitle />
          <p className="font-mono text-[0.9rem] text-muted-foreground">
            <Scramble text="CTO, context engineer " delay={150} />{' '}
            <Scramble
              as="a"
              text="@maia_analytics"
              delay={150}
              href="https://maia-analytics.com"
              target="_blank"
              rel="noopener"
              className="text-purple transition-opacity hover:opacity-70"
            />
          </p>
          <Scramble
            as="p"
            text="Outer Sunset, SF · Ridiculous output · Living in agreement with nature"
            delay={250}
            className="mt-1 font-mono text-[0.8rem] text-fg-quaternary"
          />
          <div className="mt-2 flex gap-3">
            {LINKS.map(({ text, href }) => (
              <Button key={text} asChild variant="link" size="none" className="text-[0.75rem]">
                <Scramble as="a" text={text} delay={350} href={href} target="_blank" rel="noopener" />
              </Button>
            ))}
          </div>
          <div className="max-w-[560px]">
            <RotatingQuote />
          </div>
        </section>

        <div className="self-start lg:self-end">
          <Legend commits={commits} />
        </div>

        <div data-opening className={cn('w-[calc(100%+2.5rem)] max-w-[520px] -mx-5', UNFRAMED)}>
          <BuildingCard />
        </div>

        <div data-opening className="w-full max-w-[520px] lg:self-end *:mb-0">
          <MaiaShowcase />
        </div>

        <div data-opening className={cn('w-[calc(100%+2.5rem)] max-w-[420px] -mx-5', UNFRAMED)}>
          <SystemsCard />
        </div>
      </div>

      {commits && (
        <p
          data-opening
          className="absolute bottom-[64px] left-6 font-mono text-[0.7rem] text-fg-tertiary lg:left-[7vw]"
        >
          <Broken commits={commits} />
        </p>
      )}
    </Ridgelines>
  );
}
