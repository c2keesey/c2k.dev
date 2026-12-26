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
