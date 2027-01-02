import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { PanelContext } from '@/components/site/scramble';
import { useView } from '@/hooks/use-view';
import { cn } from '@/lib/utils';
import { useZoom, type Phase, type Timing } from './use-zoom';

export interface WebState extends Timing {
  phase: Phase;
}

/** For what surrounds the projects: comes up as they land, goes first */
export const RISE =
  'transition-opacity duration-700 ease-out group-data-[phase=water]/stage:opacity-0 group-data-[phase=in]/stage:delay-(--rise) group-data-[phase=out]/stage:opacity-0 group-data-[phase=out]/stage:duration-200 group-data-[held]/stage:opacity-0 group-data-[held]/stage:duration-200';

/** The map scrolls both ways inside its bounds, and `usePan` adds dragging to that */
const MAP_LAYER =
  'absolute inset-0 overflow-auto overscroll-none cursor-grab outline-0 -outline-offset-2 outline-ring focus-visible:outline-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden data-dragging:cursor-grabbing';

const WEB_LAYER =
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
  corner,
  web,
}: {
  water: ReactNode;
  /** In front of the water, at the bottom right of the window however the map is dragged */
  corner: ReactNode;
  web: (state: WebState) => ReactNode;
}) {
  const { go } = useView();
  const panel = useContext(PanelContext);
  const stage = useRef<HTMLDivElement>(null);
  const waterLayer = useRef<HTMLDivElement>(null);
  const webLayer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { phase, held, timing, visits } = useZoom({ stage, water: waterLayer, web: webLayer, canvas });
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

  // Hand the keyboard the way back to where it came from. Not after a scroll or a pinch: that
  // would put a ring round a button nobody has touched.
  const last = useRef(phase);
  const keyed = useRef(false);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = phase;
    if (from === phase) return;
    if (from === 'water' || from === 'web') {
      keyed.current = stage.current!.contains(document.activeElement);
    }
    if (moving || !keyed.current) return;
    const [here, there] = phase === 'web' ? ['way-out', 'web-mark'] : ['web-mark', 'way-out'];
    const on = document.activeElement;
    if (on && on !== document.body && !on.matches(`[data-slot=${there}]`)) return;
    document.querySelector<HTMLElement>(`[data-slot=${here}]`)?.focus({ preventScroll: true });
  }, [phase, moving]);

  return (
    <div
      ref={stage}
      data-phase={phase}
      data-held={held || undefined}
      style={{ '--rise': `${Math.round(timing.settle * 0.6)}ms` } as CSSProperties}
      className="group/stage relative h-full overflow-hidden"
    >
      <div
        ref={waterLayer}
        data-layer="water"
        inert={inWeb}
        tabIndex={0}
        role="region"
        aria-label="Surf and git activity off San Francisco"
        className={cn(MAP_LAYER, 'group-data-[phase=web]/stage:invisible')}
      >
        <PanelContext value={waterPanel}>{water}</PanelContext>
      </div>
      <div
        inert={inWeb}
        data-waits
        className="pointer-events-none absolute right-0 bottom-(--dock,0px) transition-opacity duration-300 group-data-[held]/stage:opacity-0 group-data-[phase=in]/stage:opacity-0 group-data-[phase=out]/stage:opacity-0 group-data-[phase=web]/stage:invisible group-data-[phase=web]/stage:opacity-0"
      >
        {corner}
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
            WEB_LAYER,
            'group-data-[phase=water]/stage:invisible lg:overflow-hidden',
            // The cards on a narrow page have to scroll, pointed at or not
            !awake && 'lg:pointer-events-none',
            held && 'pointer-events-none',
          )}
        >
          {web({ phase, ...timing })}
        </div>
        <WayOut
          className={cn(
            'absolute bottom-[calc(1rem+var(--dock,0px))] left-1/2 z-12 -translate-x-1/2 group-data-[phase=water]/stage:invisible',
            // An open card in the phone's stack needs the room
            'transition-[opacity,visibility] group-has-[[data-slot=project-card][data-focused=true]]/stage:invisible group-has-[[data-slot=project-card][data-focused=true]]/stage:opacity-0',
            RISE,
          )}
        />
      </PanelContext>
    </div>
  );
}

/** Says how to get back to the water, and does it when pressed */
function WayOut({ className }: { className?: string }) {
  const { go } = useView();
  return (
    <button
      type="button"
      data-slot="way-out"
      aria-label="Zoom out to Ocean Beach"
      onClick={() => go('water')}
      className={cn(
        'group/out flex cursor-zoom-out items-center gap-2 rounded-full border border-transparent px-3 py-1.5 font-mono text-[0.625rem] whitespace-nowrap text-fg-tertiary outline-none [-webkit-tap-highlight-color:transparent] hover:text-foreground focus-visible:border-purple max-lg:border-glass-border max-lg:bg-glass-heavy max-lg:py-2.5 max-lg:text-[0.7rem] max-lg:backdrop-blur-[12px]',
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 22 12" className="h-3 w-5.5 fill-none stroke-(--swell-mid)" strokeLinecap="round">
        <path d="M1 10Q8 7 11 9T21 8" className="stroke-orange" />
        <path d="M1 6Q7 3 11 5T21 4" />
        <path d="M1 2.5Q7 0 11 1.7T21 1" className="stroke-purple" />
      </svg>
      <span className="[@media(hover:none)]:hidden">Scroll to zoom out</span>
      <span className="[@media(hover:hover)]:hidden">Pinch to zoom out</span>
    </button>
  );
}
