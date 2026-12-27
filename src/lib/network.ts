import type { EdgeSpec, Project } from '@/data/projects';

export type Rgb = [number, number, number];

export function parseRgb(color: string): Rgb {
  return color.split(',').map(Number) as Rgb;
}

/** Halfway between two "r, g, b" colors, as hex. Connections take their ends' blend. */
export function blendColors(a: string, b: string): string {
  const from = parseRgb(a);
  const to = parseRgb(b);
  return `#${from.map((c, i) => Math.round((c + to[i]) / 2).toString(16).padStart(2, '0')).join('')}`;
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) => (c <= 10 ? c / 3295 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contrast every ink keeps on white, with some to spare for a tinted ground */
const LEGIBLE = 6;

/**
 * An "r, g, b" color as an ink for the light theme: the same hue, taken down until small
 * type in it reads on white. The colors themselves are picked to glow on black.
 */
export function toInk(color: string): string {
  let rgb = parseRgb(color);
  // The curve pulls the weaker channels down first, so ambers go to rust and not to brown
  while (1.05 / (luminance(rgb) + 0.05) < LEGIBLE) {
    rgb = rgb.map((c) => 255 * (c / 255) ** 1.04 * 0.99) as Rgb;
  }
  return rgb.map(Math.round).join(', ');
}

/** A project's color in the light theme */
export const inkOf = (p: Pick<Project, 'color' | 'warmColor'>) => p.warmColor ?? toInk(p.color);

/** Project id to the indexes of its connections. */
export function edgesByProject(projects: Project[], edges: EdgeSpec[]): Record<string, number[]> {
  const map: Record<string, number[]> = Object.fromEntries(projects.map((p) => [p.id, []]));
  edges.forEach((edge, i) => {
    map[edge.from].push(i);
    map[edge.to].push(i);
  });
  return map;
}

/** "22 SYSTEMS NOMINAL", or "15/22 NOMINAL" when some are not online. */
export function nominalSummary(projects: Project[]): string {
  const online = projects.filter((p) => p.status === 'ONLINE').length;
  return online === projects.length
    ? `${projects.length} SYSTEMS NOMINAL`
    : `${online}/${projects.length} NOMINAL`;
}
