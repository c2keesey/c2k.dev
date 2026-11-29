/**
 * The world, drawn in one WebGL2 pass plus a point pass for the real stars.
 *
 * Pass 1 (full screen): the sky by altitude, the sun's glow and disc, the moon with its
 * real phase, the project stars, and below the horizon the sea in the site's line art:
 * perspective wave lines, every push travelling in as a swell, each project star's
 * reflection broken into glints along the waves and scattered wider where a swell runs
 * through it, the sun's and moon's own glitter paths, the shore at your feet, and
 * bioluminescence in the wake of the pointer.
 *
 * Pass 2 (points): the 1,630 naked-eye stars of the Yale catalogue, projected for the
 * moment shown, turned by the real sidereal time.
 */
import { BRIGHT_STARS } from '@/data/stars';
import { lchToSrgb8, type LCH } from '@/lib/sky';
import { OCEAN_BEACH } from '@/lib/ocean';
import { PROJECTS, ROUTE_ORDER } from '@/data/projects';
import type { Frame } from './engine';
import { night } from './engine';

const MAX_SWELLS = 48;
const MAX_SPARKS = 28;
const N_STARS = PROJECTS.length;

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uScale;
uniform float uTime;
uniform float uHor;
uniform float uShore;
uniform float uPxDeg;
uniform vec3 uSkyTop, uSkyMid, uSkyHor, uSea, uFg, uEmber, uPink, uPrimary;
uniform float uGlow, uDark, uDay, uMotion, uReflect;
uniform vec4 uSun;   // x, y, alt, inView
uniform vec4 uMoon;  // x, y, fraction, alt
uniform vec2 uMoonLimb;
uniform vec3 uRoutes[7];
uniform vec4 uStarA[${N_STARS}]; // x, y, light (0..1, already x visibility), route
uniform vec4 uStarB[${N_STARS}]; // twinkle rate, reach (0..1 of the sea), state, highlight
uniform vec4 uSwell[${MAX_SWELLS}]; // progress, weight, alpha, route
uniform int uSwellN;
uniform vec4 uSpark[${MAX_SPARKS}]; // x, y, age (s), strength
uniform float uFoam;
uniform float uFog, uWaveAmp, uWaveT, uFogDrift;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// the base home's swell: waves inside sets, scaled by distance
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
float wave(float x, float d, float k, float t) {
  float a = (0.5 + 7.0 * pow(d, 1.6)) * uWaveAmp;
  float sc = 0.12 + d;
  return a * (0.6 * sin((x * 0.011) / sc + t * 0.55 + k * 0.7) + 0.4 * sin((x * 0.023) / sc - t * 0.32 + k * 1.9));
}

const float NL = 38.0;

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  float W = uRes.x / uScale, H = uRes.y / uScale;
  float t = uTime * uMotion;
  vec3 col;

  if (px.y < uHor) {
    // ── sky, by altitude ──
    float alt = (uHor - px.y) / uPxDeg;
    float a1 = smoothstep(0.0, 14.0, alt);
    float a2 = smoothstep(10.0, 60.0, alt);
    col = mix(mix(uSkyHor, uSkyMid, a1), uSkyTop, a2);
    // the sun's glow, wide and low (the base home's sunset, now in light)
    vec2 g = (px - vec2(uSun.x, uHor)) / vec2(1.9, 1.0);
    float r = max(W, H) * 0.55;
    float gd = length(g) / r;
    float glow = uGlow * uSun.w;
    col += uEmber * 0.30 * glow * exp(-gd * gd * 9.0);
    col += uPink * 0.16 * glow * exp(-gd * gd * 3.0);
    col += uPrimary * 0.06 * glow * exp(-gd * 1.6);
    // the sun
    if (uSun.z > -1.0 && uSun.w > 0.0) {
      float sd = length(px - uSun.xy);
      col += uEmber * (0.28 * exp(-sd / 30.0) + 0.9 * smoothstep(7.0, 5.5, sd));
    }
    // the moon, lit on the side that faces the sun
    if (uMoon.w > -1.0) {
      vec2 mp = px - uMoon.xy;
      float md = length(mp);
      float mr = 7.0;
      vec3 mcol = vec3(0.93, 0.92, 0.86);
      float halo = exp(-md / 26.0) * 0.16 * uMoon.z * (0.4 + 0.6 * uDark);
      col += mcol * halo;
      if (md < mr + 1.0) {
        vec2 q = mp / mr;
        float u = dot(q, uMoonLimb);
        float v = dot(q, vec2(-uMoonLimb.y, uMoonLimb.x));
        float c = 2.0 * uMoon.z - 1.0;
        float edge = -c * sqrt(max(0.0, 1.0 - v * v));
        float lit = smoothstep(edge - 0.08, edge + 0.08, u);
        float disc = smoothstep(1.0, 0.85, length(q));
        col = mix(col, mix(col * 0.92 + mcol * 0.05, mcol, lit), disc);
      }
    }
    // horizon line
    float hl = exp(-abs(px.y - uHor) * 1.2);
    col += uFg * (0.06 + 0.2 * uGlow * uSun.w) * hl * (1.0 - 0.6 * uFog);
    // the fog bank, as thick as the real low cloud, drifting on the real wind
    if (uFog > 0.01) {
      float n = fbm(vec2(px.x * 0.0035 + uFogDrift, alt * 0.22 + uTime * 0.01 * uMotion));
      float band = smoothstep(11.0 + 8.0 * uFog, 0.0, alt) * (0.45 + 0.75 * n);
      vec3 fogCol = mix(uSkyHor, uSkyMid, 0.35) * (1.06 + 0.1 * uDay) + vec3(0.11, 0.075, 0.05) * uDark;
      col = mix(col, fogCol, clamp(band * uFog * 0.95, 0.0, 0.92));
    }
  } else {
    // ── the sea ──
    float span = max(H - uHor, 1.0);
    float dd = (px.y - uHor) / span;
    col = mix(uSkyHor * 0.9, uSea, smoothstep(0.0, 0.12, dd));
    // wave lines: find the nearest few in perspective
    float kf = NL * pow(clamp(dd, 0.0, 1.0), 1.0 / 1.9);
    float lineMask = 0.0, lineGlint = 0.0;
    for (int j = -1; j <= 2; j++) {
      float k = floor(kf) + float(j);
      if (k < 1.0) continue;
      float d = k / NL;
      float y = uHor + span * pow(d, 1.9) + wave(px.x, d, k, uWaveT * uMotion);
      float dist = abs(px.y - y);
      float base = 0.045 + 0.12 * d;
      lineMask = max(lineMask, base * smoothstep(1.1, 0.2, dist));
      lineGlint = max(lineGlint, smoothstep(2.2 + 2.0 * d, 0.0, dist));
    }
    col = mix(col, uFg, lineMask);
    if (uFog > 0.01) {
      float n = fbm(vec2(px.x * 0.004 + uFogDrift * 1.3, dd * 6.0));
      vec3 fogCol = mix(uSkyHor, uSkyMid, 0.35) * (1.06 + 0.1 * uDay) + vec3(0.075, 0.05, 0.03) * uDark;
      col = mix(col, fogCol, clamp(smoothstep(0.32, 0.0, dd) * uFog * (0.35 + 0.5 * n), 0.0, 0.85));
    }

    // swells: every push from the last week, travelling in
    float scatter = 0.0;
    float swellA = 0.0;
    vec3 swellC = uFg;
    float shoreSpan = max(uShore - uHor, 1.0);
    for (int i = 0; i < ${MAX_SWELLS}; i++) {
      if (i >= uSwellN) break;
      vec4 s = uSwell[i];
      float ys0 = uHor + shoreSpan * pow(s.x, 1.6);
      float d = (ys0 - uHor) / span;
      if (abs(px.y - ys0) > 40.0) continue;
      float k = d * NL;
      float curl = s.x > 0.985 ? (s.x - 0.985) / 0.015 : 0.0;
      float a = (0.5 + 7.0 * pow(d, 1.6)) * (1.2 + 0.6 * s.y) * uWaveAmp;
      float sc = 0.12 + d;
      float wt = uWaveT * uMotion;
      float ys = ys0 - curl * (3.0 + 4.0 * s.y) + a * (0.6 * sin((px.x * 0.011) / sc + wt * 0.55 + k * 0.7) + 0.4 * sin((px.x * 0.023) / sc - wt * 0.32 + k * 1.9));
      float lw = (0.5 + 1.1 * pow(d, 0.8)) * (1.0 + 2.4 * s.y);
      float m = smoothstep(lw * 0.5 + 0.8, lw * 0.5 - 0.3, abs(px.y - ys));
      // a set of swells stacks to its strongest line, not to white
      if (m * s.z > swellA) { swellA = m * s.z; swellC = uRoutes[int(s.w)]; }
      // a swell breaks up any light lying on the water where it passes
      scatter = max(scatter, (0.6 + 2.6 * s.y) * exp(-pow((px.y - ys) / (6.0 + 22.0 * d), 2.0)));
    }

    col = mix(col, swellC, swellA);

    // the project stars' reflections
    vec3 refl = vec3(0.0);
    float shimmer = noise(vec2(px.y * 0.12, t * 0.9));
    for (int i = 0; i < ${N_STARS}; i++) {
      vec4 A = uStarA[i];
      vec4 B = uStarB[i];
      if (A.z <= 0.002 || A.y > uHor) continue;
      float reach = B.y * uReflect;
      if (dd > reach) continue;
      float w = (1.2 + 26.0 * dd) * (1.0 + scatter) * (0.55 + 0.6 * A.z);
      float jit = (noise(vec2(px.y * 0.21 + float(i) * 13.0, t * 0.8 + float(i))) - 0.5) * w * 1.1;
      float dx = px.x - A.x + jit;
      if (abs(dx) > w * 3.0) continue;
      float g = exp(-(dx * dx) / (w * w));
      float sparkle = smoothstep(0.42, 0.9, noise(vec2(px.x * 0.11 / (0.25 + dd) + float(i) * 7.1, px.y * 0.33 + t * 1.3)));
      float fade = smoothstep(reach, reach * 0.55, dd) * (0.35 + 0.65 * smoothstep(0.0, 0.06, dd)) * (1.0 - 0.45 * dd);
      float tw = 1.0 + 0.25 * sin(t * B.x + float(i) * 2.3) * step(0.01, B.x);
      float hi = 1.0 + 1.4 * B.w;
      float e = A.z * g * fade * tw * hi * (0.12 + 1.15 * lineGlint * sparkle + 0.18 * sparkle);
      vec3 rc = mix(uRoutes[int(A.w)], vec3(1.0), 0.3);
      refl += rc * e;
    }
    col += refl * (0.55 + 0.45 * uDark);

    // the sun's own glitter path, and the moon's
    if (uSun.w > 0.0 && uSun.z > -2.0) {
      float w = (6.0 + 160.0 * dd) * (1.0 + 0.4 * scatter);
      float dx = px.x - uSun.x;
      float g = exp(-dx * dx / (w * w));
      float sp = smoothstep(0.35, 0.85, noise(vec2(px.x * 0.06 / (0.25 + dd), px.y * 0.3 + t * 1.1)));
      float strength = clamp(uGlow * 1.2 + (uSun.z > 0.0 ? clamp(1.0 - uSun.z / 30.0, 0.0, 1.0) * 0.5 : 0.0), 0.0, 1.0);
      col += uEmber * g * strength * (0.08 + 0.7 * lineGlint * sp) * (1.0 - dd * 0.4);
    }
    if (uMoon.w > 0.0) {
      float w = (3.0 + 90.0 * dd) * (1.0 + 0.5 * scatter);
      float dx = px.x - uMoon.x;
      float g = exp(-dx * dx / (w * w));
      float sp = smoothstep(0.45, 0.9, noise(vec2(px.x * 0.08 / (0.25 + dd), px.y * 0.31 + t * 1.2)));
      col += vec3(0.85, 0.88, 0.95) * g * uMoon.z * uDark * (0.05 + 0.6 * lineGlint * sp) * smoothstep(0.0, 8.0, uMoon.w);
    }

    // bioluminescence: blue-green sparks in the wake of the pointer, only in the dark
    if (uDark > 0.05) {
      vec3 bio = vec3(0.35, 0.95, 0.9);
      float acc = 0.0;
      for (int i = 0; i < ${MAX_SPARKS}; i++) {
        vec4 s = uSpark[i];
        if (s.w <= 0.0) continue;
        float life = 1.0 - s.z / 2.4;
        if (life <= 0.0) continue;
        vec2 dv = (px - s.xy) * vec2(1.0, 2.0);
        float spread = 6.0 + 26.0 * s.z;
        if (dot(dv, dv) > (spread + 14.0) * (spread + 14.0)) continue;
        // a faint bloom where the water was disturbed
        acc += exp(-dot(dv, dv) / (spread * spread)) * 0.12 * life * s.w;
        // and the plankton themselves: points that drift apart and wink out one by one
        for (int k = 0; k < 6; k++) {
          float fk = float(k) + float(i) * 6.0;
          vec2 dir = vec2(hash(vec2(fk, 1.7)) - 0.5, (hash(vec2(fk, 9.1)) - 0.5) * 0.5);
          vec2 q = s.xy + dir * spread * 1.6;
          float born = hash(vec2(fk, 4.2)) * 0.5;
          float lk = clamp((s.z - born) * 3.0, 0.0, 1.0) * clamp(1.0 - (s.z - born) / (1.2 + hash(vec2(fk, 3.3)) * 1.1), 0.0, 1.0);
          float d2 = dot(px - q, px - q);
          acc += exp(-d2 / 1.6) * 1.6 * lk * s.w + exp(-d2 / 30.0) * 0.12 * lk * s.w;
        }
      }
      col += bio * acc * uDark;
    }

    // the shore at your feet, riding the tide
    float swash = (sin(t * 0.5712) * 8.0 + sin(t * 0.9) * 2.0);
    float sy = uShore + swash + 3.0 * sin(px.x * 0.006 + t * 0.2) + 2.0 * sin(px.x * 0.017 - t * 0.5);
    if (px.y > sy) {
      col = mix(col, uSkyHor * 0.75 + uSea * 0.25, 0.55);
    }
    col = mix(col, uFg, 0.22 * smoothstep(1.2, 0.2, abs(px.y - sy)));
    // foam from swells that just broke
    float fn = step(0.6, noise(vec2(px.x * 0.09, t * 0.3))) * uFoam;
    col = mix(col, uFg, 0.35 * fn * smoothstep(5.0, 0.0, abs(px.y - (sy - 5.0))));
  }

  // ── the project stars themselves (sky and chart) ──
  for (int i = 0; i < ${N_STARS}; i++) {
    vec4 A = uStarA[i];
    if (A.z <= 0.002) continue;
    vec2 dv = px - A.xy;
    float d = length(dv);
    if (d > 150.0) continue;
    vec4 B = uStarB[i];
    vec3 rc = uRoutes[int(A.w)];
    float tw = 1.0 + 0.3 * sin(t * B.x + float(i) * 2.3) * step(0.01, B.x) + 0.12 * sin(t * B.x * 2.7 + float(i)) * step(0.01, B.x);
    float hi = B.w;
    float rad = 1.6 + 2.6 * A.z;
    float core = smoothstep(rad, rad * 0.25, d);
    float halo = exp(-d / (5.0 + 16.0 * A.z + 10.0 * hi + 9.0 * uFog)) * (0.35 + 0.5 * hi + 0.15 * uFog) * smoothstep(150.0, 70.0, d);
    // diffraction spikes on the bright ones
    float spike = (exp(-abs(dv.x) * 1.4) * exp(-abs(dv.y) / (7.0 + 30.0 * A.z)) + exp(-abs(dv.y) * 1.4) * exp(-abs(dv.x) / (7.0 + 30.0 * A.z))) * smoothstep(0.55, 0.95, A.z) * 0.5;
    float e = A.z * tw;
    if (B.z == 1.0) {
      // standby: a hollow ring, steady
      float ring = smoothstep(1.2, 0.0, abs(d - (rad + 1.5)));
      col += rc * (ring * 0.9 + halo * 0.25) * A.z;
    } else if (B.z == 3.0) {
      // offline: a dark ring
      float ring = smoothstep(1.2, 0.0, abs(d - (rad + 1.5)));
      col = mix(col, uFg * 0.5, ring * 0.7 * A.z);
    } else {
      col += mix(rc, vec3(1.0), 0.55) * core * e * 1.2 + rc * (halo + spike) * e;
    }
  }

  o = vec4(col, 1.0);
}`;

const SVERT = `#version 300 es
in vec4 aStar; // ra deg, dec deg, mag, kelvin
uniform vec2 uView; // css W, H
uniform float uScale, uHor, uPxDeg, uLst, uLat, uDark, uTime, uMotion, uFog;
out vec4 vCol;
out float vSize;
vec3 kelvin(float k) {
  float t = clamp((k - 3000.0) / 9000.0, 0.0, 1.0);
  return mix(vec3(1.0, 0.72, 0.48), mix(vec3(1.0, 0.97, 0.92), vec3(0.72, 0.82, 1.0), smoothstep(0.25, 1.0, t)), smoothstep(0.0, 0.3, t));
}
void main() {
  float d2r = 0.017453292519943295;
  float H = uLst - aStar.x * d2r;
  float dec = aStar.y * d2r, phi = uLat * d2r;
  float alt = asin(sin(phi) * sin(dec) + cos(phi) * cos(dec) * cos(H));
  float az = atan(sin(H), cos(H) * sin(phi) - tan(dec) * cos(phi)) / d2r + 180.0;
  float rel = mod(az - 270.0 + 540.0, 360.0) - 180.0;
  float altD = alt / d2r;
  float x = uView.x * 0.5 + rel * uPxDeg;
  float y = uHor - altD * uPxDeg;
  gl_Position = vec4((x / uView.x) * 2.0 - 1.0, 1.0 - (y / uView.y) * 2.0, 0.0, 1.0);
  float mag = aStar.z;
  float vis = 1.9 * uDark * (1.0 - 0.88 * uFog * (1.0 - smoothstep(20.0, 70.0, altD) * 0.4)) * clamp(1.25 - mag * 0.21, 0.08, 1.0) * smoothstep(0.0, 3.0, altD);
  // scintillation: stronger low in the sky
  float tw = 1.0 + uMotion * (0.25 + 0.35 * (1.0 - smoothstep(0.0, 40.0, altD))) * sin(uTime * (1.5 + fract(aStar.x * 7.13) * 3.0) + aStar.y);
  vCol = vec4(kelvin(aStar.w) * vis * tw, 1.0);
  vSize = clamp(5.6 - 0.75 * mag, 2.3, 7.0) * uScale;
  gl_PointSize = vSize;
  if (altD < -0.5) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}`;

const SFRAG = `#version 300 es
precision mediump float;
in vec4 vCol;
in float vSize;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  float a = exp(-d * 3.2);
  o = vec4(vCol.rgb * a, a);
}`;

/* ───────────── renderer ───────────── */

interface Spark { x: number; y: number; t0: number; s: number }

export class WorldGL {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private sprog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private su: Record<string, WebGLUniformLocation | null> = {};
  private quad: WebGLVertexArrayObject;
  private starVao: WebGLVertexArrayObject;
  private starCount: number;
  private sparks: Spark[] = [];
  private lastSpark = { x: -999, y: -999 };
  scale = 1;
  private lastNow = 0;
  private lit = new Float32Array(N_STARS);
  private dim = new Float32Array(N_STARS).fill(1);
  private waveT = 0;
  private fogDrift = 0;
  private bufA = new Float32Array(N_STARS * 4);
  private bufB = new Float32Array(N_STARS * 4);
  private bufS = new Float32Array(MAX_SWELLS * 4);
  private bufK = new Float32Array(MAX_SPARKS * 4);
  private routeIndex: Record<string, number> = Object.fromEntries(ROUTE_ORDER.map((r, i) => [r, i]));

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('webgl2 unavailable');
    this.gl = gl;
    this.prog = link(gl, VERT, FRAG);
    this.sprog = link(gl, SVERT, SFRAG);
    for (const n of [
      'uRes', 'uScale', 'uTime', 'uHor', 'uShore', 'uPxDeg', 'uSkyTop', 'uSkyMid', 'uSkyHor', 'uSea', 'uFg', 'uEmber', 'uPink', 'uPrimary',
      'uGlow', 'uDark', 'uDay', 'uMotion', 'uReflect', 'uSun', 'uMoon', 'uMoonLimb', 'uRoutes', 'uStarA', 'uStarB', 'uSwell', 'uSwellN', 'uSpark', 'uFoam',
      'uFog', 'uWaveAmp', 'uWaveT', 'uFogDrift',
    ])
      this.u[n] = gl.getUniformLocation(this.prog, n);
    for (const n of ['uView', 'uScale', 'uHor', 'uPxDeg', 'uLst', 'uLat', 'uDark', 'uTime', 'uMotion', 'uFog']) this.su[n] = gl.getUniformLocation(this.sprog, n);

    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const rows = BRIGHT_STARS.split(';').map((r) => r.split(',').map(Number));
    this.starCount = rows.length;
    const data = new Float32Array(rows.flat());
    this.starVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.starVao);
    const sb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sb);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const sl = gl.getAttribLocation(this.sprog, 'aStar');
    gl.enableVertexAttribArray(sl);
    gl.vertexAttribPointer(sl, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  resize(W: number, H: number, quality: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.scale = Math.max(0.5, dpr * quality);
    this.canvas.width = Math.round(W * this.scale);
    this.canvas.height = Math.round(H * this.scale);
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
  }

  pointer(x: number, y: number, f: Frame | null, now: number) {
    if (!f || y < f.hor + 4) return;
    const dx = x - this.lastSpark.x, dy = y - this.lastSpark.y;
    if (dx * dx + dy * dy < 14 * 14) return;
    this.lastSpark = { x, y };
    this.sparks.push({ x, y, t0: now, s: 0.7 + Math.random() * 0.5 });
    if (this.sparks.length > MAX_SPARKS) this.sparks.shift();
  }
  burst(x: number, y: number, now: number) {
    for (let i = 0; i < 6; i++) this.sparks.push({ x: x + (Math.random() - 0.5) * 40, y: y + (Math.random() - 0.5) * 14, t0: now - i * 40, s: 1.3 });
    while (this.sparks.length > MAX_SPARKS) this.sparks.shift();
  }

  render(f: Frame, now: number, motion: boolean) {
    const gl = this.gl;
    const { W, H, pal, sky } = f;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.quad);
    const u = this.u;
    const t = now / 1000;
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uScale, this.scale);
    gl.uniform1f(u.uTime, t);
    gl.uniform1f(u.uHor, f.hor);
    gl.uniform1f(u.uShore, f.shore);
    gl.uniform1f(u.uPxDeg, f.pxPerDeg);
    const v3 = (n: string, c: LCH) => {
      const [r, g, b] = lchToSrgb8(c);
      gl.uniform3f(u[n], r / 255, g / 255, b / 255);
    };
    v3('uSkyTop', pal.skyTop);
    v3('uSkyMid', pal.skyMid);
    v3('uSkyHor', pal.skyHor);
    v3('uSea', pal.sea);
    v3('uFg', pal.fg);
    v3('uEmber', pal.ember);
    v3('uPink', pal.pink);
    v3('uPrimary', pal.primary);
    gl.uniform1f(u.uGlow, pal.glow);
    gl.uniform1f(u.uDark, pal.dark);
    gl.uniform1f(u.uDay, pal.day);
    gl.uniform1f(u.uMotion, motion ? 1 : 0);
    gl.uniform1f(u.uReflect, f.reflect);
    // the real sea state: wave height sets the chop, the swell period its rhythm
    const wx = f.wx;
    const fog = wx?.fog ?? 0;
    const amp = wx?.wave != null ? Math.min(1.8, Math.max(0.55, wx.wave / 1.3)) : 1;
    const rate = wx?.swellPeriod ? Math.min(1.5, Math.max(0.6, 11 / wx.swellPeriod)) : 1;
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    this.waveT += dt * rate;
    // fog drifts downwind: a westerly carries it east, toward the viewer's left in a view due west
    const wind = wx?.wind ?? 8;
    const dir = wx?.windDir != null ? Math.sin(((wx.windDir - 270) * Math.PI) / 180) : 0;
    this.fogDrift += dt * (0.02 + wind * 0.004) * (dir >= 0 ? 1 : -1);
    gl.uniform1f(u.uFog, fog);
    gl.uniform1f(u.uWaveAmp, amp);
    gl.uniform1f(u.uWaveT, this.waveT);
    gl.uniform1f(u.uFogDrift, this.fogDrift);

    const proj = (alt: number, az: number) => {
      const rel = ((((az - 270) % 360) + 540) % 360) - 180;
      return { x: W / 2 + rel * f.pxPerDeg, y: f.hor - alt * f.pxPerDeg, rel };
    };
    const sp = proj(sky.sun.alt, sky.sun.az);
    const inView = Math.abs(sp.rel) < 85 ? 1 : 0;
    gl.uniform4f(u.uSun, sp.x, sp.y, sky.sun.alt, inView);
    const mp = proj(sky.moon.alt, sky.moon.az);
    const moonIn = Math.abs(mp.rel) < 70 && sky.moon.alt > -1;
    gl.uniform4f(u.uMoon, mp.x, mp.y, sky.moon.fraction, moonIn ? sky.moon.alt : -5);
    // the lit limb faces the sun
    let lx = sp.x - mp.x, ly = sp.y - mp.y;
    const ll = Math.hypot(lx, ly) || 1;
    lx /= ll;
    ly /= ll;
    gl.uniform2f(u.uMoonLimb, lx, ly);

    const routeCols: number[] = [];
    for (const r of ROUTE_ORDER) {
      const [a, b, c] = lchToSrgb8(pal.routes[r]);
      routeCols.push(a / 255, b / 255, c / 255);
    }
    const [fr, fg, fb] = lchToSrgb8(pal.fg);
    routeCols.push(fr / 255, fg / 255, fb / 255);
    gl.uniform3fv(u.uRoutes, routeCols);

    // stars
    const sel = night.selected, hov = night.hovered, focus = night.routeFocus;
    // selection and hover ease in over ~200ms rather than snapping
    const k = motion ? 0.16 : 1;
    PROJECTS.forEach((p, i) => {
      const s = f.byId[p.id];
      const st = night.status[p.id] ?? p.status;
      this.lit[i] += ((sel ? (sel === p.id ? 1 : 0) : hov === p.id ? 0.6 : 0) - this.lit[i]) * k;
      this.dim[i] += (((sel && sel !== p.id) || (focus && p.route !== focus) ? 0.45 : 1) - this.dim[i]) * k;
      const lit = this.lit[i];
      const dim = this.dim[i];
      const level = night.levels[p.id] ?? 0;
      const light = Math.min(1, s.b + level * 0.06);
      this.bufA.set([s.x, s.y, light * s.vis * dim, this.routeIndex[p.route]], i * 4);
      const rate = !motion ? 0 : st === 'standby' || st === 'offline' ? 0 : p.activity === 'active' ? 3.1 : p.activity === 'periodic' ? 1.25 : 0.6;
      const state = st === 'standby' ? 1 : st === 'offline' ? 3 : st === 'deploying' ? 2 : 0;
      // every light reaches the near water; brightness is in its intensity and width
      const reach = 0.9 + 0.1 * light;
      this.bufB.set([state === 2 ? rate * 2.4 : rate, Math.min(1, reach * (f.mobile ? tierReach(p.kind) : 1)), state, lit], i * 4);
    });
    gl.uniform4fv(u.uStarA, this.bufA);
    gl.uniform4fv(u.uStarB, this.bufB);

    // swells
    const TRAVEL = 7 * 86_400_000;
    const FOAM = 90 * 60_000;
    let n = 0;
    let foam = 0;
    const live: Array<[number, number, number, number]> = [];
    for (const p of night.pushes) {
      const age = f.T - Date.parse(p.at);
      if (age < 0) continue;
      if (age > TRAVEL) {
        if (age < TRAVEL + FOAM) foam = Math.max(foam, 1 - (age - TRAVEL) / FOAM);
        continue;
      }
      const w = p.commits == null ? 0 : (Math.min(p.commits, 10) - 1) / 9;
      const d = (age / TRAVEL) ** 1.6;
      live.push([age / TRAVEL, w, Math.min(0.85, 0.03 + 0.28 * d + 0.12 * w), p.private ? 6 : routeOfRepo(p.repo)]);
    }
    // a busy week has more swells than the shader holds: keep the nearest and heaviest
    live.sort((a, b) => b[0] ** 1.6 + b[1] * 0.5 - (a[0] ** 1.6 + a[1] * 0.5));
    for (const s of live.slice(0, MAX_SWELLS)) this.bufS.set(s, n++ * 4);
    gl.uniform4fv(u.uSwell, this.bufS);
    gl.uniform1i(u.uSwellN, n);
    gl.uniform1f(u.uFoam, foam);

    // sparks
    this.bufK.fill(0);
    this.sparks = this.sparks.filter((s) => now - s.t0 < 2400);
    this.sparks.forEach((s, i) => this.bufK.set([s.x, s.y, (now - s.t0) / 1000, s.s], i * 4));
    gl.uniform4fv(u.uSpark, this.bufK);

    gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the real stars
    if (pal.dark > 0.01) {
      gl.useProgram(this.sprog);
      gl.bindVertexArray(this.starVao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const su = this.su;
      gl.uniform2f(su.uView, W, H);
      gl.uniform1f(su.uScale, this.scale);
      gl.uniform1f(su.uHor, f.hor);
      gl.uniform1f(su.uPxDeg, f.pxPerDeg);
      gl.uniform1f(su.uLst, sky.lst);
      gl.uniform1f(su.uLat, OCEAN_BEACH.lat);
      gl.uniform1f(su.uDark, pal.dark);
      gl.uniform1f(su.uTime, t);
      gl.uniform1f(su.uMotion, motion ? 1 : 0);
      gl.uniform1f(su.uFog, fog);
      gl.drawArrays(gl.POINTS, 0, this.starCount);
      gl.disable(gl.BLEND);
    }
  }

  /**
   * Luminance of the rendered pixels under each css rect (call right after render, while
   * the frame is still in the drawing buffer). Returns [darkest, brightest] per rect,
   * at the 3rd and 97th percentiles so a lone star doesn't decide.
   */
  sample(rects: Array<{ x: number; y: number; w: number; h: number }>): Array<[number, number] | null> {
    const gl = this.gl;
    const lin = (v: number) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return rects.map((r) => {
      const x = Math.max(0, Math.floor(r.x * this.scale));
      const w = Math.min(this.canvas.width - x, Math.ceil(r.w * this.scale));
      const yTop = Math.max(0, Math.floor(r.y * this.scale));
      const h = Math.min(this.canvas.height - yTop, Math.ceil(r.h * this.scale));
      if (w <= 0 || h <= 0) return null;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(x, this.canvas.height - yTop - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const ys: number[] = [];
      for (let i = 0; i < buf.length; i += 8) ys.push(0.2126 * lin(buf[i]) + 0.7152 * lin(buf[i + 1]) + 0.0722 * lin(buf[i + 2]));
      ys.sort((a, b) => a - b);
      return [ys[Math.floor(ys.length * 0.01)], ys[Math.floor(ys.length * 0.99)]];
    });
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** on phones the small builds' lights only reach the far water; the projects' reach the near */
function tierReach(kind: string) {
  return kind === 'satellite' ? 0.5 : 1;
}

const ROUTE_OF_REPO: Record<string, number> = Object.fromEntries(
  PROJECTS.filter((p) => p.repo).map((p) => [p.repo!, ROUTE_ORDER.indexOf(p.route)]),
);
// the site's own repo name differs from its project id
function routeOfRepo(repo: string) {
  return ROUTE_OF_REPO[repo] ?? 6;
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}
