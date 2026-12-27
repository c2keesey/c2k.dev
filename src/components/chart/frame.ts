import seafloor from '@/data/chart/seafloor.json';
import depthUrl from '@/data/chart/depth.bin?url';

/** Positions on the ground are tens of meters east and north of Ocean Beach. */
export const { coast, fathoms, soundings } = seafloor;
const { cols, rows, west, east, south, north } = seafloor;

/** Where on the page the ground sits */
export interface Frame {
  w: number;
  h: number;
  /** Ground units per pixel */
  scale: number;
  /** Ocean Beach, in pixels */
  x: number;
  y: number;
  /** Phones turn the chart so the swell comes down the page */
  up: 'north' | 'west';
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function toPage(f: Frame, e: number, n: number): [number, number] {
  return f.up === 'north'
    ? [f.x + e / f.scale, f.y - n / f.scale]
    : [f.x + n / f.scale, f.y + e / f.scale];
}

export function toGround(f: Frame, x: number, y: number): [number, number] {
  return f.up === 'north'
    ? [(x - f.x) * f.scale, (f.y - y) * f.scale]
    : [(y - f.y) * f.scale, (x - f.x) * f.scale];
}

/** Ground to page, as the six numbers of a 2D matrix */
export function toMatrix(f: Frame): number[] {
  const k = 1 / f.scale;
  return f.up === 'north' ? [k, 0, 0, -k, f.x, f.y] : [0, k, k, 0, f.x, f.y];
}

export function fromLatLon(lat: number, lon: number): [number, number] {
  return [((lon + 122.51) * 111320 * Math.cos((37.76 * Math.PI) / 180)) / 10, (lat - 37.76) * 11100];
}

/** Delta-coded points to an SVG path */
export function toPath(lines: number[][], closed = false): string {
  return lines
    .map((d) => `M${d[0]} ${d[1]}l${d.slice(2).join(' ')}${closed ? 'z' : ''}`)
    .join('');
}

let depths: Promise<Uint8Array> | null = null;

/** Depth codes: 0 is land, otherwise 1 + 254 * sqrt(depth / 200 m) */
export function loadDepths(): Promise<Uint8Array> {
  return (depths ??= fetch(depthUrl)
    .then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    .then((b) => new Uint8Array(b)));
}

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
