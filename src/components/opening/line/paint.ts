import type { Start } from '../boot';

/** Told to the painter: the coast to become, then every frame where the camera is and how far along it is */
export type Order =
  | Start
  /** How far down the window the coast is, every `apart` px across it from `from` */
  | { coast: Float32Array; from: number; apart: number }
  | { ms: number; zoom: number; x: number; y: number };

/** How long it takes to become the coast, ms, and when it is done with that and gone */
export const SETTLE = 1500;
export const GONE = [1500, 2300];

/**
 * One line. It comes in as swell, is C2K for as long as the page needs, and goes on as swell.
 * Then it is pulled straight and lies down as the coast.
 *
 * Runs in a worker (boot.ts), so it can use nothing from outside of itself.
 */
export function paintLine() {
  const scope = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent) => void) | null };

  /** C2K without lifting the pen, 100 high and standing on the water. Where it has to go back, it goes back along itself. */
  const PEN: number[][] = [
    [14, 100, 30, 101, 44, 101], // in, under the C
    [58, 101, 69, 95, 76, 84],
    [69, 95, 58, 101, 44, 101], // and back along it
    [20, 101, 4, 80, 4, 50],
    [4, 20, 20, -1, 44, -1],
    [58, -1, 69, 6, 76, 17],
    [84, 30, 101, 42, 106, 26], // over to the 2
    [110, 8, 122, -1, 138, -1],
    [156, -1, 168, 10, 168, 27],
    [168, 52, 134, 66, 106, 98],
    [124, 101, 150, 100, 172, 100],
    [184, 100, 196, 101, 198, 90], // and up into the K
    [199, 60, 198, 30, 198, 0],
    [198, 20, 198, 42, 198, 62],
    [218, 44, 236, 22, 254, 0],
    [242, 15, 230, 30, 216, 45],
    [230, 62, 244, 82, 258, 97],
    [262, 101, 270, 100, 280, 100],
  ];
  const WIDE = 258;
  const JOIN = 6;

  /** Each piece of the line is a box with room for its light. `at` is a point, and how strong the line is there. */
  const VERTEX = `#version 300 es
in vec3 a, b;
uniform vec2 size;
uniform float room;
uniform vec3 dot_;   // the pen: where it is and how strong, in place of a piece
uniform bool pen;
out vec2 p;
flat out vec3 from, to;
void main() {
  from = pen ? dot_ : a; to = pen ? dot_ : b;
  vec2 along = to.xy - from.xy;
  along = length(along) > 0.001 ? normalize(along) : vec2(1.0, 0.0);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  p = mix(from.xy, to.xy, corner.x * 0.5 + 0.5) + room * (corner.x * along + corner.y * vec2(-along.y, along.x));
  gl_Position = vec4(p / size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
  const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float dpr, half_, glow, reach;
uniform vec3 far, mid, near, white;
uniform bool pen;
in vec2 p;
flat in vec3 from, to;
out vec4 color;
void main() {
  vec2 d = to.xy - from.xy, q = p - from.xy;
  float t = clamp(dot(q, d) / max(dot(d, d), 1e-6), 0.0, 1.0);
  float off = length(q - t * d), strong = mix(from.z, to.z, t);
  float u = clamp(p.x / size.x * 1.08 - 0.04, 0.0, 1.0);
  vec3 c = pen ? white : u < 0.5 ? mix(far, mid, u * 2.0) : mix(mid, near, u * 2.0 - 1.0);
  float line = 1.0 - smoothstep(half_ - 0.5 / dpr, half_ + 0.5 / dpr, off);
  float fall = max(0.0, 1.0 - off / (reach * 3.2));
  float light = glow * exp(-off / reach) * fall * fall;
  float alpha = max(line, light) * strong;
  color = vec4(c * alpha, alpha);
}`;

  const run = (s: Start) => {
    const gl = s.canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return scope.postMessage('failed');
    const { w, h, dpr } = s;
    s.canvas.width = Math.round(w * dpr);
    s.canvas.height = Math.round(h * dpr);
    const compile = (kind: number, code: string) => {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram();
    const shaders = [compile(gl.VERTEX_SHADER, VERTEX), compile(gl.FRAGMENT_SHADER, FRAGMENT)];
    shaders.forEach((shader) => gl.attachShader(program, shader));
    ['a', 'b'].forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(shaders.map((shader) => gl.getShaderInfoLog(shader)).join('\n'));
      return scope.postMessage('failed');
    }
    gl.useProgram(program);
    gl.viewport(0, 0, s.canvas.width, s.canvas.height);
    gl.enable(gl.BLEND);
    const u = (name: string) => gl.getUniformLocation(program, name);

    // ── The line at rest, as points the same way apart ──
    const size = Math.min((w * 0.7) / WIDE, (h * 0.34) / 100, 2.3);
    const left = (w - WIDE * size) / 2;
    const level = h * 0.5 + 50 * size;
    const raw: number[][] = [[-40, level]];
    for (let x = -40; x < left - 4; x += 4) raw.push([x, level]);
    let [px, py] = [left, level];
    /** The stretch between the C and the 2, which is not part of either */
    const join = [0, 0];
    for (const c of PEN) {
      if (c === PEN[JOIN]) join[0] = raw.length - 1;
      if (c === PEN[JOIN + 1]) join[1] = raw.length - 1;
      const [x1, y1, x2, y2, x3, y3] = c.map((v, i) => (i % 2 ? level - 100 * size + v * size : left + v * size));
      for (let i = 1; i <= 24; i++) {
        const t = i / 24, u = 1 - t;
        raw.push([u ** 3 * px + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * py + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3]);
      }
      [px, py] = [x3, y3];
    }
    for (let x = px + 4; x < w + 44; x += 4) raw.push([x, level]);
    const far = [0];
    for (let i = 1; i < raw.length; i++) far.push(far[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const long = far.at(-1)!;
    const N = Math.round(Math.min(900, long / 3));
    const [a0, a1] = join.map((i) => Math.round((far[i] / long) * (N - 1)));
    const X = new Float32Array(N), Y = new Float32Array(N);
    for (let i = 0, j = 1; i < N; i++) {
      const at = (i / (N - 1)) * long;
      while (j < raw.length - 1 && far[j] < at) j++;
      const t = (at - far[j - 1]) / Math.max(1e-6, far[j] - far[j - 1]);
      X[i] = raw[j - 1][0] + (raw[j][0] - raw[j - 1][0]) * t;
      Y[i] = raw[j - 1][1] + (raw[j][1] - raw[j - 1][1]) * t;
    }

    // ── How it moves ──
    const ramp = (a: number, b: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const tall = Math.min(30, h * 0.032);
    const long1 = Math.max(300, w * 0.42);
    /** How high the swell is at x. Higher away from the letters, which have to be read. */
    const swell = (x: number, t: number) => {
      const off = ramp(0, 130, Math.max(left - x, x - (left + WIDE * size)));
      // They come in sets
      const set = 0.62 + 0.38 * Math.sin(x / 420 - t * 0.55);
      const a = (x / long1) * 6.2832 - t * 1.75;
      return -tall * set * (0.62 + 0.38 * off) * (Math.sin(a) + 0.24 * Math.sin(2 * a + 0.5) + 0.2 * Math.sin(a * 2.7 - t * 0.9));
    };

    const LINE = w < 700 ? 3 : 3.6;
    const REACH = 7;
    gl.uniform2f(u('size'), w, h);
    gl.uniform1f(u('dpr'), dpr);
    for (const [name, color] of [['far', 'swell-far'], ['mid', 'swell-mid'], ['near', 'swell-near']] as const) gl.uniform3f(u(name), ...s.ink[color]);
    gl.uniform3f(u('white'), ...(s.warm ? s.ink.text : ([1, 1, 1] as [number, number, number])));
    const [pen, dot_, half, glow, reach, room] = ['pen', 'dot_', 'half_', 'glow', 'reach', 'room'].map(u);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, N * 12, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 12, 12 * i);
      gl.vertexAttribDivisor(i, 1);
    }

    const began = performance.timeOrigin + performance.now();
    /** How long the pen takes, s. It is quick over the water and slower in the letters. */
    const WRITE = 1.5;
    let coast: { coast: Float32Array; from: number; apart: number } | null = null;
    let now = { ms: -1, zoom: 1, x: 0, y: 0 };
    const at = new Float32Array(N * 3);
    const shore = (x: number) => {
      const { coast: down, from, apart } = coast!;
      const i = Math.max(0, Math.min(down.length - 1.001, (x - from) / apart));
      const j = Math.floor(i);
      return down[j] + (down[j + 1] - down[j]) * (i - j);
    };
    const draw = () => {
      const t = s.still ? 4 : (performance.timeOrigin + performance.now() - began) / 1000;
      const wrote = s.still ? 1 : Math.min(1, t / WRITE);
      const done = wrote < 1 ? 0.5 - 0.5 * Math.cos(Math.PI * wrote ** 0.9) : 1;
      const last = Math.max(1, Math.floor(done * (N - 1)));
      const landing = coast && now.ms >= 0;
      const thin = landing ? 0.38 + 0.62 * ramp(200, 800, now.ms) : 0.38;
      for (let i = 0; i < N; i++) {
        let x = X[i], y = Y[i] + swell(X[i], t);
        if (landing) {
          // The ends are down first, and then it is drawn out of the letters
          const u = i / (N - 1);
          const wait = 480 * (1 - Math.abs(2 * u - 1)) ** 1.2;
          const on = Math.max(0, Math.min(1, (now.ms - wait) / (1500 - 480)));
          const e = on < 0.5 ? 4 * on ** 3 : 1 - (2 - 2 * on) ** 3 / 2;
          // Where that place on the coast is in the window, with the camera on its way out
          const tx = -20 + u * (w + 40);
          const ty = now.y + (shore(now.x + (tx - now.x) / now.zoom) - now.y) * now.zoom;
          x += (tx - x) * e;
          y += (ty - y) * e;
        }
        at[3 * i] = x;
        at[3 * i + 1] = y;
        at[3 * i + 2] = i > a0 && i < a1 ? thin : 1;
      }
      const settled = landing ? ramp(700, 1500, now.ms) : 0;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      // The brightest piece counts wherever they meet, so it is one line and not a chain
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, at);
      gl.uniform1i(pen, 0);
      gl.uniform1f(half, (LINE + (1.3 - LINE) * settled) / 2);
      gl.uniform1f(glow, s.warm ? 0 : 0.34 * (1 - settled));
      gl.uniform1f(reach, REACH);
      gl.uniform1f(room, s.warm ? LINE : REACH * 3.2);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, last);

      // ── The pen, and after it whatever rides along ──
      const dot = (i: number, r: number, a: number) => {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(pen, 1);
        gl.uniform3f(dot_, at[3 * i], at[3 * i + 1], a);
        gl.uniform1f(half, r);
        gl.uniform1f(glow, s.warm ? 0 : 0.5);
        gl.uniform1f(reach, r * 2.1);
        gl.uniform1f(room, r * 6.8);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      };
      if (s.still) return;
      if (wrote < 1) dot(last, LINE * 1.35, 1);
      else {
        const round = ((t - WRITE) % 3.6) / 2.6;
        if (round > 0.06 && round < 1) dot(Math.floor((0.5 - 0.5 * Math.cos(Math.PI * round)) * (N - 1)), LINE * 1.1, (landing ? 1 - ramp(0, 300, now.ms) : 1) * ramp(0.06, 0.12, round));
      }
    };
    const tick = () => {
      draw();
      requestAnimationFrame(tick);
    };
    if (s.still) draw();
    else tick();
    scope.postMessage('drawn');
    return (m: Order) => {
      if ('coast' in m) coast = m;
      else if ('ms' in m) now = m;
    };
  };

  let order: ((m: Order) => void) | void;
  scope.onmessage = ({ data }: MessageEvent<Order>) => {
    if ('canvas' in data) order = run(data);
    else order?.(data);
  };
}
