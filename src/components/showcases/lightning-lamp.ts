import type { CanvasView } from '@/hooks/use-canvas';
import { buildProgram } from '@/lib/gl';

import { stillness } from './demo-kit';
import { BOLTS, lamp, mainLength, PEAK } from './lightning-firmware';

// The lamp as it hangs in a dark room, drawn from a video of it: a cloud of cotton batting on a
// hook, with four forked LED strips wound through and behind it. The strips themselves hardly
// show. What does is the batting they shine through and the wall they light up.
//
// Everything is placed on a 640 by 360 stage. z comes toward the viewer, with 0 in the middle of
// the cloud and the wall behind it.

type Point = [x: number, y: number, z: number];

/** Where each bolt runs, in the firmware's order: its main line, then its forks */
const PATHS: { main: Point[]; forks: Point[][] }[] = [
  {
    // In from behind, out through the gap on the right, then all along the front to the left
    main: [[300, 194, -84], [356, 176, -80], [404, 100, -30], [398, 110, -22], [408, 184, -16], [342, 166, 14], [318, 158, 22], [262, 172, 18], [206, 180, 20], [168, 158, 4]],
    forks: [
      [[300, 130, 6], [284, 100, 10], [306, 78, -20]],
      [[226, 196, 30], [256, 190, 34]],
      [[176, 138, 10]],
      [[280, 184, 34]],
    ],
  },
  {
    // Behind the right end
    main: [[462, 226, -78], [460, 192, -14], [494, 168, -8]],
    forks: [
      [[528, 150, -46], [540, 118, -62]],
      [[462, 128, -26]],
    ],
  },
  {
    // Inside the big left half, bottom to top
    main: [[334, 214, 8], [314, 184, 26], [298, 126, 28], [298, 88, 12]],
    forks: [
      [[346, 176, 20]],
      [[266, 108, 26], [282, 92, 18]],
      [[300, 142, 32], [270, 138, 26]],
    ],
  },
  {
    // Behind the middle
    main: [[402, 102, -26], [420, 130, -60], [412, 180, -48], [442, 190, -40]],
    forks: [
      [[464, 140, -84], [500, 96, -84]],
      [[380, 196, -52]],
    ],
  },
];

/** LEDs this close together on a strip are one light */
const BUNCH = 4;
const LIGHTS = Math.ceil(Math.max(...BOLTS.map((bolt) => bolt.count)) / BUNCH);

/** A point `t` of the way along, 0 to 1 */
function along(path: Point[], t: number): Point {
  const at = Math.min(t, 0.9999) * (path.length - 1);
  const i = Math.floor(at);
  return path[i].map((v, axis) => v + (path[i + 1][axis] - v) * (at - i)) as Point;
}

/** Where every LED is, in the order the strip is wired */
const STRIPS: Point[][] = BOLTS.map((bolt, b) => {
  const { main, forks } = PATHS[b];
  const count = mainLength(bolt);
  const leds = Array.from({ length: count }, (_, i) => along(main, i / (count - 1)));
  forks.forEach((path, f) => {
    const from = [leds[bolt.forkAt[f]], ...path];
    for (let i = 1; i <= bolt.forkLength[f]; i++) leds.push(along(from, i / bolt.forkLength[f]));
  });
  return leds;
});

/** The tufts the cloud is pulled into: x, y, z, radius */
const TUFTS = [
  [194, 92, 0, 42], [188, 140, -4, 46], [232, 104, 8, 58], [230, 164, 8, 56], [286, 124, 12, 76],
  [324, 72, 0, 46], [212, 130, 0, 48], [344, 112, 8, 54], [284, 184, 8, 48], [340, 168, 6, 58], [380, 104, -22, 34],
  [404, 152, -4, 54], [446, 128, 0, 50], [424, 176, -2, 46], [490, 134, 2, 46], [522, 142, 0, 38], [474, 160, 4, 50],
  [332, 214, -8, 36], [378, 204, -8, 46], [428, 206, -8, 42], [462, 190, -8, 32], [416, 106, -26, 26],
];

const vertex = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0., 1.); }`;

const shared = `#version 300 es
precision highp float;
uniform vec2 size;
const float FRONT = 64.;
const float STEP = 16.;
vec2 stage() { return vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * 640. / size.x; }
`;

/** How thick the batting is at every point, in eight slices from front to back. Drawn once. */
const batting = `${shared}
layout(location = 0) out vec4 near;
layout(location = 1) out vec4 far;
const vec4 TUFTS[${TUFTS.length}] = vec4[](${TUFTS.map((t) => `vec4(${t.map((v) => v.toFixed(1)).join()})`).join()});

float hash(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  vec2 o = vec2(0., 1.);
  return mix(
    mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
    mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + o.yyy), f.x), f.y),
    f.z);
}
/** Round on the outside and creased where the rounds meet, like a cauliflower */
float puff(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float nearest = 1.;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(x, y, z), c = i + o;
    vec3 d = o + vec3(hash(c), hash(c + 41.), hash(c + 83.)) - f;
    nearest = min(nearest, dot(d, d));
  }
  return 1. - nearest;
}
float thickness(vec3 p) {
  // Slower through the cloud than across it, so the slices run into each other
  vec3 q = p * vec3(1., 1., .5);
  vec3 bent = vec3(noise(q / 21.), noise(q / 21. + 31.), noise(q / 21. + 57.)) - .5;
  float body = 0.;
  for (int i = 0; i < ${TUFTS.length}; i++) {
    vec3 d = (p + 14. * bent - TUFTS[i].xyz) / TUFTS[i].w;
    float in_ = max(0., 1. - dot(d, d));
    body += in_ * in_;
  }
  if (body == 0.) return 0.;
  q += 9. * bent;
  float fluff = .56 * puff(q / 36.) + .31 * puff(q.yzx / 17.) + .13 * puff(q.zxy / 7.5);
  float inside = smoothstep(0., .5, sqrt(body) - .4 + (fluff - .68) * 1.5);
  // Pulled thin in places, which is where the light gets out
  return inside * (.25 + .75 * smoothstep(.3, .7, noise(q / 30. + 5.)));
}
void main() {
  vec2 at = stage();
  float slices[8];
  for (int i = 0; i < 8; i++) slices[i] = thickness(vec3(at, FRONT - STEP * (float(i) + .5)));
  near = vec4(slices[0], slices[1], slices[2], slices[3]);
  far = vec4(slices[4], slices[5], slices[6], slices[7]);
}`;

const room = `${shared}
uniform sampler2D near;
uniform sampler2D far;
/** x, y, z and how bright */
uniform vec4 lights[${LIGHTS}];
out vec4 color;
const float WALL = -175.;

float stroke(vec2 p, vec2 a, vec2 b) {
  return length(p - a - (b - a) * clamp(dot(p - a, b - a) / dot(b - a, b - a), 0., 1.));
}
/** The hook in the ceiling, the string, and the wire the cloud hangs by */
float hanger(vec2 p) {
  vec2 a = p - vec2(345., 12.), b = p - vec2(346., 64.);
  float hook = a.y > 0. ? abs(length(a) - 8.) : min(length(a + vec2(8., 0.)), stroke(a, vec2(8., 0.), vec2(3., -16.)));
  float wire = b.y < 0. ? abs(length(b) - 6.) : min(length(b + vec2(6., 0.)), stroke(b, vec2(6., 0.), vec2(3., 16.)));
  return min(min(hook - 1., wire - .5), stroke(p, vec2(345., 20.), vec2(346., 58.)) - .2);
}

/** How far back the eye gets into the batting before it stops */
float reach(ivec2 pixel) {
  pixel = clamp(pixel, ivec2(0), ivec2(size) - 1);
  vec4 a = texelFetch(near, pixel, 0), b = texelFetch(far, pixel, 0);
  float slices[8] = float[](a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
  float through = 1., sum = 0.;
  for (int s = 0; s < 8; s++) {
    through *= exp(-slices[s] * 1.6);
    sum += through * STEP;
  }
  return sum;
}

void main() {
  vec2 at = stage();
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  // Which way the surface faces
  int o = max(1, int(size.x / 210.));
  vec2 slope = vec2(
    reach(pixel + ivec2(o, 0)) - reach(pixel - ivec2(o, 0)),
    reach(pixel - ivec2(0, o)) - reach(pixel + ivec2(0, o))) * size.x / (1280. * float(o));
  vec3 facing = normalize(vec3(slope, 1.3));

  vec4 a = texelFetch(near, pixel, 0), b = texelFetch(far, pixel, 0);
  float slices[8] = float[](a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);

  float seen = 0., through = 1.;
  for (int s = 0; s < 8; s++) {
    if (slices[s] < .004) continue;
    vec3 p = vec3(at, FRONT - STEP * (float(s) + .5));
    float lit = 0.;
    for (int i = 0; i < ${LIGHTS}; i++) {
      vec3 to = lights[i].xyz - p;
      float r2 = dot(to, to);
      float away = sqrt(r2);
      float turned = .4 + .85 * max(0., .25 + .75 * dot(facing, to / (away + 24.)));
      lit += lights[i].w * turned * exp(-away * (.01 + .024 * slices[s])) / (r2 + 420.);
    }
    float passes = exp(-slices[s] * STEP * .13);
    seen += through * (1. - passes) * lit * 2300.;
    // A little of the room's own dark, so there is a cloud to see between bolts
    seen += through * (1. - passes) * .012 * (1. + .5 * (110. - at.y) / 110.);
    through *= passes;
  }

  float wall = .006;
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 to = lights[i].xyz - vec3(at, WALL);
    // Light from inside the cloud has batting to get through first
    float out_ = mix(1., .75, smoothstep(-50., 10., lights[i].z));
    wall += lights[i].w * out_ * to.z / pow(dot(to, to), 1.5) * 3000.;
  }
  wall *= mix(.12, 1., smoothstep(-.4, .7, hanger(at)));
  seen += through * wall;

  // One blue, as a camera takes it: past what blue can show it goes to cyan, then to white
  color = vec4(
    1. - exp(-.07 * seen * seen * seen / (seen * seen + 90.)),
    1. - exp(-.3 * seen * seen * seen / (seen * seen + 9.)),
    1. - exp(-seen * 1.1),
    1.);
  color.rgb = pow(color.rgb, vec3(1., .9, .54));
  color.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
}`;

export function lightningLamp(view: CanvasView) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return () => {};

  const building = [buildProgram(gl, vertex, batting), buildProgram(gl, vertex, room)];
  let programs: WebGLProgram[] | undefined;
  let gone = false;
  Promise.all(building.map((program) => program.ready())).then(() => {
    if (gone) return;
    const built = building.map((program) => program.take());
    if (built.every((program) => program !== null)) programs = built;
  });

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const slices = [gl.createTexture(), gl.createTexture()];
  const target = gl.createFramebuffer();

  const leds = BOLTS.map((bolt) => new Uint8Array(bolt.count));
  const firmware = lamp(leds);
  // Without motion, the big bolt stays lit
  const still = stillness();
  if (still) leds[0].fill(110);

  const lights = new Float32Array(LIGHTS * 4);
  let last = 0;
  let wait = 0;
  let drawnAt = 0;

  /** Run the firmware up to now. True if it wrote to the strips. */
  function advance(time: number) {
    // A tab that was away picks up where it left off
    wait -= Math.min(time - last, 100);
    last = time;
    let wrote = false;
    while (wait <= 0) {
      wait += firmware.next().value;
      wrote = true;
    }
    return wrote;
  }

  function use(program: WebGLProgram) {
    gl!.useProgram(program);
    const corner = gl!.getAttribLocation(program, 'corner');
    gl!.enableVertexAttribArray(corner);
    gl!.vertexAttribPointer(corner, 2, gl!.FLOAT, false, 0, 0);
    gl!.uniform2f(gl!.getUniformLocation(program, 'size'), canvas.width, canvas.height);
    return (name: string) => gl!.getUniformLocation(program, name);
  }

  function pullBatting([program]: WebGLProgram[]) {
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, target);
    slices.forEach((texture, i) => {
      gl!.activeTexture(gl!.TEXTURE0 + i);
      gl!.bindTexture(gl!.TEXTURE_2D, texture);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, canvas.width, canvas.height, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.NEAREST);
      gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0 + i, gl!.TEXTURE_2D, texture, 0);
    });
    gl!.drawBuffers([gl!.COLOR_ATTACHMENT0, gl!.COLOR_ATTACHMENT1]);
    use(program);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
  }

  /** Bunch the LEDs of whichever bolt is showing into lights */
  function gather() {
    lights.fill(0);
    const bolt = leds.findIndex((strip) => strip.some((level) => level > 0));
    if (bolt < 0) return;
    STRIPS[bolt].forEach(([x, y, z], i) => {
      const level = leds[bolt][i];
      if (level === 0) return;
      const at = Math.floor(i / BUNCH) * 4;
      // setHSV squares a brightness, and never takes one all the way to nothing
      const power = Math.max(level * level, 256) / (PEAK * PEAK);
      const sum = lights[at + 3] + power;
      [x, y, z].forEach((v, axis) => (lights[at + axis] += ((v - lights[at + axis]) * power) / sum));
      lights[at + 3] = sum;
    });
  }

  return {
    draw(time: number) {
      const { ctx, w, h } = view;
      if (!programs || w === 0) return;
      const wrote = !still && advance(time);
      const resized = drawnAt !== w;
      if (!wrote && !resized) return;
      if (resized) {
        drawnAt = w;
        // It is all soft, so a pixel of the page is fine enough
        const scale = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        pullBatting(programs);
      }
      gather();
      const at = use(programs[1]);
      gl.uniform1i(at('near'), 0);
      gl.uniform1i(at('far'), 1);
      gl.uniform4fv(at('lights'), lights);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ctx.drawImage(canvas, 0, 0, w, h);
    },
    cleanup() {
      gone = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
