import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { FeatureLab } from '@/components/lab/feature-lab';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SiteDataProvider } from '@/hooks/use-site-data';
import { PATHS, useView, ViewProvider } from '@/hooks/use-view';
import { cn } from '@/lib/utils';
import { AboutPanel } from './about-panel';
import { HomePanel } from './home-panel';
import { BottomNav, TopNav, type NavHandle } from './nav';
import { panelIndex, visiblePanels, type PanelId } from './panels';
import { PanelContext } from './scramble';
import { StatusFooter } from './status-footer';

const CONTENT: Record<PanelId, ReactNode> = {
  '/': <HomePanel />,
  '/about': <AboutPanel />,
  '/lab': (
    <div className="mx-auto max-w-[720px] px-6 py-12 lg:max-w-[min(1100px,85%)]">
      <FeatureLab />
    </div>
  ),
};

export function SiteApp({ isPrivate }: { isPrivate: boolean }) {
  return (
    <SiteDataProvider>
      <ViewProvider>
        <TooltipProvider>
          <Shell isPrivate={isPrivate} />
        </TooltipProvider>
      </ViewProvider>
    </SiteDataProvider>
  );
}

/**
 * The home page is the whole public site. Private builds put more panels beside it, which
 * phones swipe between and wider screens cut to.
 */
function Shell({ isPrivate }: { isPrivate: boolean }) {
  const [panels] = useState(() => visiblePanels(isPrivate));
  const { view, go } = useView();
  const scroller = useRef<HTMLDivElement>(null);
  const nav = useRef<NavHandle>(null);

  /** Highlighted tab: moves as soon as it is tapped */
  const [tab, setTab] = useState(0);
  /** Panel on screen: moves once the swipe settles. Null until the URL is read. */
  const [active, setActive] = useState<number | null>(null);
  const [visits, setVisits] = useState(0);

  const home = PATHS[view ?? 'water'];
  const arrive = useCallback(
    (index: number) => {
      const path = index === 0 ? home : panels[index].id;
      if (location.pathname !== path) history.replaceState(history.state, '', path);
      setTab(index);
      setActive((current) => {
        if (current !== index) setVisits((v) => v + 1);
        return index;
      });
    },
    [panels, home],
  );

  // Open on the panel in the URL
  useEffect(() => {
    const el = scroller.current!;
    const index = panelIndex(panels, location.pathname);
    if (index > 0) el.scrollTo({ left: index * el.clientWidth, behavior: 'instant' });
    setTab(index);
    setActive(index);
    setVisits(1);
    // Fonts change the link widths the nav pill is measured from
    document.fonts?.ready.then(() => nav.current?.track(index));
  }, [panels]);

  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onScroll = () => {
    const el = scroller.current!;
    const progress = el.scrollLeft / el.clientWidth;
    nav.current?.track(progress);
    clearTimeout(settle.current);
    settle.current = setTimeout(() => arrive(Math.round(progress)), 100);
  };

  const goTo = (index: number) => {
    // Home from inside the web is back out on the water
    if (index === 0 && active === 0 && view === 'web') return go('water');
    const el = scroller.current!;
    const cut = window.matchMedia('(min-width: 768px)').matches;
    el.scrollTo({ left: index * el.clientWidth, behavior: cut ? 'instant' : 'smooth' });
    setTab(index);
    if (cut) {
      nav.current?.track(index);
      arrive(index);
    }
  };

  const many = panels.length > 1;
  return (
    <>
      <TopNav
        ref={nav}
        panels={many ? panels : []}
        onSelect={goTo}
        onLogo={() => {
          if (active === 0 && view === 'water') window.location.href = '/';
          else goTo(0);
        }}
      />
      {many && <BottomNav panels={panels} active={tab} onSelect={goTo} />}

      <div
        ref={scroller}
        onScroll={onScroll}
        className={cn(
          'flex h-[calc(100dvh-57px-37px)] snap-x snap-mandatory overflow-x-auto [-webkit-overflow-scrolling:touch] [scrollbar-width:none] md:snap-none md:overflow-x-hidden [&::-webkit-scrollbar]:hidden',
          many
            ? 'max-md:h-[calc(100dvh-57px-56px-env(safe-area-inset-bottom,0px))] max-md:[--dock:36px]'
            : 'max-md:h-[calc(100dvh-57px)]',
        )}
      >
        {panels.map((panel, i) => (
          <section
            key={panel.id}
            data-page={panel.id}
            className="relative min-w-full snap-start overflow-x-hidden overflow-y-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]"
          >
            <PanelContext.Provider value={{ active: i === active, visits }}>
              {CONTENT[panel.id]}
            </PanelContext.Provider>
          </section>
        ))}
      </div>

      <StatusFooter />
    </>
  );
}
