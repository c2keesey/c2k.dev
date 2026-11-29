/**
 * The sea's surface, in WebGL2: a projected grid (one vertex every few screen pixels,
 * cast onto the water plane from the same camera the overlay uses), displaced by the
 * ambient swell, the week's push swells and the 22 project trains, then lit by the real
 * sun or moon: Fresnel reflection of the sky, a glitter path, light through the backs
 * of the crests, foam on the whitecap weeks, and fog with distance.
 *
 * The overlay canvas draws the instruments (crest lines, names, axes) on top of this.
 * If WebGL2 isn't available the overlay draws the water as lines, as before.
 */
import type { Palette, RGB } from '@/lib/sky';
import type { Field } from '@/lib/swells';
import type { Cam, Slot } from './world';

const MAX_TRAINS = 22;
const MAX_PUSH = 40;

const VERT = /* glsl */ `#version 300 es
precision highp float;
in vec2 a_grid;
uniform vec2 u_res;
uniform vec4 u_cam;      // z, h, pitch, f
uniform float u_time;
uniform float u_hy;      // horizon row in px
uniform float u_amb;     // ambient swell factor (calms into the chart)
uniform vec2 u_sea;      // sea state: amplitude and wavelength multipliers (bigger offshore)
uniform vec4 u_ta[${MAX_TRAINS}]; // z, xShift, hw, amp
uniform vec4 u_tb[${MAX_TRAINS}]; // w, period, factor, lift
uniform int u_tn;
uniform vec4 u_push[${MAX_PUSH}];   // z, amp, w, _
uniform int u_pn;
uniform float u_shore;   // world z of the waterline
uniform sampler2D u_env; // x: day, y: train; r = crest height, g = whitecap week

out vec3 v_world;
out vec3 v_normal;
out float v_foam;
out float v_crest;
out float v_train;
out float v_dist;

const float PI = 3.14159265;

float ricker(float d, float w) {
  float q = d / w;
  float q2 = q * q;
  return (1.0 - 2.0 * q2) * exp(-q2);
}

// ambient sea: a groundswell rolling in toward the beach, a second swell across it, and
// wind chop in between; non-harmonic wavelengths and spread directions so no lattice shows
float g_chop = 1.0; // the chop fades with distance, leaving the long swell lines
float ambient(vec2 p, float t) {
  float h = 0.0;
  // (direction x, direction z, wavelength, amplitude)
  vec4 W[8] = vec4[8](
    vec4(0.06, 1.0, 71.0, 0.30),
    vec4(-0.17, 1.0, 43.0, 0.16),
    vec4(0.25, 1.0, 23.7, 0.045),
    vec4(-0.35, 1.0, 13.3, 0.022),
    vec4(0.6, 0.8, 8.1, 0.014),
    vec4(-0.8, 0.6, 4.9, 0.01),
    vec4(0.31, 1.0, 3.1, 0.006),
    vec4(-0.42, 0.7, 1.9, 0.004)
  );  // groups: the chop comes and goes across the water
  float group = 0.55 + 0.45 * sin(dot(p, vec2(0.021, 0.013)) * u_sea.y + t * 0.07) * sin(dot(p, vec2(-0.017, 0.011)) + 1.3);
  for (int i = 0; i < 8; i++) {
    vec2 d = normalize(W[i].xy);
    float k = 2.0 * PI / (W[i].z * u_sea.y);
    float om = sqrt(9.81 * k) * 0.8;
    float a = W[i].w * u_sea.x * (i < 2 ? 1.0 : group * g_chop);
    h += a * sin(dot(d, p) * k + om * t + float(i) * 2.39);
  }
  return h;
}

// height of everything at a point; also reports foam, crest and which train is on top
float heightAt(vec2 p, float t, out float foam, out float crest, out float train) {
  float h = ambient(p, t) * u_amb;
  foam = 0.0;
  crest = 0.0;
  train = -1.0;
  float best = 0.0;
  for (int i = 0; i < ${MAX_TRAINS}; i++) {
    if (i >= u_tn) break;
    vec4 a = u_ta[i];
    vec4 b = u_tb[i];
    float dz = p.y - a.x;
    if (dz < -4.0 * b.x || dz > 4.0 * b.x + 3.0 * b.x) continue;
    float u = (p.x - a.y + a.z) / (2.0 * a.z);
    float edge = smoothstep(-0.04, 0.02, u) * smoothstep(1.04, 0.98, u);
    if (edge <= 0.0) continue;
    vec2 e = texture(u_env, vec2(clamp(u, 0.0, 1.0), (float(i) + 0.5) / ${MAX_TRAINS}.0)).rg;
    float amp = a.w * b.z * (1.0 + 0.45 * b.w) * edge;
    float bob = b.y > 0.0 ? sin(t * 2.0 * PI / b.y) * 0.04 : 0.0;
    float s = ricker(dz, b.x);
    float hh = (e.r + bob * (0.3 + e.r)) * amp * s;
    // the train rolling in behind its front crest, once per rhythm period
    if (b.y > 0.0) {
      float ph = fract(t / b.y);
      for (int k = 1; k <= 2; k++) {
        float off = float(k) - ph;
        float fade = sin(PI * off * 0.5);
        hh += e.r * amp * (0.55 - 0.16 * off) * fade * ricker(dz - b.x * 2.6 * off, b.x * 0.8);
      }
    }
    h += hh;
    float c = e.r * s;
    if (c > best) {
      best = c;
      train = float(i);
      crest = clamp(s, 0.0, 1.0) * e.r;
      foam = e.g * smoothstep(0.55, 0.95, s) * smoothstep(0.08, 0.3, e.r);
    }
  }
  for (int i = 0; i < ${MAX_PUSH}; i++) {
    if (i >= u_pn) break;
    vec4 q = u_push[i];
    h += q.y * ricker(p.y - q.x, q.z);
  }
  return h;
}

void main() {
  float W = u_res.x, H = u_res.y;
  float sx = mix(-60.0, W + 60.0, a_grid.x);
  float top = max(u_hy + 1.5, -40.0);
  float sy = mix(top, H + 80.0, pow(a_grid.y, 1.35));
  float f = u_cam.w;
  float sp = sin(u_cam.z), cp = cos(u_cam.z);
  float v = (H * 0.5 - sy) / f;
  float uu = (sx - W * 0.5) / f;
  float dirY = -sp + v * cp;
  float dirZ = cp + v * sp;
  float tHit = dirY < -1e-4 ? -u_cam.y / dirY : 1e5;
  tHit = min(tHit, 9000.0);
  vec2 p = vec2(uu * tHit, u_cam.x + dirZ * tHit);
  g_chop = clamp(1.0 - tHit / 520.0, 0.15, 1.0);
  float foam, crest, train;
  float h = heightAt(p, u_time, foam, crest, train);
  // normals from the same heights, a step that grows with distance
  float dist = length(vec3(p.x, u_cam.y, p.y - u_cam.x));
  float e = max(0.25, dist * 0.004);
  float f1, c1, t1;
  float hx = heightAt(p + vec2(e, 0.0), u_time, f1, c1, t1) - heightAt(p - vec2(e, 0.0), u_time, f1, c1, t1);
  float hz = heightAt(p + vec2(0.0, e), u_time, f1, c1, t1) - heightAt(p - vec2(0.0, e), u_time, f1, c1, t1);
  v_normal = normalize(vec3(-hx, 2.0 * e, -hz));
  v_world = vec3(p.x, h, p.y);
  v_foam = foam;
  v_crest = crest;
  v_train = train;
  v_dist = dist;

  float dy = h - u_cam.y;
  float dz = p.y - u_cam.x;
  float zc = dz * cp - dy * sp;
  float yc = dy * cp + dz * sp;
  zc = max(zc, 0.05);
  float cx = (f * p.x / zc) / (W * 0.5);
  float cy = (f * yc / zc) / (H * 0.5);
  float depth = clamp(zc / 9000.0, 0.0, 1.0) * 2.0 - 1.0;
  gl_Position = vec4(cx * zc, cy * zc, depth * zc, zc);
}
`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 v_world;
in vec3 v_normal;
in float v_foam;
in float v_crest;
in float v_train;
in float v_dist;
uniform vec4 u_cam;
uniform float u_time;
uniform vec3 u_skyTop;
uniform vec3 u_skyHorizon;
uniform vec3 u_deep;
uniform vec3 u_fog;
uniform vec3 u_foamCol;
uniform vec3 u_glowCol;
uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform float u_sunInt;
uniform vec3 u_moonDir;
uniform float u_moonInt;
uniform float u_fogDensity;
uniform float u_fogBankZ;
uniform float u_dark;
uniform float u_flat;       // 0 ocean .. 1 lying flat under the network
uniform float u_dim;        // others sinking while one is ridden in
uniform float u_shore;
uniform vec3 u_bg;
uniform vec3 u_routes[${MAX_TRAINS}];
uniform float u_hover;
out vec4 outColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void main() {
  vec3 cam = vec3(0.0, u_cam.y, u_cam.x);
  vec3 V = normalize(cam - v_world);
  // fine ripples for the glitter, faded with distance so far water doesn't shimmer
  float fine = clamp(1.0 - v_dist / 420.0, 0.0, 1.0);
  vec2 q = v_world.xz;
  vec3 N = normalize(v_normal + fine * 0.26 * vec3(
    sin(q.x * 1.9 + u_time * 1.7) + 0.6 * sin(q.y * 2.7 - u_time * 1.3 + q.x),
    0.0,
    cos(q.y * 2.3 + u_time * 1.5) + 0.6 * cos(q.x * 3.1 + u_time * 1.1)
  ));
  float ndv = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, N);
  float el = clamp(R.y, 0.0, 1.0);
  vec3 sky = mix(u_skyHorizon, u_skyTop, smoothstep(0.0, 0.4, el));
  sky += u_glowCol * 0.8 * pow(max(dot(normalize(vec3(R.x, max(R.y, 0.0), R.z)), normalize(vec3(u_sunDir.x, 0.02, u_sunDir.z))), 0.0), 16.0) * (1.0 - smoothstep(0.0, 0.5, el));

  // the water's own body: a little lighter where the sun comes through a crest
  vec3 L = normalize(vec3(u_sunDir.x, max(u_sunDir.y, 0.25), u_sunDir.z));
  float shade = mix(0.78, 1.08, clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0));
  vec3 body = u_deep * shade;
  float back = pow(clamp(dot(V, -vec3(u_sunDir.x, 0.0, u_sunDir.z)), 0.0, 1.0), 3.0);
  int ti = int(v_train + 0.5);
  vec3 tint = v_train >= 0.0 ? u_routes[clamp(ti, 0, ${MAX_TRAINS - 1})] : u_deep;
  float hov = (v_train >= 0.0 && abs(v_train - u_hover) < 0.5) ? 1.0 : 0.0;
  body = mix(body, tint, clamp(v_crest * (0.32 + 0.35 * hov) * (1.0 - u_dim), 0.0, 0.6));
  body += u_sunCol * v_crest * (0.12 + 0.35 * back) * u_sunInt * 0.6;

  vec3 col = mix(body, sky, F * (u_dark > 0.5 ? 0.9 : 0.75));
  // a little sky light on every face, so the night sea still has a surface
  col += u_skyHorizon * (0.1 + 0.25 * F) * u_dark * (0.6 + 0.4 * clamp(N.y, 0.0, 1.0));

  // the glitter path: the sun (or the moon) on every facet that tips toward you
  float sunSpec = pow(max(dot(R, u_sunDir), 0.0), 900.0) * 6.0 + pow(max(dot(R, u_sunDir), 0.0), 60.0) * 0.18;
  col += u_sunCol * sunSpec * u_sunInt * (u_sunDir.y > -0.02 ? 1.0 : 0.0);
  float moonSpec = pow(max(dot(R, u_moonDir), 0.0), 420.0) * 1.4 + pow(max(dot(R, u_moonDir), 0.0), 30.0) * 0.06;
  col += vec3(0.86, 0.88, 0.95) * moonSpec * u_moonInt;

  // foam on the whitecap weeks, streaked by the wind
  float n = noise(q * vec2(0.9, 2.4) + vec2(u_time * 0.6, -u_time * 0.9)) * noise(q * 2.7 - u_time * 0.4);
  float foam = v_foam * smoothstep(0.18, 0.6, n) * (1.0 - u_flat);
  col = mix(col, u_foamCol, clamp(foam * 1.3, 0.0, 0.85));

  // the beach: wet sand and the swash line, seen from home
  float beach = smoothstep(u_shore + 0.4, u_shore - 0.6, v_world.z);
  float swash = smoothstep(0.9, 0.0, abs(v_world.z - u_shore)) * (0.5 + 0.5 * noise(vec2(v_world.x * 0.35, u_time * 0.5)));
  col = mix(col, mix(u_bg, u_deep, 0.35), beach);
  col = mix(col, u_foamCol, swash * 0.6 * (1.0 - u_flat));

  // distance haze, and the fog bank out past the measured swells
  float fog = 1.0 - exp(-v_dist * u_fogDensity);
  fog = max(fog, smoothstep(u_fogBankZ - 20.0, u_fogBankZ + 60.0, v_world.z) * 0.72);
  col = mix(col, u_fog, clamp(fog, 0.0, 1.0));

  // lying down into the chart: the sea goes still and quiet
  col = mix(col, u_bg, u_flat * 0.82);
  col = mix(col, u_bg, u_dim * 0.45);
  outColor = vec4(col, 1.0);
}
`;

export interface WaterParams {
  cam: Cam;
  horizon: number;
  time: number;
  amb: number;
  seaAmp: number;
  seaLen: number;
  flat: number;
  dim: number;
  palette: Palette;
  sunDir: [number, number, number];
  sunInt: number;
  moonDir: [number, number, number];
  moonInt: number;
  shoreZ: number;
  fogBankZ: number;
  hover: number;
  /** per slot: amplitude factor (emerging, sinking while another is ridden in), and lift */
  factor: (i: number) => number;
  lift: (i: number) => number;
  pushes: { z: number; amp: number }[];
}

export class WaterGL {
  gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private count = 0;
  private envTex: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private slots: Slot[] = [];
  private periods: number[] = [];
  private routes: RGB[] = [];
  W = 0;
  H = 0;

  static create(canvas: HTMLCanvasElement): WaterGL | null {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    // a software rasteriser can't keep up with a full-screen sea; the line sea is kinder there
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software/i.test(renderer)) return null;
    try {
      return new WaterGL(gl);
    } catch (e) {
      console.warn('sea: WebGL water unavailable, drawing lines instead', e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
    this.prog = prog;
    for (const n of [
      'u_res', 'u_sea', 'u_cam', 'u_time', 'u_hy', 'u_amb', 'u_ta', 'u_tb', 'u_tn', 'u_push', 'u_pn', 'u_shore', 'u_env',
      'u_skyTop', 'u_skyHorizon', 'u_deep', 'u_fog', 'u_foamCol', 'u_glowCol', 'u_sunDir', 'u_sunCol', 'u_sunInt',
      'u_moonDir', 'u_moonInt', 'u_fogDensity', 'u_fogBankZ', 'u_dark', 'u_flat', 'u_dim', 'u_bg', 'u_routes', 'u_hover',
    ]) {
      this.loc[n] = gl.getUniformLocation(prog, n);
    }
    this.vao = gl.createVertexArray()!;
    this.envTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.envTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 364, MAX_TRAINS, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(364 * MAX_TRAINS * 2));
  }

  /** a grid with one vertex every ~5 screen px (fewer on small screens) */
  resize(W: number, H: number, dpr: number) {
    const gl = this.gl;
    this.W = W;
    this.H = H;
    gl.canvas.width = Math.round(W * dpr);
    gl.canvas.height = Math.round(H * dpr);
    const cols = Math.min(360, Math.round(W / 5));
    const rows = Math.min(260, Math.round(H / 4.2));
    const verts = new Float32Array((cols + 1) * (rows + 1) * 2);
    let k = 0;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      verts[k++] = i / cols;
      verts[k++] = j / rows;
    }
    const idx = new Uint32Array(cols * rows * 6);
    k = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = a + cols + 1;
      idx[k++] = a + 1; idx[k++] = a + cols + 2; idx[k++] = a + cols + 1;
    }
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'a_grid');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.count = idx.length;
  }

  /** the trains' crest profiles and whitecap weeks, in depth order */
  setTrains(field: Field, slots: Slot[], routes: RGB[]) {
    const gl = this.gl;
    const data = new Uint8Array(364 * MAX_TRAINS * 2);
    field.trains.forEach((tr, row) => {
      if (row >= MAX_TRAINS || !tr.env) return;
      for (let d = 0; d < 364; d++) {
        const o = (row * 364 + d) * 2;
        data[o] = Math.round(Math.min(1, tr.env[d] ?? 0) * 255);
        const w = Math.floor(d / 7);
        data[o + 1] = tr.weeks && tr.weeks[w] >= field.whitecap ? 255 : 0;
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, this.envTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 364, MAX_TRAINS, gl.RG, gl.UNSIGNED_BYTE, data);
    this.slots = slots;
    this.periods = field.trains.map((t) => t.period ?? 0);
    this.routes = routes;
  }

  private stillKey = '';
  /** stop drawing once the sea has lain flat under the network; the last frame stays */
  render(p: WaterParams) {
    if (p.flat >= 0.999) {
      const key = `${this.W}x${this.H}|${p.palette.rgb.bg.join()}`;
      if (key === this.stillKey) return;
      this.stillKey = key;
    } else this.stillKey = '';
    const gl = this.gl;
    const L = this.loc;
    const pal = p.palette.rgb;
    const c3 = (v: RGB) => [v[0] / 255, v[1] / 255, v[2] / 255] as const;
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.prog);
    gl.uniform2f(L.u_res, this.W, this.H);
    gl.uniform4f(L.u_cam, p.cam.z, p.cam.h, p.cam.pitch, p.cam.f);
    gl.uniform1f(L.u_time, p.time);
    gl.uniform1f(L.u_hy, p.horizon);
    gl.uniform1f(L.u_amb, p.amb);
    gl.uniform2f(L.u_sea, p.seaAmp, p.seaLen);
    const n = Math.min(MAX_TRAINS, this.slots.length);
    const ta = new Float32Array(MAX_TRAINS * 4);
    const tb = new Float32Array(MAX_TRAINS * 4);
    for (let i = 0; i < n; i++) {
      const s = this.slots[i];
      ta.set([s.z, s.xShift, s.hw, s.amp], i * 4);
      tb.set([s.w, this.periods[i] ?? 0, p.factor(i), p.lift(i)], i * 4);
    }
    gl.uniform4fv(L.u_ta, ta);
    gl.uniform4fv(L.u_tb, tb);
    gl.uniform1i(L.u_tn, n);
    const pu = new Float32Array(MAX_PUSH * 4);
    const pushes = p.pushes.slice(0, MAX_PUSH);
    pushes.forEach((q, i) => pu.set([q.z, q.amp, Math.max(1.6, q.z * 0.08), 0], i * 4));
    gl.uniform4fv(L.u_push, pu);
    gl.uniform1i(L.u_pn, pushes.length);
    gl.uniform1f(L.u_shore, p.shoreZ);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.envTex);
    gl.uniform1i(L.u_env, 0);

    const dark = p.palette.dark;
    gl.uniform3f(L.u_skyTop, ...c3(pal.skyTop));
    gl.uniform3f(L.u_skyHorizon, ...c3(pal.skyHorizon));
    // the water's body: the palette's near water, deepened at night, kept light by day so
    // the overlay text keeps its contrast
    const deep = c3(pal.waterNear);
    if (dark) gl.uniform3f(L.u_deep, deep[0] * 1.15, deep[1] * 1.25, deep[2] * 1.45);
    else {
      // daylight water: the palette's water pulled toward a grey-blue Pacific
      const k = 0.42;
      gl.uniform3f(L.u_deep, deep[0] * (1 - k) + 0.42 * k, deep[1] * (1 - k) + 0.56 * k, deep[2] * (1 - k) + 0.66 * k);
    }
    const fog = c3(pal.skyHorizon);
    gl.uniform3f(L.u_fog, fog[0], fog[1], fog[2]);
    const fg = c3(pal.fg);
    gl.uniform3f(L.u_foamCol, ...(dark ? [fg[0] * 0.78, fg[1] * 0.8, fg[2] * 0.85] : [1, 1, 1]) as [number, number, number]);
    const glow = p.palette.glow;
    const em = c3(pal.ember);
    gl.uniform3f(L.u_glowCol, em[0] * glow * 0.5, em[1] * glow * 0.4, em[2] * glow * 0.35);
    gl.uniform3f(L.u_sunDir, ...p.sunDir);
    const low = Math.max(0, Math.min(1, 1 - p.sunDir[1] * 3));
    gl.uniform3f(L.u_sunCol, 1, 1 - 0.3 * low, 1 - 0.6 * low);
    gl.uniform1f(L.u_sunInt, p.sunInt);
    gl.uniform3f(L.u_moonDir, ...p.moonDir);
    gl.uniform1f(L.u_moonInt, p.moonInt);
    gl.uniform1f(L.u_fogDensity, dark ? 0.0011 : 0.0014);
    gl.uniform1f(L.u_fogBankZ, p.fogBankZ);
    gl.uniform1f(L.u_dark, dark ? 1 : 0);
    gl.uniform1f(L.u_flat, p.flat);
    gl.uniform1f(L.u_dim, p.dim);
    gl.uniform3f(L.u_bg, ...c3(pal.bg));
    const rr = new Float32Array(MAX_TRAINS * 3);
    for (let i = 0; i < n; i++) {
      const c = this.routes[i] ?? pal.fg;
      rr.set(c3(c) as unknown as number[], i * 3);
    }
    gl.uniform3fv(L.u_routes, rr);
    gl.uniform1f(L.u_hover, p.hover);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
}
