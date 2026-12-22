/**
 * The sea from above, in WebGL2: the sky of this hour and the water under it.
 *
 * The water is a projected grid (one vertex every few screen pixels, cast onto the water
 * plane from the camera), displaced by the ambient swell and by the week's sets, then lit
 * by the real sun or moon: Fresnel reflection of the same sky that is drawn above it, a
 * glitter path, light through the backs of the crests, foam where a set is about to
 * break, and haze with distance.
 *
 * A set is a wave group: its envelope sits where its age puts it (seven days from the
 * horizon to the shore) and its waves roll through the envelope toward the beach.
 *
 * During the dive the waterline crosses the lens: below that line this canvas is clear,
 * and the water column underneath shows through.
 */
import { RIPPLE_N, rippleData } from '@/lib/ripples';

export type V3 = [number, number, number];

export interface SurfaceCam {
  /** metres out to sea from the waterline */
  z: number;
  /** metres above the water */
  h: number;
  /** radians, positive looks down */
  pitch: number;
  f: number;
  W: number;
  H: number;
}

export interface SetWave {
  /** world z of the group's centre */
  z: number;
  /** crest height, metres */
  amp: number;
  /** envelope half-width, metres */
  w: number;
  /** 0..1 how big the set is (commits), for crest light and foam */
  weight: number;
  /** linear rgb, and how much of it colours the crest (0 for unnamed sets) */
  col: V3;
  tint: number;
}

export interface SurfaceFrame {
  cam: SurfaceCam;
  time: number;
  /** sea state multipliers: amplitude, wavelength */
  seaAmp: number;
  seaLen: number;
  /** sky colours from the horizon (0) up to where it levels off (4) */
  sky: V3[];
  /** elevation, radians, at which the sky ramp reaches its top colour */
  elTop: number;
  glow: number;
  glowCols: [V3, V3, V3];
  body: V3;
  sand: V3;
  foam: V3;
  ink: V3;
  dark: boolean;
  night: number;
  sunDir: V3;
  sunCol: V3;
  sunInt: number;
  moonDir: V3;
  moonInt: number;
  moonFrac: number;
  moonWaxing: boolean;
  shoreZ: number;
  sets: SetWave[];
  /** the waterline on the lens, px from the top; beyond the bottom edge = not diving */
  waterline: number;
}

export const MAX_SETS = 48;

/** the waterline's wobble across the lens, shared with the overlay that draws its edge */
export function meniscus(x: number, t: number, w: number) {
  return Math.sin(x * 0.012 + t * 1.3) * 5 + Math.sin(x * 0.031 - t * 2.1) * 2.5 + Math.sin((x / w) * Math.PI) * -6;
}

const COMMON = /* glsl */ `
uniform vec2 u_res;
uniform float u_dpr;
uniform vec4 u_cam;      // z, h, pitch, f
uniform float u_time;
uniform float u_wl;
uniform vec3 u_sky[5];
uniform float u_elTop;
uniform vec3 u_glowA, u_glowB, u_glowC;
uniform float u_glow;
uniform vec3 u_sunDir;
const float PI = 3.14159265;

float meniscus(float x) {
  return sin(x * 0.012 + u_time * 1.3) * 5.0 + sin(x * 0.031 - u_time * 2.1) * 2.5 + sin(x / u_res.x * PI) * -6.0;
}
// below the waterline on the lens there is nothing of the surface to draw
void lens() {
  vec2 px = gl_FragCoord.xy / u_dpr;
  if (u_res.y - px.y > u_wl + meniscus(px.x)) discard;
}
vec3 skyRamp(float el) {
  float e = clamp(el / u_elTop, 0.0, 1.0) * 4.0;
  int i = int(min(floor(e), 3.0));
  return mix(u_sky[i], u_sky[i + 1], clamp(e - float(i), 0.0, 1.0));
}
// the sunset: ember at the sun's foot, through pink, out to violet
vec3 sunsetGlow(vec3 col, vec3 d, float k) {
  if (u_glow < 0.01) return col;
  float az = atan(d.x, d.z) - atan(u_sunDir.x, u_sunDir.z);
  az = mod(az + PI, 2.0 * PI) - PI;
  float el = asin(clamp(d.y, -1.0, 1.0));
  float r = length(vec2(az / 2.1, el)) / 0.62;
  vec3 c; float a;
  if (r < 0.28) { float t = r / 0.28; c = mix(u_glowA, u_glowB, t); a = mix(0.5, 0.26, t); }
  else if (r < 0.62) { float t = (r - 0.28) / 0.34; c = mix(u_glowB, u_glowC, t); a = mix(0.26, 0.09, t); }
  else { c = u_glowC; a = 0.09 * clamp(1.0 - (r - 0.62) / 0.38, 0.0, 1.0); }
  return mix(col, c, a * u_glow * k);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const SKY_VERT = /* glsl */ `#version 300 es
in vec2 a_p;
void main() { gl_Position = vec4(a_p, 0.9999, 1.0); }
`;

const SKY_FRAG = /* glsl */ `#version 300 es
precision highp float;
${COMMON}
uniform vec3 u_sunCol;
uniform float u_sunDisc;
uniform vec3 u_moonDir;
uniform vec3 u_moonCol;
uniform float u_moonFrac;
uniform float u_moonWax;
uniform float u_moonOn;
uniform float u_night;
uniform vec3 u_star;
out vec4 outColor;

void main() {
  lens();
  vec2 px = gl_FragCoord.xy / u_dpr;
  float f = u_cam.w;
  float sp = sin(u_cam.z), cp = cos(u_cam.z);
  float v = (px.y - u_res.y * 0.5) / f;
  float uu = (px.x - u_res.x * 0.5) / f;
  vec3 d = normalize(vec3(uu, -sp + v * cp, cp + v * sp));
  float el = asin(d.y);
  vec3 col = skyRamp(el);
  col = sunsetGlow(col, vec3(d.x, max(d.y, 0.0), d.z), 1.0);

  // stars, fixed in the sky, when it's dark enough to see them
  if (u_night > 0.0 && d.y > 0.0) {
    vec2 sp2 = vec2(atan(d.x, d.z), el) * 64.0;
    vec2 id = floor(sp2);
    float h = hash(id);
    if (h > 0.93) {
      float b = (h - 0.93) / 0.07;
      vec2 c = fract(sp2) - 0.5 - (vec2(hash(id + 7.0), hash(id + 13.0)) - 0.5) * 0.6;
      float tw = 0.72 + 0.28 * sin(u_time * (0.4 + 2.2 * hash(id + 3.0)) + h * 40.0);
      float s = smoothstep(0.075 * (0.55 + b), 0.0, length(c)) * (0.25 + 0.75 * b) * tw;
      col += u_star * s * u_night * smoothstep(0.0, 0.12, el);
    }
  }

  // the moon, where it really is, lit as much as it really is
  if (u_moonOn > 0.0) {
    vec3 m = u_moonDir;
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), m));
    vec3 up = cross(m, right);
    float R = 0.0078;
    vec2 q = vec2(dot(d, right), dot(d, up)) / R;
    float r2 = dot(q, q);
    if (dot(d, m) > 0.0) {
      float disc = smoothstep(1.0, 0.86, r2);
      float k = 1.0 - 2.0 * u_moonFrac;
      float edge = k * sqrt(max(0.0, 1.0 - q.y * q.y));
      float lit = smoothstep(-0.06, 0.06, (u_moonWax > 0.5 ? q.x : -q.x) - edge);
      col = mix(col, u_moonCol, disc * (0.1 + 0.9 * lit) * u_moonOn);
      col += u_moonCol * exp(-sqrt(r2) / 5.0) * 0.07 * u_moonFrac * u_night;
    }
  }

  // the sun
  if (u_sunDisc > 0.0) {
    float ang = acos(clamp(dot(d, u_sunDir), -1.0, 1.0));
    col = mix(col, u_sunCol, smoothstep(0.0072, 0.0058, ang) * u_sunDisc);
    col += u_sunCol * (exp(-ang / 0.045) * 0.22 + exp(-ang / 0.2) * 0.05) * u_sunDisc;
  }
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

const HEIGHT = /* glsl */ `
uniform vec2 u_sea;      // sea state: amplitude and wavelength multipliers
uniform vec4 u_set[${MAX_SETS}];    // z, amp, half-width, weight
uniform vec4 u_setCol[${MAX_SETS}]; // rgb, tint
uniform int u_sn;

// ambient sea: a groundswell rolling in toward the beach, a second swell across it, and
// wind chop in between; non-harmonic wavelengths and spread directions so no lattice shows
float g_chop = 1.0; // the chop fades with distance, leaving the long swell lines
float g_foot = 0.0; // metres of water between one grid row and the next, out where this vertex is
// a wave the grid can't resolve out there is left out, not drawn as a lattice
float resolved(float wavelength) { return 1.0 - smoothstep(0.1, 0.42, g_foot / wavelength); }
float ambient(vec2 p, float t) {
  float h = 0.0;
  // (direction x, direction z, wavelength, amplitude)
  vec4 W[8] = vec4[8](
    vec4(0.06, 1.0, 71.0, 0.26),
    vec4(-0.17, 1.0, 43.0, 0.13),
    vec4(0.25, 1.0, 23.7, 0.045),
    vec4(-0.35, 1.0, 13.3, 0.022),
    vec4(0.6, 0.8, 8.1, 0.014),
    vec4(-0.8, 0.6, 4.9, 0.01),
    vec4(0.31, 1.0, 3.1, 0.006),
    vec4(-0.42, 0.7, 1.9, 0.004)
  );
  // groups: the chop comes and goes across the water
  float group = 0.55 + 0.45 * sin(dot(p, vec2(0.021, 0.013)) * u_sea.y + t * 0.07) * sin(dot(p, vec2(-0.017, 0.011)) + 1.3);
  for (int i = 0; i < 8; i++) {
    vec2 d = normalize(W[i].xy);
    float k = 2.0 * PI / (W[i].z * u_sea.y);
    float om = sqrt(9.81 * k) * 0.8;
    float a = W[i].w * u_sea.x * (i < 2 ? 1.0 : group * g_chop) * resolved(W[i].z * u_sea.y);
    h += a * sin(dot(d, p) * k + om * t + float(i) * 2.39);
  }
  return h;
}

// one set: waves rolling toward the beach through an envelope that stays where the
// set's age puts it. Returns the height; e is the envelope, c the carrier (-1..1).
float setWave(vec4 q, vec2 p, float t, out float e, out float c) {
  float dz = (p.y - q.x) / q.z;
  e = exp(-dz * dz);
  // crests bend a little along the beach, like real lines of swell
  float bend = sin(p.x * 0.004 + q.x * 0.37) * 0.35 + sin(p.x * 0.0013 - q.x * 0.11) * 0.5;
  float k = 2.2 / q.z;
  c = cos((p.y - q.x) * k + bend + t * sqrt(9.81 * k) * 0.55);
  return q.y * e * c * resolved(2.86 * q.z);
}

float heightOnly(vec2 p, float t) {
  float h = ambient(p, t);
  for (int i = 0; i < ${MAX_SETS}; i++) {
    if (i >= u_sn) break;
    float e, c;
    vec4 q = u_set[i];
    if (abs(p.y - q.x) > 2.6 * q.z) continue;
    h += setWave(q, p, t, e, c);
  }
  return h;
}
`;

const WATER_VERT = /* glsl */ `#version 300 es
precision highp float;
in vec2 a_grid;
uniform vec2 u_res;
uniform vec4 u_cam;
uniform float u_time;
uniform float u_hy;      // horizon row in px
uniform float u_rows;
const float PI = 3.14159265;
${HEIGHT}
out vec3 v_world;
out vec3 v_normal;
out vec4 v_tint;   // rgb, amount
out float v_crest; // 0..1 on the lit crest of a set
out float v_dist;

void main() {
  float W = u_res.x, H = u_res.y;
  float sx = mix(-60.0, W + 60.0, a_grid.x);
  float top = max(u_hy + 1.5, -40.0);
  float sy = mix(top, H * 1.5 + 80.0, pow(a_grid.y, 1.35));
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
  float rowPx = max(0.6, 1.35 * pow(max(a_grid.y, 1e-4), 0.35) * (H * 1.5 + 80.0 - top) / u_rows);
  g_foot = tHit * tHit / (f * max(u_cam.y, 0.2)) * rowPx;

  float h = ambient(p, u_time);
  vec3 tint = vec3(0.0);
  float tintAmt = 0.0, crest = 0.0, best = 0.0;
  for (int i = 0; i < ${MAX_SETS}; i++) {
    if (i >= u_sn) break;
    vec4 q = u_set[i];
    if (abs(p.y - q.x) > 2.6 * q.z) continue;
    float e, c;
    h += setWave(q, p, u_time, e, c);
    // far out a set is too fine to see as waves: it is a band of its colour on the water
    float lit = e * mix(0.45, max(c, 0.0), resolved(2.86 * q.z));
    if (lit * (0.4 + q.w) > best) {
      best = lit * (0.4 + q.w);
      crest = lit * (0.35 + 0.65 * q.w);
      tint = u_setCol[i].rgb;
      tintAmt = lit * u_setCol[i].a;
    }
  }
  // normals from the same heights, a step that grows with distance
  float dist = length(vec3(p.x, u_cam.y, p.y - u_cam.x));
  float e = max(0.25, dist * 0.004);
  float hx = heightOnly(p + vec2(e, 0.0), u_time) - heightOnly(p - vec2(e, 0.0), u_time);
  float hz = heightOnly(p + vec2(0.0, e), u_time) - heightOnly(p - vec2(0.0, e), u_time);
  v_normal = normalize(vec3(-hx, 2.0 * e, -hz));
  v_world = vec3(p.x, h, p.y);
  v_tint = vec4(tint, tintAmt);
  v_crest = crest;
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

const WATER_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 v_world;
in vec3 v_normal;
in vec4 v_tint;
in float v_crest;
in float v_dist;
${COMMON}
uniform vec3 u_body;
uniform vec3 u_sand;
uniform vec3 u_foam;
uniform vec3 u_sunCol;
uniform float u_sunInt;
uniform vec3 u_moonDir;
uniform float u_moonInt;
uniform float u_dark;
uniform float u_shore;
uniform float u_rough;
uniform sampler2D u_ripple;
out vec4 outColor;

// one sheet of wind ripples: a tile 'size' metres across, turned by 'rot', running at 'vel'
vec2 sheet(vec2 p, float size, float rot, vec2 vel) {
  float c = cos(rot), s = sin(rot);
  mat2 R = mat2(c, s, -s, c);
  vec2 g = texture(u_ripple, R * (p + vel * u_time) / size).rg * 2.0 - 1.0;
  return g * R;
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void main() {
  lens();
  vec3 cam = vec3(0.0, u_cam.y, u_cam.x);
  vec3 V = normalize(cam - v_world);
  // the wind's ripples on the back of the swell: sheets of them crossing at several sizes,
  // running in with the swell. The texture's own mips thin them out toward the horizon.
  vec2 q = v_world.xz;
  vec2 rs = sheet(q, 47.0, 0.0, vec2(0.4, 2.1)) * 0.5
          + sheet(q, 31.0, 0.55, vec2(-0.7, 1.5)) * 0.42
          + sheet(q, 11.3, -0.35, vec2(0.3, 1.2)) * 0.5
          + sheet(q, 6.1, 0.8, vec2(-0.5, 0.8)) * 0.42
          + sheet(q, 2.3, -0.2, vec2(0.15, 0.55)) * 0.36
          + sheet(q, 0.71, 0.4, vec2(-0.1, 0.3)) * 0.3; // only there when it's at your chin
  rs *= 0.34 * (0.75 + 0.25 * u_rough);
  vec3 N = normalize(vec3(v_normal.x - rs.x, v_normal.y, v_normal.z - rs.y));
  float ndv = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  // the water mirrors the same sky that is drawn above it, sunset and all
  vec3 sky = skyRamp(asin(clamp(R.y, 0.0, 1.0)));
  sky = sunsetGlow(sky, normalize(R), 1.15);

  // the water's own body: a little lighter where the light comes through a crest
  vec3 L = normalize(vec3(u_sunDir.x, max(u_sunDir.y, 0.25), u_sunDir.z));
  float shade = mix(0.74, 1.1, clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0));
  vec3 body = u_body * shade;
  float back = pow(clamp(dot(V, -vec3(u_sunDir.x, 0.0, u_sunDir.z)), 0.0, 1.0), 3.0);
  // a set carries its project's colour in the crest; unnamed sets stay the sea's colour
  body = mix(body, v_tint.rgb, clamp(v_tint.a * 0.62, 0.0, 0.7));
  body += u_sunCol * v_crest * (0.1 + 0.4 * back) * u_sunInt * 0.6;

  vec3 col = mix(body, sky, clamp(F * (u_dark > 0.5 ? 0.92 : 0.8), 0.0, 1.0));
  // a little sky light on every face, so the night sea still has a surface
  col += u_sky[0] * (0.08 + 0.22 * F) * u_dark * (0.6 + 0.4 * clamp(N.y, 0.0, 1.0));
  // and under a moon the whole sea takes a sheen from it, wherever in the sky it is
  col += vec3(0.5, 0.56, 0.72) * u_moonInt * u_dark * (0.035 + 0.16 * F);
  // the named crest keeps its colour through the reflection
  col = mix(col, v_tint.rgb, clamp(v_tint.a * 0.34, 0.0, 0.5));

  // the glitter path: the sun (or the moon) on every facet that tips toward you
  float sd = max(dot(R, u_sunDir), 0.0);
  float sunSpec = pow(sd, 900.0) * 6.0 + pow(sd, 60.0) * 0.2;
  col += u_sunCol * sunSpec * u_sunInt * (u_sunDir.y > -0.02 ? 1.0 : 0.0);
  float md = max(dot(R, u_moonDir), 0.0);
  col += vec3(0.86, 0.88, 0.95) * (pow(md, 420.0) * 1.4 + pow(md, 30.0) * 0.07) * u_moonInt;

  // foam: where a big set steepens near the shore, streaked by the wind
  // lace, not paint: torn at three sizes, so it holds up when it goes by at arm's length
  vec2 fq = q + vec2(0.2, 0.9) * u_time;
  float lace = texture(u_ripple, fq / 9.0).b * 0.5 + texture(u_ripple, fq.yx / 3.1).b * 0.3 + texture(u_ripple, fq / 0.83).b * 0.2;
  float n = noise(q * vec2(0.5, 1.1) + u_time * 0.3);
  float near = smoothstep(90.0, 8.0, v_world.z - u_shore);
  float foam = smoothstep(0.5, 0.95, v_crest) * near * smoothstep(0.52, 0.72, lace + 0.12 * n) * smoothstep(1.5, 9.0, v_dist);
  col = mix(col, u_foam, clamp(foam, 0.0, 0.8));

  // the beach: wet sand and the swash line, seen from home
  float beach = smoothstep(u_shore + 0.4, u_shore - 0.6, v_world.z);
  float swash = smoothstep(0.9, 0.0, abs(v_world.z - u_shore)) * (0.5 + 0.5 * noise(vec2(v_world.x * 0.35, u_time * 0.5)));
  col = mix(col, u_sand, beach);
  col = mix(col, u_foam, swash * 0.6);

  // distance haze: far water goes to the colour of the sky at the horizon
  float fog = 1.0 - exp(-v_dist * (u_dark > 0.5 ? 0.0011 : 0.0013));
  col = mix(col, sunsetGlow(u_sky[0], normalize(vec3(-V.x, 0.0, -V.z)), 1.0), clamp(fog, 0.0, 1.0));
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

/** The shared ripple tile (src/lib/ripples.ts) as a mip-mapped texture: distance smooths the water by itself. */
function rippleTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const N = RIPPLE_N;
  const data = rippleData();
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // looked at this flat, the water needs its ripples filtered along the view, not just down
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  return tex;
}

export class SurfaceGL {
  gl: WebGL2RenderingContext;
  private sky: WebGLProgram;
  private water: WebGLProgram;
  private skyVao: WebGLVertexArrayObject;
  private vao: WebGLVertexArrayObject;
  private vb: WebGLBuffer;
  private ib: WebGLBuffer;
  private count = 0;
  private rows = 200;
  private ripple: WebGLTexture;
  private locSky: Record<string, WebGLUniformLocation | null> = {};
  private locWater: Record<string, WebGLUniformLocation | null> = {};
  private setBuf = new Float32Array(MAX_SETS * 4);
  private colBuf = new Float32Array(MAX_SETS * 4);
  private skyBuf = new Float32Array(15);
  W = 0;
  H = 0;
  dpr = 1;

  static create(canvas: HTMLCanvasElement): SurfaceGL | null {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    // a software rasteriser can't keep up with a full-screen sea; the line sea is kinder there
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    // (?gl draws it anyway: how a machine without a GPU takes stills of the real sea)
    const forced = typeof location !== 'undefined' && new URLSearchParams(location.search).has('gl');
    if (!forced && /swiftshader|llvmpipe|software/i.test(renderer)) return null;
    try {
      return new SurfaceGL(gl);
    } catch (e) {
      console.warn('sea: WebGL water unavailable, drawing lines instead', e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const program = (vs: string, fs: string) => {
      const sh = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
        return s;
      };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
      return prog;
    };
    const locs = (prog: WebGLProgram) => {
      const out: Record<string, WebGLUniformLocation | null> = {};
      const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(prog, i)!.name.replace(/\[0\]$/, '');
        out[name] = gl.getUniformLocation(prog, name);
      }
      return out;
    };
    this.sky = program(SKY_VERT, SKY_FRAG);
    this.water = program(WATER_VERT, WATER_FRAG);
    this.locSky = locs(this.sky);
    this.locWater = locs(this.water);

    this.skyVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.skyVao);
    const tri = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tri);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const ap = gl.getAttribLocation(this.sky, 'a_p');
    gl.enableVertexAttribArray(ap);
    gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);

    this.ripple = rippleTexture(gl);
    this.vao = gl.createVertexArray()!;
    this.vb = gl.createBuffer()!;
    this.ib = gl.createBuffer()!;
    gl.bindVertexArray(null);
  }

  /** a grid with one vertex every ~5 screen px (fewer on small screens) */
  resize(W: number, H: number, dpr: number) {
    const gl = this.gl;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    gl.canvas.width = Math.round(W * dpr);
    gl.canvas.height = Math.round(H * dpr);
    const cols = Math.min(340, Math.round(W / 5));
    const rows = Math.min(240, Math.round(H / 4.4));
    this.rows = rows;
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
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.water, 'a_grid');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.count = idx.length;
  }

  clear() {
    const gl = this.gl;
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  render(p: SurfaceFrame) {
    const gl = this.gl;
    this.clear();
    const c = p.cam;
    const hy = c.H / 2 - c.f * Math.tan(c.pitch);
    p.sky.forEach((s, i) => this.skyBuf.set(s, i * 3));

    const common = (L: Record<string, WebGLUniformLocation | null>) => {
      gl.uniform2f(L.u_res, this.W, this.H);
      gl.uniform1f(L.u_dpr, this.dpr);
      gl.uniform4f(L.u_cam, c.z, c.h, c.pitch, c.f);
      gl.uniform1f(L.u_time, p.time);
      gl.uniform1f(L.u_wl, p.waterline);
      gl.uniform3fv(L.u_sky, this.skyBuf);
      gl.uniform1f(L.u_elTop, p.elTop);
      gl.uniform3f(L.u_glowA, ...p.glowCols[0]);
      gl.uniform3f(L.u_glowB, ...p.glowCols[1]);
      gl.uniform3f(L.u_glowC, ...p.glowCols[2]);
      gl.uniform1f(L.u_glow, p.glow);
      gl.uniform3f(L.u_sunDir, ...p.sunDir);
    };

    // the sky
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.sky);
    let L = this.locSky;
    common(L);
    gl.uniform3f(L.u_sunCol, ...p.sunCol);
    gl.uniform1f(L.u_sunDisc, p.sunDir[1] > -0.02 ? 1 : 0);
    gl.uniform3f(L.u_moonDir, ...p.moonDir);
    gl.uniform3f(L.u_moonCol, ...p.ink);
    gl.uniform1f(L.u_moonFrac, p.moonFrac);
    gl.uniform1f(L.u_moonWax, p.moonWaxing ? 1 : 0);
    gl.uniform1f(L.u_moonOn, p.moonDir[1] > -0.01 ? (p.dark ? 0.9 : 0.4) : 0);
    gl.uniform1f(L.u_night, p.dark ? p.night : 0);
    gl.uniform3f(L.u_star, ...p.ink);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the water
    if (hy < this.H + 60) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(this.water);
      L = this.locWater;
      common(L);
      gl.uniform1f(L.u_hy, hy);
      gl.uniform1f(L.u_rows, this.rows);
      gl.uniform1f(L.u_rough, p.seaAmp);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.ripple);
      gl.uniform1i(L.u_ripple, 0);
      gl.uniform2f(L.u_sea, p.seaAmp, p.seaLen);
      const sets = p.sets.slice(0, MAX_SETS);
      this.setBuf.fill(0);
      this.colBuf.fill(0);
      sets.forEach((s, i) => {
        this.setBuf.set([s.z, s.amp, s.w, s.weight], i * 4);
        this.colBuf.set([s.col[0], s.col[1], s.col[2], s.tint], i * 4);
      });
      gl.uniform4fv(L.u_set, this.setBuf);
      gl.uniform4fv(L.u_setCol, this.colBuf);
      gl.uniform1i(L.u_sn, sets.length);
      gl.uniform3f(L.u_body, ...p.body);
      gl.uniform3f(L.u_sand, ...p.sand);
      gl.uniform3f(L.u_foam, ...p.foam);
      gl.uniform3f(L.u_sunCol, ...p.sunCol);
      gl.uniform1f(L.u_sunInt, p.sunInt);
      gl.uniform3f(L.u_moonDir, ...p.moonDir);
      gl.uniform1f(L.u_moonInt, p.moonInt);
      gl.uniform1f(L.u_dark, p.dark ? 1 : 0);
      gl.uniform1f(L.u_shore, p.shoreZ);
      gl.bindVertexArray(this.vao);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }
}
