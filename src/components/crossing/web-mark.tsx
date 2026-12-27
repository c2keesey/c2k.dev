import type { Ref } from 'react';

import { useChart } from '@/components/chart/chart-state';
import { EDGES, PROJECTS } from '@/data/projects';
import { blendColors } from '@/lib/network';

/** The web as it looks from out here, px. The zoom starts from exactly this. */
export const MARK = { w: 116, h: 66 };

export const dotSize = (small: boolean) => (small ? 1.15 : 1.8);

const AT = Object.fromEntries(
  PROJECTS.map((p) => [p.id, { x: (p.x / 100) * MARK.w, y: (p.y / 100) * MARK.h, color: p.color }]),
);

/**
 * Something to click: the project web, charted where it lies. The swell lines part around
 * it, close in when it is pointed at, and become its connections when it is pressed.
 */
export function WebMark({ onOpen, ref }: { onOpen: () => void; ref: Ref<HTMLButtonElement> }) {
  const { zoom } = useChart();
  const near = (on: boolean) => () => {
    zoom.near = on;
  };

  return (
    <button
      ref={ref}
      type="button"
      data-chart-block="mark"
      aria-label={`Zoom in on the project web: ${PROJECTS.length} projects`}
      onClick={onOpen}
      onPointerEnter={near(true)}
      onPointerLeave={near(false)}
      onFocus={near(true)}
      onBlur={near(false)}
      className="group/mark relative flex h-[118px] w-[176px] cursor-zoom-in flex-col items-center justify-center gap-1.5 rounded-[50%] outline-none [-webkit-tap-highlight-color:transparent]"
    >
      <span data-slot="web-picture" className="block">
      <svg
        width={MARK.w}
        height={MARK.h}
        viewBox={`0 0 ${MARK.w} ${MARK.h}`}
        aria-hidden="true"
        className="block overflow-visible"
      >
        {EDGES.map(({ from, to }) => (
          <line
            key={`${from}-${to}`}
            x1={AT[from].x}
            y1={AT[from].y}
            x2={AT[to].x}
            y2={AT[to].y}
            stroke={blendColors(AT[from].color, AT[to].color)}
            strokeWidth="0.64"
            strokeOpacity="0.34"
          />
        ))}
        {PROJECTS.map((p) => (
          <circle
            key={p.id}
            cx={AT[p.id].x}
            cy={AT[p.id].y}
            r={dotSize(p.kind === 'satellite')}
            fill={`rgb(${p.color})`}
          />
        ))}
      </svg>
      </span>
      <span className="font-mono text-[0.65rem] text-fg-tertiary transition-colors group-hover/mark:text-foreground">
        {PROJECTS.length} projects
      </span>
    </button>
  );
}
