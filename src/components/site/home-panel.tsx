import { Fragment, startTransition, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import { ChartProvider, useChart } from '@/components/chart/chart-state';
import { Company } from '@/components/chart/company';
import { MAP } from '@/components/chart/frame';
import { Legend, NoWaves } from '@/components/chart/legend';
import { School } from '@/components/chart/school';
import { Surf } from '@/components/chart/surf';
import { SwellChart } from '@/components/chart/swell-chart';
import { usePan } from '@/components/chart/use-pan';
import { dismiss, isLanding, isOpening } from '@/components/opening/opening';
import { Stage, type WebState } from '@/components/crossing/stage';
import { WebMark } from '@/components/crossing/web-mark';
import { Button } from '@/components/ui/button';
import { useView } from '@/hooks/use-view';
import { whenIdle } from '@/lib/utils';
import { idleMarkup, scramble } from '@/lib/scramble';
import { RotatingQuote } from './rotating-quote';
import { PanelContext, Scramble } from './scramble';
import { ThemeToggle } from './theme-toggle';

const NAME = ['CHRISTOPHER', 'CARSON', 'KEESEY'];

const LINKS = [
  { text: 'GitHub', href: 'https://github.com/c2keesey' },
  { text: 'X', href: 'https://x.com/c2keesey' },
  { text: 'LinkedIn', href: 'https://linkedin.com/in/c2keesey' },
];

/** A line never starts with the dot */
const TAGLINE = 'Outer Sunset, SF · Ridiculous output · Living in agreement with nature'.replaceAll(' ·', '\u00a0·');

/** The name decodes on every load and on every way back out of the web. */
function HeroTitle() {
  const ref = useRef<HTMLHeadingElement>(null);
  const { active, visits } = useContext(PanelContext);
  useEffect(() => {
    if (!active) return;
    const stops = NAME.map((word, i) =>
      scramble(ref.current!.children[i] as HTMLElement, word, {
        // C2K comes ashore as the first letters (opening.ts)
        glyphs: '0123456789ABCDEF~!@#$%^&*()+=_', delay: i * 90, steady: true, skip: isLanding() ? 1 : 0,
      }),
    );
    return () => stops.forEach((stop) => stop());
  }, [active, visits]);

  return (
    <h1
      ref={ref}
      className="mb-2 w-fit font-heading text-[1.4rem] leading-none font-bold tracking-[0.02em] whitespace-nowrap text-sunset *:max-md:block md:text-[calc(var(--km)*1.4)] lg:mb-3 lg:text-[calc(var(--km)*1.6)] md:*:first:block"
    >
      {NAME.map((word) => (
        <Fragment key={word}>
          <span dangerouslySetInnerHTML={{ __html: idleMarkup(word, true) }} />{' '}
        </Fragment>
      ))}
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
          text={TAGLINE}
          delay={250}
          always
          className="mt-1 font-mono text-[0.72rem] text-balance text-fg-quaternary md:text-[0.8rem]"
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
  const { revealed } = useChart();
  const panel = useContext(PanelContext);
  const written = useMemo(() => ({ ...panel, active: panel.active && revealed }), [panel, revealed]);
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
          className="on-map w-[196px] [--e:1.6] [--n:-12] md:w-[calc(var(--km)*17.6)] md:min-w-[380px] md:[--e:2] md:[--n:-20.5] lg:[--e:2.4] lg:[--n:-25.2]"
        >
          <PanelContext value={written}>
            <Hero />
          </PanelContext>
        </section>
        <aside
          data-chart-block="ashore"
          className="on-map-foot h-[max(calc(var(--km)*5.4),11rem)] w-[calc(var(--km)*9)] [--e:-1.7] [--n:13.5] md:w-[calc(var(--km)*7.15)] md:max-lg:[--n:17.2]"
        >
          <RotatingQuote />
        </aside>
        <NoWaves />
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

/** The map or the card stack, whichever this width gets. Once on the page it stays there, for CSS
    to hide, but only the one that shows is running. */
function Shown({ at, children }: { at: string; children: ReactNode }) {
  const [matches, setMatches] = useState(() => window.matchMedia(at).matches);
  const used = useRef(false);
  used.current ||= matches;
  useEffect(() => {
    const query = window.matchMedia(at);
    const read = () => setMatches(query.matches);
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, [at]);
  const { active, visits } = useContext(PanelContext);
  const shown = active && matches;
  const panel = useMemo(() => ({ active: shown, visits }), [shown, visits]);
  return used.current && <PanelContext value={panel}>{children}</PanelContext>;
}

type Networks = typeof import('@/components/network');

/**
 * The projects are nine tenths of the page, and out of sight as it opens. So they are in neither
 * what is served nor the first script, and are put in once the sea has come in, or as soon as
 * they are asked for.
 */
function Web(state: WebState) {
  const { settled, zoom } = useChart();
  const { view } = useView();
  const [networks, setNetworks] = useState<Networks | null>(null);
  const [wanted, setWanted] = useState(false);
  const there = useRef(false);
  there.current ||= networks !== null && (wanted || view === 'web');
  useEffect(() => {
    let live = true;
    import('@/components/network').then((loaded) => live && setNetworks(loaded));
    return () => void (live = false);
  }, []);
  useEffect(() => {
    // Nothing behind the opening picture can be seen to stall
    if (networks && isOpening()) return startTransition(() => setWanted(true));
    if (settled) return whenIdle(() => startTransition(() => setWanted(true)));
  }, [settled, networks]);
  useEffect(() => {
    zoom.unfold = () => {
      if (networks && !zoom.unfolded) flushSync(() => setWanted(true));
      return zoom.unfolded;
    };
  }, [zoom, networks]);
  // Not as it is rendered: that can go on for a while before any of it is on the page
  const shown = there.current;
  useLayoutEffect(() => {
    if (!shown) return;
    zoom.unfolded = true;
    zoom.onUnfold?.();
    if (view === 'web') dismiss();
  }, [shown, view, zoom]);

  if (!shown || !networks) return null;
  const { DesktopNetwork, MobileNetwork } = networks;
  return (
    <>
      <Shown at="(min-width: 1024px)">
        <DesktopNetwork {...state} />
      </Shown>
      <Shown at="(max-width: 1023.98px)">
        <MobileNetwork {...state} />
      </Shown>
    </>
  );
}

/** The water, and the project web you can zoom into from it */
export function HomePanel() {
  return (
    <ChartProvider>
      <Stage
        water={<Water />}
        corner={<Legend />}
        web={(state) => <Web {...state} />}
      />
    </ChartProvider>
  );
}
