import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';

import { RISE, type WebState } from '@/components/crossing/stage';
import { SHOWCASES } from '@/components/showcases';
import { BUILDS } from '@/data/projects';
import { CARDS, CARD_EDGES, CONNECTIONS, GAPS } from '@/lib/mobile-network';
import { cn } from '@/lib/utils';
import { ProjectCard } from './mobile-card';
import { layoutConnections } from './mobile-connections';
import { createStarField } from './mobile-starfield';

const NOMINAL = BUILDS.filter((p) => p.status === 'ONLINE').length;
const STATUS_TEXT =
  NOMINAL === BUILDS.length
    ? `${BUILDS.length} SYSTEMS NOMINAL`
    : `${NOMINAL}/${BUILDS.length} NOMINAL`;

/** How long a closing card takes to fold its showcase away */
const CLOSE_MS = 400;

/** Everything but the open card fades back while a showcase is open. */
const RECEDE =
  'group-data-[focus=true]/network:opacity-15 group-data-[focus=true]/network:transition-opacity group-data-[focus=true]/network:duration-300 group-data-[focus=true]/network:ease-out';

interface Selection {
  id: string;
  /** The project's showcase is open, past its detail */
  showcase: boolean;
}

/**
 * Tap a card for its detail and connections, tap again for its showcase, tap
 * anywhere else or press Escape to close.
 */
function useSelection(container: React.RefObject<HTMLDivElement | null>) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [mountedShowcase, setMountedShowcase] = useState<string | null>(null);

  useEffect(() => {
    let current: Selection | null = null;
    let unmountTimer: ReturnType<typeof setTimeout>;
    let scrollTimer: ReturnType<typeof setTimeout>;

    const select = (next: Selection | null, card?: HTMLElement) => {
      if (next?.showcase) {
        clearTimeout(unmountTimer);
        setMountedShowcase(next.id);
      } else if (current?.showcase) {
        unmountTimer = setTimeout(() => setMountedShowcase(null), CLOSE_MS);
      }
      clearTimeout(scrollTimer);
      if (next && card) {
        const block = next.showcase ? 'start' : 'nearest';
        scrollTimer = setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block }), 100);
      }
      current = next;
      setSelection(next);
    };

    // The event path is fixed when the tap lands, so it still names the card if
    // the showcase re-rendered what was tapped.
    const onClick = (e: MouseEvent) => {
      const path = e.composedPath().filter((el) => el instanceof HTMLElement);
      const card = path.find((el) => el.parentElement?.parentElement === container.current && el.dataset.project);
      const id = card?.dataset.project;

      if (current?.showcase) {
        if (id !== current.id) select(null);
      } else if (!id) {
        if (current) select(null);
      } else if (path.some((el) => el.tagName === 'A')) {
        return;
      } else if (current?.id !== id) {
        select({ id, showcase: false }, card);
      } else if (SHOWCASES[id]) {
        select({ id, showcase: true }, card);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && current) select(null);
    };

    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(unmountTimer);
      clearTimeout(scrollTimer);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [container]);

  return { selection, mountedShowcase };
}

/** The project network as a stack of cards, for screens too narrow for the map. */
export function MobileNetwork({ arrivals }: WebState) {
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const { selection, mountedShowcase } = useSelection(container);

  // Lines and stars follow the cards, every frame that one is changing size
  useEffect(() => {
    const el = container.current!;
    const sky = createStarField(canvas.current!);
    const layout = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (w === 0) return;
      layoutConnections(svg.current!, stack.current!, w, h);
      sky.resize(w, h);
    };
    const observer = new ResizeObserver(layout);
    observer.observe(el);
    for (const card of stack.current!.children) observer.observe(card);
    return () => {
      observer.disconnect();
      sky.stop();
    };
  }, []);

  const connected = selection
    ? new Set([selection.id, ...CONNECTIONS[selection.id].map((c) => c.project.id)])
    : null;
  const edgeState = (e: { from: string; to: string }) => {
    if (!selection) return 'idle';
    return e.from === selection.id || e.to === selection.id ? 'highlighted' : 'dimmed';
  };

  return (
    <div
      ref={container}
      data-focus={selection?.showcase ?? false}
      // The way back to the water floats over the end of the stack, so the last card stops above it
      className="group/network relative mx-auto block max-w-[720px] overflow-x-hidden px-4 pb-[calc(4.5rem+var(--dock,0px))] lg:hidden"
    >
      <canvas
        ref={canvas}
        className={cn('pointer-events-none absolute top-0 left-0 z-0', RISE, RECEDE)}
      />

      <div className={cn('relative z-2 flex items-center gap-[0.6rem] pt-6 pb-4', RISE, RECEDE)}>
        <span className="font-mono text-[0.8rem] font-medium tracking-[0.14em] text-fg-tertiary [text-shadow:0_0_12px_var(--purple-glow)] warm:[text-shadow:none]">
          MY PROJECTS
        </span>
        <span className="rounded-xs border border-green-border px-[0.4rem] py-[0.1rem] font-mono text-[0.5rem] tracking-[0.08em] text-green-dim">
          {STATUS_TEXT}
        </span>
      </div>

      <svg
        ref={svg}
        data-slot="web-lines"
        preserveAspectRatio="none"
        className={cn('pointer-events-none absolute top-0 left-0 z-1', RECEDE)}
      >
        {CARD_EDGES.map((edge) => (
          <line
            key={`${edge.from}-${edge.to}`}
            data-state={edgeState(edge)}
            style={{ '--line': edge.color, '--line-ink': edge.ink } as CSSProperties}
            strokeWidth="1"
            opacity="0.18"
            strokeDasharray="4 3"
            strokeLinecap="round"
            className="animate-[mn-edge-flow_3.5s_linear_infinite] stroke-(--line) transition-opacity ease-out warm:stroke-(--line-ink) warm:data-[state=dimmed]:opacity-10 warm:data-[state=highlighted]:opacity-100 warm:data-[state=idle]:opacity-45 data-[state=dimmed]:opacity-4 data-[state=highlighted]:stroke-[1.5] data-[state=highlighted]:opacity-50"
          />
        ))}
      </svg>

      <div ref={stack} className="relative z-3 flex flex-col">
        {CARDS.map((project, i) => (
          <Fragment key={project.id}>
            <ProjectCard
              project={project}
              arrival={arrivals[project.id]}
              expanded={selection?.id === project.id}
              focused={selection?.id === project.id && selection.showcase}
              dimmed={connected !== null && !connected.has(project.id)}
              showcaseMounted={mountedShowcase === project.id}
            />
            {GAPS[i]?.length > 0 && (
              <div
                data-open={GAPS[i].some((e) => edgeState(e) === 'highlighted')}
                className="group/gap flex max-h-0 flex-wrap justify-center gap-x-[0.4rem] gap-y-[0.15rem] overflow-hidden px-1 transition-[max-height,padding,margin] duration-250 ease-out data-[open=true]:max-h-[2em] data-[open=true]:py-[0.1rem]"
              >
                {GAPS[i].map((edge) => (
                  <span
                    key={`${edge.from}-${edge.to}`}
                    data-state={edgeState(edge)}
                    className="font-mono text-[0.42rem] tracking-[0.06em] whitespace-nowrap opacity-0 transition-opacity duration-250 ease-out data-[state=highlighted]:opacity-55 text-(--line) warm:text-(--line-ink) warm:data-[state=highlighted]:opacity-100"
                    style={{ '--line': edge.color, '--line-ink': edge.ink } as CSSProperties}
                  >
                    {edge.label}
                  </span>
                ))}
              </div>
            )}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
