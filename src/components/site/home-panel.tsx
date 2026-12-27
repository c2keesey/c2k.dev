import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { ChartProvider } from '@/components/chart/chart-state';
import { Forecast } from '@/components/chart/forecast';
import { SwellChart } from '@/components/chart/swell-chart';
import { Stage } from '@/components/crossing/stage';
import { WebMark } from '@/components/crossing/web-mark';
import { DesktopNetwork } from '@/components/network/desktop-network';
import { MobileNetwork } from '@/components/network/mobile-network';
import { MaiaShowcase } from '@/components/showcases/maia';
import { Button } from '@/components/ui/button';
import { useView } from '@/hooks/use-view';
import { idleText, scramble } from '@/lib/scramble';
import { BuildingCard } from './building-card';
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
 * The home page, laid out on a chart of the water off San Francisco. What is under way
 * floats offshore; MAIA, whose map is of the same city, stands on the land.
 */
function Water() {
  const root = useRef<HTMLDivElement>(null);
  const { go } = useView();
  return (
    <div ref={root} className="relative min-h-full overflow-hidden">
      <SwellChart root={root} />
      <div
        data-sheet="content"
        className="pointer-events-none relative mx-auto flex min-h-[inherit] max-w-[720px] flex-col gap-6 px-6 pt-12 pb-10 *:pointer-events-none xl:grid xl:max-w-none xl:grid-cols-[400px_minmax(0,1fr)_400px] xl:gap-10 xl:px-10 xl:pt-10 xl:pb-6 **:data-chart-block:pointer-events-auto"
      >
        <div className="flex min-w-0 flex-col gap-6">
          <section data-chart-block="afloat">
            <Hero />
          </section>
          <div className="self-center xl:absolute xl:top-[54%] xl:left-[42.5%]">
            <WebMark onOpen={() => go('web')} />
          </div>
          <div data-chart-block="afloat">
            <BuildingCard />
          </div>
          <div data-chart-block="afloat">
            <SystemsCard />
          </div>
        </div>
        <div data-chart-block="afloat" className="w-full xl:max-w-[330px] xl:self-end">
          <Forecast />
        </div>
        <div
          data-chart-block="ashore"
          className="min-w-0 self-start rounded-xl bg-(--chart-land) *:mb-0 max-xl:mt-[420px] max-xl:w-full"
        >
          <MaiaShowcase />
        </div>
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
