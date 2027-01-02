import type { Start } from '../boot';

/** A swell as it is written out */
export interface Entry {
  text: string;
  /** ms */
  at: number;
}

/** One of the map's own swell lines, for the type to go to */
export interface Course {
  /** How many lines, and how many places along each */
  count: number;
  steps: number;
  /** Where the first place is on the map, px, and how far apart they are */
  from: number;
  apart: number;
  /** For each place along each line: how far down the map it is, and how fast it is moving down, px/s */
  down: Float32Array;
  /** For each line: the row of type that becomes it or -1, which text it has, its weight, and how far along it is */
  lines: Float32Array;
  /** What the lines say */
  texts: string[];
}

/** Told to the painter */
export type Order =
  | Start
  | { font: string }
  /** What the sea is made of */
  | { entries: Entry[] }
  /** The map is ready: which lines there are, and where on the map the camera starts */
  | { course: Course; x: number; y: number; zoom: number; left: number; top: number }
  /** Where things are in the zoom */
  | { ms: number; zoom: number; steer: number; clear: number; fade: number };

/**
 * A sea of type. Every swell that goes through it decodes the rows it passes, and behind it they
 * can be read: each is somebody's work, by its project, its commits and its day. Seen from
 * further up, a row of type is a line, and the lines are the map's.
 *
 * Runs in a worker (boot.ts), so it can use nothing from outside of itself.
 */
export function paintPrint() {
  const scope = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent) => void) | null };
  const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform vec2 size; uniform vec2 cell; uniform ivec2 grid; uniform float clock, still;
uniform vec3 far, mid, near, paper, ink; uniform float warm;
float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0);
  return t < 0.6 ? mix(far, mid, smoothstep(0.0, 0.6, t)) : mix(mid, near, smoothstep(0.6, 1.0, t));
}`;
  const VERTEX = `${COMMON}
uniform usampler2D words;    // what each row says, and how long that is in its first place
uniform sampler2D down;      // the map's lines: how far down, and how fast
uniform sampler2D lines;     // row, text, weight, how far along
uniform int mode;            // 0 the sea, 1 the map's lines, 2 the ground C2K stands on
uniform ivec2 reach;         // the first place along a line, and how many
uniform vec2 along;          // where the lines start on the map, and how far apart their places are
uniform vec3 spot;           // what the camera pulls back from, and how close it starts
uniform vec2 corner;         // the window on the map
uniform float zoom, steer, gone, sweep, since, known;
uniform uint adopted[128];
uniform sampler2D name; uniform vec4 box; // C2K, and where it is in the window
out vec2 uv; out vec2 page; flat out vec4 tint; flat out float mark;

const float TRIP = 3.4;
// How a swell bends across the window
float bend(float x) { float u = x / size.x; return max(18.0, 0.028 * size.x) * (sin(u * 3.6 + 0.6) + 0.35 * sin(u * 8.5 + 2.0)); }
// How long ago a swell went by here, s, and how high it was
vec2 passed(vec2 p) {
  float gap = max(size.y * 0.43, 300.0);
  float t = clock / TRIP - (p.y + bend(p.x)) / gap + 1.3;
  float n = floor(t);
  return vec2(fract(t) * TRIP, 0.55 + 0.45 * hash(n + 3.0));
}
float letter(int text, int i) {
  uint n = texelFetch(words, ivec2(0, text), 0).r;
  return n == 0u ? 13.0 : float(texelFetch(words, ivec2(1 + int(uint(i + 4096) % n), text), 0).r);
}
// Where a letter of the sea is, and how it looks: size, strength
void sea(int row, int col, out vec2 at, out vec2 look, out float char) {
  at = (vec2(col, row) + 0.5) * cell;
  vec2 wave = passed(at);
  float ago = wave.x, high = wave.y;
  // The last one takes everything with it
  float last = sweep - at.y - bend(at.x);
  if (last > 0.0) { ago = min(ago, last / 480.0); high = 0.9; }
  float r = hash2(vec2(col, row) + 0.37), slot = floor(clock * 16.0 + r * 7.0);
  float front = smoothstep(TRIP - 0.22, TRIP, ago);
  float bright = high * max(exp(-ago / 0.85), front * front);
  // The water goes round and comes back
  float turn = 6.28318 * ago / TRIP;
  at.y += cell.y * 0.85 * high * sin(turn) * exp(-ago * 0.45);
  float resolved = 0.1 + 0.75 * r;
  float noise = 96.0 - 64.0 * hash2(vec2(r * 91.0, slot));
  char = known > 0.5 || still > 0.5 ? letter(row % 64, col) : 13.0;
  if (still < 0.5 && (ago < resolved || ago > TRIP - 0.16)) char = noise;
  look = vec2(1.0 + 0.3 * bright * bright, mix(char == 13.0 ? 0.1 : 0.19, 1.0, bright));
  if (still > 0.5) look = vec2(1.0, 0.42);
}
void main() {
  vec2 quad = vec2(gl_VertexID & 1, gl_VertexID >> 1) - 0.5;
  vec2 at, look; float char, shade, lean = 0.0; vec3 color;
  mark = 0.0;
  if (mode == 2) {
    page = box.xy + (quad + 0.5) * box.zw;
    mark = 2.0;
    gl_Position = vec4(page / size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
    return;
  }
  if (mode == 0) {
    int row = gl_InstanceID / grid.x, col = gl_InstanceID % grid.x;
    sea(row, col, at, look, char);
    if (adopted[row] == 1u && gone > 0.0) look.y = 0.0;
    float r = hash2(vec2(row, col) * 1.7);
    float leave = smoothstep(r * 0.7, r * 0.7 + 0.3, gone);
    if (leave > 0.0 && leave < 1.0) char = 13.0;
    look.y *= 1.0 - leave;
    // Inside C2K it never settles, and there are no gaps
    vec2 q = (at - box.xy) / box.zw;
    if (leave == 0.0 && sweep < at.y && texture(name, clamp(q, 0.0, 1.0)).r > 0.3) char = 96.0 - 63.0 * hash2(vec2(r * 77.0, floor(clock * (1.5 + 5.0 * r) + r * 9.0)));
    color = ramp(at.y / size.y);
    mark = 1.0;
  } else {
    int line = gl_InstanceID / reach.y, k = reach.x + gl_InstanceID % reach.y;
    vec4 info = texelFetch(lines, ivec2(line, 0), 0);
    float there = (float(k) + 0.5) * cell.x;
    vec2 m = vec2(spot.x + (there - (spot.x - corner.x)) / spot.z, 0.0);
    float place = clamp((m.x - along.x) / along.y, 0.0, float(textureSize(down, 0).x) - 1.001);
    vec2 a = texelFetch(down, ivec2(int(place), line), 0).rg, b = texelFetch(down, ivec2(int(place) + 1, line), 0).rg;
    vec2 d = mix(a, b, fract(place));
    m.y = d.x + d.y * since;
    bool lost = a.x < -900.0 || b.x < -900.0;
    vec2 real = spot.xy - corner + (m - spot.xy) * zoom;
    lean = atan(b.x - a.x, along.y);
    float wide = 0.5 + 0.5 * info.z;
    vec2 realLook = vec2(zoom / spot.z * 1.25, 0.5 + 0.5 * info.z);
    vec3 realColor = ramp(info.w);
    int row = int(info.x);
    float r = hash2(vec2(k, line) + 0.11), slot = floor(clock * 18.0 + r * 5.0);
    char = letter(64 + int(info.y), k);
    if (steer < 0.25 + 0.75 * r) char = 96.0 - 64.0 * hash2(vec2(r * 57.0, slot));
    if (row >= 0 && k >= 0 && k < grid.x) {
      vec2 from, fromLook; float was;
      sea(row, k, from, fromLook, was);
      // Each letter goes when it likes, near enough
      float go = smoothstep(0.35 * r, 0.65 + 0.35 * r, steer);
      if (steer <= 0.0) char = was;
      at = mix(from, real, go); look = mix(fromLook, realLook, go); lean *= go;
      color = mix(ramp(from.y / size.y), realColor, go);
    } else { at = real; look = realLook; color = realColor; look.y *= smoothstep(0.5, 1.0, steer); }
    if (lost) look.y = 0.0;
  }
  float c = cos(lean), s = sin(lean);
  // A letter's box is a third taller than its row
  vec2 off = quad * vec2(cell.x / 0.6, cell.x / 0.6 * 1.5) * look.x;
  at += vec2(c * off.x - s * off.y, s * off.x + c * off.y);
  page = at;
  int i = int(char) - 32 + (char < 32.0 ? 32 : 0);
  // The dash is in the place of the space, which is never drawn
  if (int(char) == 32) look.y = 0.0;
  if (int(char) == 13) i = 0;
  uv = (vec2(i % 16, i / 16) + quad + 0.5) / vec2(16.0, 6.0);
  tint = vec4(color, look.y);
  gl_Position = look.y <= 0.004 ? vec4(2.0) : vec4(at / size * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
  const FRAGMENT = `${COMMON}
uniform sampler2D type, name; uniform vec4 box; uniform float up, sweep, fade;
in vec2 uv; in vec2 page; flat in vec4 tint; flat in float mark;
out vec4 color;
void main() {
  float a = texture(type, uv).r;
  vec3 c = tint.rgb; float strong = tint.a;
  if (mark > 0.5) {
    // C2K stands in it, always lit
    vec2 q = (page - box.xy) / box.zw;
    float in_ = q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ? texture(name, q).r : 0.0;
    in_ *= 1.0 - smoothstep(-20.0, 30.0, sweep - page.y);
    vec3 lit = mix(ramp(q.x), warm > 0.5 ? ink : vec3(1.0), warm > 0.5 ? 0.0 : 0.16);
    c = mix(c, lit, in_);
    strong = mix(strong * (1.0 - 0.45 * in_), 1.0, in_);
    a = mark > 1.5 ? 0.17 * in_ : mix(a, min(1.0, a * 1.9), in_);
  }
  a *= strong * up * fade;
  color = vec4(c * a, a);
}`;

  const COLS = 128;
  const run = async (s: Start, font: string) => {
    const gl = s.canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return scope.postMessage('failed');
    const { w, h, dpr } = s;
    s.canvas.width = Math.round(w * dpr);
    s.canvas.height = Math.round(h * dpr);

    // Under way before anything else, since it takes the longest
    const compile = (kind: number, code: string) => {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram();
    const parts = [compile(gl.VERTEX_SHADER, VERTEX), compile(gl.FRAGMENT_SHADER, FRAGMENT)];
    parts.forEach((part) => gl.attachShader(program, part));
    gl.linkProgram(program);

    // ── The type ──
    const face = new FontFace('Print', `url(${font})`);
    try {
      await face.load();
      (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
    } catch {
      // Whatever is there will do
    }
    const [CW, CH] = [48, 72];
    const sheet = new OffscreenCanvas(CW * 16, CH * 6);
    const pen = sheet.getContext('2d')!;
    pen.font = `500 ${CW}px Print, ui-monospace, Menlo, monospace`;
    pen.textAlign = 'center';
    pen.fillStyle = '#fff';
    for (let i = 0; i < 95; i++) pen.fillText(i ? String.fromCharCode(32 + i) : '–', (i % 16 + 0.5) * CW, (Math.floor(i / 16) + 0.74) * CH);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(parts.map((part) => gl.getShaderInfoLog(part)).join('\n'), gl.getProgramInfoLog(program));
      return scope.postMessage('failed');
    }
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.viewport(0, 0, s.canvas.width, s.canvas.height);
    const places = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name)!;
    };
    const texture = (unit: number, name: string, filter: number) => {
      const made = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, made);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, key, value);
      gl.uniform1i(at(name), unit);
      return () => gl.activeTexture(gl.TEXTURE0 + unit);
    };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    texture(0, 'type', gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.generateMipmap(gl.TEXTURE_2D);

    // ── How big it is set ──
    const narrow = Math.min(w, h) < 500;
    const cols = Math.ceil(w / (narrow ? 6.6 : 8.4));
    const cell = [w / cols, narrow ? 13.4 : 16.6];
    const rows = Math.min(128, Math.ceil(h / cell[1]) + 1);

    // ── C2K, as a picture to light the type with ──
    const wide = Math.min(w * 0.92, h * 0.95, 760);
    const tall = wide * 0.43;
    const mark = new OffscreenCanvas(1024, 440);
    const brush = mark.getContext('2d')!;
    brush.fillStyle = '#fff';
    const GLYPHS: [number, string][] = [
      [0, 'M390 12Q230 12 134 -90Q39 -193 39 -365Q39 -535 137 -639Q235 -743 396 -743Q526 -743 615 -673Q704 -603 723 -485H588Q569 -549 518 -584Q466 -620 393 -620Q292 -620 232 -552Q173 -483 173 -366Q173 -250 233 -180Q293 -111 393 -111Q467 -111 520 -147Q574 -183 592 -244H725Q704 -129 612 -58Q520 12 390 12Z'],
      [759, 'M553 -1 46 0V-96L285 -298Q360 -362 388 -405Q417 -448 417 -500Q417 -562 385 -596Q353 -630 295 -630Q235 -630 200 -590Q165 -550 164 -480H37Q38 -600 108 -672Q179 -744 295 -744Q412 -744 480 -681Q548 -618 548 -507Q548 -433 508 -370Q468 -308 381 -233L249 -120H553Z'],
      [1348, 'M209 -731V-347L505 -731H656L414 -419L659 0H511L330 -311L209 -156V0H81V-731Z'],
    ];
    const scale = 1024 / 2022;
    for (const [x, d] of GLYPHS) {
      brush.setTransform(scale, 0, 0, scale, x * scale, 440 - 20 * scale - 18);
      const path = new Path2D(d);
      brush.fill(path);
      // Heavier than it is set elsewhere, to hold its shape in type
      brush.lineWidth = 34;
      brush.strokeStyle = '#fff';
      brush.lineJoin = 'round';
      brush.stroke(path);
    }
    texture(1, 'name', gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mark);

    // ── What it says: 64 rows for the sea, and as many for the map's lines ──
    const toWords = texture(2, 'words', gl.NEAREST);
    const ROWS = 320;
    const words = new Uint8Array(COLS * ROWS);
    const write = (row: number, text: string) => {
      const clean = [...text].map((c) => (c >= ' ' && c <= '~' ? c.charCodeAt(0) : 45)).slice(0, COLS - 1);
      words.fill(0, row * COLS, (row + 1) * COLS);
      words[row * COLS] = clean.length;
      words.set(clean, row * COLS + 1);
    };
    const send = () => {
      toWords();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, COLS, ROWS, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, words);
    };
    send();
    const toDown = texture(3, 'down', gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, 1, 1, 0, gl.RG, gl.FLOAT, new Float32Array(2));
    const toLines = texture(4, 'lines', gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));

    gl.uniform2f(at('size'), w, h);
    gl.uniform2f(at('cell'), cell[0], cell[1]);
    gl.uniform2i(at('grid'), cols, rows);
    gl.uniform4f(at('box'), (w - wide) / 2, h * 0.48 - tall / 2, wide, tall);
    for (const [name, color] of [['far', 'swell-far'], ['mid', 'swell-mid'], ['near', 'swell-near'], ['paper', 'background'], ['ink', 'text']] as const)
      gl.uniform3f(at(name), ...s.ink[color]);
    gl.uniform1f(at('warm'), s.warm ? 1 : 0);
    gl.uniform1f(at('still'), s.still ? 1 : 0);
    gl.uniform1f(at('known'), 0);

    const began = performance.timeOrigin + performance.now();
    let way: { course: Course; zoom: number; at: number } | null = null;
    /** What the camera pulls back from, in the window */
    let pivot = 0;
    let now = { ms: 0, zoom: 1, steer: 0, clear: 0, fade: 1 };
    const draw = () => {
      const time = performance.timeOrigin + performance.now();
      gl.uniform1f(at('clock'), (time - s.born) / 1000);
      gl.uniform1f(at('up'), Math.min(1, (time - began) / 500));
      gl.uniform1f(at('sweep'), way ? now.clear * (h * 1.25) - 60 : -1e5);
      gl.uniform1f(at('gone'), way ? now.steer : 0);
      gl.uniform1f(at('fade'), now.fade);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (now.steer < 1) {
        gl.uniform1i(at('mode'), 2);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.uniform1i(at('mode'), 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cols * rows);
      }
      if (way && now.steer > 0) {
        gl.uniform1i(at('mode'), 1);
        gl.uniform1f(at('zoom'), now.zoom);
        gl.uniform1f(at('steer'), now.steer);
        gl.uniform1f(at('since'), (time - way.at) / 1000);
        // Only as far along them as the camera can see
        const grown = (way.zoom / now.zoom) * 1.06;
        const left = Math.floor((pivot - pivot * grown) / cell[0]) - 2;
        const right = Math.ceil((pivot + (w - pivot) * grown) / cell[0]) + 2;
        gl.uniform2i(at('reach'), left, right - left);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (right - left) * way.course.count);
      }
    };
    const tick = () => {
      draw();
      requestAnimationFrame(tick);
    };

    orders = (m) => {
      if ('entries' in m) {
        for (let row = 0; row < 64; row++) {
          const entry = m.entries[row];
          if (entry) write(row, entry.text);
        }
        send();
        gl.uniform1f(at('known'), m.entries.length ? 1 : 0);
        if (s.still) draw();
      } else if ('course' in m) {
        const { course } = m;
        course.texts.slice(0, ROWS - 64).forEach((text, i) => write(64 + i, text));
        send();
        toDown();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, course.steps, course.count, 0, gl.RG, gl.FLOAT, course.down);
        toLines();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, course.count, 1, 0, gl.RGBA, gl.FLOAT, course.lines);
        const taken = new Uint32Array(128);
        for (let i = 0; i < course.count; i++) if (course.lines[i * 4] >= 0) taken[course.lines[i * 4]] = 1;
        gl.uniform1uiv(at('adopted[0]'), taken);
        gl.uniform2f(at('along'), course.from, course.apart);
        gl.uniform3f(at('spot'), m.x, m.y, m.zoom);
        gl.uniform2f(at('corner'), m.left, m.top);
        pivot = m.x - m.left;
        way = { course, zoom: m.zoom, at: performance.timeOrigin + performance.now() };
      } else if ('ms' in m) now = m;
    };
    waiting.forEach(orders);
    if (s.still) draw();
    else tick();
    scope.postMessage('drawn');
  };

  let begin: Start | null = null;
  let orders: ((m: Order) => void) | null = null;
  const waiting: Order[] = [];
  scope.onmessage = ({ data }: MessageEvent<Order>) => {
    if ('canvas' in data) begin = data;
    else if ('font' in data) void run(begin!, data.font);
    else if (orders) orders(data);
    else waiting.push(data);
  };
}
