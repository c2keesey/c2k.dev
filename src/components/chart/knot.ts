/**
 * The project web's mark floats on the water, and the swell lines part around it the way
 * grain runs around a knot. Only the drawing bends. The field keeps its real travel times,
 * and this says which part of it shows at each point of the page.
 */
export interface Knot {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

/** A ring running out from the mark, bulging each line as it passes */
export interface Ripple {
  radius: number;
  width: number;
  height: number;
}

export const CALM: Ripple = { radius: 0, width: 1, height: 0 };

/** Seconds between the ripples the mark sends out on its own, and how long each lasts */
const REST = 7;
const LIFE = 2.8;

/**
 * How the mark moves the water around it. Left alone it sends out a ripple now and then.
 * Pointed at, it draws the lines in and sends one at once.
 */
export function createKnot(rest: Knot) {
  let pull = 0;
  let speed = 0;
  let last = 0;
  let sent = -Infinity;
  let was = false;
  let strong = 1;
  return {
    /** Whether it needs every frame, not just some */
    lively: false,
    at(seconds: number, near: boolean): { knot: Knot; ripple: Ripple } {
      const dt = Math.min(0.05, seconds - last);
      last = seconds;
      if (near && !was) {
        sent = seconds;
        strong = 1.7;
      } else if (seconds - sent > REST) {
        // The first waits for the week's swells to finish running in
        sent = sent === -Infinity ? seconds - REST + 3.6 : seconds;
        strong = 1;
      }
      was = near;
      // A springy pull, so the lines wobble as they come in
      speed += (((near ? 1 : 0) - pull) * 190 - speed * 13) * dt;
      pull += speed * dt;
      const age = (seconds - sent) / LIFE;
      const alive = age >= 0 && age < 1;
      this.lively = alive || Math.abs(speed) > 0.01;
      const size = 1 - 0.13 * pull;
      return {
        knot: { ...rest, rx: rest.rx * size, ry: rest.ry * size },
        ripple: alive
          ? { radius: rest.ry + 430 * (1 - (1 - age) ** 1.6), width: 30 + 26 * age, height: 6 * strong * (1 - age) ** 2 }
          : CALM,
      };
    },
  };
}

/** How far along the way from the mark to read the field, for a point this far off it */
export function parting({ rx, ry }: Knot, ripple: Ripple, dx: number, dy: number): number {
  const r = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  const k = r > 1 ? Math.cbrt(1 - 1 / (r * r * r)) : 0;
  if (ripple.height === 0) return k;
  const far = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const s = (far - ripple.radius) / ripple.width;
  return k - (ripple.height / far) * Math.exp(-s * s);
}

/** Where to read the field for a point on the page. `KNOT_GLSL` is the same in the shader. */
export function part(knot: Knot, ripple: Ripple, x: number, y: number): [number, number] {
  const k = parting(knot, ripple, x - knot.x, y - knot.y);
  return [knot.x + (x - knot.x) * k, knot.y + (y - knot.y) * k];
}

export const KNOT_GLSL = `
uniform vec4 knot;    // center and radii, px
uniform vec3 ripple;  // radius, width, height, px

vec2 part(vec2 p) {
  vec2 d = p - knot.xy;
  float r = length(d / knot.zw);
  float k = r > 1.0 ? pow(1.0 - 1.0 / (r * r * r), 1.0 / 3.0) : 0.0;
  float far = max(1.0, length(d));
  float s = (far - ripple.x) / ripple.y;
  return knot.xy + d * (k - ripple.z / far * exp(-s * s));
}

// How much closer together the parting brings two lines that were a pixel apart
float squeeze(vec2 p, vec2 way) {
  vec2 d = p - knot.xy;
  vec2 q = d / knot.zw;
  float r = max(length(q), 1.001);
  float open = 1.0 - 1.0 / (r * r * r);
  vec2 slope = q / (r * knot.zw) * pow(open, -2.0 / 3.0) / (r * r * r * r);
  vec2 g = way * pow(open, 1.0 / 3.0) + slope * dot(d, way);
  float far = max(1.0, length(d));
  vec2 out_ = d / far;
  float s = (far - ripple.x) / ripple.y;
  g += out_ * dot(out_, way) * 2.0 * s * ripple.z / ripple.y * exp(-s * s);
  return length(g);
}
`;
