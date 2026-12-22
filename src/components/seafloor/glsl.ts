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


/* ───────────── water volume (the background) ───────────── */

export const WATER_VERT = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

/**
 * The water column, in metres. The lens is uMetres under a surface whose ripples are the
 * same tile the sea above is drawn with (src/lib/ripples.ts).
 *
 * Looking up: inside 48.6 degrees of straight up the light gets out, so the whole sky of
 * this hour is folded into that circle (Snell's window), broken up by the ripples it comes
 * through; outside it the surface is a mirror of the water underneath.
 *
 * Light shafts: every point in the water is lit by the ray that came down to it from the
 * real sun (bent to at most 48.6 degrees off vertical on the way in), and that ray is
 * bright if it entered where the surface was a lens. Summing that along the line of
 * sight gives beams that lean, converge and drift the way they do, with no beams drawn.
 */
export const WATER_FRAG = /* glsl */ `
uniform mat4 uInvViewProj;
uniform vec3 uCam;
uniform vec3 uSurface;    // the lit underside, looking up
uniform vec3 uWater;      // mid water
uniform vec3 uFog;        // what the distance fades to at this depth
uniform vec3 uSunCol;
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
uniform vec3 uLightUp;    // toward the light, as it travels inside the water
uniform sampler2D uRipple;
uniform vec3 uGlowA;      // the sunset: ember at the sun's foot,
uniform vec3 uGlowB;      // through pink,
uniform vec3 uGlowC;      // out to violet
uniform float uGlow;
varying vec2 vNdc;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec3 skyRamp(float el) {
  float e = clamp(el / uElTop, 0.0, 1.0) * 4.0;
  int i = int(min(floor(e), 3.0));
  vec3 a = i == 0 ? uSky[0] : i == 1 ? uSky[1] : i == 2 ? uSky[2] : uSky[3];
  vec3 b = i == 0 ? uSky[1] : i == 1 ? uSky[2] : i == 2 ? uSky[3] : uSky[4];
  return mix(a, b, clamp(e - float(i), 0.0, 1.0));
}

// the sky as it is right now, seen along a ray that has left the water: the same ramp,
// the same sunset around the sun's bearing, the same sun and moon as the sea above draws
vec3 above(vec3 r) {
  float el = asin(clamp(r.y, 0.0, 1.0));
  vec3 c = skyRamp(el);
  if (uGlow > 0.01) {
    float az = atan(r.x, -r.z) - atan(uSunVec.x, -uSunVec.z);
    az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
    float q = length(vec2(az / 2.1, el)) / 0.62;
    vec3 g; float k;
    if (q < 0.28) { float t = q / 0.28; g = mix(uGlowA, uGlowB, t); k = mix(0.5, 0.26, t); }
    else if (q < 0.62) { float t = (q - 0.28) / 0.34; g = mix(uGlowB, uGlowC, t); k = mix(0.26, 0.09, t); }
    else { g = uGlowC; k = 0.09 * clamp(1.0 - (q - 0.62) / 0.38, 0.0, 1.0); }
    c = mix(c, g, k * uGlow);
  }
  float s = max(dot(r, uSunVec), 0.0);
  c += uSunDisc * (pow(s, 40.0) * 0.2 + pow(s, 700.0) * 0.6 + smoothstep(0.9990, 0.9996, s) * 1.6) * step(-0.03, uSunVec.y);
  float m = max(dot(r, uMoonVec), 0.0);
  // a sky with a moon in it isn't black: it is lit from the moon outward
  c += vec3(0.16, 0.21, 0.32) * (0.35 + 0.65 * m * m) * uMoonLit;
  c += vec3(0.85, 0.88, 1.0) * (smoothstep(0.9993, 0.9997, m) * 1.5 + pow(m, 160.0) * 0.22) * uMoonLit;
  return c;
}

vec4 sheet(vec2 p, float size, float rot, vec2 vel, float blur) {
  float c = cos(rot), s = sin(rot);
  mat2 R = mat2(c, s, -s, c);
  vec4 t = texture2D(uRipple, R * (p + vel * uTime) / size, blur);
  return vec4((t.rg * 2.0 - 1.0) * R, t.b * 2.0 - 1.0, 0.0);
}

// the surface at a point (metres): xy its slope, z how much it focuses light there.
// The finest ripples blur out as the lens goes deeper.
vec3 surfaceAt(vec2 p) {
  float deep = log2(1.0 + uMetres * 0.12);
  vec4 a = sheet(p, 47.0, 0.0, vec2(0.4, 2.1), deep * 0.3);
  vec4 b = sheet(p, 31.0, 0.55, vec2(-0.7, 1.5), deep * 0.3);
  vec4 c = sheet(p, 11.3, -0.35, vec2(0.3, 1.2), deep * 0.7);
  vec4 d = sheet(p, 6.1, 0.8, vec2(-0.5, 0.8), deep);
  vec4 e = sheet(p, 2.3, -0.2, vec2(0.15, 0.55), deep * 1.6);
  vec2 g = (a.xy * 0.5 + b.xy * 0.42 + c.xy * 0.5 + d.xy * 0.55 + e.xy * 0.8) * 0.46;
  return vec3(g, (a.z + b.z) * 0.6 + (c.z + d.z) * 0.4);
}

// how bright the sun's ray is that entered the water at p: where the surface is a lens.
// 'blur' is how far apart the line of sight is being sampled there, so a beam too thin
// to catch is averaged, not missed.
float lens(vec2 p, float blur) {
  // the level is given outright: neighbouring pixels step differently, so the GPU's own
  // guess at it would be noise
  vec2 q = p + vec2(0.3, 1.4) * uTime;
  float a = textureLod(uRipple, vec2(q.x * 0.98 + q.y * 0.199, q.y * 0.98 - q.x * 0.199) / 23.0, blur).b * 2.0 - 1.0;
  // most of the surface spreads the light; the beams come from the few places that gather it
  float v = clamp(0.2 + a * 2.6, 0.0, 1.0);
  return v * v * v * 6.0;
}

float shafts(vec3 dir) {
  float acc = 0.0;
  // the blur below already averages over each step, so the dither only has to be a whisper
  float jit = 0.5 + 0.14 * (hash(gl_FragCoord.xy) - 0.5);
  vec2 at = uCam.xz * 0.02;
  float t0 = 0.0;
  // how fast the entry point moves across the surface per metre along the line of sight:
  // nothing when looking straight up a beam, which is why beams are sharp there
  float slide = length(dir.xz - uLightUp.xz * (dir.y / uLightUp.y));
  for (int i = 0; i < 16; i++) {
    float t1 = 1.1 * pow(float(i) + 1.0, 1.55);
    float t = mix(t0, t1, jit);
    float under = uMetres - dir.y * t;
    if (under > 0.0) {
      float down = under / uLightUp.y;
      float blur = log2(max(1.0, slide * (t1 - t0) / 0.09));
      acc += lens(at + dir.xz * t + uLightUp.xz * down, blur) * exp(-down / 34.0 - t / 26.0) * (t1 - t0);
    }
    t0 = t1;
  }
  // water scatters light mostly onward, so beams are brightest looking up into them
  float phase = 0.5 + 0.5 * pow(max(dot(dir, uLightUp), 0.0), 3.0);
  return acc * phase / 26.0;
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

  // the surface from below
  if (up > 0.004 && uWindow > 0.002) {
    float path = uMetres / up;
    vec3 sf = surfaceAt(dir.xz / up * uMetres + uCam.xz * 0.02);
    vec3 n = normalize(vec3(-sf.x, 1.0, -sf.y));
    vec3 r = refract(dir, -n, 1.333);
    // the mirror: the water below, darker the steeper the facet looks down into it
    vec3 down = reflect(dir, -n);
    vec3 look = mix(uWater, uFog, clamp(0.35 - down.y * 1.6, 0.0, 1.0)) * (0.9 + 0.35 * sf.z);
    if (dot(r, r) > 0.5) {
      float F = 0.02 + 0.98 * pow(1.0 - max(dot(r, n), 0.0), 5.0);
      // a facet that focuses the light is a brighter piece of sky
      look = mix(above(r) * (1.0 + 0.22 * sf.z), look, F);
    }
    // water takes the red out first, then everything
    look *= exp(-path * vec3(0.009, 0.005, 0.004));
    col = mix(col, look, exp(-path / 60.0) * uWindow);
  }
  if (uShafts > 0.004) col += (1.0 - clamp(col, 0.0, 1.0)) * uSunCol * mix(vec3(1.0), uWater * 1.8, 0.4) * shafts(dir) * uShafts * 0.75;
  // the brightest water rolls off instead of clipping
  col = mix(col, 0.78 + 0.22 * (1.0 - exp(-(col - 0.78) / 0.22)), step(0.78, col));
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
attribute float aRoute;
uniform vec3 uRoute[6];
varying float vA;
varying float vFlash;
varying vec3 vRoute;
void main() {
  vRoute = uRoute[int(aRoute + 0.5)];
  vec3 box = vec3(1000.0, 800.0, 1000.0);
  vec3 p = position * box + vec3(sin(uTime * 0.05 + aSeed * 9.0) * 30.0, -uTime * (6.0 + aSeed * 8.0), uTime * 4.0);
  p = mod(p - uCamPos + box * 0.5, box) - box * 0.5 + uCamPos;
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_Position = c;
  float d = length(p - uCamPos);
  vA = (1.0 - smoothstep(260.0, 600.0, d)) * smoothstep(12.0, 70.0, d);
  float flash = pow(max(0.0, sin(uTime * (0.35 + aSeed * 0.5) + aSeed * 61.0)), 18.0) * step(0.55, fract(aSeed * 13.7));
  vFlash = flash * uGlow;
  vA *= 1.0 + vFlash * 3.0;
  gl_PointSize = uSize * (0.6 + aSeed) * clamp(420.0 / d, 0.5, 4.0) * (1.0 + vFlash * 1.4);
}
`;

export const SNOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uBio;
uniform float uAlpha;
uniform float uTint;      // how much of its project's colour a flake shows
varying float vA;
varying float vFlash;
varying vec3 vRoute;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  gl_FragColor = vec4(mix(mix(uColor, vRoute, uTint), uBio, clamp(vFlash * 1.5, 0.0, 1.0)), exp(-r * 3.0) * vA * uAlpha);
}
`;
