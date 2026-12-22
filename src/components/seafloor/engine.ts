/**
 * The seafloor renderer: one WebGL canvas behind the whole page.
 *
 * Two numbers drive every frame:
 *   descent  d ∈ [0,1]  scroll from the bottom of home down to the seabed (scrubbed)
 *                       the lens goes under at DIVE.wet; before that nothing here draws
 *   mode     m ∈ [0,1]  0 = the open seafloor (ocean mode), 1 = the chart (graph mode)
 * In graph mode the camera looks straight down from the height where one world unit is
 * one CSS pixel, so the flattened seabed, the summits and the straightened cables land
 * exactly under the HTML network's stations and SVG routes.
 */
import * as THREE from 'three';
import { EDGES, PROJECTS } from '@/data/projects';
import { deepPalette, lchToRgb, skyLch, type Palette, type RGB } from '@/lib/daylight';
import { DIVE, darknessAt, metresAt, sunlightAt } from '@/lib/descent';
import { RIPPLE_N, rippleData } from '@/lib/ripples';
import {
  CABLE_FRAG,
  CABLE_VERT,
  GLOW_FRAG,
  N_EDGES,
  N_MOUNTS,
  PACKET_VERT,
  PATH_SAMPLES,
  SNOW_FRAG,
  SNOW_VERT,
  SUMMIT_FRAG,
  SUMMIT_VERT,
  TERRAIN_FRAG,
  TERRAIN_VERT,
  WATER_FRAG,
  WATER_VERT,
} from './glsl';
import { NOISE_N, ROUTE_KEYS, STATUS_KEYS, cablePaths, makeNoise, seabedCpu, smoothstep, type Mount, type Pt } from './terrain';

const FOV = 38;
/** the descent at which this canvas starts drawing: just before the lens touches the water */
const WAKE = DIVE.wet - 0.03;
const MAX_FLAKES = 6000;
/** world height of the sea surface over the seabed */
const SURF = 2900;
const PROJECT_INDEX: Record<string, number> = Object.fromEntries(PROJECTS.map((p, i) => [p.id, i]));

export interface Projected {
  /** screen px of each summit, in PROJECTS order; NaN when behind the camera */
  x: Float32Array;
  y: Float32Array;
  /** distance from the camera, world units (for label scaling) */
  depth: Float32Array;
  /** screen px of each cable's midpoint, in EDGES order */
  ex: Float32Array;
  ey: Float32Array;
  d: number;
  m: number;
}

type CamParams = { x: number; y: number; z: number; pitch: number; yaw: number };

/** a camera `dist` back from a target point, looking at it with this pitch and yaw */
function aim(tx: number, ty: number, tz: number, pitch: number, yaw: number, dist: number): CamParams {
  const cp = Math.cos(pitch);
  return { x: tx + Math.sin(yaw) * cp * dist, y: ty - Math.sin(pitch) * dist, z: tz + Math.cos(yaw) * cp * dist, pitch, yaw };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const v3 = (c: RGB) => new THREE.Vector3(c[0] / 255, c[1] / 255, c[2] / 255);
const mixV = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);

export interface EngineOptions {
  reducedMotion: boolean;
  mobile: boolean;
}

export class SeafloorEngine {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 30000);
  private u: Record<string, THREE.IUniform>;
  private W = 1;
  private H = 1;
  private dpr = 1;
  private raf = 0;
  private running = false;
  private time = 0;
  private last = 0;

  private mounts: Mount[] = [];
  private noise: Uint8Array;
  private ocean: Pt[] = [];
  private graph: Pt[] = [];
  private pos: Pt[] = [];

  // state
  descent = 0;
  private m = 0;
  private mTarget = 0;
  private mDur = 2.6;
  private hovered: number | null = null;
  private selected: number | null = null;
  private routeFocus: number | null = null;
  private palette: Palette | null = null;
  private pointer = { x: 0, y: 0 };
  private cam: CamParams = { x: 0, y: 900, z: 1200, pitch: -0.6, yaw: 0 };
  private camInit = false;
  private sweep = { start: -1, dur: 2600 };
  private arrived = false;
  private cablesVisible = 1;
  private materials: THREE.ShaderMaterial[] = [];
  private glowMaterials: THREE.ShaderMaterial[] = [];
  private additive = true;
  private dirty = true;
  /** everything on the seabed: not drawn while there is too much water in the way to see it */
  private floor: THREE.Object3D[] = [];
  private warm = false;
  private warming = false;
  /** drawing resolution, stepped down when this machine can't keep up */
  private res = 1;
  private avg = 16;
  private frames = 0;

  onProject: ((p: Projected) => void) | null = null;
  onArrive: (() => void) | null = null;
  onModeSettled: ((m: number) => void) | null = null;
  private projected: Projected = {
    x: new Float32Array(N_MOUNTS),
    y: new Float32Array(N_MOUNTS),
    depth: new Float32Array(N_MOUNTS),
    ex: new Float32Array(N_EDGES),
    ey: new Float32Array(N_EDGES),
    d: 0,
    m: 0,
  };
  private paths: Float32Array = new Float32Array(0);

  constructor(private canvas: HTMLCanvasElement, private opts: EngineOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = true;
    this.noise = makeNoise();

    const noiseTex = new THREE.DataTexture(this.noise, NOISE_N, NOISE_N, THREE.RGBAFormat);
    noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
    noiseTex.magFilter = noiseTex.minFilter = THREE.LinearFilter;
    noiseTex.needsUpdate = true;

    // the surface's ripples, the same tile the sea above is drawn with
    const rippleTex = new THREE.DataTexture(rippleData(), RIPPLE_N, RIPPLE_N, THREE.RGBAFormat);
    rippleTex.wrapS = rippleTex.wrapT = THREE.RepeatWrapping;
    rippleTex.magFilter = THREE.LinearFilter;
    rippleTex.minFilter = THREE.LinearMipmapLinearFilter;
    rippleTex.generateMipmaps = true;
    rippleTex.needsUpdate = true;

    const profTex = new THREE.DataTexture(new Uint8Array(64 * N_MOUNTS * 4), 64, N_MOUNTS, THREE.RGBAFormat);
    profTex.magFilter = profTex.minFilter = THREE.LinearFilter;
    profTex.wrapS = profTex.wrapT = THREE.ClampToEdgeWrapping;

    const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
    const vec3s = (n: number) => Array.from({ length: n }, () => new THREE.Vector3(0.5, 0.5, 0.5));
    this.u = {
      uMount: { value: vec4s(N_MOUNTS) },
      uMountB: { value: vec4s(N_MOUNTS) },
      uMountC: { value: vec4s(N_MOUNTS) },
      uProfiles: { value: profTex },
      uNoise: { value: noiseTex },
      uRipple: { value: rippleTex },
      uLightUp: { value: new THREE.Vector3(0, 1, 0) },
      uGlowA: { value: new THREE.Vector3() },
      uGlowB: { value: new THREE.Vector3() },
      uGlowC: { value: new THREE.Vector3() },
      uGlow: { value: 0 },
      uEdge: { value: vec4s(N_EDGES) },
      uRoute: { value: vec3s(6) },
      uStatus: { value: vec3s(5) },
      uRelief: { value: 1 },
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uInvViewProj: { value: new THREE.Matrix4() },
      uCam: { value: new THREE.Vector3() },
      uCamPos: { value: new THREE.Vector3() },
      uSurface: { value: new THREE.Vector3() },
      uWater: { value: new THREE.Vector3() },
      uFog: { value: new THREE.Vector3() },
      uSunCol: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector2(1, 0) },
      uDepth: { value: 0 },
      uShafts: { value: 0 },
      uFlat: { value: 0 },
      uPage: { value: new THREE.Vector3() },
      uLow: { value: new THREE.Vector3() },
      uHigh: { value: new THREE.Vector3() },
      uInk: { value: new THREE.Vector3() },
      uFogDensity: { value: 0.0003 },
      uInkAlpha: { value: 0.5 },
      uScan: { value: 0.4 },
      uLightDir: { value: new THREE.Vector2(-0.6, -0.5) },
      uSweep: { value: -99999 },
      uSweepOn: { value: 0 },
      uCaustic: { value: 0 },
      uFocus: { value: new THREE.Vector4() },
      uPing: { value: new THREE.Vector4() },
      uSunVec: { value: new THREE.Vector3(0, 1, 0) },
      uShadow: { value: 0 },
      uWarm: { value: new THREE.Vector3(1, 0.7, 0.4) },
      uWarmAmt: { value: 0 },
      uSky: { value: vec3s(5) },
      uElTop: { value: 0.4 },
      uSunDisc: { value: new THREE.Vector3(1, 1, 1) },
      uMoonVec: { value: new THREE.Vector3(0, -1, 0) },
      uMoonLit: { value: 0 },
      uMetres: { value: 0 },
      uWindow: { value: 0 },
      uWidth: { value: 1.6 },
      uAlpha: { value: 1 },
      uSize: { value: 6 },
      uWhite: { value: 0.6 },
      uColor: { value: new THREE.Vector3(1, 1, 1) },
    };

    this.build();
  }

  /* ───────────── scene ───────────── */

  private mat(vert: string, frag: string, keys: string[], extra: Partial<THREE.ShaderMaterialParameters> = {}) {
    const uniforms: Record<string, THREE.IUniform> = {};
    for (const k of keys) uniforms[k] = this.u[k];
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, ...extra });
    this.materials.push(m);
    return m;
  }

  private build() {
    const seabedU = ['uMount', 'uMountB', 'uMountC', 'uProfiles', 'uNoise', 'uRoute'];

    // water volume
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const water = new THREE.Mesh(
      tri,
      this.mat(WATER_VERT, WATER_FRAG, ['uInvViewProj', 'uCam', 'uSurface', 'uWater', 'uFog', 'uSunCol', 'uDepth', 'uShafts', 'uTime', 'uFlat', 'uPage', 'uSky', 'uElTop', 'uSunVec', 'uSunDisc', 'uMoonVec', 'uMoonLit', 'uMetres', 'uWindow', 'uLightUp', 'uRipple', 'uGlowA', 'uGlowB', 'uGlowC', 'uGlow'], {
        depthTest: false,
        depthWrite: false,
      }),
    );
    water.frustumCulled = false;
    water.renderOrder = -10;
    this.scene.add(water);

    // the seabed: a grid that is fine under the network and coarse out toward the horizon
    const N = this.opts.mobile ? 260 : 380;
    const S = 9000;
    const warp = (u: number) => (S / 2) * (0.4 * u + 0.6 * u * u * u);
    const pos = new Float32Array((N + 1) * (N + 1) * 3);
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const o = (j * (N + 1) + i) * 3;
        pos[o] = warp((i / N) * 2 - 1);
        pos[o + 2] = warp((j / N) * 2 - 1);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    const terrain = new THREE.Mesh(
      g,
      this.mat(TERRAIN_VERT, TERRAIN_FRAG, [
        ...seabedU, 'uRelief', 'uLow', 'uHigh', 'uInk', 'uFog', 'uFogDensity', 'uInkAlpha', 'uScan', 'uLightDir', 'uSweep', 'uSweepOn', 'uFlat', 'uTime', 'uCaustic', 'uFocus', 'uPing', 'uSunCol', 'uSunDir', 'uShafts', 'uSunVec', 'uShadow', 'uWarm', 'uWarmAmt',
      ], { extensions: { derivatives: true } as never }),
    );
    terrain.frustumCulled = false;
    this.scene.add(terrain);
    this.floor.push(terrain);

    // cables: two vertices per sample, extruded to a screen-space ribbon in the shader
    const cg = new THREE.BufferGeometry();
    const nV = N_EDGES * PATH_SAMPLES * 2;
    const aT = new Float32Array(nV), aSide = new Float32Array(nV), aEdge = new Float32Array(nV), cpos = new Float32Array(nV * 3);
    const cidx: number[] = [];
    for (let e = 0; e < N_EDGES; e++) {
      for (let s = 0; s < PATH_SAMPLES; s++) {
        const v = (e * PATH_SAMPLES + s) * 2;
        aT[v] = aT[v + 1] = s / (PATH_SAMPLES - 1);
        aSide[v] = -1;
        aSide[v + 1] = 1;
        aEdge[v] = aEdge[v + 1] = e;
        if (s < PATH_SAMPLES - 1) cidx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    cg.setAttribute('position', new THREE.BufferAttribute(cpos, 3));
    cg.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
    cg.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    cg.setAttribute('aEdge', new THREE.BufferAttribute(aEdge, 1));
    for (const name of ['aOff', 'aOffPrev', 'aOffNext']) cg.setAttribute(name, new THREE.BufferAttribute(new Float32Array(nV * 4), 4));
    this.cableGeo = cg;
    cg.setIndex(cidx);
    const cableU = { ...this.u, uAlpha: { value: 1 }, uWidth: { value: 1.7 } };
    const cableMat = new THREE.ShaderMaterial({
      vertexShader: CABLE_VERT,
      fragmentShader: CABLE_FRAG,
      uniforms: pick(cableU, [...seabedU, 'uEdge', 'uRelief', 'uRes', 'uWidth', 'uAlpha', 'uFog', 'uFogDensity', 'uTime']),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.push(cableMat);
    this.cableMat = cableMat;
    const cables = new THREE.Mesh(cg, cableMat);
    cables.frustumCulled = false;
    cables.renderOrder = 2;
    this.scene.add(cables);
    this.floor.push(cables);

    // a soft halo under each cable, so the network reads as light lying on the seabed
    const glowMat = new THREE.ShaderMaterial({
      vertexShader: CABLE_VERT,
      fragmentShader: CABLE_FRAG,
      uniforms: { ...pick(this.u, [...seabedU, 'uEdge', 'uRelief', 'uRes', 'uFog', 'uFogDensity', 'uTime']), uAlpha: { value: 0 }, uWidth: { value: 6 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(glowMat);
    this.glowMaterials.push(glowMat);
    this.cableGlow = glowMat;
    const halo = new THREE.Mesh(cg, glowMat);
    halo.frustumCulled = false;
    halo.renderOrder = 1;
    this.scene.add(halo);
    this.floor.push(halo);

    // packets of light
    const PER = 3;
    const pg = new THREE.BufferGeometry();
    const pn = N_EDGES * PER;
    const pEdge = new Float32Array(pn), pPhase = new Float32Array(pn);
    for (let e = 0; e < N_EDGES; e++) for (let k = 0; k < PER; k++) {
      pEdge[e * PER + k] = e;
      pPhase[e * PER + k] = (k / PER + e * 0.137) % 1;
    }
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pn * 3), 3));
    pg.setAttribute('aEdge', new THREE.BufferAttribute(pEdge, 1));
    pg.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));
    pg.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(pn), 1));
    pg.setAttribute('aOff', new THREE.BufferAttribute(new Float32Array(pn * 4), 4));
    this.packetGeo = pg;
    this.packetEdge = pEdge;
    this.packetPhase = pPhase;
    const packetU = { ...this.u, uAlpha: { value: 1 }, uSize: { value: 7 } };
    const packetMat = new THREE.ShaderMaterial({
      vertexShader: PACKET_VERT,
      fragmentShader: GLOW_FRAG,
      uniforms: pick(packetU, [...seabedU, 'uEdge', 'uRelief', 'uTime', 'uSize', 'uAlpha', 'uFog', 'uFogDensity', 'uWhite']),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(packetMat);
    this.glowMaterials.push(packetMat);
    this.packetMat = packetMat;
    const packets = new THREE.Points(pg, packetMat);
    packets.frustumCulled = false;
    packets.renderOrder = 3;
    this.scene.add(packets);
    this.floor.push(packets);

    // summit lights and vents
    const VENT = 28;
    const sn = N_MOUNTS * (1 + VENT);
    const sMount = new Float32Array(sn), sKind = new Float32Array(sn), sPhase = new Float32Array(sn);
    let k = 0;
    for (let i = 0; i < N_MOUNTS; i++) for (let r = 0; r <= VENT; r++, k++) {
      sMount[k] = i;
      sKind[k] = r;
      sPhase[k] = r === 0 ? (i * 0.311) % 1 : (r * 0.6180339 + i * 0.17) % 1;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sn * 3), 3));
    sg.setAttribute('aMount', new THREE.BufferAttribute(sMount, 1));
    sg.setAttribute('aKind', new THREE.BufferAttribute(sKind, 1));
    sg.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
    const summitU = { ...this.u, uAlpha: { value: 1 }, uSize: { value: 9 } };
    const summitMat = new THREE.ShaderMaterial({
      vertexShader: SUMMIT_VERT,
      fragmentShader: SUMMIT_FRAG,
      uniforms: pick(summitU, [...seabedU, 'uMountC', 'uStatus', 'uRelief', 'uTime', 'uSize', 'uAlpha', 'uFog', 'uFogDensity']),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(summitMat);
    this.glowMaterials.push(summitMat);
    this.summitMat = summitMat;
    const summits = new THREE.Points(sg, summitMat);
    summits.frustumCulled = false;
    summits.renderOrder = 4;
    this.scene.add(summits);
    this.floor.push(summits);

    // marine snow: what the seamounts are made of, on its way down. One flake for each
    // commit in the survey, in its project's colour; none until the survey is in.
    const SN = MAX_FLAKES;
    const snowPos = new Float32Array(SN * 3), snowSeed = new Float32Array(SN);
    let seed = 99;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < SN; i++) {
      snowPos[i * 3] = rnd();
      snowPos[i * 3 + 1] = rnd();
      snowPos[i * 3 + 2] = rnd();
      snowSeed[i] = rnd();
    }
    const snowG = new THREE.BufferGeometry();
    snowG.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    snowG.setAttribute('aSeed', new THREE.BufferAttribute(snowSeed, 1));
    snowG.setAttribute('aRoute', new THREE.BufferAttribute(new Float32Array(SN), 1));
    snowG.setDrawRange(0, 0);
    this.snowGeo = snowG;
    const snowU = { ...this.u, uAlpha: { value: 0.5 }, uSize: { value: 2.2 }, uColor: { value: new THREE.Vector3(1, 1, 1) }, uBio: { value: new THREE.Vector3(0.45, 1, 0.85) }, uGlow: { value: 0 }, uTint: { value: 0 } };
    const snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      uniforms: pick(snowU, ['uTime', 'uSize', 'uCamPos', 'uColor', 'uAlpha', 'uBio', 'uGlow', 'uTint', 'uRoute']),
      transparent: true,
      depthWrite: false,
    });
    this.materials.push(snowMat);
    this.snowMat = snowMat;
    const snow = new THREE.Points(snowG, snowMat);
    snow.frustumCulled = false;
    snow.renderOrder = 5;
    this.scene.add(snow);
  }

  private cableMat!: THREE.ShaderMaterial;
  private cableGeo!: THREE.BufferGeometry;
  private packetGeo!: THREE.BufferGeometry;
  private packetEdge!: Float32Array;
  private packetPhase!: Float32Array;
  private speed = new Float32Array(N_EDGES).fill(0.05);
  private cableGlow!: THREE.ShaderMaterial;
  private packetMat!: THREE.ShaderMaterial;
  private summitMat!: THREE.ShaderMaterial;
  private snowMat!: THREE.ShaderMaterial;
  private snowGeo!: THREE.BufferGeometry;

  /* ───────────── inputs ───────────── */

  setSize(w: number, h: number) {
    this.W = w;
    this.H = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.opts.mobile ? 2 : 1.75);
    this.renderer.setPixelRatio(Math.max(1, this.dpr * this.res));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.u.uRes.value.set(w / 2, h / 2);
    this.dirty = true;
  }

  /** graph: summit positions in the network (CSS px from the stage's centre); routes: metro polylines in the same frame */
  setLayout(ocean: Pt[], graph: Pt[], routes: Pt[][] | null) {
    this.ocean = ocean;
    this.graph = graph;
    const paths = cablePaths(ocean, graph, routes, this.mounts.map((m) => m.radius * m.foot));
    this.paths = paths;
    // every ribbon vertex carries its own offset and its neighbours' (for the ribbon's direction)
    const n = PATH_SAMPLES;
    const cur = this.cableGeo.getAttribute('aOff') as THREE.BufferAttribute;
    const prv = this.cableGeo.getAttribute('aOffPrev') as THREE.BufferAttribute;
    const nxt = this.cableGeo.getAttribute('aOffNext') as THREE.BufferAttribute;
    for (let e = 0; e < N_EDGES; e++) {
      for (let k = 0; k < n; k++) {
        const at = (j: number) => (e * n + Math.min(n - 1, Math.max(0, j))) * 4;
        for (const side of [0, 1]) {
          const v = (e * n + k) * 2 + side;
          for (let c = 0; c < 4; c++) {
            (cur.array as Float32Array)[v * 4 + c] = paths[at(k) + c];
            (prv.array as Float32Array)[v * 4 + c] = paths[at(k - 1) + c];
            (nxt.array as Float32Array)[v * 4 + c] = paths[at(k + 1) + c];
          }
        }
      }
    }
    cur.needsUpdate = prv.needsUpdate = nxt.needsUpdate = true;
    // light runs at the same ground speed on every cable
    EDGES.forEach((e, i) => {
      const a = ocean[PROJECT_INDEX[e.from]], b = ocean[PROJECT_INDEX[e.to]];
      this.speed[i] = 38 / Math.max(120, Math.hypot(b.x - a.x, b.y - a.y) * 1.15);
    });
    this.dirty = true;
    this.warmUp();
  }

  setMounts(mounts: Mount[]) {
    this.mounts = mounts;
    const tex = this.u.uProfiles.value as THREE.DataTexture;
    const data = tex.image.data as Uint8Array;
    mounts.forEach((m, i) => {
      for (let s = 0; s < 64; s++) {
        const o = (i * 64 + s) * 4;
        data[o] = data[o + 1] = data[o + 2] = Math.round(m.profile[s] * 255);
        data[o + 3] = 255;
      }
      const B = this.u.uMountB.value[i] as THREE.Vector4;
      B.set(m.data, m.guyot, m.surveyed ? 1 : 0, m.route);
      const C = this.u.uMountC.value[i] as THREE.Vector4;
      C.set(Math.min(28, m.week ?? 0), m.period, C.z, m.caldera);
      // profile texture is 8-bit: keep the CPU mirror on the same quantised values
      for (let s = 0; s < 64; s++) m.profile[s] = Math.round(m.profile[s] * 255) / 255;
    });
    tex.needsUpdate = true;
    // flakes are scattered at random, so handing them out project by project mixes them
    const flake = this.snowGeo.getAttribute('aRoute') as THREE.BufferAttribute;
    let n = 0;
    for (const m of mounts) for (let c = 0; c < (m.commits ?? 0) && n < MAX_FLAKES; c++) (flake.array as Float32Array)[n++] = m.route;
    flake.needsUpdate = true;
    this.snowGeo.setDrawRange(0, n);
    EDGES.forEach((e, i) => {
      const E = this.u.uEdge.value[i] as THREE.Vector4;
      E.x = PROJECT_INDEX[e.from];
      E.y = PROJECT_INDEX[e.to];
    });
    this.dirty = true;
  }

  setStatuses(status: string[]) {
    status.forEach((s, i) => ((this.u.uMountC.value[i] as THREE.Vector4).z = Math.max(0, STATUS_KEYS.indexOf(s as never))));
    this.dirty = true;
  }

  /**
   * The hour's palette lights the top of the water; everything on the floor (the chart,
   * the cables, their colours) is drawn in the palette of the deep, which no hour changes.
   */
  setPalette(p: Palette) {
    this.palette = p;
    const deep = deepPalette();
    ROUTE_KEYS.forEach((r, i) => (this.u.uRoute.value[i] as THREE.Vector3).copy(v3(deep.rgb[`route-${r}`])));
    STATUS_KEYS.forEach((s, i) => (this.u.uStatus.value[i] as THREE.Vector3).copy(v3(deep.rgb[`status-${s}`])));
    for (let i = 0; i < 5; i++) (this.u.uSky.value[i] as THREE.Vector3).copy(v3(lchToRgb(skyLch(p, (0.58 * i) / 4))));
    this.dirty = true;
  }

  setDescent(d: number) {
    if (d !== this.descent) this.dirty = true;
    this.descent = d;
    if (d < 0.9) this.arrived = false;
    this.ensureRunning();
  }

  setMode(target: 0 | 1, instant = false) {
    this.mTarget = target;
    if (instant || this.opts.reducedMotion) {
      this.m = target;
      // nothing animates, so say it's settled straight away
      setTimeout(() => this.onModeSettled?.(target), 0);
    }
    this.dirty = true;
    this.ensureRunning();
  }

  get mode() {
    return this.m;
  }

  setHover(id: string | null) {
    this.hovered = id ? PROJECT_INDEX[id] : null;
    this.dirty = true;
    this.ensureRunning();
  }
  setSelected(id: string | null) {
    this.selected = id ? PROJECT_INDEX[id] : null;
    this.dirty = true;
    this.ensureRunning();
  }
  setRouteFocus(route: string | null) {
    this.routeFocus = route ? ROUTE_KEYS.indexOf(route as never) : null;
    this.dirty = true;
    this.ensureRunning();
  }
  setPointer(x: number, y: number) {
    this.pointer.x = x;
    this.pointer.y = y;
  }
  /** WebGL cables give way to the SVG routes once the network is on screen */
  setCablesVisible(v: number) {
    this.cablesVisible = v;
    this.dirty = true;
    this.ensureRunning();
  }

  /** play the sonar sweep that resolves the chart */
  resolve() {
    this.sweep.start = this.opts.reducedMotion ? -1 : performance.now();
    this.dirty = true;
    this.ensureRunning();
  }

  /** summit height in world units (CPU mirror of the shader), at the current mode */
  summitHeight(i: number) {
    return seabedCpu(this.noise, this.mounts, this.pos, this.pos[i].x, this.pos[i].y) * (1 - this.relief01());
  }

  /* ───────────── loop ───────────── */

  private relief01() {
    return smoothstep(0.12, 0.72, this.m);
  }

  ensureRunning() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.running = false;
  }

  private frame = (now: number) => {
    this.raf = 0;
    const raw = now - this.last;
    const dt = Math.min(0.05, raw / 1000);
    if (raw > 0 && raw < 200) this.avg = this.avg * 0.95 + raw * 0.05;
    if (++this.frames > 75) {
      this.frames = 0;
      if (this.avg > 21 && this.dpr * this.res > 1.01) {
        this.res = Math.max(1 / this.dpr, this.res - 0.2);
        this.renderer.setPixelRatio(Math.max(1, this.dpr * this.res));
      }
    }
    this.last = now;
    const visible = this.descent > WAKE && !document.hidden;
    const animating = this.m !== this.mTarget || (this.sweep.start > 0 && now - this.sweep.start < this.sweep.dur + 400);
    const ambient = !this.opts.reducedMotion && visible && this.m < 0.999;
    if (visible && (ambient || animating || this.dirty)) {
      if (!this.opts.reducedMotion) this.time += dt;
      // mode morph
      if (this.m !== this.mTarget) {
        const step = dt / this.mDur;
        this.m = this.mTarget > this.m ? Math.min(this.mTarget, this.m + step) : Math.max(this.mTarget, this.m - step);
        if (this.m === this.mTarget) this.onModeSettled?.(this.m);
      }
      this.update(now, dt);
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
    if (visible && (ambient || animating || this.m !== this.mTarget)) {
      this.raf = requestAnimationFrame(this.frame);
    } else {
      this.running = false;
    }
  };

  /**
   * Draw one whole frame while nobody can see this canvas, so the shaders are compiled and
   * the seabed is on the GPU before the lens goes under, not at the moment it does.
   */
  private warmUp() {
    if (this.warm) return;
    this.warm = true;
    if (this.descent > WAKE) return;
    this.warming = true;
    this.update(performance.now(), 0);
    this.warming = false;
    this.renderer.render(this.scene, this.camera);
    this.renderer.clear();
    this.camInit = false;
  }

  /** render one frame now (reduced motion, resize) */
  renderOnce() {
    if (this.descent <= WAKE) return;
    this.update(performance.now(), 0);
    this.renderer.render(this.scene, this.camera);
  }

  private update(now: number, dt: number) {
    const p = this.palette;
    if (!p || !this.mounts.length || !this.ocean.length) return;
    const d = this.descent;
    const m = this.m;
    const em = ease(m);
    const floorInSight = d > 0.57 || m > 0;
    for (const o of this.floor) o.visible = floorInSight || this.warming;
    const flat = smoothstep(0.12, 0.72, m);
    const posT = smoothstep(0.08, 0.78, m);
    const u = this.u;

    // summits slide from the open-sea layout to the network's
    this.pos = this.ocean.map((o, i) => ({ x: lerp(o.x, this.graph[i].x, ease(posT)), y: lerp(o.y, this.graph[i].y, ease(posT)) }));
    this.mounts.forEach((mt, i) => {
      (u.uMount.value[i] as THREE.Vector4).set(this.pos[i].x, this.pos[i].y, mt.radius, mt.pedestal);
    });
    u.uRelief.value = 1 - flat;
    u.uFlat.value = smoothstep(0.35, 0.95, m);
    u.uTime.value = this.time;

    // cables straighten one after another, left to right, like a sweep laying them
    EDGES.forEach((e, i) => {
      const a = this.graph[PROJECT_INDEX[e.from]], b = this.graph[PROJECT_INDEX[e.to]];
      const mid = ((a.x + b.x) / 2 / this.W + 0.5) * 0.3;
      const E = u.uEdge.value[i] as THREE.Vector4;
      E.z = ease(smoothstep(0.3 + mid, 0.7 + mid, m));
    });

    // highlight: hover/selection lights a seamount's cables, a route focus lights a line
    const focus = this.selected ?? this.hovered;
    EDGES.forEach((e, i) => {
      const E = u.uEdge.value[i] as THREE.Vector4;
      const a = PROJECT_INDEX[e.from], b = PROJECT_INDEX[e.to];
      if (focus != null) E.w = a === focus || b === focus ? 1 : -1;
      else if (this.routeFocus != null) E.w = this.mounts[a].route === this.routeFocus || this.mounts[b].route === this.routeFocus ? 1 : -1;
      else E.w = 0;
    });

    // ── camera ──
    const target = this.cameraFor(d, em, now);
    const k = this.opts.reducedMotion || !this.camInit ? 1 : 1 - Math.exp(-dt * 7);
    this.camInit = true;
    for (const key of Object.keys(target) as (keyof CamParams)[]) this.cam[key] = lerp(this.cam[key], target[key], k);
    const c = this.cam;
    this.camera.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
    this.camera.position.set(c.x, c.y, c.z);
    this.camera.updateMatrixWorld();
    u.uInvViewProj.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    u.uCam.value.copy(this.camera.position);
    u.uCamPos.value.copy(this.camera.position);

    // ── light and water: the real sun at the top, and less of it every metre down ──
    const metres = metresAt(d);
    const sunLeft = sunlightAt(metres);
    const gone = darknessAt(metres);
    const dp = deepPalette();
    const depth = smoothstep(DIVE.wet, 0.95, d);
    const at = (k: string) => mixV(v3(p.rgb[k]), v3(dp.rgb[k]), gone);
    const page = at('background');
    const ink = at('foreground');
    const water = at('water');
    const deep = at('deep');
    const horizon = at('horizon');
    const day = p.day * (1 - gone);
    const night = lerp(p.dark, 1, gone);
    const floorFog = mixV(deep, mixV(page, water, 0.3), day);
    const fogNow = mixV(mixV(water, deep, 0.4 + 0.3 * smoothstep(20, 200, metres)), floorFog, smoothstep(0.5, 1, depth));
    u.uFog.value.copy(fogNow);
    u.uWater.value.copy(mixV(water, mixV(deep, water, 0.5), depth));
    u.uSurface.value.copy(mixV(mixV(water, horizon, 0.55), mixV(water, page, 0.35), day * 0.5));
    // shafts come from the real sun while it's up or just under the horizon; after dark,
    // from the real moon, as bright as its phase and only while it's above the horizon
    const sunLight = smoothstep(-7, 3, p.alt);
    const moonLight = (1 - sunLight) * smoothstep(0, 12, p.moon.alt) * p.moon.fraction;
    const byMoon = moonLight > sunLight * 0.5;
    const sunCol = byMoon ? new THREE.Vector3(0.72, 0.8, 0.95) : mixV(v3(p.rgb.ember), new THREE.Vector3(1, 0.97, 0.9), p.day);
    u.uSunCol.value.copy(sunCol);
    const az = ((byMoon ? p.moon.az : p.az) * Math.PI) / 180;
    u.uSunDir.value.set(Math.sin(az), -Math.cos(az));
    const light = Math.max(sunLight * (0.45 + 0.55 * Math.max(p.day, p.glow)), moonLight * 0.55);
    u.uShafts.value = (0.25 + 0.75 * sunLeft) * (1 - smoothstep(150, 700, metres)) * light * (1 - m);
    u.uDepth.value = depth;
    u.uPage.value.copy(page);
    u.uLightDir.value.set(Math.sin(az) * 0.8, -Math.cos(az) * 0.8);
    // the surface overhead: the real sky through Snell's window
    const vec = (altDeg: number, azDeg: number) => {
      const A = (azDeg * Math.PI) / 180, E = (altDeg * Math.PI) / 180;
      return new THREE.Vector3(Math.sin(A) * Math.cos(E), Math.sin(E), -Math.cos(A) * Math.cos(E));
    };
    u.uSunVec.value.copy(vec(p.alt, p.az));
    u.uGlowA.value.copy(v3(p.rgb.ember));
    u.uGlowB.value.copy(v3(p.rgb['dusk-pink']));
    u.uGlowC.value.copy(v3(p.rgb.primary));
    u.uGlow.value = p.glow * (p.light ? 0.75 : 1);
    // the light inside the water: bent toward straight down as it crossed the surface
    // (Snell), so even a sun on the horizon comes down at no more than 48.6 degrees
    const src = byMoon ? vec(Math.max(0, p.moon.alt), p.moon.az) : vec(Math.max(0, p.alt), p.az);
    const sinW = Math.hypot(src.x, src.z) / 1.333;
    const hl = Math.hypot(src.x, src.z) || 1;
    u.uLightUp.value.set((src.x / hl) * sinW, Math.sqrt(1 - sinW * sinW), (src.z / hl) * sinW);
    u.uSunDisc.value.copy(mixV(v3(p.rgb.ember), new THREE.Vector3(1, 0.96, 0.86), p.day)).multiplyScalar(smoothstep(-1.5, 2, p.alt));
    u.uMoonVec.value.copy(vec(p.moon.alt, p.moon.az));
    u.uMoonLit.value = p.moon.alt > 0 ? p.moon.fraction * (0.25 + 0.75 * p.dark) : 0;
    u.uMetres.value = Math.max(0.6, metres);
    u.uWindow.value = (1 - smoothstep(120, 420, metres)) * (1 - m);
    u.uElTop.value = 0.5;
    // no sun reaches the chart: nothing down here is warmed or shadowed by it
    u.uShadow.value = 0;
    u.uWarmAmt.value = 0;

    // the ground: luminous chart at night, a printed chart by day (shallows blue, deeps white)
    const lowO = mixV(mixV(deep, page, 0.12), page, day);
    const highO = mixV(mixV(deep, water, 0.5), mixV(page, water, 0.32), day);
    const g = u.uFlat.value as number;
    u.uLow.value.copy(mixV(lowO, page, g));
    u.uHigh.value.copy(mixV(highO, mixV(page, ink, 0.035), g));
    u.uInk.value.copy(ink);
    const fogD = lerp(lerp(0.0016, 0.00018, depth), 0.00012, day * 0.4);
    u.uFogDensity.value = fogD * (1 - g);
    u.uInkAlpha.value = lerp(lerp(0.5, 0.62, day), 0.2, g);
    u.uScan.value = lerp(0.42, 0.3, day);
    u.uCaustic.value = sunLeft * (1 - g) * (0.4 + 0.6 * day);

    // sonar: the first sweep reveals the chart; then a faint ping crosses every 26s
    const span = this.W * 0.9 + 900;
    if (this.sweep.start > 0) {
      const t = (now - this.sweep.start) / this.sweep.dur;
      u.uSweep.value = -span + t * span * 2;
      u.uSweepOn.value = t < 1 ? 1 : 0;
      if (t >= 1) this.sweep.start = -1;
    } else if (!this.opts.reducedMotion && this.arrived) {
      const t = (this.time % 26) / 7;
      u.uSweep.value = t < 1 ? -span + t * span * 2 : -99999;
      u.uSweepOn.value = 0;
    } else {
      u.uSweep.value = -99999;
      u.uSweepOn.value = 0;
    }
    if (!this.arrived && d >= DIVE.arrived - 0.015) {
      this.arrived = true;
      this.onArrive?.();
    }

    // sonar pings from the camera while it sinks, until the floor is close enough to see
    const pingOn = this.opts.reducedMotion ? 0 : smoothstep(0.6, 0.7, d) * (1 - smoothstep(0.92, DIVE.arrived, d)) * (1 - m);
    if (pingOn > 0) {
      const ph = (this.time % 2.6) / 2.6;
      u.uPing.value.set(this.camera.position.x, this.camera.position.z, ph * 3200, pingOn * (1 - ph) * 0.9);
    } else u.uPing.value.w = 0;

    // focus ring on the selected seamount
    if (focus != null && m < 0.5) {
      u.uFocus.value.set(this.pos[focus].x, this.pos[focus].y, this.mounts[focus].radius, 1 - m * 2);
    } else u.uFocus.value.w = 0;

    // cables and glows
    // phones: the network is a list of lines, so the cables let go as the summits gather onto it
    const phoneFade = this.opts.mobile ? 1 - smoothstep(0.18, 0.48, m) : 1;
    const cableA = this.cablesVisible * smoothstep(0.8, 0.93, d) * phoneFade;
    this.cableMat.uniforms.uAlpha.value = cableA;
    this.cableMat.uniforms.uWidth.value = lerp(1.6, 1.25, em) * (this.opts.mobile ? 1.2 : 1);
    this.cableGlow.uniforms.uAlpha.value = cableA * lerp(0.22, 0.1, day) * (1 - em * 0.6);
    this.cableGlow.uniforms.uWidth.value = lerp(7, 3, em) * (this.opts.mobile ? 1.2 : 1);
    this.packetMat.uniforms.uAlpha.value = cableA * (this.opts.reducedMotion ? 0.5 : 1);
    this.packetMat.uniforms.uSize.value = 7 * Math.max(1, this.dpr * this.res);
    this.packetMat.uniforms.uWhite.value = 0.6;
    this.summitMat.uniforms.uAlpha.value = smoothstep(0.82, 0.96, d) * (1 - smoothstep(0.5, 0.85, m));
    this.summitMat.uniforms.uSize.value = 9 * Math.max(1, this.dpr * this.res);
    const sinking = smoothstep(DIVE.under, DIVE.lookUp, d) * (1 - smoothstep(0.88, 1, d));
    this.snowMat.uniforms.uAlpha.value = (1 - smoothstep(0.2, 0.7, m)) * (lerp(0.45, 0.35, day) + 0.5 * sinking);
    this.snowMat.uniforms.uTint.value = 0.75 * gone;
    this.snowMat.uniforms.uSize.value = (2.2 + 1.6 * sinking) * Math.max(1, this.dpr * this.res);
    // after dark the drift is bioluminescent: some of it flares when it's disturbed
    this.snowMat.uniforms.uGlow.value = night * (1 - m);
    this.snowMat.blending = night > 0.3 ? THREE.AdditiveBlending : THREE.NormalBlending;
    (this.snowMat.uniforms.uColor.value as THREE.Vector3).copy(mixV(ink, mixV(water, page, 0.5), day * 0.6));

    // packets ride their cables from dependency to dependent
    if (this.paths.length) {
      const pt = this.packetGeo.getAttribute('aT') as THREE.BufferAttribute;
      const po = this.packetGeo.getAttribute('aOff') as THREE.BufferAttribute;
      const n = PATH_SAMPLES;
      for (let i = 0; i < this.packetEdge.length; i++) {
        const e = this.packetEdge[i];
        const t = (((this.time * this.speed[e] + this.packetPhase[i]) % 1) + 1) % 1;
        const x = t * (n - 1);
        const k = Math.floor(x);
        const f = x - k;
        const a = (e * n + k) * 4, b = (e * n + Math.min(n - 1, k + 1)) * 4;
        (pt.array as Float32Array)[i] = t;
        for (let c = 0; c < 4; c++) (po.array as Float32Array)[i * 4 + c] = this.paths[a + c] + (this.paths[b + c] - this.paths[a + c]) * f;
      }
      pt.needsUpdate = po.needsUpdate = true;
    }

    // labels follow their summits
    const pr = this.projected;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < this.mounts.length; i++) {
      const h = this.summitHeight(i);
      tmp.set(this.pos[i].x, h + 4, this.pos[i].y).project(this.camera);
      const behind = tmp.z > 1;
      pr.x[i] = behind ? NaN : (tmp.x * 0.5 + 0.5) * this.W;
      pr.y[i] = behind ? NaN : (-tmp.y * 0.5 + 0.5) * this.H;
      pr.depth[i] = this.camera.position.distanceTo(new THREE.Vector3(this.pos[i].x, h, this.pos[i].y));
    }
    const mid = (PATH_SAMPLES - 1) >> 1;
    EDGES.forEach((e, i) => {
      const a = this.pos[PROJECT_INDEX[e.from]], b = this.pos[PROJECT_INDEX[e.to]];
      const s = (u.uEdge.value[i] as THREE.Vector4).z;
      const o = (i * PATH_SAMPLES + mid) * 4;
      const x = (a.x + b.x) / 2 + lerp(this.paths[o], this.paths[o + 2], s);
      const z = (a.y + b.y) / 2 + lerp(this.paths[o + 1], this.paths[o + 3], s);
      const y = seabedCpu(this.noise, this.mounts, this.pos, x, z) * (1 - flat) + 6 + Math.sin(Math.PI * s) * 46;
      tmp.set(x, y, z).project(this.camera);
      pr.ex[i] = tmp.z > 1 ? NaN : (tmp.x * 0.5 + 0.5) * this.W;
      pr.ey[i] = tmp.z > 1 ? NaN : (-tmp.y * 0.5 + 0.5) * this.H;
    });
    pr.d = d;
    pr.m = m;
    this.onProject?.(pr);
  }

  /** where the camera wants to be for this descent and mode */
  private cameraFor(d: number, em: number, now: number): CamParams {
    const portrait = this.H > this.W;
    // graph: straight down, from the height where 1 unit = 1 px
    const gDist = this.H / 2 / Math.tan(((FOV / 2) * Math.PI) / 180);
    const G = aim(0, 0, 0, -Math.PI / 2, 0, gDist);

    // ocean rest: low and oblique, the whole field in view
    let o = portrait ? { tx: 0, ty: 0, tz: -90, pitch: -1.12, yaw: 0, dist: gDist * 1.36 } : { tx: 0, ty: 0, tz: -10, pitch: -0.62, yaw: 0, dist: Math.max(1380, gDist * 1.36) };
    if (!this.opts.reducedMotion) {
      const t = this.time;
      o.yaw += Math.sin(t * 0.045) * 0.035 + this.pointer.x * 0.03;
      o.pitch += Math.sin(t * 0.06) * 0.012 - this.pointer.y * 0.02;
    }
    // surveying one seamount: come in close and keep slowly circling it
    const sel = this.selected;
    if (sel != null && this.pos[sel]) {
      o = {
        tx: this.pos[sel].x,
        ty: this.summitHeight(sel) * 0.45,
        tz: this.pos[sel].y + (portrait ? 40 : 0),
        dist: portrait ? 760 : 820,
        pitch: -0.5,
        yaw: this.opts.reducedMotion ? 0 : Math.sin(now / 9000) * 0.12,
      };
    }
    const O = aim(o.tx, o.ty, o.tz, o.pitch, o.yaw, o.dist);

    // the dive: through the surface, a long look back up at the sky through the water,
    // then rolling over and sinking until the floor comes up out of the dark
    // Under the surface the lens still faces west, the way home does, so the sun that was
    // setting over the water is the sun you see through it; the turn to the chart's north
    // happens in the dark, where there is nothing to see it by.
    const WEST = Math.PI / 2;
    const K: { d: number; p: CamParams }[] = [
      { d: DIVE.wet, p: { x: 520, y: SURF - 20, z: 2500, pitch: 0.2, yaw: WEST } },
      { d: DIVE.under, p: { x: 500, y: SURF - 60, z: 2440, pitch: 0.62, yaw: WEST } },
      { d: 0.36, p: { x: 470, y: SURF - 150, z: 2360, pitch: 0.98, yaw: WEST - 0.04 } },
      { d: DIVE.lookUp, p: { x: 440, y: SURF - 290, z: 2260, pitch: 0.7, yaw: WEST - 0.1 } },
      { d: 0.56, p: { x: 340, y: 2250, z: 1900, pitch: -0.3, yaw: 0.3 } },
      { d: 0.7, p: { x: 220, y: 1850, z: 1450, pitch: -0.85, yaw: 0.12 } },
      { d: 0.84, p: { x: 90, y: 1450, z: 980, pitch: -1.18, yaw: 0.06 } },
      { d: 1, p: O },
    ];
    let A: CamParams;
    if (d >= 1) A = O;
    else if (d <= K[0].d) A = K[0].p;
    else {
      let i = 0;
      while (d > K[i + 1].d) i++;
      A = blend(K[i].p, K[i + 1].p, i === K.length - 2 ? ease((d - K[i].d) / (K[i + 1].d - K[i].d)) : hermite((d - K[i].d) / (K[i + 1].d - K[i].d)));
    }
    return blend(A, G, em);
  }

  dispose() {
    this.stop();
    this.renderer.dispose();
  }
}

/** gentle ease between way-points, so the camera never stops dead at one */
const hermite = (t: number) => t * t * (3 - 2 * t) * 0.5 + t * 0.5;

function blend(a: CamParams, b: CamParams, t: number): CamParams {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), pitch: lerp(a.pitch, b.pitch, t), yaw: lerp(a.yaw, b.yaw, t) };
}

function pick(u: Record<string, THREE.IUniform>, keys: string[]) {
  const out: Record<string, THREE.IUniform> = {};
  for (const k of keys) out[k] = u[k];
  return out;
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}
