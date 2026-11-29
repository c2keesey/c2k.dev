/**
 * One camera for the whole page, shared by the WebGL world and every 2D overlay, so a
 * label drawn on a canvas lands exactly on the line the shader drew.
 *
 * World: y up, water at y = 0. x points north (screen right when facing west), z points
 * east (behind you). You stand on Ocean Beach looking due west.
 *
 * The descent lifts the camera from eye height to a gull's height, carries it out past
 * the break, and pitches it from the horizon to straight down. It never turns sideways.
 */
import { clamp, easeInOut } from './scene';

export interface Camera {
  pos: [number, number, number];
  f: [number, number, number];
  r: [number, number, number];
  u: [number, number, number];
  tanX: number;
  tanY: number;
  w: number;
  h: number;
  pitch: number;
}

const DEG = Math.PI / 180;

/** where the horizon sits at rest (fraction of the viewport from the top) */
export const horizonFrac = (w: number, h: number) => (w < h ? 0.6 : 0.62);

export function camera(w: number, h: number, descent: number): Camera {
  const aspect = w / h;
  let tanX: number, tanY: number;
  if (aspect >= 1) {
    tanX = Math.tan(50 * DEG);
    tanY = tanX / aspect;
  } else {
    tanY = Math.tan(36 * DEG);
    tanX = tanY * aspect;
  }
  const d = easeInOut(clamp(descent));
  // at rest: pitched up just enough to put the horizon where the home page wants it
  const p0 = Math.atan((2 * horizonFrac(w, h) - 1) * tanY);
  const pitch = p0 + (-90 * DEG - p0) * d;
  const height = 1 + 2.2 * clamp(descent * 1.2) ** 1.5;
  const travel = -7 * d;
  const sp = Math.sin(pitch), cp = Math.cos(pitch);
  return { pos: [0, height, travel], f: [0, sp, -cp], r: [1, 0, 0], u: [0, cp, sp], tanX, tanY, w, h, pitch };
}

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** direction → screen px (null if behind the camera) */
export function project(c: Camera, d: [number, number, number]) {
  const z = dot(d, c.f);
  if (z <= 1e-4) return null;
  const nx = dot(d, c.r) / (z * c.tanX);
  const ny = dot(d, c.u) / (z * c.tanY);
  return { x: (nx * 0.5 + 0.5) * c.w, y: (0.5 - ny * 0.5) * c.h };
}

/** world point → screen px */
export function projectPoint(c: Camera, p: [number, number, number]) {
  return project(c, [p[0] - c.pos[0], p[1] - c.pos[1], p[2] - c.pos[2]]);
}

/** screen px → the point on the water under it (null for sky) */
export function toWater(c: Camera, x: number, y: number): [number, number] | null {
  const nx = (x / c.w) * 2 - 1;
  const ny = 1 - (y / c.h) * 2;
  const d = [0, 1, 2].map((i) => c.f[i] + nx * c.tanX * c.r[i] + ny * c.tanY * c.u[i]);
  if (d[1] >= -1e-4) return null;
  const k = c.pos[1] / -d[1];
  return [c.pos[0] + d[0] * k, c.pos[2] + d[2] * k];
}

/** altitude/azimuth (deg) → unit direction in world space */
export function dirOf(alt: number, az: number): [number, number, number] {
  const a = alt * DEG, z = az * DEG;
  return [Math.cos(a) * Math.cos(z), Math.sin(a), Math.cos(a) * Math.sin(z)];
}

/** the water's swell geometry: a push travels from the horizon to the shore in 7 days */
export const SHORE_Z = -2.3;
export const SWELL_FAR = 32;
export function swellZ(progress: number) {
  return -(SWELL_FAR + (Math.abs(SHORE_Z) - SWELL_FAR) * progress ** 1.6);
}
