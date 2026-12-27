import { useCallback, useEffect, useRef, type CSSProperties } from 'react';

import { useChart } from '@/components/chart/chart-state';
import { EDGES, PROJECTS } from '@/data/projects';
import { useView } from '@/hooks/use-view';
import { CARDS } from '@/lib/mobile-network';
import { blendColors } from '@/lib/network';
import { scramble } from '@/lib/scramble';

/** The web as it looks from out here, px. The zoom starts from exactly this. */
const W = 116;
const H = 66;

/** Radius of a project's dot */
export const dotSize = (small: boolean) => (small ? 1.15 : 1.8);

const SPOT = Object.fromEntries(
  PROJECTS.map((p) => [p.id, { x: (p.x / 100) * W, y: (p.y / 100) * H, color: p.color }]),
);

/** Connections with something travelling along them, and how long it takes, s */
const TRAFFIC = [0, 3, 7, 13, 21, 30, 36].map((edge, i) => ({ ...EDGES[edge], trip: 2.6 + (i % 4) * 0.7 }));

/** Small screens leave a couple of projects out, here as in the web itself */
const LEFT_OUT = new Set(PROJECTS.filter((p) => p.desktopOnly).map((p) => p.id));
const wideOnly = (...ids: string[]) => (ids.some((id) => LEFT_OUT.has(id)) ? 'max-lg:hidden' : undefined);

const REST = `${PROJECTS.length} projects`;

/**
 * Something to click: the project web, charted where it lies. The swell lines part around
 * it, draw in when it is pointed at, and become its connections when it is pressed.
 */
export function WebMark() {
  const { zoom } = useChart();
  const { view, go } = useView();
  const label = useRef<HTMLSpanElement>(null);
  const lit = useRef(false);
  const stop = useRef<() => void>(undefined);

  const near = useCallback(
    (on: boolean) => {
      zoom.near = on;
      if (on === lit.current) return;
      lit.current = on;
      stop.current?.();
      stop.current = scramble(label.current!, on ? 'zoom in' : REST, { duration: 420 });
    },
    [zoom],
  );

  // Zooming in takes the page away from under the pointer, which never gets to leave
  useEffect(() => {
    if (view === 'web') near(false);
  }, [view, near]);

  return (
    <button
      type="button"
      data-slot="web-mark"
      data-chart-block="mark"
      aria-label="Zoom in on the project web"
      onClick={() => go('web')}
      onPointerEnter={(e) => near(e.pointerType !== 'touch')}
      onPointerLeave={() => near(false)}
      onFocus={(e) => near(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => near(false)}
      className="group/mark flex h-[118px] w-[176px] cursor-zoom-in flex-col items-center justify-center gap-1.5 rounded-[50%] [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:-outline-offset-8 focus-visible:outline-purple"
    >
      <span
        data-slot="web-picture"
        className="block transition-[scale] duration-300 ease-snap group-hover/mark:scale-108 group-active/mark:scale-95"
      >
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          aria-hidden="true"
          className="block overflow-visible"
        >
          <g className="opacity-34 transition-opacity duration-300 group-hover/mark:opacity-60">
            {EDGES.map(({ from, to }) => (
              <line
                key={`${from}-${to}`}
                x1={SPOT[from].x}
                y1={SPOT[from].y}
                x2={SPOT[to].x}
                y2={SPOT[to].y}
                stroke={blendColors(SPOT[from].color, SPOT[to].color)}
                strokeWidth="0.64"
                className={wideOnly(from, to)}
              />
            ))}
          </g>
          {TRAFFIC.map(({ from, to, trip }) => (
            <circle
              key={`${from}-${to}`}
              r="0.9"
              fill={`rgb(${SPOT[from].color})`}
              style={
                {
                  '--from': `${SPOT[from].x}px ${SPOT[from].y}px`,
                  '--to': `${SPOT[to].x}px ${SPOT[to].y}px`,
                  animationDuration: `${trip}s`,
                } as CSSProperties
              }
              className="animate-[mark-traffic_3s_linear_infinite] motion-reduce:hidden"
            />
          ))}
          {PROJECTS.map((p) => (
            <circle
              key={p.id}
              cx={SPOT[p.id].x}
              cy={SPOT[p.id].y}
              r={dotSize(p.kind === 'satellite')}
              fill={`rgb(${p.color})`}
              className={wideOnly(p.id)}
            />
          ))}
        </svg>
      </span>
      <span className="font-mono text-[0.65rem] text-fg-tertiary transition-colors group-hover/mark:text-foreground">
        <span ref={label} className="max-lg:hidden">
          {REST}
        </span>
        <span className="lg:hidden">{CARDS.length} projects</span>
      </span>
    </button>
  );
}
