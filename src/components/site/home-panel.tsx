import { useEffect, useRef } from 'react';

import { MaiaShowcase } from '@/components/showcases/maia';
import { Button } from '@/components/ui/button';
import { idleText, scramble } from '@/lib/scramble';
import { BuildingCard } from './building-card';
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
      className="mb-3 font-heading text-[clamp(1.15rem,3.8vw,1.5rem)] font-semibold tracking-[0.03em] whitespace-nowrap text-sunset"
    >
      {idleText(NAME)}
    </h1>
  );
}

export function HomePanel() {
  return (
    <div className="mx-auto max-w-[720px] px-6 py-12 lg:max-w-[min(1100px,85%)]">
      <section className="pt-8 pb-6">
        <div className="relative inline-block cursor-default">
          <HeroTitle />
        </div>
        <div className="mt-1">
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
        </div>
        <RotatingQuote />
      </section>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[repeat(2,minmax(0,1fr))] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <BuildingCard />
          <SystemsCard />
        </div>
        <div className="min-w-0">
          <MaiaShowcase />
        </div>
      </div>
    </div>
  );
}
