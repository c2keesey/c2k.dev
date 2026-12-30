import type { CSSProperties } from 'react';

// By name, so the coast stays out of the scripts: the page itself has it (index.astro). And by
// its full path, since the solver's worker is built without the `@` shorthand.
import { cols, east, north, rows, south, west } from '../../data/chart/seafloor.json';

/** Positions on the ground are tens of meters east and north of Ocean Beach. */
export { contours, fathoms, lakes, soundings } from '../../data/chart/seafloor.json';

/**
 * The part of the world on the map, in kilometers from Ocean Beach. West is at the top, so
 * the swell comes down the page to the beach, and north is to the right. The top edge is just
 * past the Farallones.
 */
export const BOUNDS = { west: -48, east: 23, south: -31, north: 25 };
const WIDE = BOUNDS.north - BOUNDS.south;
const TALL = BOUNDS.east - BOUNDS.west;

/**
 * A little larger than the window whichever way that is shaped, so there is always somewhere
 * to drag to. `--km` is how many pixels a kilometer takes. Any fewer than 22 and what is on
 * the map no longer fits its places.
 */
export const MAP = {
  '--km': `max(22px, 115vw / ${WIDE}, 115dvh / ${TALL})`,
  '--west': BOUNDS.west,
  '--east': BOUNDS.east,
  '--south': BOUNDS.south,
  width: `calc(var(--km) * ${WIDE})`,
  height: `calc(var(--km) * ${TALL})`,
} as CSSProperties;

/** With the `on-map` class, puts something at a place: kilometers from Ocean Beach */
export const at = (e: number, n: number) => ({ '--e': e, '--n': n }) as CSSProperties;

/** Where on the map the ground sits */
export interface Frame {
  w: number;
  h: number;
  /** Ground units per pixel */
  scale: number;
  /** Ocean Beach, in pixels */
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where an element sits in one it is inside of. Transforms do not count, so a zoom does not change it. */
export function within(root: HTMLElement, el: HTMLElement): Rect {
  let x = 0;
  let y = 0;
  for (let at: HTMLElement | null = el; at && at !== root; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

export function frameOf(w: number, h: number): Frame {
  const scale = (WIDE * 100) / w;
  return { w, h, scale, x: (-BOUNDS.south * 100) / scale, y: (-BOUNDS.west * 100) / scale };
}

export function toPage(f: Frame, e: number, n: number): [number, number] {
  return [f.x + n / f.scale, f.y + e / f.scale];
}

export function toGround(f: Frame, x: number, y: number): [number, number] {
  return [(y - f.y) * f.scale, (x - f.x) * f.scale];
}

/** Ground to page, as the six numbers of a 2D matrix */
export function toMatrix(f: Frame): number[] {
  const k = 1 / f.scale;
  return [0, k, k, 0, f.x, f.y];
}

/** The whole map in ground units, for a drawing that takes its size from the page and not from a script */
export const GROUND = {
  viewBox: `0 0 ${WIDE * 100} ${TALL * 100}`,
  matrix: `matrix(0 1 1 0 ${-BOUNDS.south * 100} ${-BOUNDS.west * 100})`,
};

export function fromLatLon(lat: number, lon: number): [number, number] {
  return [((lon + 122.51) * 111320 * Math.cos((37.76 * Math.PI) / 180)) / 10, (lat - 37.76) * 11100];
}

/** The same, for `at` */
export const placeAt = (lat: number, lon: number) => {
  const [e, n] = fromLatLon(lat, lon);
  return at(e / 100, n / 100);
};

/** Delta-coded points to an SVG path */
export function toPath(lines: number[][], closed = false): string {
  return lines
    .map((d) => `M${d[0]} ${d[1]}l${d.slice(2).join(' ')}${closed ? 'z' : ''}`)
    .join('');
}

/** Depth codes: 0 is land, otherwise 1 + 254 * sqrt(depth / 200 m) */
export const codeToDepth = (code: number) => (code < 1 ? 0 : 200 * ((code - 1) / 254) ** 2);

/** Depth code at a ground position, blended between cells */
export function sampleDepth(grid: Uint8Array, e: number, n: number): number {
  const c = Math.max(0, Math.min(cols - 1.001, ((e - west) / (east - west)) * cols - 0.5));
  const r = Math.max(0, Math.min(rows - 1.001, ((north - n) / (north - south)) * rows - 0.5));
  const i = Math.floor(r) * cols + Math.floor(c);
  const u = c % 1;
  const v = r % 1;
  return (
    (grid[i] * (1 - u) + grid[i + 1] * u) * (1 - v) +
    (grid[i + cols] * (1 - u) + grid[i + cols + 1] * u) * v
  );
}
