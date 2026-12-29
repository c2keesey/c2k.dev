import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { ChartProvider } from '@/components/chart/chart-state';
import { Clock } from '@/components/chart/clock';
import { Company } from '@/components/chart/company';
import { MAP } from '@/components/chart/frame';
import { School } from '@/components/chart/school';
import { Surf } from '@/components/chart/surf';
import { SwellChart } from '@/components/chart/swell-chart';
import { usePan } from '@/components/chart/use-pan';
import { Stage } from '@/components/crossing/stage';
import { WebMark } from '@/components/crossing/web-mark';
import { DesktopNetwork } from '@/components/network/desktop-network';
import { MobileNetwork } from '@/components/network/mobile-network';
import { Button } from '@/components/ui/button';
import { idleText, scramble } from '@/lib/scramble';
import { RotatingQuote } from './rotating-quote';
import { PanelContext, Scramble } from './scramble';
import { SystemsCard } from './systems-card';
import { ThemeToggle } from './theme-toggle';

const NAME = 'CHRISTOPHER CARSON KEESEY';

const LINKS = [
  { text: 'GitHub', href: 'https://github.com/c2keesey' },
  { text: 'X', href: 'https://x.com/c2keesey' },
  { text: 'LinkedIn', href: 'https://linkedin.com/in/c2keesey' },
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
      className="mb-1.5 w-fit font-heading text-[1.15rem] leading-[1.25] font-semibold tracking-[0.03em] text-sunset md:text-[min(2rem,calc(var(--km)*0.86))] md:whitespace-nowrap"
    >
      {idleText(NAME)}
    </h1>
  );
}

function Hero() {
  return (
    <>
      <HeroTitle />
      <div>
        <p className="font-mono text-[0.8rem] text-muted-foreground md:text-[0.9rem]">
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
          className="mt-1 font-mono text-[0.72rem] text-fg-quaternary md:text-[0.8rem]"
        />
        <div className="mt-2 flex gap-3">
          {LINKS.map(({ text, href }) => (
            <Button key={text} asChild variant="link" size="none" className="text-[0.75rem]">
              <Scramble as="a" text={text} delay={350} always href={href} target="_blank" rel="noopener" />
            </Button>
          ))}
          <ThemeToggle />
        </div>
      </div>
    </>
  );
}

/**
 * The home page: a map of the water off San Francisco, a little larger than the window, to be
 * dragged around. Everything on it has its place. The name and the quote are on land, as on a
 * printed chart, and the swells come in by themselves.
 */
function Water() {
  const map = useRef<HTMLDivElement>(null);
  usePan(map);
  return (
    <div
      ref={map}
      style={MAP}
      className="relative overflow-hidden select-none"
    >
      <SwellChart root={map} />
      <div data-sheet="content" className="absolute inset-0 pointer-events-none *:pointer-events-auto">
        <section
          data-chart-block="ashore"
          data-chart-part="name"
          className="on-map w-[180px] [--e:1.9] [--n:-11.2] md:w-[328px] md:[--e:3] md:[--n:-20.5] lg:[--n:-27]"
        >
          <Hero />
        </section>
        <aside data-chart-block="ashore" className="on-map w-[190px] [--e:-6.4] [--n:11.9]">
          <RotatingQuote />
        </aside>
        <div data-chart-block="ashore" className="on-map w-[144px] [--e:2.2] [--n:-19.5] md:[--e:8.6] md:[--n:-20.5] lg:[--e:2.2] lg:[--n:-10.8]">
          <SystemsCard />
        </div>
        <div data-chart-block="afloat" className="on-map w-[290px] [--e:-18.6] [--n:-11.2] md:[--e:-26.6] md:[--n:-20.5] lg:[--e:-14.6] lg:[--n:-27]">
          <Clock />
        </div>
      </div>
      <div data-sheet="marks" className="pointer-events-none absolute inset-0">
        <Surf />
        <WebMark />
        <Company />
        <School />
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
