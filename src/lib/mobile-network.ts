import { EDGES, MOBILE_EDGES, PROJECTS, type EdgeSpec, type Project } from '@/data/projects';
import { blendColors, inkOf } from '@/lib/network';

/** Projects in the mobile card stack, top to bottom. */
export const CARDS: Project[] = PROJECTS.filter((p) => !p.desktopOnly);

const position = new Map(CARDS.map((p, i) => [p.id, i]));
const cardOf = (id: string) => CARDS[position.get(id)!];

export interface CardEdge extends EdgeSpec {
  /** Midway between its two projects' colors, as hex */
  color: string;
  /** The same, for the light theme */
  ink: string;
}

export const CARD_EDGES: CardEdge[] = [...EDGES, ...MOBILE_EDGES]
  .filter((e) => position.has(e.from) && position.has(e.to))
  .map((e) => ({
    ...e,
    color: blendColors(cardOf(e.from).color, cardOf(e.to).color),
    ink: blendColors(inkOf(cardOf(e.from)), inkOf(cardOf(e.to))),
  }));

/** Each project's neighbors, in edge order. */
export const CONNECTIONS: Record<string, { project: Project; label: string }[]> =
  Object.fromEntries(
    CARDS.map(({ id }) => [
      id,
      CARD_EDGES.filter((e) => e.from === id || e.to === id).map((e) => ({
        project: cardOf(e.from === id ? e.to : e.from),
        label: e.label,
      })),
    ]),
  );

/**
 * Edge labels by the gap they sit in: gap `i` is between card `i` and the next.
 * An edge is labelled once, right above the lower of its two cards.
 */
export const GAPS: CardEdge[][] = CARDS.slice(1).map((_, i) =>
  CARD_EDGES.filter((e) => Math.max(position.get(e.from)!, position.get(e.to)!) - 1 === i),
);
