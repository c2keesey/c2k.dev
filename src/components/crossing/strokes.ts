import { buildProgram } from '@/lib/gl';

/**
 * Draws moving lines: runs of points, each with its own width, color and glow, joined up.
 * Runs that overlap take the brighter of the two instead of adding up, as the swell lines
 * on the chart do, so a hundred of them can cross and still read as lines.
 */

const VERTEX = `#version 300 es
layout(location = 0) in vec4 a;       // x, y, half width, glow
layout(location = 1) in vec4 ca;
layout(location = 2) in vec4 b;
layout(location = 3) in vec4 cb;
uniform vec2 size;
uniform int run;                      // points in a run
out vec2 at;
out vec4 tint;
flat out float len;
flat out vec4 ends;                   // half width and glow at each end

const float HALO = 9.0;

void main() {
  // The last point of a run does not reach for the first of the next
  int nth = gl_InstanceID % run;
  if (run > 1 && nth == run - 1) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  vec2 far = run > 1 ? b.xy : a.xy;
  vec2 d = far - a.xy;
  len = length(d);
  vec2 along = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);
  bool end = gl_VertexID > 1;
  float pad = max(a.z, b.z) + 1.0 + HALO * step(0.002, max(a.w, b.w));
  // Room for a round end. Inside a run the next piece covers the join.
  float before = nth == 0 ? pad : min(pad, 2.0);
  float after = nth >= run - 2 ? pad : min(pad, 2.0);
  at = vec2(end ? len + after : -before, gl_VertexID % 2 == 0 ? -pad : pad);
  vec2 p = a.xy + along * at.x + across * at.y;
  tint = end && run > 1 ? cb : ca;
  ends = run > 1 ? vec4(a.zw, b.zw) : a.zwzw;
  gl_Position = vec4(p / size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
in vec4 tint;
flat in float len;
flat in vec4 ends;
out vec4 color;

void main() {
  float away = length(vec2(max(max(-at.x, at.x - len), 0.0), at.y));
  vec2 look = mix(ends.xy, ends.zw, clamp(at.x / max(len, 1e-4), 0.0, 1.0));
  float core = 1.0 - smoothstep(look.x - 0.5, look.x + 0.5, away);
  float off = max(0.0, away - look.x);
  float glow = look.y * exp(-off * off / 14.0);
  float alpha = max(core, glow) * tint.a;
  color = vec4(tint.rgb * alpha, alpha);
}`;

/** x, y, half width, glow, then color as bytes */
const STRIDE = 20;

export interface Runs {
  /** Four numbers a point: x, y, half width, glow */
  shape: Float32Array;
  /** Four bytes a point: r, g, b, a */
  color: Uint8ClampedArray;
  /** Points in each run. One makes every point a dot. */
  run: number;
}

const contextOf = (canvas: HTMLCanvasElement) => {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  return gl && !gl.isContextLost() ? gl : null;
};

/** Ready to draw at once, however long that takes */
export function createStrokes(canvas: HTMLCanvasElement) {
  const gl = contextOf(canvas);
  return gl && setUp(canvas, gl, buildProgram(gl, VERTEX, FRAGMENT));
}

/** The same, built in the background */
export async function prepareStrokes(canvas: HTMLCanvasElement) {
  const gl = contextOf(canvas);
  if (!gl) return null;
  const build = buildProgram(gl, VERTEX, FRAGMENT);
  await build.ready();
  return setUp(canvas, gl, build);
}

function setUp(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, build: ReturnType<typeof buildProgram>) {
  const program = build.take();
  if (!program) return null;
  const size = gl.getUniformLocation(program, 'size');
  const run = gl.getUniformLocation(program, 'run');

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.MAX);

  let bytes = new ArrayBuffer(0);
  let floats = new Float32Array(bytes);
  let words = new Uint32Array(bytes);

  return {
    resize(w: number, h: number, dpr: number) {
      const width = Math.round(w * dpr);
      const height = Math.round(h * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, w, h);
    },
    draw(all: Runs[]) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const total = all.reduce((n, r) => n + r.shape.length / 4, 0);
      if (total === 0) return;
      if (bytes.byteLength < (total + 1) * STRIDE) {
        bytes = new ArrayBuffer((total + 1) * STRIDE);
        floats = new Float32Array(bytes);
        words = new Uint32Array(bytes);
      }
      let at = 0;
      for (const { shape, color } of all) {
        const colors = new Uint32Array(color.buffer, color.byteOffset, color.length / 4);
        for (let i = 0; i < colors.length; i++, at += 5) {
          floats[at] = shape[i * 4];
          floats[at + 1] = shape[i * 4 + 1];
          floats[at + 2] = shape[i * 4 + 2];
          floats[at + 3] = shape[i * 4 + 3];
          words[at + 4] = colors[i];
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER, floats.subarray(0, (total + 1) * 5), gl.DYNAMIC_DRAW);
      let from = 0;
      for (const r of all) {
        const points = r.shape.length / 4;
        gl.uniform1i(run, r.run);
        const byte = from * STRIDE;
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE, byte);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, STRIDE, byte + 16);
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE, byte + STRIDE);
        gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, byte + STRIDE + 16);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, points);
        from += points;
      }
    },
    clear() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
  };
}

export type Strokes = NonNullable<ReturnType<typeof createStrokes>>;
