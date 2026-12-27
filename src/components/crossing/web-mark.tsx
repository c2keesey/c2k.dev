import { useCallback, useEffect, useRef, type CSSProperties } from 'react';

import { useChart } from '@/components/chart/chart-state';
import { at } from '@/components/chart/frame';
import { HOME } from '@/components/chart/places';
import { EDGES, PROJECTS } from '@/data/projects';
import { useView } from '@/hooks/use-view';
import { CARDS } from '@/lib/mobile-network';
import { blendColors } from '@/lib/network';
import { scramble } from '@/lib/scramble';

/** The web as it looks from out here, px. The zoom starts from exactly this. */
const W = 40;
const H = 23;

/** Radius of a project's dot */
export const dotSize = (small: boolean) => (small ? 0.6 : 0.95);

const SPOT = Object.fromEntries(
  PROJECTS.map((p) => [p.id, { x: (p.x / 100) * W, y: (p.y / 100) * H, color: p.color }]),
);

/** How the picture hangs over the neighborhood, set by eye, px */
const HANG = { x: -25, y: 4 };
/** Room around it for its name, and for a thumb */
const PAD = { left: 12, top: 26, right: 84, bottom: 16 };
/** The name's line leaves from a project on the inland side */
const EDGE = SPOT.statusline;

/** Connections with something travelling along them, and how long it takes, s */
const TRAFFIC = [0, 3, 7, 13, 21, 30, 36].map((edge, i) => ({ ...EDGES[edge], trip: 2.6 + (i % 4) * 0.7 }));

/** Small screens leave a couple of projects out, here as in the web itself */
const LEFT_OUT = new Set(PROJECTS.filter((p) => p.desktopOnly).map((p) => p.id));
const wideOnly = (...ids: string[]) => (ids.some((id) => LEFT_OUT.has(id)) ? 'max-lg:hidden' : undefined);

const REST = `${PROJECTS.length} projects`;

/**
 * Something to click: the project web, charted at home in the Outer Sunset. It sends a
 * ripple through the swell when it is pointed at, and the lines come ashore to become its
 * connections when it is pressed.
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
      if (label.current) stop.current = scramble(label.current, on ? 'zoom in' : REST, { duration: 420 });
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
      aria-label="Zoom in on the project web"
      onClick={() => go('web')}
      onPointerEnter={(e) => near(e.pointerType !== 'touch')}
      onPointerLeave={() => near(false)}
      onFocus={(e) => near(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => near(false)}
      style={{
        ...at(HOME[0] / 100, HOME[1] / 100),
        marginLeft: HANG.x - PAD.left,
        marginTop: HANG.y - PAD.top,
        width: PAD.left + W + PAD.right,
        height: PAD.top + H + PAD.bottom,
        padding: `${PAD.top}px ${PAD.right}px ${PAD.bottom}px ${PAD.left}px`,
      }}
      className="group/mark pointer-events-auto on-map cursor-zoom-in rounded-xl outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-purple"
    >
      <span
        data-slot="web-picture"
        style={{ transformOrigin: `${EDGE.x}px ${EDGE.y}px` }}
        className="block transition-[scale] duration-300 ease-snap group-hover/mark:scale-115 group-active/mark:scale-95"
      >
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          aria-hidden="true"
          className="block overflow-visible"
        >
          <g className="opacity-50 transition-opacity duration-300 group-hover/mark:opacity-80">
            {EDGES.map(({ from, to }) => (
              <line
                key={`${from}-${to}`}
                x1={SPOT[from].x}
                y1={SPOT[from].y}
                x2={SPOT[to].x}
                y2={SPOT[to].y}
                stroke={blendColors(SPOT[from].color, SPOT[to].color)}
                strokeWidth="0.4"
                className={wideOnly(from, to)}
              />
            ))}
          </g>
          {TRAFFIC.map(({ from, to, trip }) => (
            <circle
              key={`${from}-${to}`}
              r="0.55"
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

      {/* A line from it, and its name on a short rule */}
      <span
        style={{ left: PAD.left + EDGE.x, top: PAD.top + EDGE.y }}
        className="absolute size-0 font-mono text-[0.65rem] text-fg-tertiary transition-colors group-hover/mark:text-foreground"
      >
        <svg aria-hidden="true" className="absolute size-px overflow-visible">
          <path
            d="M0 0L14 -14H86"
            fill="none"
            stroke="var(--chart-coast)"
            className="transition-[stroke] group-hover/mark:stroke-foreground"
          />
        </svg>
        <span className="absolute bottom-[17px] left-4 whitespace-nowrap halo-land">
          <span ref={label} className="max-lg:hidden">
            {REST}
          </span>
          <span className="lg:hidden">{CARDS.length} projects</span>
        </span>
      </span>
    </button>
  );
}
