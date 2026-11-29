/**
 * The world, on the GPU: sky, sun, moon, stars and the water, drawn as line art.
 *
 * The water is a real height field, and what you see are its contour lines. Standing
 * on the beach those contours are the familiar lines of swell running to the horizon;
 * from above, over the almanac, the same contours bend (a straight-line field morphing
 * into a radial one) into rings around the almanac's centre, and their strength follows
 * the year's weekly commits: spring tides of work bright, neap tides faint.
 *
 * Stars are a fixed random sky turned by real sidereal time, so when the scroll runs the
 * clock forward they wheel about the pole, trailing. The sun and moon sit where they
 * really are; the moon wears its real phase.
 */
import type { Palette, RGB } from '@/lib/daylight';
import { siderealTime, toHorizontal } from '@/lib/sky';
import { clock } from '@/lib/daylight';
import { OCEAN_BEACH } from '@/lib/ocean';
import { camera, dirOf, project, projectPoint, swellZ, toWater, SHORE_Z, type Camera } from './camera';
import { clamp, scene, smoothstep } from './scene';

const MAX_SWELLS = 48;

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform vec3 uCamPos, uF, uR, uU;
uniform vec2 uTan;
uniform vec3 uBg, uFg, uZenith, uHorizon, uWater, uEmber, uPink, uPrimary;
uniform float uGlow, uDark, uLight;
uniform vec3 uSun;      // screen px x, y, visible (0/1)
uniform vec3 uSunCol;
uniform float uSunAlt;
uniform vec4 uMoon;     // screen px x, y, visible, lit fraction
uniform vec2 uMoonLit;  // screen-space direction toward the sun from the moon
uniform vec3 uMoonCol;
uniform float uGlitterSun, uGlitterMoon;
uniform float uRing;    // 0 straight swell lines … 1 rings around the almanac
uniform vec2 uCenter;   // world xz of the almanac's centre
uniform float uRingIn, uRingOut;
uniform float uEnv[52];
uniform float uShoreZ;
uniform float uSpacing;
uniform vec4 uSwell[${MAX_SWELLS}];     // z, thickness px, alpha, unused
uniform vec3 uSwellCol[${MAX_SWELLS}];
uniform int uSwellN;
uniform vec4 uRipple[8];   // world x, z, age s, strength
uniform float uFade;       // overall line strength (fades lines during theme crossings etc.)
uniform float uGraph;      // 0..1 graph mode: the water quietens under the network
uniform float uWaveT;
uniform mat3 uGal;        // world direction → galactic (x toward the centre, z the north galactic pole)
uniform float uHighZ;      // where the waterline sits at the day's highest tide
uniform vec3 uSunDir, uMoonDir;
uniform float uSunGlint, uMoonGlint;
uniform vec4 uBody[24];    // world x, z, direction of travel
uniform int uBodyN;
uniform float uWakeAmt;

float waveH(vec2 p, float t) {
  float h = 0.0;
  h += 0.030 * sin(dot(p, vec2(0.16, 0.99)) * 5.1 - t * 0.55);
  h += 0.020 * sin(dot(p, vec2(-0.32, 0.95)) * 8.3 - t * 0.42 + 1.7);
  h += 0.010 * sin(dot(p, vec2(0.55, 0.83)) * 15.0 - t * 0.9);
  h += 0.006 * sin(dot(p, vec2(-0.7, 0.71)) * 23.0 - t * 1.3);
  return h;
}

float lineMask(float v, float px) {
  float w = fwidth(v);
  float a = abs(fract(v + 0.5) - 0.5);
  float m = clamp(px * 0.5 + 0.5 - a / max(w, 1e-5), 0.0, 1.0);
  return m * (1.0 - smoothstep(0.18, 0.5, w));
}

void main() {
  vec2 frag = gl_FragCoord.xy / uDpr;
  vec2 px = vec2(frag.x, uRes.y - frag.y);           // css px, y down
  vec2 ndc = vec2(frag.x / uRes.x * 2.0 - 1.0, frag.y / uRes.y * 2.0 - 1.0);
  vec3 dir = normalize(uF + ndc.x * uTan.x * uR + ndc.y * uTan.y * uU);
  vec3 col;

  if (dir.y > 0.0) {
    // ── sky ──
    float e = dir.y;
    col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, e));
    // the sunset glow, wide and low, the site's gradient at the horizon
    if (uGlow > 0.01) {
      vec2 d = (px - uSun.xy) / vec2(1.9, 1.0);
      float r = length(d) / (max(uRes.x, uRes.y) * 0.55);
      float g = uGlow;
      // by day the glow is light itself; at dusk it's the site's sunset, ember → pink → violet
      vec3 glowCol = uLight > 0.5 ? mix(uSunCol, uHorizon, smoothstep(0.0, 0.5, r)) : mix(mix(uEmber, uPink, smoothstep(0.0, 0.3, r)), uPrimary, smoothstep(0.3, 0.65, r));
      float a = (0.34 * (1.0 - smoothstep(0.0, 0.28, r)) + 0.16 * (1.0 - smoothstep(0.28, 0.62, r)) * smoothstep(0.0, 0.28, r) + 0.07 * (1.0 - smoothstep(0.62, 1.0, r)) * smoothstep(0.28, 0.62, r));
      col = mix(col, glowCol, a * g * (uLight > 0.5 ? 1.4 : 1.0));
    }
    // the Milky Way's diffuse glow, where the galactic plane really is tonight
    if (uDark > 0.01) {
      vec3 gv = uGal * dir;
      float gb = asin(clamp(gv.z, -1.0, 1.0));
      float gl = atan(gv.y, gv.x);
      float band = exp(-gb * gb / (2.0 * 0.1 * 0.1)) * (0.45 + 0.55 * exp(-gl * gl / 1.4));
      // a dark rift down the middle of the brighter half
      band *= 1.0 - 0.45 * exp(-pow(gb - 0.02, 2.0) / 0.0008) * exp(-gl * gl / 2.5);
      col = mix(col, uFg, band * 0.11 * uDark * smoothstep(0.0, 0.08, dir.y));
    }
    // sun
    if (uSun.z > 0.5) {
      float d = length(px - uSun.xy);
      col = mix(col, uSunCol, (uLight > 0.5 ? 0.5 : 0.14) * exp(-d / 18.0));
      col = mix(col, uSunCol, (uLight > 0.5 ? 0.95 : 0.75) * (1.0 - smoothstep(4.5, 5.5, d)));
    }
    // moon, wearing its phase
    if (uMoon.z > 0.5) {
      vec2 q = (px - uMoon.xy) / 7.0;
      float rr = dot(q, q);
      col = mix(col, uMoonCol, 0.06 * exp(-sqrt(rr) * 0.9) * uDark);
      if (rr < 1.0) {
        vec3 n = vec3(q.x, -q.y, sqrt(1.0 - rr));
        float k = clamp(uMoon.w, 0.0, 1.0);
        float i = acos(2.0 * k - 1.0); // 0 full … pi new
        vec2 s = normalize(vec2(uMoonLit.x, -uMoonLit.y) + 1e-5);
        vec3 L = vec3(s * sin(i), cos(i));
        float lit = smoothstep(-0.06, 0.06, dot(n, L));
        float edge = 1.0 - smoothstep(0.85, 1.0, rr);
        col = mix(col, uMoonCol, (uLight > 0.5 ? 0.25 + 0.55 * lit : 0.12 + 0.78 * lit) * edge * (0.45 + 0.55 * uDark + 0.4 * uLight));
      }
    }
    // horizon line
    float hl = dir.y / max(fwidth(dir.y), 1e-6);
    col = mix(col, uFg, (0.1 + 0.25 * uGlow) * clamp(1.5 - hl, 0.0, 1.0));
  } else {
    // ── water ──
    float k = uCamPos.y / -dir.y;
    vec2 p = uCamPos.xz + dir.xz * k;
    float dist = k;
    float t = uTime;     // wall clock: ripples, the year's pulse
    float tw = uWaveT;   // sea time: runs fast while the scroll turns the day
    float fres = pow(1.0 - clamp(-dir.y, 0.0, 1.0), 5.0);
    // the sea carries the horizon's light: at dawn it brightens from the far edge in
    col = mix(uWater, uHorizon, fres * 0.8);

    float h = waveH(p, tw);
    // the surface's slope, for glints of sun and moon
    vec2 grad = vec2(waveH(p + vec2(0.012, 0.0), tw) - h, waveH(p + vec2(0.0, 0.012), tw) - h) / 0.012;
    vec3 nrm = normalize(vec3(-grad.x * 2.2, 1.0, -grad.y * 2.2));
    vec3 rd = reflect(dir, nrm);

    float rip = 0.0;
    // pointer ripples, and the stones the bodies drop as the almanac resolves
    for (int i = 0; i < 8; i++) {
      vec4 r = uRipple[i];
      if (r.w <= 0.0) continue;
      float rr = r.z * 0.9;
      float dd = length(p - r.xy);
      float fall = exp(-pow(dd - rr, 2.0) / 0.02) * max(0.0, 1.0 - r.z / 2.6);
      rip += fall * 0.04 * r.w * sin(dd * 40.0 - r.z * 6.0);
    }

    // wakes: every body cuts a Kelvin wedge into the contours behind it, and a bow ring
    float wake = 0.0;
    float wakeLit = 0.0;
    if (uRing > 0.01 && uBodyN > 0) {
      for (int i = 0; i < 24; i++) {
        if (i >= uBodyN) break;
        vec4 b = uBody[i];
        vec2 d = p - b.xy;
        float along = dot(d, -b.zw);
        float lat = abs(d.x * b.w - d.y * b.z);
        float bow = exp(-dot(d, d) / 0.0035);
        float wedge = along > 0.0 ? (1.0 - smoothstep(0.3 * along, 0.36 * along + 0.012, lat)) * exp(-along / 0.5) : 0.0;
        wake += wedge * sin(along * 42.0 - t * 4.0) * 0.02 + bow * 0.025;
        wakeLit += wedge * 0.5 + bow;
      }
      float wm = uRing * (1.0 - uGraph) * uWakeAmt;
      wake *= wm;
      wakeLit *= wm;
    }

    // the contour field: straight swell lines bending into rings about the centre
    float sLines = uCenter.y - p.y;                 // distance west of the centre
    float rad = length(p - uCenter);
    float sRings = rad - t * 0.012;
    float s = mix(sLines, sRings, uRing) + h * mix(2.2, 0.35, uRing) + rip * 2.2 + wake;
    float near = 1.0 - smoothstep(2.0, 30.0, dist);
    float base = mix(0.045, 0.165, near);
    // spring and neap: line strength follows the year's weekly commits, newest at the centre
    float wk = clamp((rad - uRingIn) / (uRingOut - uRingIn), 0.0, 1.0) * 51.0;
    int wi = int(floor(wk));
    float env = mix(uEnv[wi], uEnv[min(wi + 1, 51)], fract(wk));
    float inRing = step(uRingIn, rad) * (1.0 - smoothstep(uRingOut, uRingOut + 0.4, rad));
    base *= mix(1.0, 0.35 + 1.5 * env * inRing + (1.0 - inRing) * 0.25, uRing);
    base *= 1.0 - 0.4 * uGraph;
    // by day the sea is printed lighter, so the almanac's ink reads first
    base *= mix(1.0, 0.62, uLight * uRing);
    // a tide of light runs out from the centre every few seconds; it shows each week's
    // strength as it passes through that week's ring
    float pr = mod(t, 9.0) / 6.5 * (uRingOut + 0.3);
    float pulse = exp(-pow(rad - pr, 2.0) / 0.05) * smoothstep(9.0, 4.0, mod(t, 9.0)) * uRing * (1.0 - uGraph);
    base += pulse * (0.04 + 0.22 * env * inRing) + clamp(wakeLit, 0.0, 1.0) * 0.12;
    float m = lineMask(s / uSpacing, mix(1.0, 1.0 + 0.8 * env * inRing, uRing) + pulse * 0.6);

    // the beach: the waterline breathes with the real tide over wet sand, up to the day's
    // high-water mark; landward of the water there are no swell lines, only sand
    float swash = sin(tw * 0.571) * 0.07 + sin(tw * 0.9) * 0.02;
    float shoreD = p.y - (uShoreZ + swash);
    float landward = (1.0 - uRing) * (1.0 - smoothstep(4.0, 7.0, dist));
    float onBeach = smoothstep(-0.01, 0.01, shoreD) * (1.0 - uRing);
    m *= 1.0 - onBeach;
    float wetSand = onBeach * (1.0 - smoothstep(-0.02, 0.02, p.y - uHighZ));
    col = mix(col, mix(uWater, uBg, 0.35), wetSand * 0.55 * landward);
    float sandV = p.y * 7.0 + 0.3 * sin(p.x * 2.3 + p.y * 1.7) + 0.12 * sin(p.x * 7.1 - p.y * 3.0);
    col = mix(col, uHorizon, lineMask(sandV, 1.0) * 0.06 * onBeach * landward);
    float hwm = abs(p.y - uHighZ) / max(fwidth(p.y), 1e-5);
    col = mix(col, uFg, 0.2 * clamp(1.2 - hwm, 0.0, 1.0) * step(0.5, fract(p.x * 5.0)) * onBeach * landward);
    // foam: thin broken lines of white water just seaward of the edge
    float foamBand = exp(shoreD / 0.09) * (1.0 - onBeach);
    float foamN = sin(p.x * 9.0 + tw * 0.8) * sin(p.x * 3.7 - tw * 0.5 + p.y * 4.0);
    float foamL = lineMask(shoreD * 22.0 + 0.35 * sin(p.x * 5.0 + tw), 1.0);
    col = mix(col, uFg, 0.35 * foamBand * foamL * smoothstep(-0.2, 0.5, foamN) * landward);

    // glitter: the sun's (or moon's) road on the water
    float gw = uRes.x * (0.04 + 0.18 * near);
    float roadS = exp(-pow((px.x - uSun.x) / gw, 2.0)) * uGlitterSun;
    float roadM = exp(-pow((px.x - uMoon.x) / (gw * 0.7), 2.0)) * uGlitterMoon;
    vec3 lineCol = mix(uFg, uEmber, clamp(roadS, 0.0, 1.0));
    float la = base + 0.45 * roadS * (1.0 - near * 0.5) + 0.25 * roadM;
    col = mix(col, lineCol, clamp(m * la * uFade, 0.0, 1.0));
    // and the glints themselves, off the real slope of each wave
    float gs = pow(max(dot(rd, uSunDir), 0.0), 400.0) * uSunGlint;
    float gm = pow(max(dot(rd, uMoonDir), 0.0), 300.0) * uMoonGlint;
    // glints ride the drawn lines, so the sea stays line art: a lit stretch of contour
    float glintLine = max(m, lineMask(s / uSpacing * 2.0, 1.0) * 0.6);
    col = mix(col, uSunCol, clamp(gs * 3.0, 0.0, 0.95) * glintLine * (1.0 - onBeach));
    col = mix(col, uMoonCol, clamp(gm * 2.5, 0.0, 0.8) * glintLine * (1.0 - onBeach));

    // swells: each push of the last week, on its way in
    float straight = 1.0 - uRing;
    float fwy = max(fwidth(p.y), 1e-5);
    float farFade = 1.0 - smoothstep(0.12, 0.6, fwy);
    if (straight > 0.01 && farFade > 0.001) {
      for (int i = 0; i < ${MAX_SWELLS}; i++) {
        if (i >= uSwellN) break;
        vec4 sw = uSwell[i];
        float sd = p.y + h * 2.6 - sw.x;
        float wpx = abs(sd) / fwy;
        if (wpx > 6.0) continue;
        float a = clamp(sw.y * 0.5 + 0.5 - wpx, 0.0, 1.0);
        col = mix(col, uSwellCol[i], a * sw.z * straight * (1.0 - onBeach) * uFade * farFade);
      }
    }
    // the waterline itself
    float sl = abs(shoreD) / fwy;
    col = mix(col, uFg, 0.3 * clamp(1.5 - sl, 0.0, 1.0) * landward * uFade);
  }
  outColor = vec4(col, 1.0);
}`;

const STAR_VERT = `#version 300 es
in vec3 aStar;      // ra, dec (radians), brightness
in float aTrail;    // instance: 0 = now … 1 = oldest point of the trail
uniform float uLst, uLat, uTrail;
uniform vec3 uF, uR, uU;
uniform vec2 uTan;
uniform float uDpr;
out float vA;
void main() {
  float H = (uLst - uTrail * aTrail) - aStar.x;
  float dec = aStar.y;
  float sa = sin(uLat) * sin(dec) + cos(uLat) * cos(dec) * cos(H);
  float alt = asin(sa);
  float az = atan(sin(H), cos(H) * sin(uLat) - tan(dec) * cos(uLat)) + 3.14159265;
  vec3 d = vec3(cos(alt) * cos(az), sin(alt), cos(alt) * sin(az));
  float z = dot(d, uF);
  vA = aStar.z * (1.0 - aTrail) * step(0.0, alt) * smoothstep(0.0, 0.04, alt) * step(0.0001, z);
  if (aTrail > 0.0) vA *= 0.8;
  vec2 ndc = vec2(dot(d, uR) / (z * uTan.x), dot(d, uU) / (z * uTan.y));
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = (aStar.z > 0.8 ? 2.4 : 1.6) * uDpr;
}`;

const STAR_FRAG = `#version 300 es
precision mediump float;
in float vA;
uniform vec3 uFg;
uniform float uDark, uTwinkle;
out vec4 o;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = (1.0 - smoothstep(0.25, 0.5, d)) * vA * uDark;
  o = vec4(uFg * a, a);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
  return s;
}
function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}

const TRAIL = 18;

export class WorldGL {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  starProg: WebGLProgram;
  vao: WebGLVertexArrayObject;
  starVao: WebGLVertexArrayObject;
  starCount: number;
  u: Record<string, WebGLUniformLocation | null> = {};
  su: Record<string, WebGLUniformLocation | null> = {};
  w = 0;
  h = 0;
  dpr = 1;
  scale = 1;
  cam: Camera | null = null;

  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.prog = program(gl, VERT, FRAG);
    this.starProg = program(gl, STAR_VERT, STAR_FRAG);

    // full-screen triangle
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    // a fixed random sky: uniform on the sphere, a few bright ones
    let seed = 20261128;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const NF = 2400, NM = 5200;
    const N = NF + NM;
    const stars = new Float32Array(N * 3);
    for (let i = 0; i < NF; i++) {
      stars[i * 3] = rnd() * Math.PI * 2;
      stars[i * 3 + 1] = Math.asin(rnd() * 2 - 1);
      const m = rnd();
      stars[i * 3 + 2] = m > 0.985 ? 0.95 : 0.12 + 0.45 * m * m;
    }
    // the Milky Way: faint stars crowded along the real galactic plane, densest toward the
    // centre in Sagittarius, so the band sits (and wheels) where it really is
    const D = Math.PI / 180;
    const aG = 192.85948 * D, dG = 27.12825 * D, lN = 122.93192 * D;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    for (let i = NF; i < N; i++) {
      const l = (rnd() < 0.45 ? gauss() * 40 : rnd() * 360) * D;
      const b = gauss() * (4 + 5 * rnd()) * D;
      const dec = Math.asin(Math.sin(b) * Math.sin(dG) + Math.cos(b) * Math.cos(dG) * Math.cos(lN - l));
      const ra = aG + Math.atan2(Math.cos(b) * Math.sin(lN - l), Math.sin(b) * Math.cos(dG) - Math.cos(b) * Math.sin(dG) * Math.cos(lN - l));
      stars[i * 3] = ra;
      stars[i * 3 + 1] = dec;
      stars[i * 3 + 2] = 0.14 + 0.32 * rnd() ** 2;
    }
    this.starCount = N;
    this.starVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.starVao);
    const sb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sb);
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
    const sl = gl.getAttribLocation(this.starProg, 'aStar');
    gl.enableVertexAttribArray(sl);
    gl.vertexAttribPointer(sl, 3, gl.FLOAT, false, 0, 0);
    const tb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: TRAIL }, (_, i) => i / (TRAIL - 1))), gl.STATIC_DRAW);
    const tl = gl.getAttribLocation(this.starProg, 'aTrail');
    gl.enableVertexAttribArray(tl);
    gl.vertexAttribPointer(tl, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(tl, 1);
    gl.bindVertexArray(null);

    const names = ['uRes', 'uDpr', 'uTime', 'uCamPos', 'uF', 'uR', 'uU', 'uTan', 'uBg', 'uFg', 'uZenith', 'uHorizon', 'uWater', 'uEmber', 'uPink', 'uPrimary', 'uGlow', 'uDark', 'uLight', 'uSun', 'uSunCol', 'uSunAlt', 'uMoon', 'uMoonLit', 'uMoonCol', 'uGlitterSun', 'uGlitterMoon', 'uRing', 'uCenter', 'uRingIn', 'uRingOut', 'uEnv', 'uShoreZ', 'uSpacing', 'uSwell', 'uSwellCol', 'uSwellN', 'uRipple', 'uFade', 'uGraph', 'uWaveT', 'uHighZ', 'uSunDir', 'uMoonDir', 'uSunGlint', 'uMoonGlint', 'uBody', 'uBodyN', 'uWakeAmt', 'uGal'];
    for (const n of names) this.u[n] = gl.getUniformLocation(this.prog, n);
    for (const n of ['uLst', 'uLat', 'uTrail', 'uF', 'uR', 'uU', 'uTan', 'uDpr', 'uFg', 'uDark', 'uTwinkle']) this.su[n] = gl.getUniformLocation(this.starProg, n);
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w;
    this.h = h;
    this.dpr = dpr * this.scale;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  render(p: Palette, timeS: number) {
    const { gl, u, w, h } = this;
    const cam = camera(w, h, scene.descent);
    this.cam = cam;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    const c3 = (n: string, c: RGB) => gl.uniform3f(u[n], c[0] / 255, c[1] / 255, c[2] / 255);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uDpr, this.dpr);
    gl.uniform1f(u.uTime, scene.reduced ? 0 : timeS);
    gl.uniform3fv(u.uCamPos, cam.pos);
    gl.uniform3fv(u.uF, cam.f);
    gl.uniform3fv(u.uR, cam.r);
    gl.uniform3fv(u.uU, cam.u);
    gl.uniform2f(u.uTan, cam.tanX, cam.tanY);
    c3('uBg', p.rgb.bg);
    c3('uFg', p.rgb.fg);
    c3('uZenith', p.rgb.zenith);
    c3('uHorizon', p.rgb.horizon);
    c3('uWater', p.rgb.water);
    c3('uEmber', p.rgb.ember);
    c3('uPink', p.rgb.pink);
    c3('uPrimary', p.rgb.primary);
    const dark = p.light ? 0 : smoothstep(-4, -14, p.sun.alt);
    gl.uniform1f(u.uGlow, p.glow);
    gl.uniformMatrix3fv(u.uGal, false, galacticMatrix(p.t));
    gl.uniform1f(u.uDark, dark);
    gl.uniform1f(u.uLight, p.light ? 1 : 0);

    const sunS = project(cam, dirOf(p.sun.alt, p.sun.az));
    const sunVisible = !!sunS && p.sun.alt > -1 && sunS.x > -w * 0.3 && sunS.x < w * 1.3;
    // the glow uses the sun's place even when it's just below the horizon
    const sunAnchor = project(cam, dirOf(Math.max(p.sun.alt, -2), p.sun.az)) ?? { x: -9999, y: 0 };
    gl.uniform3f(u.uSun, sunAnchor.x, sunAnchor.y, sunVisible ? 1 : 0);
    gl.uniform1f(u.uSunAlt, p.sun.alt);
    c3('uSunCol', p.rgb.sun);
    const moonS = project(cam, dirOf(p.moon.alt, p.moon.az));
    const moonVisible = !!moonS && p.moon.alt > 0 && moonS.x > -20 && moonS.x < w + 20;
    // the lit side faces the sun, wherever it is
    const sunFar = project(cam, dirOf(p.sun.alt, p.sun.az));
    let lit = { x: 1, y: 0 };
    if (moonS) {
      if (sunFar) lit = { x: sunFar.x - moonS.x, y: sunFar.y - moonS.y };
      else lit = { x: Math.cos(((p.sun.az - p.moon.az) * Math.PI) / 180) > 0 ? -1 : 1, y: 0.3 };
    }
    gl.uniform4f(u.uMoon, moonS?.x ?? -999, moonS?.y ?? -999, moonVisible ? 1 : 0, p.moon.fraction);
    gl.uniform2f(u.uMoonLit, lit.x, lit.y);
    // by day the moon is a pale disc on a pale sky, never an ink blot
    if (p.light) gl.uniform3f(u.uMoonCol, 1, 1, 1);
    else c3('uMoonCol', p.rgb.fg);
    const inView = sunS && sunS.x > -w * 0.3 && sunS.x < w * 1.3 ? 1 : 0;
    gl.uniform1f(u.uGlitterSun, inView ? clamp(p.glow * 1.2 + (p.sun.alt > 0 ? clamp(1 - p.sun.alt / 30) * 0.5 : 0)) : 0);
    gl.uniform1f(u.uGlitterMoon, moonVisible ? dark * p.moon.fraction * 0.8 : 0);

    // rings about the almanac's centre (only once we're looking down)
    const ring = clamp((scene.descent - 0.55) / 0.4) * (1 - scene.mode);
    gl.uniform1f(u.uRing, ring * ring * (3 - 2 * ring));
    const camEnd = camera(w, h, 1);
    const c = toWater(camEnd, scene.center.x || w / 2, scene.center.y || h / 2) ?? [0, camEnd.pos[2]];
    gl.uniform2f(u.uCenter, c[0], c[1]);
    const pxPerWorld = h / (2 * camEnd.pos[1] * camEnd.tanY);
    gl.uniform1f(u.uRingIn, (scene.radius * 0.12) / pxPerWorld);
    gl.uniform1f(u.uRingOut, (scene.radius * 1.12) / pxPerWorld);
    gl.uniform1fv(u.uEnv, scene.envelope);
    const tide = scene.tide ?? 0.5;
    // the waterline breathes with the real tide: high water runs up the beach toward you
    gl.uniform1f(u.uShoreZ, SHORE_Z + 1.1 * (tide - 0.5));
    gl.uniform1f(u.uHighZ, SHORE_Z + 0.55);
    // sea time runs ~3s of swell per hour the scroll turns, so the sea visibly marches in
    gl.uniform1f(u.uWaveT, scene.reduced ? 0 : timeS + (clock.scrub / 3_600_000) * 3);
    const sd = dirOf(p.sun.alt, p.sun.az), md = dirOf(p.moon.alt, p.moon.az);
    gl.uniform3f(u.uSunDir, sd[0], sd[1], sd[2]);
    gl.uniform3f(u.uMoonDir, md[0], md[1], md[2]);
    gl.uniform1f(u.uSunGlint, p.sun.alt > -1 ? 1 : 0);
    gl.uniform1f(u.uMoonGlint, p.moon.alt > 0 ? dark * p.moon.fraction : 0);
    // bodies, for their wakes
    const bodies = new Float32Array(24 * 4);
    let nb = 0;
    if (scene.descent > 0.6) {
      for (const b of scene.bodies) {
        if (nb >= 24) break;
        const w0 = toWater(cam, b.x, b.y), w1 = toWater(cam, b.x + b.dx * 6, b.y + b.dy * 6);
        if (!w0 || !w1) continue;
        const vx = w1[0] - w0[0], vz = w1[1] - w0[1];
        const l = Math.hypot(vx, vz) || 1;
        bodies.set([w0[0], w0[1], vx / l, vz / l], nb * 4);
        nb++;
      }
    }
    gl.uniform4fv(u.uBody, bodies);
    gl.uniform1i(u.uBodyN, nb);
    gl.uniform1f(u.uWakeAmt, (window as unknown as { __noWake?: boolean }).__noWake ? 0 : scene.wake);
    gl.uniform1f(u.uSpacing, 0.16);
    gl.uniform1f(u.uFade, 1);
    gl.uniform1f(u.uGraph, scene.mode * clamp((scene.descent - 0.6) / 0.3));

    // swells
    const sw = new Float32Array(MAX_SWELLS * 4);
    const sc = new Float32Array(MAX_SWELLS * 3);
    const TRAVEL = 7 * 86_400_000;
    let n = 0;
    for (const s of scene.swells) {
      if (n >= MAX_SWELLS) break;
      const age = p.t - s.at;
      if (age < 0 || age > TRAVEL) continue;
      const q = age / TRAVEL;
      const z = swellZ(q);
      // nearness on screen, as the 2D original: far swells stay faint so a busy week
      // doesn't pile into a bright band at the horizon
      const hz = this.h * (0.5 - (0.5 * Math.tan(cam.pitch)) / cam.tanY);
      const sy = projectPoint(cam, [0, 0, z])?.y ?? hz;
      const d = clamp((sy - hz) / Math.max(1, this.h - hz));
      sw[n * 4] = z;
      sw[n * 4 + 1] = (0.5 + 1.1 * d ** 0.8) * (1 + 2.4 * s.weight);
      sw[n * 4 + 2] = 0.03 + 0.28 * d + 0.12 * s.weight;
      const col = s.route ? p.rgb.routes[s.route] ?? p.rgb.ember : p.rgb.fg;
      sc[n * 3] = col[0] / 255;
      sc[n * 3 + 1] = col[1] / 255;
      sc[n * 3 + 2] = col[2] / 255;
      n++;
    }
    gl.uniform4fv(u.uSwell, sw);
    gl.uniform3fv(u.uSwellCol, sc);
    gl.uniform1i(u.uSwellN, n);

    // pointer ripples
    const rip = new Float32Array(32);
    const now = performance.now();
    scene.ripples = scene.ripples.filter((r) => now - r.t0 < 2600);
    scene.ripples.slice(-8).forEach((r, i) => {
      const wpt = toWater(cam, r.x, r.y);
      if (!wpt) return;
      rip.set([wpt[0], wpt[1], (now - r.t0) / 1000, r.w ?? 1], i * 4);
    });
    gl.uniform4fv(u.uRipple, rip);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // stars
    if (dark > 0.01 && cam.pitch > -0.45) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.starProg);
      gl.bindVertexArray(this.starVao);
      const su = this.su;
      gl.uniform1f(su.uLst, siderealTime(p.t, OCEAN_BEACH.lon));
      gl.uniform1f(su.uLat, (OCEAN_BEACH.lat * Math.PI) / 180);
      // trail: the last ~0.3s of the sky's turning while the scroll spins the clock
      const trail = scene.reduced ? 0 : Math.min(1.0, Math.abs(scene.scrubRate) * 0.45 * (Math.PI / 12));
      gl.uniform1f(su.uTrail, trail * Math.sign(scene.scrubRate || 1));
      gl.uniform3fv(su.uF, cam.f);
      gl.uniform3fv(su.uR, cam.r);
      gl.uniform3fv(su.uU, cam.u);
      gl.uniform2f(su.uTan, cam.tanX, cam.tanY);
      gl.uniform1f(su.uDpr, this.dpr);
      gl.uniform3f(su.uFg, p.rgb.fg[0] / 255, p.rgb.fg[1] / 255, p.rgb.fg[2] / 255);
      gl.uniform1f(su.uDark, dark * 1.15);
      gl.drawArraysInstanced(gl.POINTS, 0, this.starCount, trail > 0.002 ? TRAIL : 1);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }
}

/* ───────────── the galaxy's orientation in tonight's sky ───────────── */
const DEG = Math.PI / 180;
function eqVec(ra: number, dec: number): number[] {
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}
// galactic basis vectors, in equatorial coordinates (J2000)
const aG = 192.85948 * DEG, dG = 27.12825 * DEG, lN = 122.93192 * DEG;
function galToEq(l: number, b: number) {
  const dec = Math.asin(Math.sin(b) * Math.sin(dG) + Math.cos(b) * Math.cos(dG) * Math.cos(lN - l));
  const ra = aG + Math.atan2(Math.cos(b) * Math.sin(lN - l), Math.sin(b) * Math.cos(dG) - Math.cos(b) * Math.sin(dG) * Math.cos(lN - l));
  return eqVec(ra, dec);
}
const G = [galToEq(0, 0), galToEq(90 * DEG, 0), galToEq(0, 90 * DEG)]; // rows
let galCache = { t: -1, m: new Float32Array(9) };
function galacticMatrix(t: number) {
  if (Math.abs(t - galCache.t) < 30_000) return galCache.m;
  // columns of A: where the equatorial axes point in the world right now
  const cols = [eqAxis(0, 0, t), eqAxis(90 * DEG, 0, t), eqAxis(0, 90 * DEG, t)];
  // C = G · Aᵀ  (world → equatorial → galactic)
  const C = new Float32Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      // (G · Aᵀ)[r][c] = Σk G[r][k] · A[c][k]  with A[c] = column k? A[:,k] = cols[k] → Aᵀ[k][c] = cols[k][c]
      let v = 0;
      for (let k = 0; k < 3; k++) v += G[r][k] * cols[k][c];
      // column-major for WebGL
      C[c * 3 + r] = v;
    }
  }
  galCache = { t, m: C };
  return C;
}
function eqAxis(ra: number, dec: number, t: number) {
  const h = toHorizontal(ra, dec, t);
  return dirOf(h.alt, h.az);
}
