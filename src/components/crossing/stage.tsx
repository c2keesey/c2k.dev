import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { PanelContext } from '@/components/site/scramble';
import { useView } from '@/hooks/use-view';
import { cn } from '@/lib/utils';
import { ChartMark } from './chart-mark';
import { useZoom, type Phase, type Timing } from './use-zoom';

export interface WebState extends Timing {
  phase: Phase;
}

/** For what surrounds the projects: comes up as they land, goes first */
export const RISE =
  'transition-opacity duration-700 ease-out group-data-[phase=water]/stage:opacity-0 group-data-[phase=in]/stage:delay-(--rise) group-data-[phase=out]/stage:opacity-0 group-data-[phase=out]/stage:duration-200';

const LAYER =
  'absolute inset-0 overflow-x-hidden overflow-y-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]';

/** Whatever Escape should close before it leaves the web */
const OPEN =
  '[data-view=expanded], [data-expanded=true], [data-slot=upgrade-popup][data-open=true], [data-slot=dialog-content]';

/**
 * The home page: the water in front, the project web inside it. They share the page only
 * during the zoom, when the swell lines leave the chart and become the web's connections.
 */
export function Stage({
  water,
  web,
}: {
  water: ReactNode;
  web: (state: WebState) => ReactNode;
}) {
  const { go } = useView();
  const panel = useContext(PanelContext);
  const waterLayer = useRef<HTMLDivElement>(null);
  const webLayer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { phase, timing, visits } = useZoom({ water: waterLayer, web: webLayer, canvas });
  const inWeb = phase === 'in' || phase === 'web';
  const moving = phase === 'in' || phase === 'out';

  const waterPanel = useMemo(
    () => ({ active: panel.active, visits: visits.water }),
    [panel.active, visits.water],
  );
  const webPanel = useMemo(
    () => ({ active: panel.active && inWeb, visits: visits.web }),
    [panel.active, inWeb, visits.web],
  );

  // The pointer is left wherever the mark was, so a project that lands under it is not
  // being pointed at until the pointer moves
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    setAwake(false);
    if (!inWeb) return;
    const wake = () => setAwake(true);
    const timer = setTimeout(() => {
      if (window.matchMedia('(hover: none)').matches) wake();
      else window.addEventListener('pointermove', wake, { once: true });
    }, timing.settle * 0.8);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
    };
  }, [inWeb, timing]);

  useEffect(() => {
    if (!inWeb) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector(OPEN)) go('water');
    };
    // Before anything open in the web hears it and closes
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [inWeb, go]);

  // Hand the keyboard the way back to where it came from
  const last = useRef(phase);
  useEffect(() => {
    const from = last.current;
    last.current = phase;
    if (from === phase || moving || timing.settle === 0) return;
    const [here, there] = phase === 'web' ? ['chart-mark', 'web-mark'] : ['web-mark', 'chart-mark'];
    const on = document.activeElement;
    if (on && on !== document.body && !on.matches(`[data-slot=${there}]`)) return;
    document.querySelector<HTMLElement>(`[data-slot=${here}]`)?.focus({ preventScroll: true });
  }, [phase, moving, timing]);

  return (
    <div
      data-phase={phase}
      style={{ '--rise': `${Math.round(timing.settle * 0.6)}ms` } as CSSProperties}
      className="group/stage relative h-full overflow-hidden"
    >
      <div
        ref={waterLayer}
        data-layer="water"
        inert={inWeb}
        className={cn(LAYER, 'group-data-[phase=web]/stage:invisible')}
      >
        <PanelContext value={waterPanel}>{water}</PanelContext>
      </div>

      <canvas
        ref={canvas}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full"
      />

      <PanelContext value={webPanel}>
        <div
          ref={webLayer}
          data-layer="web"
          inert={!inWeb}
          className={cn(
            LAYER,
            'group-data-[phase=water]/stage:invisible lg:overflow-hidden',
            !awake && 'pointer-events-none',
          )}
        >
          {web({ phase, ...timing })}
        </div>
        <ChartMark
          className={cn(
            'absolute top-2.5 left-8 z-12 group-data-[phase=water]/stage:invisible max-lg:top-auto max-lg:bottom-[calc(1.5rem+var(--dock,0px))] max-lg:left-1/2 max-lg:-translate-x-1/2',
            RISE,
          )}
        />
      </PanelContext>
    </div>
  );
}
