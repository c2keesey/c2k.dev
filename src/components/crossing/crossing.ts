import { POINTS, type Line } from '@/components/chart/trace';
import type { Rgb } from '@/lib/network';
import type { Runs } from './strokes';

/**
 * The zoom between the water and the project web, as sums: no drawing and no page here.
 *
 * Everything sits on one chart. The web is already on it, a hundred pixels wide, and the
 * zoom only moves closer. On the way in each swell line leaves the swell as a ripple from
 * the mark reaches it, and is pulled straight between two projects. On the way out it is
 * let go and settles back into the swell.
 *
 * Every point carries one number, how much it belongs to the web, on its own spring. So the
 * zoom can turn round at any moment and nothing jumps.
 */

export interface Spot {
  /** On the map, as a share of its width and height */
  at: [number, number];
  /** Where it ends up on the stage, px */
  to: [number, number];
}

export interface WebNode extends Spot {
  id: string;
  color: Rgb;
  /** Radius of its dot on the mark */
  size: number;
}

export interface WebEdge {
  a: Spot;
  b: Spot;
  from: Rgb;
  to: Rgb;
  /** Repos whose swells belong on this connection */
  repos: string[];
}

export interface Plan {
  /** Stage size, px */
  w: number;
  h: number;
  /** The mark's picture of the web, px on the stage */
  mark: { x: number; y: number; w: number; h: number };
  nodes: WebNode[];
  edges: WebEdge[];
  /** Traced lines, in stage pixels */
  lines: Line[];
  ink: { far: Rgb; mid: Rgb; near: Rgb };
}

/** Seconds the camera takes each way */
const IN = 1.7;
const OUT = 1.45;
/** How fast the ripple runs out from the mark, px a second */
const RIPPLE = 1500;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Step = [number, number, number, number];

/** One step of a spring toward zero, exact for any step length */
function spring(dt: number, omega: number, damping: number): Step {
  const z = Math.min(0.9999, damping);
  const wd = omega * Math.sqrt(1 - z * z);
  const e = Math.exp(-z * omega * dt);
  const c = Math.cos(wd * dt);
  const s = Math.sin(wd * dt) / wd;
  return [e * (c + z * omega * s), e * s, -e * omega * omega * s, e * (c - z * omega * s)];
}

/**
 * One step for a point `k` from a line's end. The ends lead and the middle follows, as when
 * a slack rope is pulled tight, and heavier swells are slower to turn.
 */
function rope(dt: number, k: number, heavy: number, goal: 0 | 1): Step {
  const end = (1 - (2 * k) / (POINTS - 1)) ** 2;
  return goal
    ? spring(dt, lerp(6.4, 10.5, end) - 1.2 * heavy, lerp(0.8, 1, end))
    : spring(dt, lerp(7, 8.5, end) - 1.4 * heavy, 0.76);
}

interface Strand extends Line {
  /** The same line with its small bends ironed out, then down to one curve: close up, bends
      that were part of the swell would look like kinks in a rope */
  soft: Float32Array;
  arc: Float32Array;
  edge: number;
  /** Runs from the connection's far end to its near one */
  flip: boolean;
  /** How it rings once it is pulled tight, px */
  ring: number;
  ringSpeed: number;
  struck: boolean;
  phase: number;
}

export type Crossing = ReturnType<typeof createCrossing>;

export function createCrossing(plan: Plan, start: 0 | 1) {
  const { w, h, mark, nodes, edges, ink } = plan;
  const strands = share(plan);
  const count = strands.length * POINTS;
  const reach = edges.map(({ a, b }) => Math.hypot(a.to[0] - b.to[0], a.to[1] - b.to[1]));
  const zoom = Math.sqrt((w / mark.w) * (h / mark.h));
  const cx = mark.x + mark.w / 2;
  const cy = mark.y + mark.h / 2;
  // Zooming about this one point carries the mark to the middle of the stage
  const fx = (w / 2 - cx * zoom) / (1 - zoom);
  const fy = (h / 2 - cy * zoom) / (1 - zoom);

  const part = new Float32Array(count).fill(start);
  const speed = new Float32Array(count);
  const release = new Float32Array(count);
  const away = new Float32Array(count);
  const nearest = strands.map(() => Infinity);
  let farthest = 1;
  strands.forEach((s, n) => {
    for (let i = 0; i < POINTS; i++) {
      const d = Math.hypot(s.points[i * 2] - cx, s.points[i * 2 + 1] - cy);
      away[n * POINTS + i] = d;
      nearest[n] = Math.min(nearest[n], d);
      farthest = Math.max(farthest, d);
    }
  });

  let goal = start;
  let t = 0;
  /** The most any point still has to move, as a share of its way */
  let unrest = 1;
  /** 0 on the water, 1 in the web. Eased zoom, so equal steps look equal. */
  let e: number = start;
  let eSpeed = 0;
  let eFrom: number = start;
  let eFromSpeed = 0;
  let span = 1;

  const shape = new Float32Array(count * 4);
  const color = new Uint8ClampedArray(count * 4);
  /** When each project is as good as in place, seconds into the way in */
  let arrivals: Record<string, number> = {};

  const bones = { shape: new Float32Array(edges.length * 8), color: new Uint8ClampedArray(edges.length * 8), run: 2 };
  const dots = { shape: new Float32Array(nodes.length * 4), color: new Uint8ClampedArray(nodes.length * 4), run: 1 };

  /** Where a spot on the web is now, on the stage */
  const place = ({ at, to }: Spot): [number, number] => {
    const settle = smooth(0.35, 1, e);
    const sx = (mark.w / w) ** (1 - e);
    const sy = (mark.h / h) ** (1 - e);
    const z = zoom ** e;
    return [
      fx + (cx - fx) * z + (lerp(at[0] * w, to[0], settle) - w / 2) * sx,
      fy + (cy - fy) * z + (lerp(at[1] * h, to[1], settle) - h / 2) * sy,
    ];
  };

  function turn(next: 0 | 1) {
    goal = next;
    t = 0;
    eFrom = e;
    eFromSpeed = eSpeed;
    span = (next ? IN : OUT) * Math.max(0.45, Math.abs(next - e));
    // Turning round halfway, everything is loose already
    const resting = e === 0 || e === 1;
    strands.forEach((s, n) => {
      const jitter = 0.05 * ((n * 0.618) % 1);
      s.struck = next === 0;
      for (let i = n * POINTS; i < (n + 1) * POINTS; i++) {
        // The ripple reaches a line at its nearest point, which gives the rest of it a tug
        release[i] = !resting
          ? 0
          : jitter + (next ? (0.7 * nearest[n] + 0.3 * away[i]) / RIPPLE : 0.22 * (1 - away[i] / farthest));
      }
    });
    if (resting) slack = next;
    if (!next) return;
    const now = e;
    arrivals = Object.fromEntries(nodes.map((node) => [node.id, span]));
    for (let at = span; at > 0; at -= 1 / 60) {
      e = camera(at);
      for (const node of nodes) {
        const [x, y] = place(node);
        if (Math.hypot(x - node.to[0], y - node.to[1]) < 26) arrivals[node.id] = Math.min(arrivals[node.id], at);
      }
    }
    e = now;
  }

  /** From wherever the camera was, at whatever speed, to a standstill */
  const camera = (time: number) => {
    const s = clamp(time / span);
    return eFrom * (1 - s) ** 2 * (1 + 2 * s) + goal * s * s * (3 - 2 * s) + eFromSpeed * span * s * (1 - s) ** 2;
  };

  function step(dt: number) {
    t += dt;
    slack += Math.max(-dt / 0.3, Math.min(dt / 0.3, goal - slack));
    dyed = goal ? Math.max(dyed, 0) + dt : Math.min(dyed, IN + 0.6) - dt * 3;
    const before = e;
    e = camera(t);
    eSpeed = dt > 0 ? (e - before) / dt : 0;

    unrest = 0;
    const springs: Record<number, Step[]> = {};
    strands.forEach((strand, n) => {
      const heavy = strand.weight;
      const steps = (springs[heavy] ??= Array.from({ length: POINTS / 2 }, (_, k) => rope(dt, k, heavy, goal)));
      let sum = 0;
      for (let j = 0; j < POINTS; j++) {
        const i = n * POINTS + j;
        const free = t - release[i];
        if (free > 0) {
          const k = Math.min(j, POINTS - 1 - j);
          // Let go partway through this frame: only that much of it counts
          const m = free < dt ? rope(free, k, heavy, goal) : steps[k];
          const off = part[i] - goal;
          const v = speed[i];
          part[i] = goal + off * m[0] + v * m[1];
          speed[i] = off * m[2] + v * m[3];
        }
        sum += part[i];
        unrest = Math.max(unrest, Math.abs(part[i] - goal), Math.abs(speed[i]) * 0.1);
      }
      if (!strand.struck && goal && e > 0.97 && sum / POINTS > 0.99) {
        strand.struck = true;
        strand.ringSpeed += (150 + 170 * heavy) * (n % 2 ? 1 : -1);
      }
      const r = spring(dt, 2 * Math.PI * (6.4 - 1.6 * heavy), 0.1);
      const { ring, ringSpeed } = strand;
      strand.ring = ring * r[0] + ringSpeed * r[1];
      strand.ringSpeed = ring * r[2] + ringSpeed * r[3];
    });
  }

  /** 1 on the way in, 0 on the way out: lines round off into ropes early, but keep the
      swell's shape until late, so it can be seen closing round the web again */
  let slack: number = start;

  /** Seconds of way in the colors have seen. Runs back fast on the way out. */
  let dyed = start * (IN + 1);

  /** Everything as it stands. `ebb` is how far the web's own lines have taken over. */
  function render(ebb: number): Runs[] {
    const z = zoom ** e;
    const ends = edges.map(({ a, b }) => [place(a), place(b)] as const);
    const hush = 1 - ebb;
    const ironed = smooth(0, 0.35, e);
    const arced = smooth(lerp(0.75, 0.3, slack), lerp(1, 0.75, slack), e);
    // The ripple that sets the lines free, seen as the bulge it makes in them
    const front = t * RIPPLE;
    const lift = goal ? 13 * Math.max(0, 1 - t / 0.7) : 0;

    strands.forEach((s, n) => {
      const edge = edges[s.edge];
      const [[ax, ay], [bx, by]] = ends[s.edge];
      // Between two cards that touch there is no room for a line to show
      const seen = hush * (reach[s.edge] < 48 ? 1 - smooth(0.4, 0.8, e) : 1);
      const long = Math.max(1, Math.hypot(bx - ax, by - ay));
      const nx = -(by - ay) / long;
      const ny = (bx - ax) / long;
      const own = s.time < 0.6 ? mixRgb(ink.far, ink.mid, smooth(0, 0.6, s.time)) : mixRgb(ink.mid, ink.near, smooth(0.6, 1, s.time));
      for (let i = 0; i < POINTS; i++) {
        const k = n * POINTS + i;
        const m = part[k];
        const u = s.flip ? 1 - i / (POINTS - 1) : i / (POINTS - 1);
        const hum = s.ring * (Math.sin(Math.PI * u) * 0.75 + Math.sin(2 * Math.PI * u) * 0.35 * Math.cos(s.phase));
        const wx = ax + (bx - ax) * u + nx * hum;
        const wy = ay + (by - ay) * u + ny * hum;
        let px = lerp(lerp(s.points[i * 2], s.soft[i * 2], ironed), s.arc[i * 2], arced);
        let py = lerp(lerp(s.points[i * 2 + 1], s.soft[i * 2 + 1], ironed), s.arc[i * 2 + 1], arced);
        if (lift > 0) {
          const push = (lift / Math.max(24, away[k])) * Math.exp(-(((away[k] - front) / 58) ** 2));
          px += (px - cx) * push;
          py += (py - cy) * push;
        }
        const sx = fx + (px - fx) * z;
        const sy = fy + (py - fy) * z;
        shape[k * 4] = sx + (wx - sx) * m;
        shape[k * 4 + 1] = sy + (wy - sy) * m;
        const p = clamp(m);
        shape[k * 4 + 2] = lerp(s.look[i * 2], 0.55 + 0.75 * s.weight, p);
        shape[k * 4 + 3] = 0.3 * p * (1 - 0.5 * p);
        // It keeps the swell's color until it lands, then takes the projects' from each end in
        const dye = smooth(0, 0.45, (dyed - span * 0.9) / 0.5 - (1 - Math.abs(2 * u - 1)) * 0.55);
        for (let c = 0; c < 3; c++) {
          color[k * 4 + c] = lerp(own[c], lerp(edge.from[c], edge.to[c], u), dye);
        }
        color[k * 4 + 3] = 255 * lerp(s.look[i * 2 + 1], 0.9, clamp(p * 1.6)) * seen;
      }
    });

    edges.forEach((edge, n) => {
      ends[n].forEach(([x, y], k) => {
        const i = n * 2 + k;
        bones.shape.set([x, y, lerp(0.32, 0.7, e), 0], i * 4);
        const [r, g, b] = k ? edge.to : edge.from;
        bones.color.set([r, g, b, 255 * 0.34 * hush], i * 4);
      });
    });

    nodes.forEach((node, i) => {
      const [x, y] = place(node);
      dots.shape.set([x, y, lerp(node.size, node.size * 1.9, e), 0.35 * smooth(0, 0.3, e)], i * 4);
      const shown = goal ? 1 - smooth(arrivals[node.id], arrivals[node.id] + 0.2, t) : smooth(0, 0.1, t);
      dots.color.set([...node.color, 255 * shown * hush], i * 4);
    });

    return [{ shape, color, run: POINTS }, bones, dots];
  }

  return {
    turn,
    step,
    render,
    get arrivals() {
      return arrivals;
    },
    /** Whether the camera and every line have stopped */
    atRest: () => t >= span && unrest < 0.0015,
    /** The chart's transform: scale by `zoom` about a fixed point */
    camera: () => ({ x: fx, y: fy, zoom: zoom ** e, e }),
    get goal() {
      return goal;
    },
    get time() {
      return t;
    },
    get span() {
      return span;
    },
  };
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/**
 * Give every line a connection. Swells from a project's own repo go to that project. The
 * rest are dealt out left to right, so neighbours in the swell stay neighbours in the web.
 */
function share({ lines, edges, w }: Plan): Strand[] {
  const pieces = [...lines];
  // A quiet week has fewer lines than the web has connections, so long ones serve several
  while (pieces.length > 0 && pieces.length < edges.length * 1.25) {
    const [longest] = pieces.splice(pieces.reduce((best, l, i) => (extent(l) > extent(pieces[best]) ? i : best), 0), 1);
    pieces.push(half(longest, 0), half(longest, 1));
  }

  const middle = edges.map(({ a, b }) => [(a.to[0] + b.to[0]) / 2, (a.to[1] + b.to[1]) / 2] as const);
  const load = edges.map(() => 0);
  const most = Math.ceil(pieces.length / edges.length) + 1;
  const strands: Strand[] = [];
  const give = (line: Line, edge: number) => {
    load[edge]++;
    const { a, b } = edges[edge];
    const last = POINTS * 2 - 2;
    const [x0, y0, x1, y1] = [line.points[0], line.points[1], line.points[last], line.points[last + 1]];
    const straight = Math.hypot(x0 - a.to[0], y0 - a.to[1]) + Math.hypot(x1 - b.to[0], y1 - b.to[1]);
    const crossed = Math.hypot(x0 - b.to[0], y0 - b.to[1]) + Math.hypot(x1 - a.to[0], y1 - a.to[1]);
    strands.push({
      ...line, soft: iron(line.points), arc: arc(line.points), edge, flip: crossed < straight,
      ring: 0, ringSpeed: 0, struck: false, phase: strands.length * 1.7,
    });
  };

  const rest: Line[] = [];
  for (const line of pieces) {
    const own = edges.flatMap((e, i) => (line.repo && e.repos.includes(line.repo) && load[i] < most ? [i] : []));
    if (own.length === 0) rest.push(line);
    else give(line, own.reduce((best, i) => (load[i] < load[best] ? i : best)));
  }
  const waiting = edges
    .map((_, i) => i)
    .filter((i) => load[i] < 1)
    .sort((i, j) => middle[i][0] - middle[j][0]);
  const open = waiting.length ? waiting : edges.map((_, i) => i).sort((i, j) => middle[i][0] - middle[j][0]);
  rest.sort((a, b) => a.points[POINTS] - b.points[POINTS]);
  rest.forEach((line, i) => give(line, open[Math.floor((i * open.length) / rest.length)]));
  return strands;
}

function iron(points: Float32Array): Float32Array {
  let from = points.slice();
  let to = points.slice();
  for (let pass = 0; pass < 60; pass++) {
    for (let i = 2; i < from.length - 2; i++) to[i] = (from[i - 2] + 2 * from[i] + from[i + 2]) / 4;
    [from, to] = [to, from];
  }
  return from;
}

/** One curve through a line's ends and its middle */
function arc(points: Float32Array): Float32Array {
  const last = POINTS * 2 - 2;
  return points.map((_, i) => {
    const c = i % 2;
    const u = (i - c) / last;
    const middle = (points[POINTS - 2 + c] + points[POINTS + c]) / 2;
    return points[c] * (1 - u) * (1 - 2 * u) + 4 * middle * u * (1 - u) + points[last + c] * u * (2 * u - 1);
  });
}

const extent = ({ points: p }: Line) => Math.hypot(p[POINTS * 2 - 2] - p[0], p[POINTS * 2 - 1] - p[1]);

function half(line: Line, which: 0 | 1): Line {
  const points = new Float32Array(POINTS * 2);
  const look = new Float32Array(POINTS * 2);
  for (let i = 0; i < POINTS; i++) {
    const at = ((which + i / (POINTS - 1)) * (POINTS - 1)) / 2;
    const k = Math.min(POINTS - 2, Math.floor(at));
    for (let c = 0; c < 2; c++) {
      points[i * 2 + c] = lerp(line.points[k * 2 + c], line.points[k * 2 + 2 + c], at - k);
      look[i * 2 + c] = lerp(line.look[k * 2 + c], line.look[k * 2 + 2 + c], at - k);
    }
  }
  return { ...line, points, look };
}
