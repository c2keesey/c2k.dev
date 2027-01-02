import type { Start } from '../boot';

/** Told to the painter every frame on the way out */
export interface Shot {
  /** Where the spot on the beach is in the window, px */
  x: number;
  y: number;
  /** How much smaller everything is than it was, 1 and down */
  scale: number;
  /** How far down the beach the last wave has come, px as it was at first, and how much of its foam is left */
  front: number;
  foam: number;
  /** How solid the picture is */
  fade: number;
}

/** Where the picture starts, as shares of the window: the water's edge */
export const EDGE = 0.4;
/** How steeply the beach runs across the map at that spot, rising to the right */
export const TILT = -0.098;

/**
 * Ocean Beach from straight overhead at the end of the day, with C2K drawn in the sand and the
 * swash running up to it. The sea is at the top, as it is on the map.
 *
 * Runs in a worker (boot.ts), so it can use nothing from outside of itself.
 */
export function paintShore() {
  const scope = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((e: MessageEvent) => void) | null };
  const VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;
  const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 size; uniform float dpr, clock, warm, up, fade;
uniform vec3 shot;           // where the spot is in the window, and the scale
uniform vec2 last;           // the last wave: how far down it is, and its foam
uniform float run;           // how far up the beach a good one gets, px
uniform sampler2D sand;      // what is drawn in it: slope across and down, how deep
uniform vec4 box;            // where that is
uniform vec3 far, mid, near, paper, land, coast, shoal;
out vec4 color;

const float EVERY = 4.3;     // seconds between waves
const float RISE = 1.35;     // and how long one runs up
const float SLOPE = ${(-0.098).toFixed(3)};

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n + 7.1)); }
float noise(vec2 p) {
  vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1 + 3.7) + 0.15 * noise(p * 4.3 + 9.1); }
// The walls between bubbles: 0 on one, up to 1 inside. By how much nearer one middle is than the next, so they are round.
float cells(vec2 p) {
  vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = hash2(i + g);
    o = 0.5 + 0.42 * sin(clock * 0.5 + 6.2831 * o);
    float d = length(g + o - f);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return 1.0 - a / b;
}
vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0);
  return t < 0.6 ? mix(far, mid, smoothstep(0.0, 0.6, t)) : mix(mid, near, smoothstep(0.6, 1.0, t));
}
// Its edge comes up the beach in rounded tongues
float tongues(float x, float n) {
  float a = x / 74.0 + 2.4 * noise(vec2(x / 130.0, n * 3.1)) + n * 1.7, b = x / 31.0 + n * 2.9;
  return 15.0 * abs(sin(a)) + 4.5 * abs(sin(b)) + 26.0 * (noise(vec2(x / 190.0, n + 0.5)) - 0.5);
}
float reachOf(float n) { return run * (0.74 + 0.3 * hash(vec2(n, 4.2))); }
// How far down the beach wave n is, s seconds after it got to the water's edge
float edgeOf(float x, float n, float s) {
  float top = reachOf(n), v = 2.0 * top / RISE;
  float y = s < 0.0 ? v * s : v * s - 0.5 * v / RISE * s * s;
  return y + tongues(x, n) * mix(0.35, 1.0, smoothstep(-1.5, RISE, s));
}
// Foam: solid at the front, lace behind it, opening up as it ages
float foamOf(vec2 p, float behind, float age, float much) {
  if (much * 1.5 * exp(-behind / mix(105.0, 42.0, clamp(age, 0.0, 1.0))) < 0.03) return 0.0;
  vec2 q = p + 9.0 * vec2(noise(p / 26.0), noise(p / 24.0 + 5.0)) + 3.0 * vec2(noise(p / 7.0 + 2.0), noise(p / 7.5 + 8.0));
  float lace = cells(q / vec2(19.0, 16.0)), fine = cells(q / 7.4 + 11.0);
  // Thicker in places
  float thick = 0.55 + 0.9 * noise(p / vec2(58.0, 34.0) + 3.0);
  float trail = much * thick * exp(-behind / mix(105.0, 42.0, clamp(age, 0.0, 1.0)));
  float wall = 0.62 * trail;
  float f = (1.0 - smoothstep(wall * 0.5, wall + 0.05, lace)) * smoothstep(0.03, 0.25, trail);
  f = max(f, 0.75 * (1.0 - smoothstep(wall * 0.55, wall * 0.95 + 0.05, fine)) * smoothstep(0.2, 0.6, trail));
  float ragged = behind + 3.0 * (noise(p / 5.0) - 0.5);
  float lip = smoothstep(-0.6, 0.8, ragged) * (1.0 - smoothstep(1.5, 9.0 * much + 2.0, ragged));
  return clamp(max(f, lip * (0.35 + 0.65 * much)), 0.0, 1.0);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y) / dpr;
  float k = shot.z, near_ = smoothstep(0.12, 0.6, k);
  vec2 p = (px - shot.xy) / k;
  p = vec2(p.x + SLOPE * p.y, p.y - SLOPE * p.x);
  float share = px.y / size.y;

  // ── Sand ──
  vec3 ground = land;
  float wetTop = 0.0, letters = 0.0;
  if (k > 0.1) {
    vec2 q = (p - box.xy) / box.zw + 0.5;
    vec3 cut = vec3(0.0);
    if (p.y > last.x && all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) cut = texture(sand, q).rgb * vec3(2.0, 2.0, 1.0) - vec3(0.996, 0.996, 0.0);
    letters = cut.b;
    float e = 1.3;
    vec2 r = p / vec2(46.0, 15.0) + 1.3 * noise(p / 60.0);
    float h0 = fbm(r), hx = fbm(r + vec2(e / 46.0, 0.0)), hy = fbm(r + vec2(0.0, e / 15.0));
    vec2 tilt = 2.1 * vec2(hx - h0, hy - h0) ;
    float carved = dot(cut.rg, vec2(0.22, -0.97));
    tilt += 0.16 * (vec2(hash(floor(px * 1.4)), hash(floor(px * 1.4) + 9.0)) - 0.5);
    // The sun is low over the water
    float sun = dot(tilt, vec2(0.22, -0.97));
    float lit = max(0.0, -sun) + 1.5 * max(0.0, -carved), dark = min(1.0, max(0.0, sun) + 1.3 * max(0.0, carved));
    if (warm > 0.5) {
      ground = land * (0.97 + 0.07 * h0) - vec3(0.34, 0.37, 0.36) * dark * 0.9 + vec3(0.1, 0.07, 0.03) * lit;
      ground -= vec3(0.1, 0.12, 0.13) * letters;
    } else {
      ground = land * (1.2 + 0.7 * h0) + 0.05 * mix(far, mid, 0.5) + (0.62 * mix(near, mid, 0.3) + 0.14) * lit;
      ground *= 1.0 - 0.7 * dark - 0.5 * letters * (1.0 - min(1.0, lit * 2.0));
    }
    ground = mix(land, ground, near_);
  }

  // ── Water ──
  vec3 deep = warm > 0.5 ? mix(paper, shoal, 0.36 - 0.2 * share) : paper * 0.9 + mix(far, mid, share * 1.6) * 0.085;
  vec3 film = warm > 0.5 ? mix(land * 0.9, shoal, 0.42) : mix(land, mix(mid, near, 0.4), 0.13);
  vec3 foamColor = warm > 0.5 ? vec3(1.0) : mix(vec3(1.0, 0.95, 0.97), ramp(0.25 + share), 0.26);
  vec3 c = ground;

  float n0 = floor(clock / EVERY);
  float sea = 1.0 - smoothstep(-40.0, 4.0, p.y + 14.0 * noise(vec2(p.x / 60.0, clock * 0.2)));
  deep = mix(paper, deep, mix(0.35, 1.0, near_));
  c = mix(c, mix(film, deep, smoothstep(0.0, run, -p.y)), k > 0.1 ? sea : step(p.y, 0.0));
  if (k > 0.1) {
    // What is left of the ones before, drifting
    float old = smoothstep(0.42, 0.8, noise(p / vec2(95.0, 30.0) - vec2(0.0, clock * 0.22))) * (1.0 - smoothstep(run * 0.3, run * 1.5, -p.y));
    float web = 1.0 - smoothstep(0.1 * old, 0.1 + 0.3 * old, cells((p - vec2(0.0, clock * 8.0) + 9.0 * noise(p / 20.0)) / vec2(21.0, 15.0)));
    c = mix(c, foamColor, web * old * 0.42 * sea);
    float open = 0.0;
    for (int j = 2; j >= -1; j--) {
      float n = n0 - float(j), s = clock - n * EVERY;
      if (s > EVERY * 1.55) continue;
      float y = edgeOf(p.x, n, s), behind = y - p.y;
      float high = reachOf(n) + tongues(p.x, n);
      // Where it has been is dark until it dries, and it leaves a line where it turned
      float since = s - RISE;
      if (p.y < high && since > 0.0) {
        float wet = exp(-max(0.0, since - sqrt(max(0.0, 1.0 - p.y / high)) * RISE) / 2.2);
        c = mix(c, warm > 0.5 ? c * vec3(0.86, 0.87, 0.89) : c * 0.72 + film * 0.42, wet * (1.0 - open));
      }
      float mark = (1.0 - smoothstep(0.5, 1.5, abs(p.y - high))) * smoothstep(0.0, 0.5, since) * exp(-since / 2.6);
      c = mix(c, foamColor, mark * 0.4 * (1.0 - open));
      if (behind < -2.0) continue;
      float age = clamp(since / 1.9, 0.0, 1.0), left = 1.0 - smoothstep(RISE * 1.5, RISE * 2.5, s);
      float cover = smoothstep(-1.0, 1.0, behind) * left;
      c = mix(c, mix(film, deep, smoothstep(0.0, 150.0, behind) * 0.7), cover * mix(0.55, 0.9, smoothstep(0.0, 60.0, behind)));
      // What is under it bends the light a little
      float ripple = smoothstep(0.55, 0.95, noise(vec2(p.x / 34.0, (behind + 30.0 * s) / 7.0)));
      c += (warm > 0.5 ? vec3(0.05) : 0.1 * ramp(share)) * ripple * cover * exp(-behind / 90.0);
      float f = foamOf(p - vec2(0.0, 0.75 * y), max(behind, 0.0), age, s < 0.0 ? 0.95 : 1.0 - 0.75 * age) * left;
      c = mix(c, foamColor, f * (warm > 0.5 ? 1.0 : 0.9));
      if (warm > 0.5) c -= 0.16 * vec3(1.0, 0.7, 0.45) * smoothstep(-5.0, 0.0, behind) * (1.0 - smoothstep(0.0, 1.5, behind)) * left;
      open = max(open, cover);
    }
  }
  // Out past it the swell, always about as far apart however far up the camera is
  vec3 swell = deep;
  {
    float octave = max(0.0, -log2(k)), whole = floor(octave), part = octave - whole;
    float bend = 16.0 * sin(px.x / size.x * 4.0 + 0.5) / k;
    float u = (p.y + bend) / 128.0 - clock * 0.42, L = 128.0 * exp2(whole);
    float a = 0.0, glow = 0.0;
    for (int o = 0; o < 2; o++) {
      float w = u / exp2(whole + float(o)), f = fract(w), id = floor(w + 0.5);
      float d = min(f, 1.0 - f) * L * exp2(float(o)) * k;
      float weight = 0.4 + 0.6 * hash(vec2(id * exp2(whole + float(o)), 1.0));
      float on = o == 0 ? 1.0 - part : 1.0;
      a = max(a, on * weight * (1.0 - smoothstep(0.5 * weight, 0.9 + weight, d)));
      glow = max(glow, on * weight * exp(-fract(w) * L * exp2(float(o)) * k / 16.0) * 0.16);
      if (o == 0) glow *= 1.0;
    }
    float away = smoothstep(run * 0.5, run * 1.3, -p.y * mix(1.0, 2.5, 1.0 - near_));
    float glitter = smoothstep(0.66, 0.9, noise(p / vec2(30.0, 6.0) + vec2(0.0, -clock * 0.6))) * near_;
    vec3 ink = ramp(share * 0.9);
    swell = mix(swell, ink, min(1.0, 0.8 * a + glow) * away);
    swell += (warm > 0.5 ? vec3(-0.02) : 0.06 * ink) * glitter;
  }
  float out_ = k > 0.1 ? sea : 1.0 - smoothstep(-0.8, 0.8, p.y * k);
  // The breakers in front of it stay on top
  float rough = k > 0.1 ? smoothstep(run * 0.2, run * 1.25, -p.y + 30.0 * (noise(p / 50.0) - 0.5)) : 1.0;
  c = mix(c, swell, out_ * mix(1.0, rough * 0.55, near_));
  // The water's edge, as it is drawn on the map
  float shoreline = (1.0 - smoothstep(0.4, 1.6, abs(p.y * k + 2.5 * (noise(vec2(px.x / 9.0, 2.0)) - 0.5)))) * (1.0 - near_);
  c = mix(c, foamColor, shoreline * 0.6);

  // ── The last wave, over everything ──
  float behind = last.x + tongues(p.x, 3.0) * 1.6 - p.y;
  if (behind > -2.0 && last.y > 0.0) {
    float cover = smoothstep(-1.0, 1.0, behind);
    c = mix(c, mix(film, deep, 0.35), cover * 0.94 * smoothstep(0.0, 0.5, last.y));
    float f = foamOf(p - vec2(0.0, 0.8 * last.x), max(behind, 0.0) * 0.1, 0.0, 1.3 * last.y);
    // Too small to be told apart, it is only white
    f = mix(0.5 * last.y * exp(-max(behind, 0.0) / 1400.0), f, smoothstep(0.06, 0.3, k));
    c = mix(c, foamColor, f * smoothstep(0.0, 0.25, last.y) * (warm > 0.5 ? 1.0 : 0.92));
  }
  color = vec4(clamp(c, 0.0, 1.0), 1.0) * up * fade;
}`;

  /** C2K as it is drawn with a stick: the slope of the sand across and down, and how deep it is */
  const dig = () => {
    const [W, H] = [640, 272];
    const canvas = new OffscreenCanvas(W, H);
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, W, H);
    pen.strokeStyle = '#fff';
    pen.lineCap = pen.lineJoin = 'round';
    const strokes: [number, string][] = [
      [0, 'M73 19C60 0 13 0 11 50C10 99 58 104 76 79'],
      [96, 'M10 27C14 -3 71 -5 67 30C63 53 32 72 8 95C28 89 50 99 78 92'],
      [192, 'M13 2C10 34 14 70 11 99'],
      [192, 'M68 4C51 25 31 42 14 56C33 62 53 80 73 98'],
    ];
    const s = 2.1;
    for (const [x, d] of strokes) {
      pen.setTransform(s, 0, 0, s, 34 + x * s, 30);
      pen.lineWidth = 11;
      pen.stroke(new Path2D(d));
    }
    const pixels = pen.getImageData(0, 0, W, H).data;
    let depth = new Float32Array(W * H);
    for (let i = 0; i < depth.length; i++) depth[i] = pixels[i * 4] / 255;
    const blur = (from: Float32Array<ArrayBuffer>, r: number) => {
      let a = from;
      for (const [step, along, across] of [[1, W, H], [W, H, W]]) {
        const b = new Float32Array(W * H);
        for (let line = 0; line < across; line++) {
          const start = step === 1 ? line * W : line;
          let sum = 0;
          for (let i = -r; i < along + r; i++) {
            if (i + r < along) sum += a[start + (i + r) * step];
            if (i - r - 1 >= 0) sum -= a[start + (i - r - 1) * step];
            if (i >= 0 && i < along) b[start + i * step] = sum / (2 * r + 1);
          }
        }
        a = b;
      }
      return a;
    };
    depth = blur(blur(depth, 2), 2);
    // What was dug out lies along the sides
    const heap = blur(blur(depth, 6), 5);
    const height = depth.map((d, i) => -d + 0.85 * heap[i]);
    const out = new Uint8Array(W * H * 4);
    for (let i = 0; i < out.length; i++) out[i] = i % 4 === 2 ? 0 : 127;
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const put = (v: number) => Math.max(0, Math.min(255, 127.5 + 127.5 * v));
        out.set([put(3.2 * (height[i + 1] - height[i - 1])), put(3.2 * (height[i + W] - height[i - W])), 255 * depth[i], 255], i * 4);
      }
    return { W, H, out };
  };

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
    const parts = [compile(gl.VERTEX_SHADER, VERTEX), compile(gl.FRAGMENT_SHADER, FRAGMENT)];
    parts.forEach((part) => gl.attachShader(program, part));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(parts.map((part) => gl.getShaderInfoLog(part)).join('\n'));
      return scope.postMessage('failed');
    }
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    gl.viewport(0, 0, s.canvas.width, s.canvas.height);
    const at = (name: string) => gl.getUniformLocation(program, name);

    const art = dig();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, art.W, art.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, art.out);

    const wide = Math.min(w * 0.9, h * 0.95, 700);
    const tall = (wide * art.H) / art.W;
    const middle = h * 0.325;
    const TILT = -0.098;
    gl.uniform2f(at('size'), w, h);
    gl.uniform1f(at('dpr'), dpr);
    gl.uniform1f(at('warm'), s.warm ? 1 : 0);
    gl.uniform1f(at('run'), middle - tall * 0.42);
    // The beach leans, so straight down the window is not straight down the beach
    gl.uniform4f(at('box'), TILT * middle, middle, wide, tall);
    for (const [name, color] of [['far', 'swell-far'], ['mid', 'swell-mid'], ['near', 'swell-near'], ['paper', 'background'], ['land', 'chart-land'], ['coast', 'chart-coast'], ['shoal', 'chart-shoal']] as const)
      gl.uniform3f(at(name), ...s.ink[color]);
    const [clock, up, fade, shot, last] = ['clock', 'up', 'fade', 'shot', 'last'].map(at);

    const began = performance.timeOrigin + performance.now();
    let now: Shot = { x: w / 2, y: h * 0.4, scale: 1, front: -1e5, foam: 0, fade: 1 };
    const draw = () => {
      const time = performance.timeOrigin + performance.now();
      // One is on its way in as the page opens
      gl.uniform1f(clock, s.still ? 5.5 : 4.9 + (time - began) / 1000);
      gl.uniform1f(up, s.still ? 1 : Math.min(1, (time - began) / 450));
      gl.uniform1f(fade, now.fade);
      gl.uniform3f(shot, now.x, now.y, now.scale);
      gl.uniform2f(last, now.front, now.foam);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const tick = () => {
      draw();
      requestAnimationFrame(tick);
    };
    if (s.still) draw();
    else tick();
    scope.postMessage('drawn');
    return (m: Shot) => void (now = m);
  };

  let order: ((m: Shot) => void) | void;
  scope.onmessage = ({ data }: MessageEvent<Start | Shot>) => {
    if ('canvas' in data) order = run(data) as typeof order;
    else order?.(data);
  };
}
