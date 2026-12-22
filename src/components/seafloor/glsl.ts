/**
 * Shaders for the seafloor. The seabed's height is one function, `seabed()`, shared by
 * every pass that touches the ground (terrain, cables, packets, vents, summit lights),
 * so a cable always lies on the hill it crosses, in every frame of every morph.
 * src/components/seafloor/terrain.ts mirrors it on the CPU for label anchors.
 */
export const N_MOUNTS = 22;
export const N_EDGES = 39;
export const PATH_SAMPLES = 128;

export const SEABED = /* glsl */ `
#define N_MOUNTS ${N_MOUNTS}
uniform vec4 uMount[N_MOUNTS];   // x, z, radius, pedestal height
uniform vec4 uMountB[N_MOUNTS];  // data height, guyot (0..1), surveyed (0/1), route index
uniform vec4 uMountC[N_MOUNTS];  // vent rate, light period (s, 0 = unlit), status index, caldera (0/1)
uniform sampler2D uProfiles;     // 64 x N_MOUNTS: the commit-built profile, summit at u=0
uniform sampler2D uNoise;        // 256 x 256 value noise
uniform vec3 uRoute[6];

float baseNoise(vec2 p) {
  float a = texture2D(uNoise, p / 1700.0).r - 0.5;
  float b = texture2D(uNoise, p / 5200.0 + 0.37).r - 0.5;
  float c = texture2D(uNoise, p / 520.0 + 0.71).r - 0.5;
  return a * 60.0 + b * 110.0 + c * 12.0;
}

float pedestal(float u, float guyot) {
  float bell = pow(max(0.0, 1.0 - u * u), 2.2);
  float mesa = (1.0 - smoothstep(0.45, 1.0, u)) * (0.94 + 0.06 * (1.0 - u));
  return mix(bell, mesa, guyot);
}

float profileAt(int i, float u) {
  return texture2D(uProfiles, vec2(u * (63.0 / 64.0) + 0.5 / 64.0, (float(i) + 0.5) / float(N_MOUNTS))).r;
}

// height of the seabed at p; tint = route colour of whatever rises here, unsurv = how much
// of the ground here belongs to a seamount nobody has public data for
float seabedFull(vec2 p, out vec3 tint, out float tw, out float unsurv) {
  float h = baseNoise(p);
  vec3 tsum = vec3(0.0);
  float wsum = 0.0;
  float usum = 0.0;
  for (int i = 0; i < N_MOUNTS; i++) {
    vec4 m = uMount[i];
    float u = length(p - m.xy) / m.z;
    if (u >= 1.0) continue;
    vec4 b = uMountB[i];
    float c = m.w * pedestal(u, b.y) + b.x * profileAt(i, u);
    // pushed this week: the summit opens into a crater
    c -= uMountC[i].w * (b.x + m.w) * 0.14 * (1.0 - smoothstep(0.0, 0.13, u));
    h += c;
    float w = c * c;
    tsum += uRoute[int(b.w)] * w;
    wsum += w;
    usum += (1.0 - b.z) * w;
  }
  tint = wsum > 0.0 ? tsum / wsum : vec3(0.5);
  tw = clamp(sqrt(wsum) / 70.0, 0.0, 1.0);
  unsurv = wsum > 0.0 ? usum / wsum : 0.0;
  return h;
}

float seabed(vec2 p) {
  vec3 t; float a; float b;
  return seabedFull(p, t, a, b);
}
`;


/* light shafts: beams fanning from the real sun's bearing, converging below toward the
   antisolar point, the way they look from inside the water */
export const SHAFTS = /* glsl */ `
float shafts(vec3 dir, vec2 sunDir, float time) {
  vec3 L = normalize(vec3(sunDir.x * 0.55, -1.0, sunDir.y * 0.55));
  vec3 t1 = normalize(cross(L, vec3(0.0, 0.0, 1.0)));
  vec3 t2 = cross(L, t1);
  float ang = atan(dot(dir, t2), dot(dir, t1));
  float along = dot(dir, L);
  float beams = smoothstep(0.62, 1.0, sin(ang * 13.0 + sin(ang * 3.0 + time * 0.11) * 1.6 + time * 0.05));
  beams += 0.7 * smoothstep(0.7, 1.0, sin(ang * 29.0 - time * 0.08 + 2.1));
  float fan = (1.0 - smoothstep(0.86, 0.995, abs(along))) * smoothstep(0.0, 0.55, abs(along));
  return beams * fan;
}
`;

/* ───────────── water volume (the background) ───────────── */

export const WATER_VERT = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

export const WATER_FRAG = /* glsl */ `
uniform mat4 uInvViewProj;
uniform vec3 uCam;
uniform vec3 uSurface;    // the lit underside, looking up
uniform vec3 uWater;      // mid water
uniform vec3 uFog;        // what the distance fades to at this depth
uniform vec3 uSunCol;
uniform vec2 uSunDir;     // horizontal direction the light comes from
uniform float uDepth;     // 0 at the surface .. 1 at the floor
uniform float uShafts;    // 0..1 light shafts
uniform float uTime;
uniform float uFlat;      // graph mode: the page itself
uniform vec3 uPage;
uniform vec3 uSky[5];     // the hour's sky, horizon to overhead
uniform float uElTop;
uniform vec3 uSunVec;     // toward the real sun
uniform vec3 uSunDisc;
uniform vec3 uMoonVec;
uniform float uMoonLit;
uniform float uMetres;    // metres of water over the lens
uniform float uWindow;    // how much of the surface is still worth drawing
varying vec2 vNdc;
${SHAFTS}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec3 skyRamp(float el) {
  float e = clamp(el / uElTop, 0.0, 1.0) * 4.0;
  int i = int(min(floor(e), 3.0));
  vec3 a = i == 0 ? uSky[0] : i == 1 ? uSky[1] : i == 2 ? uSky[2] : uSky[3];
  vec3 b = i == 0 ? uSky[1] : i == 1 ? uSky[2] : i == 2 ? uSky[3] : uSky[4];
  return mix(a, b, clamp(e - float(i), 0.0, 1.0));
}

// the sky as it is right now, seen along a ray that has left the water
vec3 above(vec3 r) {
  vec3 c = skyRamp(asin(clamp(r.y, 0.0, 1.0)));
  float s = max(dot(r, uSunVec), 0.0);
  c += uSunDisc * (pow(s, 24.0) * 0.3 + pow(s, 400.0) * 0.9 + smoothstep(0.9990, 0.9996, s) * 2.2) * step(-0.03, uSunVec.y);
  float m = max(dot(r, uMoonVec), 0.0);
  c += vec3(0.85, 0.88, 1.0) * (smoothstep(0.9993, 0.9997, m) * 1.5 + pow(m, 160.0) * 0.22) * uMoonLit;
  return c;
}

// slope of the surface at a point (metres): the swell, and chop that blurs out with depth
vec2 surfaceSlope(vec2 p) {
  vec2 g = vec2(0.0);
  vec4 W0 = vec4(0.06, 1.0, 60.0, 0.035);
  vec4 W1 = vec4(-0.3, 1.0, 37.0, 0.035);
  vec4 W2 = vec4(0.5, 0.8, 9.0, 0.07);
  vec4 W3 = vec4(-0.8, 0.6, 3.7, 0.085);
  vec4 W4 = vec4(0.3, -1.0, 1.7, 0.07);
  for (int i = 0; i < 5; i++) {
    vec4 w = i == 0 ? W0 : i == 1 ? W1 : i == 2 ? W2 : i == 3 ? W3 : W4;
    vec2 d = normalize(w.xy);
    float k = 6.2832 / w.z;
    float keep = clamp(w.z * 9.0 / (uMetres + 1.0), 0.0, 1.0);
    g += d * w.w * keep * cos(dot(d, p) * k + sqrt(9.81 * k) * 0.8 * uTime + float(i) * 2.39);
  }
  return g;
}

void main() {
  vec4 a = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
  float up = dir.y;
  // looking down or level the water is exactly the fog the seabed fades into; looking up
  // it lightens toward the surface
  vec3 col = mix(uFog, uWater, smoothstep(0.12, 0.6, up) * (1.0 - uDepth * 0.85));
  col = mix(col, uSurface, smoothstep(0.1, 0.95, up) * uWindow * 0.35);

  // the surface from below. Inside 48.6 degrees of straight up the rays get out, and the
  // whole sky is folded into that circle (Snell's window); outside it the surface is a
  // mirror of the water underneath. Every metre of water in between takes some of it away.
  if (up > 0.004 && uWindow > 0.002) {
    float path = uMetres / up;
    vec2 sp = dir.xz / up * uMetres + uCam.xz * 0.004;
    vec2 g = surfaceSlope(sp);
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    vec3 r = refract(dir, -n, 1.333);
    vec3 look;
    vec3 mirror = mix(uFog, uWater, 0.35) * (0.92 + 0.5 * (g.x + g.y));
    if (dot(r, r) < 0.5) look = mirror;
    else {
      float F = 0.02 + 0.98 * pow(1.0 - max(dot(r, n), 0.0), 5.0);
      look = mix(above(r), mirror, F);
    }
    float T = exp(-path / 46.0);
    col = mix(col, look, T * uWindow);
  }
  // light shafts in the water column
  col += uSunCol * shafts(dir, uSunDir, uTime) * uShafts * 0.3;
  col = mix(col, uPage, uFlat);
  // a hair of dither against banding in the deep gradients
  col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ───────────── the seabed: a nautical chart come alive ───────────── */

export const TERRAIN_VERT = /* glsl */ `
${SEABED}
uniform float uRelief;
uniform vec3 uSunVec;     // unit vector toward the real sun
uniform float uShadow;    // how much the low sun throws shadows (0 when it's down or overhead)
varying float vH;
varying vec3 vTint;
varying float vTw;
varying float vUns;
varying vec3 vWorld;
varying vec3 vN;
varying float vShadow;
void main() {
  vec2 p = position.xz;
  vec3 tint; float tw; float un;
  float h = seabedFull(p, tint, tw, un);
  float e = 3.0;
  float hx = seabed(p + vec2(e, 0.0));
  float hz = seabed(p + vec2(0.0, e));
  vN = normalize(vec3((h - hx) * uRelief, e, (h - hz) * uRelief));
  // long shadows: each seamount throws a tapering wedge away from the sun, as long as
  // its height over the tangent of the sun's real altitude
  float sh = 0.0;
  if (uShadow > 0.001) {
    vec2 sd = normalize(uSunVec.xz + 1e-5);
    float tanAlt = max(uSunVec.y / max(length(uSunVec.xz), 1e-3), 0.06);
    for (int i = 0; i < N_MOUNTS; i++) {
      vec4 m = uMount[i];
      vec2 rel = p - m.xy;
      float along = -dot(rel, sd);
      if (along <= 0.0) continue;
      float L = min((m.w + uMountB[i].x) / tanAlt, 2400.0);
      if (along >= L) continue;
      float perp = abs(dot(rel, vec2(-sd.y, sd.x)));
      float w = m.z * 0.5 * (1.0 - along / L) + 4.0;
      sh = max(sh, (1.0 - smoothstep(w * 0.55, w, perp)) * smoothstep(m.z * 0.25, m.z * 0.6, along) * (1.0 - along / L * 0.6));
    }
  }
  vShadow = sh * uShadow * uRelief;
  vH = h;
  vTint = tint;
  vTw = tw;
  vUns = un;
  vec3 w = vec3(p.x, h * uRelief, p.y);
  vWorld = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

export const TERRAIN_FRAG = /* glsl */ `
${SHAFTS}
uniform vec3 uLow;       // ground colour in the deeps
uniform vec3 uHigh;      // ground colour on the summits
uniform vec3 uInk;       // contour ink
uniform vec3 uFog;
uniform float uFogDensity;
uniform float uInkAlpha;  // contour strength
uniform float uScan;      // sonar scanline strength
uniform vec2 uLightDir;
uniform float uSweep;     // x of the sonar front
uniform float uSweepOn;   // 1 while the first sweep is still revealing the chart
uniform float uFlat;
uniform float uTime;
uniform float uCaustic;
uniform vec4 uFocus;      // x, z, radius, amount: brighten one seamount
uniform vec4 uPing;       // x, z, radius, strength: a sonar ping spreading over the floor
uniform vec3 uSunCol;
uniform vec2 uSunDir;
uniform float uShafts;
uniform vec3 uSunVec;
uniform vec3 uWarm;       // the low sun's colour on the slopes facing it
uniform float uWarmAmt;
varying float vShadow;
varying float vH;
varying vec3 vTint;
varying float vTw;
varying float vUns;
varying vec3 vWorld;
varying vec3 vN;

float line(float v, float width) {
  float f = fwidth(v);
  float d = abs(fract(v - 0.5) - 0.5) / max(f, 1e-4);
  return (1.0 - smoothstep(width - 0.5, width + 0.5, d)) * (1.0 - smoothstep(0.35, 0.8, f));
}

void main() {
  float hn = clamp((vH + 60.0) / 320.0, 0.0, 1.0);
  vec3 ground = mix(uLow, uHigh, smoothstep(0.1, 0.9, hn));

  // hillshade as multibeam scanlines: rows along the ship's track, bright where the slope faces the light
  vec3 n = normalize(vN);
  float shade = clamp(dot(n, normalize(vec3(uLightDir.x, 0.9, uLightDir.y))), 0.0, 1.0);
  float relief = 1.0 - n.y;
  float scan = line(vWorld.z / 4.5, 0.6) * (0.25 + 0.75 * shade) * smoothstep(0.0, 0.08, relief + 0.02);
  vec3 col = ground + (uInk - ground) * scan * uScan * (1.0 - uFlat);
  col += (shade - 0.6) * 0.05 * (1.0 - uFlat) * length(uInk - ground);

  // the low sun: amber on the slopes that face it, long cool shadows behind the seamounts
  if (uWarmAmt > 0.001) {
    float facing = clamp(dot(n, uSunVec), 0.0, 1.0);
    // the whole floor takes a little of the light; the shadows stay cool
    col = mix(col, col * (0.7 + 0.3 * uWarm), uWarmAmt * 0.5 * (1.0 - uFlat));
    col = mix(col, col * vec3(0.55, 0.6, 0.75), vShadow);
    col += uWarm * pow(facing, 1.6) * uWarmAmt * 0.7 * (1.0 - vShadow) * (1.0 - uFlat);
  }

  // caustics drifting over the floor
  if (uCaustic > 0.001) {
    vec2 q = vWorld.xz / 90.0;
    float c = sin(q.x * 3.1 + uTime * 0.6 + sin(q.y * 2.3 + uTime * 0.4)) * sin(q.y * 2.7 - uTime * 0.5 + sin(q.x * 1.9));
    col += uInk * smoothstep(0.55, 1.0, c) * 0.06 * uCaustic;
  }

  // contours every 12, index contours every 60, tinted by the seamount they belong to
  float minor = line(vH / 12.0, 0.55);
  float major = line(vH / 60.0, mix(0.6, 1.0, vTw));
  // unsurveyed ground: the chart draws its contours dotted
  float along = (vWorld.x + vWorld.z) / 7.0;
  float dots = mix(1.0, step(0.5, fract(along)), smoothstep(0.35, 0.65, vUns));
  vec3 ink = mix(uInk, vTint, 0.55 * vTw);
  float focus = 0.0;
  if (uFocus.w > 0.0) focus = uFocus.w * (1.0 - smoothstep(uFocus.z * 0.6, uFocus.z * 1.15, length(vWorld.xz - uFocus.xy)));
  // index contours only shout on the seamounts; on the open floor they stay a hairline
  float a = (minor * 0.4 + major * mix(0.38, 1.0, vTw)) * dots * uInkAlpha * (1.0 + focus * 1.2);

  // the first sonar sweep: the chart only exists behind the front
  float reveal = mix(1.0, 1.0 - smoothstep(uSweep - 160.0, uSweep, vWorld.x), uSweepOn);
  float front = exp(-pow((vWorld.x - uSweep) / 26.0, 2.0)) * (1.0 - uFlat);
  col = mix(col, ink, clamp(a, 0.0, 1.0) * reveal);
  col = mix(ground, col, mix(0.25, 1.0, reveal));
  col += uInk * front * 0.35 * (0.4 + 0.6 * relief + minor);

  float dist = length(vWorld - cameraPosition);
  float fog = 1.0 - exp(-dist * uFogDensity);
  col = mix(col, uFog, clamp(fog, 0.0, 1.0));
  // sunlight in the water between here and the floor
  if (uShafts > 0.001) col += uSunCol * shafts(normalize(vWorld - cameraPosition), uSunDir, uTime) * uShafts * 0.24 * clamp(fog * 1.4, 0.0, 1.0);

  // on the way down the floor is out of sight; each sonar ping draws its contours for a moment
  if (uPing.w > 0.001) {
    float r = length(vWorld.xz - uPing.xy);
    float ring = exp(-pow((r - uPing.z) / 70.0, 2.0)) + 0.35 * exp(-pow((r - uPing.z * 0.82) / 40.0, 2.0));
    // the return lingers behind the front, fading back toward the ship
    ring += r < uPing.z ? 0.38 * exp(-(uPing.z - r) / 520.0) : 0.0;
    col = mix(col, ink, clamp(ring * uPing.w * (minor * 0.9 + major + 0.2 + scan * 0.6), 0.0, 1.0));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

/* ───────────── cables ───────────── */

const PATH = /* glsl */ `
#define N_EDGES ${N_EDGES}
#define PATH_SAMPLES ${PATH_SAMPLES}
uniform vec4 uEdge[N_EDGES];        // from index, to index, straighten (0..1), lit (-1 dim, 0, 1 lit)
uniform float uRelief;

// off: this point's offset from the straight line between the two summits, as the slack
// seabed cable (xy) and as the metro route (zw)
vec3 cablePoint(float t, float e, vec4 off, out float lift) {
  vec4 E = uEdge[int(e)];
  vec2 A = uMount[int(E.x)].xy;
  vec2 B = uMount[int(E.y)].xy;
  float s = E.z;
  vec2 p = mix(A, B, t) + mix(off.xy, off.zw, s);
  // the cable comes up off the seabed while it's pulled straight
  lift = sin(3.14159 * s) * 46.0 * sin(3.14159 * t);
  float y = seabed(p) * uRelief + 7.0 * uRelief + 1.0 + lift;
  return vec3(p.x, y, p.y);
}
`;

export const CABLE_VERT = /* glsl */ `
${SEABED}
${PATH}
attribute float aT;
attribute float aSide;
attribute float aEdge;
attribute vec4 aOff;
attribute vec4 aOffPrev;
attribute vec4 aOffNext;
uniform vec2 uRes;
uniform float uWidth;
varying float vSide;
varying float vT;
varying float vLit;
varying vec3 vColA;
varying vec3 vColB;
varying float vDist;
void main() {
  float l0; float l1; float l2;
  float dt = 1.0 / float(PATH_SAMPLES - 1);
  vec3 p = cablePoint(aT, aEdge, aOff, l0);
  vec3 pa = cablePoint(max(aT - dt, 0.0), aEdge, aOffPrev, l1);
  vec3 pb = cablePoint(min(aT + dt, 1.0), aEdge, aOffNext, l2);
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 c = vp * vec4(p, 1.0);
  vec4 ca = vp * vec4(pa, 1.0);
  vec4 cb = vp * vec4(pb, 1.0);
  vec2 sa = ca.xy / ca.w * uRes;
  vec2 sb = cb.xy / cb.w * uRes;
  vec2 d = normalize(sb - sa + 1e-5);
  vec2 nrm = vec2(-d.y, d.x);
  vec4 E = uEdge[int(aEdge)];
  float w = uWidth * (E.w > 0.5 ? 1.6 : 1.0);
  c.xy += nrm * aSide * w / uRes * c.w;
  gl_Position = c;
  vSide = aSide;
  vT = aT;
  vLit = E.w;
  vColA = uRoute[int(uMountB[int(E.x)].w)];
  vColB = uRoute[int(uMountB[int(E.y)].w)];
  vDist = length(p - cameraPosition);
}
`;

export const CABLE_FRAG = /* glsl */ `
uniform float uAlpha;
uniform vec3 uFog;
uniform float uFogDensity;
uniform float uTime;
varying float vSide;
varying float vT;
varying float vLit;
varying vec3 vColA;
varying vec3 vColB;
varying float vDist;
void main() {
  vec3 col = mix(vColA, vColB, smoothstep(0.2, 0.8, vT));
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float a = edge * uAlpha * (vLit > 0.5 ? 1.0 : vLit < -0.5 ? 0.18 : 0.62);
  float fog = 1.0 - exp(-vDist * uFogDensity);
  col = mix(col, uFog, clamp(fog, 0.0, 1.0) * 0.9);
  gl_FragColor = vec4(col, a);
}
`;

/* ───────────── light along the cables, from dependency to dependent ───────────── */

export const PACKET_VERT = /* glsl */ `
${SEABED}
${PATH}
attribute float aEdge;
attribute float aT;      // where along its cable this packet is now (set each frame)
attribute vec4 aOff;     // the cable's offset there
uniform float uSize;
varying float vLit;
varying vec3 vCol;
varying float vDist;
void main() {
  float t = aT;
  float l;
  vec3 p = cablePoint(t, aEdge, aOff, l);
  vec4 E = uEdge[int(aEdge)];
  vec4 c = projectionMatrix * viewMatrix * vec4(p + vec3(0.0, 1.5, 0.0), 1.0);
  gl_Position = c;
  vLit = E.w;
  vCol = mix(uRoute[int(uMountB[int(E.x)].w)], uRoute[int(uMountB[int(E.y)].w)], smoothstep(0.2, 0.8, t));
  vDist = length(p - cameraPosition);
  float fadeEnds = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.96, 1.0, t));
  gl_PointSize = uSize * (E.w > 0.5 ? 1.5 : 1.0) * fadeEnds * clamp(1400.0 / vDist, 0.5, 1.6);
}
`;

export const GLOW_FRAG = /* glsl */ `
uniform float uAlpha;
uniform vec3 uFog;
uniform float uFogDensity;
uniform float uWhite;
varying float vLit;
varying vec3 vCol;
varying float vDist;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float core = exp(-r * 5.0);
  float a = core * uAlpha * (vLit < -0.5 ? 0.15 : 1.0);
  vec3 col = mix(vCol, vec3(1.0), core * core * uWhite);
  float fog = 1.0 - exp(-vDist * uFogDensity);
  a *= 1.0 - clamp(fog, 0.0, 1.0);
  gl_FragColor = vec4(col, a);
}
`;

/* ───────────── summit lights and vents ───────────── */

export const SUMMIT_VERT = /* glsl */ `
${SEABED}
uniform float uRelief;
uniform float uTime;
uniform float uSize;
uniform vec3 uStatus[5];
attribute float aMount;
attribute float aKind;   // 0 = the light, 1+ = a vent particle (rank)
attribute float aPhase;
varying float vLit;
varying vec3 vCol;
varying float vDist;
void main() {
  int i = int(aMount);
  vec4 m = uMount[i];
  vec4 C = uMountC[i];
  float h = seabed(m.xy) * uRelief;
  vec3 p = vec3(m.x, h + 6.0, m.y);
  float size = uSize;
  float alpha = 1.0;
  if (aKind < 0.5) {
    // the light: a flash on the project's real heartbeat
    float period = C.y;
    float f = period > 0.0 ? exp(-fract(uTime / period + aPhase) * 7.0) : 0.0;
    size *= 1.1 + 2.2 * f;
    alpha = period > 0.0 ? 0.35 + 0.65 * f : 0.0;
  } else {
    // a vent: one particle in a plume as dense as the last week's commits
    float rank = aKind - 1.0;
    alpha = step(rank, C.x - 0.5);
    float life = fract(uTime * 0.045 + aPhase);
    p += vec3(sin(aPhase * 40.0 + uTime * 0.3) * 6.0 * life, life * 150.0, cos(aPhase * 31.0 + uTime * 0.25) * 6.0 * life);
    alpha *= smoothstep(0.0, 0.12, life) * (1.0 - life) * 0.55;
    size *= 0.55 + life * 0.9;
  }
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_Position = c;
  vLit = alpha;
  vCol = aKind < 0.5 ? uStatus[int(C.z)] : uRoute[int(uMountB[i].w)];
  vDist = length(p - cameraPosition);
  gl_PointSize = size * clamp(1400.0 / vDist, 0.5, 1.8);
}
`;

export const SUMMIT_FRAG = /* glsl */ `
uniform float uAlpha;
uniform vec3 uFog;
uniform float uFogDensity;
varying float vLit;
varying vec3 vCol;
varying float vDist;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  float core = exp(-r * 4.0);
  float fog = 1.0 - exp(-vDist * uFogDensity);
  gl_FragColor = vec4(mix(vCol, vec3(1.0), core * core * 0.5), core * vLit * uAlpha * (1.0 - clamp(fog, 0.0, 1.0)));
}
`;

/* ───────────── marine snow ───────────── */

export const SNOW_VERT = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform vec3 uCamPos;
uniform float uGlow;      // after dark some of the drift lights up when it's disturbed
attribute float aSeed;
varying float vA;
varying float vFlash;
void main() {
  vec3 box = vec3(1800.0, 1400.0, 1800.0);
  vec3 p = position * box + vec3(sin(uTime * 0.05 + aSeed * 9.0) * 30.0, -uTime * (6.0 + aSeed * 8.0), uTime * 4.0);
  p = mod(p - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_Position = c;
  float d = length(p - uCamPos);
  vA = (1.0 - smoothstep(300.0, 1100.0, d)) * smoothstep(20.0, 120.0, d);
  float flash = pow(max(0.0, sin(uTime * (0.35 + aSeed * 0.5) + aSeed * 61.0)), 18.0) * step(0.55, fract(aSeed * 13.7));
  vFlash = flash * uGlow;
  vA *= 1.0 + vFlash * 3.0;
  gl_PointSize = uSize * (0.6 + aSeed) * clamp(500.0 / d, 0.3, 3.0) * (1.0 + vFlash * 1.4);
}
`;

export const SNOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uBio;
uniform float uAlpha;
varying float vA;
varying float vFlash;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  gl_FragColor = vec4(mix(uColor, uBio, clamp(vFlash * 1.5, 0.0, 1.0)), exp(-r * 3.0) * vA * uAlpha);
}
`;
