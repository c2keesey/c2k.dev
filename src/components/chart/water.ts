import { BENDS, SLIDE } from '@/components/opening/swell/close-up';
import type { Lens } from '@/components/opening/opening';
import { buildProgram } from '@/lib/gl';
import { BAY, DAY, type Swell } from '@/lib/voyage';
import type { Field } from './field';
import type { Rect } from './frame';
import { RIPPLE_GLSL, type Ripple } from './ripple';

const BINS = 4096;
/** Swells that can be lit at once: the one pointed at, and those still fading */
export const LIT = 3;
/** How gradually the lines come up behind the front, as a share of the trip */
export const FRONT = 0.16;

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
uniform sampler2D swells;  // sent (days), weight 0..1, group, which swell it is
uniform sampler2D index;   // first swell at or after each slice of time
uniform vec2 size;         // page, css px
uniform float dpr;
uniform vec2 grid;         // origin, cell
uniform float now;         // days
uniform float clock;       // seconds, for the drift
uniform vec2 range;        // days covered by the index
uniform int count;
uniform float focus;       // group to light
uniform float focused;     // how far the others have dimmed for it, 0..1
uniform vec2 lit[${LIT}];       // swells to light, and how brightly
uniform vec3 far, mid, near, shallows;
uniform float haze, tint; // how much of the glow behind a swell shows, and of the shoals
uniform vec4 clear[4];     // what the lines keep out of: x, y, w, h
uniform float period;      // seconds between waves
uniform float swash;       // how much has just landed
uniform float lines;       // 0 once something else is drawing them
uniform vec2 front;        // how far in the lines have come, and the look of the bottom
uniform vec3 lens;         // as the page opens: what the camera pulls back from, and how close it is
uniform vec2 near_look;    // how much the lines look as they do close up, and how far they are up
uniform vec4 pane;         // the window
out vec4 color;
${RIPPLE_GLSL}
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

// The bends of the opening picture (close-up.ts)
float bend(vec2 at) {
  float u = at.x - ${SLIDE.toFixed(2)} * (at.y - 0.5);
  return ${BENDS.map(([high, turns, start]) => `${high.toFixed(1)} * sin(${(2 * Math.PI * turns).toFixed(4)} * u + ${start.toFixed(1)})`).join(' + ')};
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  float close = near_look.x, zoom = lens.z;
  vec2 share = (p - pane.xy) / pane.zw;
  if (close > 0.0) p.y -= bend(share) * close;
  p = lens.xy + (p - lens.xy) / zoom;
  // Everything is measured on the map, and grows with it, lines less than what is between them
  float fat = pow(zoom, 0.26) / zoom, soft = 0.5 / zoom, far_off = pow(zoom, 0.83) / zoom;
  vec2 way, unused;
  vec4 f = sampleField(rippled(p), way);
  float t = f.r;
  float grad = max(f.b, 1e-5) * squeeze(p, way);
  // A ripple moves the lines. The bottom stays where it is.
  float depth = sampleField(p, unused).g;

  // The sea is never quite still
  float drift = sin(p.x * 0.013 + p.y * 0.021 + clock * 0.5) + sin(p.y * 0.034 - p.x * 0.008 - clock * 0.37);
  t += drift * 0.55 * grad / zoom;

  float quiet = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 c = clear[i];
    if (c.z <= 0.0) continue;
    vec2 d = max(max(c.xy - p, p - c.xy - c.zw), 0.0);
    quiet = min(quiet, mix(0.12, 1.0, max(close, smoothstep(0.0, 64.0, length(d)))));
  }

  // Seven days to the beach, and on through the Gate until the Bay has worn the line down
  float reach = smoothstep(-0.03, 0.05, t) * (1.0 - smoothstep(${BAY[0].toFixed(2)}, ${BAY[1].toFixed(2)}, t));
  float sent = now - t * 7.0;
  // As the map opens, the week's swells come in from the west behind this
  reach *= 1.0 - smoothstep(front.x - ${FRONT.toFixed(2)}, front.x, t);
  int slice = int(clamp((sent - range.x) / (range.y - range.x), 0.0, 0.9999) * ${BINS}.0);
  int first = int(texelFetch(index, ivec2(slice, 0), 0).r);

  // Lagoons and mudflats lie still
  reach *= smoothstep(0.3, 1.1, depth);

  // Low in deep water, standing up as the bottom rises
  float stand = mix(mix(0.62, 1.0, smoothstep(0.1, 0.8, t)) * f.a, 1.0, close);

  float line = 0.0, wash = 0.0;
  for (int k = -6; k < 6; k++) {
    int i = first + k;
    if (i < 0 || i >= count) continue;
    vec4 s = texelFetch(swells, ivec2(i, 0), 0);
    s.g = mix(s.g, 0.45 + 0.55 * s.g, close);
    // Pixels ahead of the line (toward shore) are positive
    float ahead = (s.r - sent) / 7.0 / grad;
    float hot = 0.0;
    for (int j = 0; j < ${LIT}; j++) if (s.a == lit[j].x) hot = max(hot, lit[j].y);
    float mine = s.b == focus ? focused : 0.0;
    float dim = mix(1.0, s.b == focus ? 1.0 : 0.13, focused);
    // Lines bunch up over a shoal; each stays a line, never a band
    float gap = min(
      i > 0 ? s.r - texelFetch(swells, ivec2(i - 1, 0), 0).r : 9.0,
      i < count - 1 ? texelFetch(swells, ivec2(i + 1, 0), 0).r - s.r : 9.0) / 7.0 / grad;
    float half_w = min((0.3 + 1.35 * s.g) * stand, max(0.3 + 0.35 * s.g, gap * 0.5 / fat - 0.5)) + max(0.5 * mine, 0.7 * hot);
    half_w *= fat;
    float a = 1.0 - smoothstep(half_w - soft, half_w + soft, abs(ahead));
    a *= mix(0.42 + 0.58 * s.g, 1.0, hot);
    line = max(line, a * dim);
    // The back of the swell, seaward of its crest
    float back = -ahead;
    if (back > 0.0) wash = max(wash, (0.03 + 0.15 * s.g) * exp(-back / ((2.0 + 13.0 * s.g) * far_off)) * stand * dim);
  }

  // Light runs in along the swell at the buoy's own period
  float beat = mix(pow(0.5 + 0.5 * cos(6.28318 * (clock / period - t * 3.2) + drift * 0.25), 3.0), 0.55, close);
  line *= mix(mix(0.74, 1.12, beat), 1.0, focused);
  wash *= mix(0.7, 1.5, beat) * haze;

  vec3 c = ramp(clamp(mix(t, share.y, close), 0.0, 1.0));
  float alpha = min(1.0, max(line * lines, wash)) * reach * quiet * near_look.y;
  vec4 water = vec4(c * alpha, alpha);

  // Shoal water carries a tint, stepped at three and six fathoms like a printed chart
  float step3 = 1.0 - smoothstep(5.2, 5.8, depth);
  float step6 = 1.0 - smoothstep(10.6, 11.4, depth);
  float shoal = (0.5 * step3 + 0.5 * step6) * tint;
  shoal *= 1.0 - smoothstep(front.y - ${(2 * FRONT).toFixed(2)}, front.y, min(t, ${BAY[1].toFixed(2)}));
  vec4 floorTint = vec4(shallows * shoal, shoal);

  // White water where swells have just come ashore
  float edge = (1.0 - smoothstep(0.5, 3.5 + 3.0 * beat, depth)) * smoothstep(0.85, 0.97, t) * (1.0 - smoothstep(1.02, 1.12, t));
  float foam = edge * swash * smoothstep(0.3, 0.9, depth) * (1.0 - smoothstep(front.x - ${FRONT.toFixed(2)}, front.x, t));
  water = mix(water, vec4(near, 1.0), foam * 0.75);

  // Nor is it under the land, which is the last to come up
  floorTint *= min(1.0 - close, 1.0 - smoothstep(1.2, 4.5, zoom));
  color = water + floorTint * (1.0 - water.a);
}`;

type RGB = [number, number, number];

export interface Ink {
  far: RGB;
  mid: RGB;
  near: RGB;
  shallows: RGB;
  haze: number;
  tint: number;
}

export interface Moment {
  /** ms */
  now: number;
  /** Seconds, for the drift */
  clock: number;
  /** Group to light, and how far the others have dimmed */
  focus: number;
  focused: number;
  /** Swell, brightness, swell, brightness, ... */
  lit: Float32Array;
  swash: number;
  ripple: Ripple;
  /** The part of the map in view. Only that much is drawn. */
  view: Rect;
  /** Whether to draw the lines, or only what the water does around them */
  lines: boolean;
  /** How far in the lines have come as the map opens, and the shoals. Infinite once they are all in. */
  front: [number, number];
  /** What it is seen through as the page opens. Null once the camera has stopped. */
  lens: Lens | null;
}

/** Draws the swell lines, once the shader is built. Null where WebGL 2 is missing. */
export async function createWater(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;

  const build = buildProgram(gl, VERTEX, FRAGMENT);
  await build.ready();
  const program = build.take();
  if (!program) return null;
  gl.bindVertexArray(gl.createVertexArray());

  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = Object.fromEntries(
    'size dpr grid now clock range count focus focused far mid near shallows haze tint clear swash period home ripple lines front lens near_look pane'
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

  const lamps = at('lit[0]');
  gl.enable(gl.SCISSOR_TEST);

  let epoch = 0;
  let ready = false;
  let sharp = 1;
  let held: Field | null = null;
  let drawn: WebGLSync | null = null;

  return {
    resize(w: number, h: number, dpr: number) {
      sharp = dpr;
      const [width, height] = [Math.round(w * dpr), Math.round(h * dpr)];
      // Setting even the same size again wipes it
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(u.size, w, h);
      gl.uniform1f(u.dpr, dpr);
    },
    setField(field: Field, clear: Rect[], period: number) {
      gl.uniform1f(u.period, period);
      if (field !== held) setFieldTexture(field.cols, field.rows, field.data);
      held = field;
      gl.uniform2f(u.grid, field.origin, field.cell);
      const rects = new Float32Array(16);
      clear.slice(0, 4).forEach((r, i) => rects.set([r.x, r.y, r.w, r.h], i * 4));
      gl.uniform4fv(u.clear, rects);
      ready = true;
    },
    /** Swells oldest first, with the group each belongs to and which one it is */
    setSwells(swells: Swell[], groups: number[], ids: number[]) {
      epoch = swells[0]?.at ?? 0;
      const days = swells.map((s) => (s.at - epoch) / DAY);
      const data = new Float32Array(Math.max(1, swells.length) * 4);
      swells.forEach((s, i) => data.set([days[i], (s.commits - 1) / 9, groups[i], ids[i]], i * 4));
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
    setInk({ far, mid, near, shallows, haze, tint }: Ink) {
      gl.uniform3f(u.far, ...far);
      gl.uniform3f(u.mid, ...mid);
      gl.uniform3f(u.near, ...near);
      gl.uniform3f(u.shallows, ...shallows);
      gl.uniform1f(u.haze, haze);
      gl.uniform1f(u.tint, tint);
    },
    draw({ now, clock, focus, focused, lit, swash, ripple, lines, front, view, lens }: Moment) {
      if (!ready) return;
      gl.uniform1f(u.now, (now - epoch) / DAY);
      gl.uniform1f(u.clock, clock);
      gl.uniform1f(u.focus, focus);
      gl.uniform1f(u.focused, focused);
      gl.uniform2fv(lamps, lit);
      gl.uniform1f(u.swash, swash);
      gl.uniform2f(u.home, ripple.x, ripple.y);
      gl.uniform3f(u.ripple, ripple.radius, ripple.width, ripple.height);
      gl.uniform1f(u.lines, lines ? 1 : 0);
      gl.uniform2f(u.front, Math.min(front[0], 99), Math.min(front[1], 99));
      gl.uniform3f(u.lens, lens?.x ?? 0, lens?.y ?? 0, lens?.zoom ?? 1);
      gl.uniform2f(u.near_look, lens?.close ?? 0, lens?.shown ?? 1);
      gl.uniform4f(u.pane, lens?.pane.x ?? 0, lens?.pane.y ?? 0, lens?.pane.w ?? 1, lens?.pane.h ?? 1);
      gl.scissor(
        Math.floor(view.x * sharp),
        Math.floor(canvas.height - (view.y + view.h) * sharp),
        Math.ceil(view.w * sharp),
        Math.ceil(view.h * sharp),
      );
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** Whether the graphics chip has caught up. The first picture takes it a while. */
    caughtUp(): boolean {
      drawn ??= gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!drawn) return true;
      const state = gl.clientWaitSync(drawn, gl.SYNC_FLUSH_COMMANDS_BIT, 0);
      if (state === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(drawn);
      drawn = null;
      return true;
    },
  };
}

export type Water = NonNullable<Awaited<ReturnType<typeof createWater>>>;
