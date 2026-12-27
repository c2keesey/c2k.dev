import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { Building } from '@/components/chart/building';
import { ChartProvider } from '@/components/chart/chart-state';
import { Company } from '@/components/chart/company';
import { Forecast } from '@/components/chart/forecast';
import { SwellChart } from '@/components/chart/swell-chart';
import { Stage } from '@/components/crossing/stage';
import { WebMark } from '@/components/crossing/web-mark';
import { DesktopNetwork } from '@/components/network/desktop-network';
import { MobileNetwork } from '@/components/network/mobile-network';
import { Button } from '@/components/ui/button';
import { idleText, scramble } from '@/lib/scramble';
import { RotatingQuote } from './rotating-quote';
import { PanelContext, Scramble } from './scramble';
import { SystemsCard } from './systems-card';

const NAME = 'CHRISTOPHER CARSON KEESEY';

const LINKS = [
  { text: 'github', href: 'https://github.com/c2keesey' },
  { text: 'x', href: 'https://x.com/c2keesey' },
  { text: 'linkedin', href: 'https://linkedin.com/in/c2keesey' },
];

/** The name decodes on every load and on every way back out of the web. */
function HeroTitle() {
  const ref = useRef<HTMLHeadingElement>(null);
  const { visits } = useContext(PanelContext);
  useEffect(
    () => scramble(ref.current!, NAME, { glyphs: '0123456789ABCDEF~!@#$%^&*()+=_' }),
    [visits],
  );

  return (
    <h1
      ref={ref}
      className="mb-3 font-heading text-[clamp(1.15rem,3.8vw,1.5rem)] font-semibold tracking-[0.03em] whitespace-nowrap text-sunset"
    >
      {idleText(NAME)}
    </h1>
  );
}

function Hero() {
  return (
    <>
      <div className="relative inline-block cursor-default">
        <HeroTitle />
      </div>
      <div className="mt-1">
        <p className="font-mono text-[0.9rem] text-muted-foreground">
          <Scramble text="CTO, context engineer " delay={150} always />{' '}
          <Scramble
            as="a"
            text="@maia_analytics"
            delay={150}
            always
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
          always
          className="mt-1 font-mono text-[0.8rem] text-fg-quaternary"
        />
        <div className="mt-2 flex gap-3">
          {LINKS.map(({ text, href }) => (
            <Button key={text} asChild variant="link" size="none" className="text-[0.75rem]">
              <Scramble as="a" text={text} delay={350} always href={href} target="_blank" rel="noopener" />
            </Button>
          ))}
        </div>
      </div>
      <RotatingQuote />
    </>
  );
}

/**
 * The home page, laid out on a chart of the water off San Francisco. The week's work rides
 * in on the swells. Ashore, the project web is at home and the company at its office.
 */
function Water() {
  const root = useRef<HTMLDivElement>(null);
  return (
    <div ref={root} className="relative grid min-h-full overflow-hidden">
      <SwellChart root={root} />
      <div
        data-sheet="content"
        className="pointer-events-none relative mx-auto flex w-full max-w-[720px] min-w-0 flex-col px-6 pt-8 *:pointer-events-none xl:grid xl:max-w-none xl:grid-cols-[400px_330px] xl:grid-rows-[auto_minmax(200px,1fr)_auto_auto] xl:gap-x-10 xl:px-10 xl:pt-10 xl:pb-6 **:data-chart-block:pointer-events-auto"
      >
        <section data-chart-block="afloat" className="xl:col-span-full xl:w-[400px]">
          <Hero />
        </section>
        {/* Open water for the week's work. Narrow pages come to the coast and the city below it. */}
        <div data-chart-part="sea" className="h-[300px] xl:col-start-1 xl:row-span-2 xl:mb-6 xl:h-auto" />
        <div data-chart-part="city" className="h-[250px] xl:hidden" />
        {/* and there the chart runs out */}
        <div className="flex flex-1 flex-col gap-8 max-xl:-mx-[50vw] max-xl:bg-[linear-gradient(transparent,var(--background)_64px)] max-xl:px-[50vw] max-xl:pt-14 max-xl:pb-10 xl:contents">
          <div data-chart-block="afloat" className="xl:col-start-2 xl:row-span-2 xl:row-start-3 xl:self-end">
            <Forecast />
          </div>
          <div data-chart-block="afloat" className="xl:col-start-1 xl:row-start-4">
            <SystemsCard />
          </div>
        </div>
      </div>
      <div data-sheet="marks" className="pointer-events-none absolute inset-0">
        <Building />
        <WebMark />
        <Company />
      </div>
    </div>
  );
}

/** The map and the card stack are both on the page, and CSS shows one. Only that one runs. */
function Shown({ at, children }: { at: string; children: ReactNode }) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(at);
    const read = () => setMatches(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, [at]);
  const { active, visits } = useContext(PanelContext);
  const shown = active && matches;
  const panel = useMemo(() => ({ active: shown, visits }), [shown, visits]);
  return <PanelContext value={panel}>{children}</PanelContext>;
}

/** The water, and the project web you can zoom into from it */
export function HomePanel() {
  return (
    <ChartProvider>
      <Stage
        water={<Water />}
        web={(state) => (
          <>
            <Shown at="(min-width: 1024px)">
              <DesktopNetwork {...state} />
            </Shown>
            <Shown at="(max-width: 1023.98px)">
              <MobileNetwork {...state} />
            </Shown>
          </>
        )}
      />
    </ChartProvider>
  );
}
