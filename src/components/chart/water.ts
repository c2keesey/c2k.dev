import { DAY, type Swell } from '@/lib/voyage';
import type { Field } from './field';
import type { Rect } from './frame';
import { KNOT_GLSL, type Knot, type Ripple } from './knot';

const BINS = 1024;

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Each pixel asks how long the swell took to get here. Subtract that from now and you
// have the moment a commit would have to have been made for its line to pass through.
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;

uniform sampler2D field;   // travel time 0..1, depth m, |grad|, height
uniform sampler2D swells;  // sent (days), weight 0..1, group, seed
uniform sampler2D index;   // first swell at or after each slice of time
uniform vec2 size;         // page, css px
uniform float dpr;
uniform vec2 grid;         // origin, cell
uniform float now;         // days
uniform float clock;       // seconds, for the drift
uniform vec2 range;        // days covered by the index
uniform int count;
uniform float focus;       // group to light, -1 for all
uniform float picked;      // swell to light, -1 for none
uniform vec3 far, mid, near, shallows;
uniform float ink, tint;
uniform vec4 clear[4];     // what the lines keep out of: x, y, w, h
uniform float period;      // seconds between waves
uniform float swash;       // how much has just landed
uniform float lines;       // 0 once something else is drawing them
out vec4 color;
${KNOT_GLSL}
// \`way\` is the direction the swell runs here
vec4 sampleField(vec2 p, out vec2 way) {
  vec2 g = (p - grid.x) / grid.y;
  ivec2 i = ivec2(floor(g));
  vec2 u = g - vec2(i);
  vec4 a = texelFetch(field, i, 0);
  vec4 b = texelFetch(field, i + ivec2(1, 0), 0);
  vec4 c = texelFetch(field, i + ivec2(0, 1), 0);
  vec4 d = texelFetch(field, i + ivec2(1, 1), 0);
  way = vec2(mix(b.r - a.r, d.r - c.r, u.y), mix(c.r - a.r, d.r - b.r, u.x));
  way /= max(length(way), 1e-9);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 ramp(float t) {
  return t < 0.6 ? mix(far, mid, smoothstep(0.0, 0.6, t)) : mix(mid, near, smoothstep(0.6, 1.0, t));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  vec2 way, unused;
  vec4 f = sampleField(part(p), way);
  float t = f.r;
  float grad = max(f.b, 1e-5) * squeeze(p, way);
  // The lines move aside for the mark. The bottom stays where it is.
  float depth = sampleField(p, unused).g;

  // The sea is never quite still
  float drift = sin(p.x * 0.013 + p.y * 0.021 + clock * 0.5) + sin(p.y * 0.034 - p.x * 0.008 - clock * 0.37);
  t += drift * 0.55 * grad;

  float quiet = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 c = clear[i];
    if (c.z <= 0.0) continue;
    vec2 d = max(max(c.xy - p, p - c.xy - c.zw), 0.0);
    quiet = min(quiet, mix(0.12, 1.0, smoothstep(0.0, 64.0, length(d))));
  }
  quiet *= smoothstep(1.0, 1.06, length((p - knot.xy) / knot.zw));

  // Seven days, then a last run into the Gate before the line gives out
  float reach = smoothstep(-0.03, 0.05, t) * (1.0 - smoothstep(1.0, 1.22, t));
  float sent = now - t * 7.0;
  int slice = int(clamp((sent - range.x) / (range.y - range.x), 0.0, 0.9999) * ${BINS}.0);
  int first = int(texelFetch(index, ivec2(slice, 0), 0).r);

  // Low in deep water, standing up as the bottom rises
  float stand = mix(0.62, 1.0, smoothstep(0.1, 0.8, t)) * f.a;

  float line = 0.0, wash = 0.0;
  for (int k = -6; k < 6; k++) {
    int i = first + k;
    if (i < 0 || i >= count) continue;
    vec4 s = texelFetch(swells, ivec2(i, 0), 0);
    // Pixels ahead of the line (toward shore) are positive
    float ahead = (s.r - sent) / 7.0 / grad;
    float hot = picked < 0.0 ? 0.0 : float(i == int(picked));
    float dim = focus < 0.0 ? 1.0 : (s.b == focus ? 1.0 : 0.13);
    if (picked >= 0.0) dim *= mix(0.45, 1.0, hot);
    // Lines bunch up over a shoal; each stays a line, never a band
    float gap = min(
      i > 0 ? s.r - texelFetch(swells, ivec2(i - 1, 0), 0).r : 9.0,
      i < count - 1 ? texelFetch(swells, ivec2(i + 1, 0), 0).r - s.r : 9.0) / 7.0 / grad;
    float half_w = min((0.3 + 1.35 * s.g) * stand, max(0.3 + 0.35 * s.g, gap * 0.5 - 0.5)) + (focus >= 0.0 && s.b == focus ? 0.5 : hot * 0.6);
    float a = 1.0 - smoothstep(half_w - 0.5, half_w + 0.5, abs(ahead));
    a *= 0.42 + 0.58 * s.g;
    line = max(line, a * dim);
    // The back of the swell, seaward of its crest
    float back = -ahead;
    if (back > 0.0) wash = max(wash, (0.03 + 0.15 * s.g) * exp(-back / (2.0 + 13.0 * s.g)) * stand * dim);
  }

  // Light runs in along the swell at the buoy's own period
  float beat = pow(0.5 + 0.5 * cos(6.28318 * (clock / period - t * 3.2) + drift * 0.25), 3.0);
  line *= focus < 0.0 ? mix(0.74, 1.12, beat) : 1.0;
  wash *= mix(0.7, 1.5, beat);

  vec3 c = ramp(clamp(t, 0.0, 1.0));
  float alpha = min(1.0, max(line * lines, wash)) * reach * quiet * ink;
  vec4 water = vec4(c * alpha, alpha);

  // Shoal water carries a tint, stepped at three and six fathoms like a printed chart
  float step3 = 1.0 - smoothstep(5.2, 5.8, depth);
  float step6 = 1.0 - smoothstep(10.6, 11.4, depth);
  float shoal = (0.5 * step3 + 0.5 * step6) * tint;
  vec4 floorTint = vec4(shallows * shoal, shoal);

  // White water where swells have just come ashore
  float edge = (1.0 - smoothstep(0.5, 3.5 + 3.0 * beat, depth)) * smoothstep(0.85, 0.97, t) * (1.0 - smoothstep(1.02, 1.12, t));
  float foam = edge * swash;
  water = mix(water, vec4(near, 1.0), foam * 0.75);

  color = water + floorTint * (1.0 - water.a);
}`;

type RGB = [number, number, number];

export interface Ink {
  far: RGB;
  mid: RGB;
  near: RGB;
  shallows: RGB;
  ink: number;
  tint: number;
}

export interface Moment {
  /** ms */
  now: number;
  /** Seconds, for the drift */
  clock: number;
  focus: number;
  picked: number;
  swash: number;
  knot: Knot;
  ripple: Ripple;
  /** Whether to draw the lines, or only what the water does around them */
  lines: boolean;
}

/** Draws the swell lines. Returns null where WebGL 2 is missing. */
export function createWater(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());

  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = Object.fromEntries(
    'size dpr grid now clock range count focus picked far mid near shallows ink tint clear swash period knot ripple lines'
      .split(' ')
      .map((name) => [name, at(name)]),
  );

  const texture = (unit: number, name: string) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.uniform1i(at(name), unit);
    return (w: number, h: number, data: Float32Array, single = false) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(
        gl.TEXTURE_2D, 0, single ? gl.R32F : gl.RGBA32F, w, h, 0,
        single ? gl.RED : gl.RGBA, gl.FLOAT, data,
      );
    };
  };
  const setFieldTexture = texture(0, 'field');
  const setSwellTexture = texture(1, 'swells');
  const setIndexTexture = texture(2, 'index');

  let epoch = 0;
  let ready = false;

  return {
    resize(w: number, h: number, dpr: number) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.size, w, h);
      gl.uniform1f(u.dpr, dpr);
    },
    setField(field: Field, clear: Rect[], period: number) {
      gl.uniform1f(u.period, period);
      setFieldTexture(field.cols, field.rows, field.data);
      gl.uniform2f(u.grid, field.origin, field.cell);
      const rects = new Float32Array(16);
      clear.slice(0, 4).forEach((r, i) => rects.set([r.x, r.y, r.w, r.h], i * 4));
      gl.uniform4fv(u.clear, rects);
      ready = true;
    },
    /** Swells oldest first, and the group each belongs to */
    setSwells(swells: Swell[], groups: number[]) {
      epoch = swells[0]?.at ?? 0;
      const days = swells.map((s) => (s.at - epoch) / DAY);
      const data = new Float32Array(Math.max(1, swells.length) * 4);
      swells.forEach((s, i) => data.set([days[i], (s.commits - 1) / 9, groups[i], i], i * 4));
      setSwellTexture(Math.max(1, swells.length), 1, data);

      const last = (days.at(-1) ?? 0) + 0.01;
      const index = new Float32Array(BINS);
      for (let b = 0, i = 0; b < BINS; b++) {
        while (i < days.length && days[i] < (b / BINS) * last) i++;
        index[b] = i;
      }
      setIndexTexture(BINS, 1, index, true);
      gl.uniform2f(u.range, 0, last);
      gl.uniform1i(u.count, swells.length);
    },
    setInk({ far, mid, near, shallows, ink, tint }: Ink) {
      gl.uniform3f(u.far, ...far);
      gl.uniform3f(u.mid, ...mid);
      gl.uniform3f(u.near, ...near);
      gl.uniform3f(u.shallows, ...shallows);
      gl.uniform1f(u.ink, ink);
      gl.uniform1f(u.tint, tint);
    },
    draw({ now, clock, focus, picked, swash, knot, ripple, lines }: Moment) {
      if (!ready) return;
      gl.uniform1f(u.now, (now - epoch) / DAY);
      gl.uniform1f(u.clock, clock);
      gl.uniform1f(u.focus, focus);
      gl.uniform1f(u.picked, picked);
      gl.uniform1f(u.swash, swash);
      gl.uniform4f(u.knot, knot.x, knot.y, knot.rx, knot.ry);
      gl.uniform3f(u.ripple, ripple.radius, ripple.width, ripple.height);
      gl.uniform1f(u.lines, lines ? 1 : 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

export type Water = NonNullable<ReturnType<typeof createWater>>;
