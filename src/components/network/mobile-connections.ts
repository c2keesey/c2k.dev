import { CARD_EDGES } from '@/lib/mobile-network';

const LANE_MARGIN = 20;

/** How far across a stack this wide an edge's lane is */
export const laneOf = (edge: number, width: number) =>
  LANE_MARGIN + (edge * (width - LANE_MARGIN * 2)) / Math.max(CARD_EDGES.length - 1, 1);

/**
 * Give every edge its own vertical lane across the stack, running from the
 * bottom of its upper card to the top of its lower one. Lines are in edge order.
 */
export function layoutConnections(
  svg: SVGSVGElement,
  stack: HTMLElement,
  width: number,
  height: number,
) {
  svg.style.width = `${width}px`;
  svg.style.height = `${height}px`;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const spans = new Map<string, { top: number; bottom: number }>();
  for (const card of stack.querySelectorAll<HTMLElement>(':scope > [data-project]')) {
    const top = stack.offsetTop + card.offsetTop;
    spans.set(card.dataset.project!, { top, bottom: top + card.offsetHeight });
  }

  svg.querySelectorAll('line').forEach((line, i) => {
    const a = spans.get(CARD_EDGES[i].from)!;
    const b = spans.get(CARD_EDGES[i].to)!;
    const [upper, lower] = a.top < b.top ? [a, b] : [b, a];
    const x = String(stack.offsetLeft + laneOf(i, stack.offsetWidth));
    line.setAttribute('x1', x);
    line.setAttribute('y1', String(upper.bottom));
    line.setAttribute('x2', x);
    line.setAttribute('y2', String(lower.top));
  });
}
