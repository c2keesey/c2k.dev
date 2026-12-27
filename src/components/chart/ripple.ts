/** A ring running out from home over the water, bulging each swell line as it passes */
export interface Ripple {
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
}

export const CALM: Ripple = { x: 0, y: 0, radius: 0, width: 1, height: 0 };

/** Seconds between the ripples home sends out on its own, and how long each lasts */
const REST = 7;
const LIFE = 2.8;
/** How far one runs, px */
const REACH = 520;

/** Left alone, home sends out a ripple now and then. Pointed at, it sends one at once. */
export function createRipples({ x, y }: { x: number; y: number }) {
  let sent = -Infinity;
  let was = false;
  let strong = 1;
  return {
    /** Whether one is out, so every frame counts */
    lively: false,
    at(seconds: number, near: boolean): Ripple {
      if (near && !was) {
        sent = seconds;
        strong = 1.7;
      } else if (seconds - sent > REST) {
        // The first waits for the week's swells to finish running in
        sent = sent === -Infinity ? seconds - REST + 3.6 : seconds;
        strong = 1;
      }
      was = near;
      const age = (seconds - sent) / LIFE;
      this.lively = age >= 0 && age < 1;
      if (!this.lively) return CALM;
      return {
        x,
        y,
        radius: REACH * (1 - (1 - age) ** 1.6),
        width: 30 + 26 * age,
        height: 6 * strong * (1 - age) ** 2,
      };
    },
  };
}

/**
 * Where to read the field for a point on the page. Only the drawing bends: the field keeps
 * its real travel times. `RIPPLE_GLSL` is the same in the shader.
 */
export function rippled(ripple: Ripple, x: number, y: number): [number, number] {
  if (ripple.height === 0) return [x, y];
  const dx = x - ripple.x;
  const dy = y - ripple.y;
  const far = Math.max(1, Math.hypot(dx, dy));
  const s = (far - ripple.radius) / ripple.width;
  const push = (ripple.height / far) * Math.exp(-s * s);
  return [x - dx * push, y - dy * push];
}

export const RIPPLE_GLSL = `
uniform vec2 home;    // where it runs out from, px
uniform vec3 ripple;  // radius, width, height, px

vec2 rippled(vec2 p) {
  vec2 d = p - home;
  float far = max(1.0, length(d));
  float s = (far - ripple.x) / ripple.y;
  return p - d * (ripple.z / far * exp(-s * s));
}

// How much closer together it brings two lines that were a pixel apart
float squeeze(vec2 p, vec2 way) {
  vec2 d = p - home;
  float far = max(1.0, length(d));
  vec2 off = d / far;
  float s = (far - ripple.x) / ripple.y;
  return length(way + off * dot(off, way) * 2.0 * s * ripple.z / ripple.y * exp(-s * s));
}
`;
