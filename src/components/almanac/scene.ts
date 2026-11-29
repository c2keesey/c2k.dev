/**
 * The almanac's shared, mutable scene state. Scroll handlers and the orrery write it;
 * the WebGL world and the overlay canvases read it every frame. Deliberately not React
 * state: it changes every frame and nothing here needs a re-render.
 */
export interface Swell {
  /** ms epoch of the push */
  at: number;
  /** 0..1 from the commit count (1 thin … 10+ thickest) */
  weight: number;
  /** route colour key, or null for private repos */
  route: string | null;
  label: string;
}

export const scene = {
  /** 0 = standing on the beach looking at the horizon, 1 = looking straight down at the almanac */
  descent: 0,
  /** 0 = ocean mode (orbits), 1 = graph mode (routes). Animated by the mode switch. */
  mode: 0,
  /** where the almanac's centre sits on screen (px), for the water's rings */
  center: { x: 0, y: 0 },
  /** orrery radius in px */
  radius: 300,
  /** weekly commits, this week first, normalised 0..1 — the spring/neap envelope */
  envelope: new Float32Array(52),
  swells: [] as Swell[],
  /** 0 = lowest tide we have, 1 = highest; null when NOAA couldn't be reached */
  tide: null as number | null,
  /** how fast the clock is being scrubbed (hours per second), for star trails */
  scrubRate: 0,
  reduced: false,
  /** pointer ripples on the water: screen px + start time */
  ripples: [] as { x: number; y: number; t0: number; w?: number }[],
  /** the bodies on screen this frame (px) and their direction of travel, for wakes */
  bodies: [] as { x: number; y: number; dx: number; dy: number }[],
  /** wake strength: 1 while the orrery turns, fading as time stops */
  wake: 0,
  /** the stage canvases pause when false */
  almanacVisible: false,
};

export type Scene = typeof scene;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
