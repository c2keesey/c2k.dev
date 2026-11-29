/**
 * The water, from inside it. One fragment shader, drawn at reduced resolution (it's all
 * soft light), with:
 *  - the dome-port waterline: above it the canvas is clear and the surface view shows
 *  - Snell's window: rays that reach the surface inside 48.6° refract into the real sky
 *    (sun, moon, sunset glow); outside it the surface mirrors the dark below
 *  - the week's swells (one per push) as ridges on the surface overhead
 *  - light shafts slanted along the refracted sun, fading with depth
 *  - marine snow in three parallax layers that stream upward as you descend, and plankton
 *    that sparks blue when you move fast (bioluminescence is triggered by disturbance)
 *  - the abyssal floor near 4,000 m
 *  - sonar: the chart darkens the water and a ping ring runs out through it
 */
import type { RGB } from './color';

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime, uDepth, uPitch, uMen, uLight, uChart, uSnow, uSpeed, uGlow, uMoonFrac, uFloor, uMotion, uInk;
uniform vec3 uZen, uHor, uSunCol, uSunDir, uMoonDir, uShaft;
uniform sampler2D uLut;
uniform vec4 uSw[32];
uniform vec3 uSwCol[7];
uniform int uSwN;
uniform vec4 uPing;
out vec4 o;

float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
vec3 water(float d){ return texture(uLut, vec2(sqrt(clamp(d,0.,4200.)/4200.), .5)).rgb; }

vec3 sky(vec3 d){
  float e = clamp(d.y, 0., 1.);
  vec3 c = mix(uHor, uZen, pow(e, .45));
  float s = max(dot(d, uSunDir), 0.);
  c += uSunCol * (pow(s, 6.) * .35 * uGlow + pow(s, 60.) * .6 + smoothstep(.9994,.9997,s) * 3.);
  // stars, when the sky is dark enough to show them
  float dark = 1. - smoothstep(.08, .3, dot(uZen, vec3(.2126,.7152,.0722)));
  if (dark > 0. && d.y > .05) { vec2 sp = d.xz / (d.y + .35) * 90.; vec2 id = floor(sp); float st = h21(id);
    if (st > .985) c += vec3(.8,.85,1.) * smoothstep(.35, 0., length(fract(sp) - .5)) * dark * (st - .985) * 40.; }
  float m = max(dot(d, uMoonDir), 0.);
  c += vec3(.85,.88,1.) * (smoothstep(.9996,.9998,m) * 1.6 * uMoonFrac + pow(m, 200.) * .25 * uMoonFrac);
  return c;
}

// gradient of the surface height at xz (metres): chop plus the week's swells
vec2 surfGrad(vec2 q, float t){
  vec2 g = vec2(0.);
  g += vec2(cos(q.x*.21+t*.9), 0.) * .21 * .5;
  g += vec2(0., cos(q.y*.17-t*.7)) * .17 * .6;
  g += vec2(cos((q.x+q.y)*.33+t*1.3)) * .33 * .25;
  g += vec2(cos((q.x*.7-q.y)*.5-t*1.7)*.7, -cos((q.x*.7-q.y)*.5-t*1.7)) * .5 * .12;
  // small chop: the window shivers
  g += vec2(cos(q.x*1.9 + q.y*.6 + t*2.1), cos(q.y*1.7 - q.x*.4 - t*1.8)) * .045;
  g += vec2(cos(q.x*3.7 - q.y*1.1 - t*2.9), cos(q.y*3.3 + q.x*.9 + t*2.6)) * .02;
  for (int i=0;i<32;i++){
    if (i>=uSwN) break;
    vec4 s = uSw[i];
    float dz = q.y - s.x;
    float w = 2.2 + 3.*s.y;
    float cr = exp(-dz*dz/(2.*w*w));
    g.y += -dz/(w*w) * cr * (.28 + .7*s.y) + sin(q.x*.05 + s.x)*.02*cr;
  }
  return g;
}

void main(){
  vec2 fc = gl_FragCoord.xy;
  float yTop = 1. - fc.y/uRes.y;
  float wob = uMotion * (.007*sin(fc.x/uRes.x*9. + uTime*1.6) + .004*sin(fc.x/uRes.x*23. - uTime*2.4));
  float men = uMen + wob;
  float edge = yTop - men;
  if (edge < -.002) { o = vec4(0.); return; }

  vec2 uv = (fc - .5*uRes) / uRes.y;
  vec3 rd = normalize(vec3(uv * 1.05, 1.));
  float cp = cos(uPitch), sp = sin(uPitch);
  rd = vec3(rd.x, rd.y*cp + rd.z*sp, -rd.y*sp + rd.z*cp);

  float D = max(uDepth, .4);
  // the column: what you see sideways is the water at about your own depth, a little
  // brighter looking up and darker looking down
  float pd = max(0., D - rd.y * (30. + D*.25));
  vec3 col = water(pd);

  // Snell's window
  if (rd.y > .004) {
    float t = D / rd.y;
    vec2 q = rd.xz * t;
    vec2 g = surfGrad(q, uTime * uMotion);
    vec3 n = normalize(vec3(-g.x, 1., -g.y));
    vec3 tr = refract(rd, -n, 1.333);
    // inside the window: the sky, bent; at its rim the light piles up; outside, the
    // surface mirrors the dark water below
    float cosT = rd.y; // angle from vertical
    float rim = smoothstep(.6, .66, cosT) * (1. - smoothstep(.66, .86, cosT));
    vec3 above = dot(tr,tr) < 1e-4 ? water(D + 40.) * .75 : sky(tr) * (.85 + .15*smoothstep(.66,.9,cosT));
    above += uHor * rim * .12 * (.3 + uLight);
    // ridges of the swells catch more light
    // beyond ~50° from vertical the surface only mirrors the deep (total internal reflection)
    float att = exp(-t * .018) * smoothstep(.42, .6, rd.y);
    float mirror = smoothstep(.05, .5, rd.y) * (1. - smoothstep(.42, .6, rd.y));
    float ridge = 0.;
    for (int i=0;i<32;i++){ if(i>=uSwN) break; vec4 s=uSw[i]; float dz=q.y-s.x; float w=1.4+2.*s.y;
      float cr = exp(-dz*dz/(2.*w*w)); ridge += cr*(.35+.9*s.y); above += uSwCol[int(s.z)] * cr * (.25+.6*s.y) * uLight; }
    col = mix(col, above, att);
    col = mix(col, water(D + 60.) * .85, mirror * .3 * exp(-t * .01));
  }

  // light shafts along the refracted sun
  float lightHere = uLight * exp(-D/70.);
  if (lightHere > .002) {
    float sx = uv.x - (uv.y - .8) * uShaft.x;
    float sh = n2(vec2(sx*7., uTime*.08*uMotion)) * n2(vec2(sx*17.+3., uTime*.13*uMotion));
    sh = pow(sh, 2.2);
    float fall = smoothstep(-.9, .7, uv.y + rd.y*.3);
    col += mix(uShaft.yyy, vec3(uShaft.z, uShaft.z*.95, 1.), .5) * sh * fall * lightHere * (uInk > .5 ? .55 : 1.2);
  }

  // the floor: the abyssal plain rises into view where the column ends (uFloor is its
  // line on screen, 0 top … 1 bottom, >1 still below). Fine sediment in long ripples,
  // receding to a soft horizon
  if (uFloor < 1.2 && yTop > uFloor) {
    float v = yTop - uFloor;
    float t = .35 / (v + .02);
    vec2 q = vec2(uv.x * t * 6., t * 6. + uTime * .0);
    float sed = n2(q * .9) * .55 + n2(q * 3.1) * .3 + n2(q * 9.) * .15;
    float ripple = .5 + .5 * sin(q.y * 2.2 + n2(q * .4) * 5.);
    vec3 base = water(4000.);
    vec3 fl = base * (2.2 + 1.4 * sed) + vec3(.05, .045, .07) * (.5 + .9 * sed) * (.7 + .4 * ripple);
    float fog = smoothstep(0., .25, v);
    col = mix(col, fl, fog);
    col += vec3(.04, .035, .06) * exp(-v * 60.);
  }

  // marine snow: three layers, streaming upward as you sink
  float lum = dot(col, vec3(.2126,.7152,.0722));
  float sgn = lum > .45 ? -1. : 1.;
  for (int l=0;l<3;l++){
    float fl = float(l);
    float sc = 7. + fl*6.;
    vec2 p = vec2(uv.x, uv.y - uSnow*(.35 + fl*.3)) * sc + vec2(fl*13.1, uTime*.015*uMotion*(1.+fl));
    vec2 id = floor(p); vec2 f = fract(p) - .5;
    float r = h21(id + fl);
    if (r > mix(.56, .4, smoothstep(120., 900., uDepth))) {
      vec2 off = vec2(h21(id*1.3+2.), h21(id*.7+5.)) - .5;
      vec2 d = f - off*.7;
      d.y /= 1. + min(abs(uSpeed)*.002, 5.);
      float s = smoothstep(.045 - fl*.01, 0., length(d));
      col += sgn * vec3(.6,.62,.7) * s * (.18 - fl*.04) * (.4 + .6*(1. - lum));
      // plankton sparks when disturbed, deep enough to be dark
      if (r > .96 && lum < .2 && l == 2) col += vec3(.25,.55,1.) * s * clamp(abs(uSpeed)*.001, 0., 1.) * .7;
    }
  }

  // sonar
  col = mix(col, col*.22 + vec3(.006,.01,.026), uChart*.88);
  if (uPing.w > 0.) {
    float dd = length(fc - uPing.xy) - uPing.z;
    float wd = 2.2*uRes.y/900.;
    float ring = exp(-dd*dd/(2.*wd*wd));
    float wake = dd < 0. ? exp(dd/(uRes.y*.08)) * .12 : 0.;
    col += (uInk > .5 ? vec3(-.2,-.12,-.05) : vec3(.3,.55,.75)) * (ring*.55 + wake) * uPing.w;
  }

  // just under the waterline the surface is seen edge-on: a silver band where it mirrors
  // the light, rippling
  float under = smoothstep(.0, .06, edge) * (1. - smoothstep(.06, .16, edge));
  float rip = .75 + .25*sin(fc.x/uRes.x*11. + uTime*1.3*uMotion) * sin(fc.x/uRes.x*5. - uTime*.7*uMotion);
  col = mix(col, mix(uHor, vec3(1.), .25), under * rip * .35 * step(.001, uMen));

  // the waterline: a bright meniscus and a clear lens above it
  float line = exp(-edge*edge/ (2.*.0025*.0025)) * smoothstep(-.002,.0,edge);
  col += (uInk > .5 ? vec3(1.) : uHor) * line * .5;
  float a = smoothstep(-.002, .003, edge);
  o = vec4(col * a, a);
}`;

export interface WaterFrame {
  time: number;
  depth: number;
  pitch: number;
  meniscus: number; // 0..1 from top; 0 = fully under
  light: number;
  chart: number;
  snow: number; // world scroll in viewport heights
  speed: number; // px/s
  glow: number;
  moonFrac: number;
  /** where the floor line sits on screen: 0 top … 1 bottom (above 1: still below) */
  floor: number;
  motion: number; // 0 reduced, 1 full
  ink: number;
  zenith: RGB;
  horizon: RGB;
  sun: RGB;
  sunDir: [number, number, number];
  moonDir: [number, number, number];
  shaft: [number, number, number];
  swells: Array<[dist: number, weight: number, colour: number]>;
  swellColours: RGB[];
  ping: [x: number, y: number, r: number, a: number];
}

export class Water {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private lut: WebGLTexture;
  readonly scale: number;

  static create(canvas: HTMLCanvasElement, scale: number) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    try {
      return new Water(gl, scale);
    } catch (e) {
      console.warn('water shader unavailable', e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext, scale: number) {
    this.gl = gl;
    this.scale = scale;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    this.prog = p;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uTime', 'uDepth', 'uPitch', 'uMen', 'uLight', 'uChart', 'uSnow', 'uSpeed', 'uGlow', 'uMoonFrac', 'uFloor', 'uMotion', 'uInk', 'uZen', 'uHor', 'uSunCol', 'uSunDir', 'uMoonDir', 'uShaft', 'uLut', 'uSw', 'uSwCol', 'uSwN', 'uPing'])
      this.u[n] = gl.getUniformLocation(p, n);
    this.lut = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.u.uLut, 0);
  }

  /** water colour by depth (sqrt-spaced, 0..4200m), recomputed when the light changes */
  setLut(colorAt: (depth: number) => RGB) {
    const N = 256;
    const data = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      const d = (i / (N - 1)) ** 2 * 4200;
      const c = colorAt(d);
      data[i * 4] = Math.round(c[0] * 255);
      data[i * 4 + 1] = Math.round(c[1] * 255);
      data[i * 4 + 2] = Math.round(c[2] * 255);
      data[i * 4 + 3] = 255;
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  resize(w: number, h: number) {
    const c = this.gl.canvas as HTMLCanvasElement;
    c.width = Math.max(2, Math.round(w * this.scale));
    c.height = Math.max(2, Math.round(h * this.scale));
    this.gl.viewport(0, 0, c.width, c.height);
  }

  draw(f: WaterFrame) {
    const gl = this.gl;
    const u = this.u;
    const c = gl.canvas as HTMLCanvasElement;
    gl.uniform2f(u.uRes, c.width, c.height);
    gl.uniform1f(u.uTime, f.time);
    gl.uniform1f(u.uDepth, f.depth);
    gl.uniform1f(u.uPitch, f.pitch);
    gl.uniform1f(u.uMen, f.meniscus);
    gl.uniform1f(u.uLight, f.light);
    gl.uniform1f(u.uChart, f.chart);
    gl.uniform1f(u.uSnow, f.snow);
    gl.uniform1f(u.uSpeed, f.speed);
    gl.uniform1f(u.uGlow, f.glow);
    gl.uniform1f(u.uMoonFrac, f.moonFrac);
    gl.uniform1f(u.uFloor, f.floor);
    gl.uniform1f(u.uMotion, f.motion);
    gl.uniform1f(u.uInk, f.ink);
    gl.uniform3fv(u.uZen, f.zenith);
    gl.uniform3fv(u.uHor, f.horizon);
    gl.uniform3fv(u.uSunCol, f.sun);
    gl.uniform3fv(u.uSunDir, f.sunDir);
    gl.uniform3fv(u.uMoonDir, f.moonDir);
    gl.uniform3fv(u.uShaft, f.shaft);
    const sw = new Float32Array(32 * 4);
    const n = Math.min(32, f.swells.length);
    for (let i = 0; i < n; i++) sw.set([f.swells[i][0], f.swells[i][1], f.swells[i][2], 0], i * 4);
    gl.uniform4fv(u.uSw, sw);
    gl.uniform1i(u.uSwN, n);
    const cols = new Float32Array(7 * 3);
    f.swellColours.slice(0, 7).forEach((c, i) => cols.set(c, i * 3));
    gl.uniform3fv(u.uSwCol, cols);
    gl.uniform4f(u.uPing, f.ping[0] * this.scale, c.height - f.ping[1] * this.scale, f.ping[2] * this.scale, f.ping[3]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
