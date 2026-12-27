import { POINTS, type Line } from '@/components/chart/trace';
import type { Rgb } from '@/lib/network';
import type { Runs } from './strokes';

/**
 * The zoom between the water and the project web, as sums: no drawing and no page here.
 *
 * Everything sits on one chart. The web is already on it, at home and a thumb wide, and
 * the zoom only moves closer. On the way in, a ripple runs out from home, and each swell
 * line it reaches leaves the swell and is pulled straight between two projects. On the way
 * out the lines are let go and settle back.
 *
 * Every point on every line carries one number, how much of it belongs to the web, and that
 * number is on a spring. So the zoom can turn round at any moment and nothing jumps, and a
 * hand can take hold of it: a scroll or a pinch moves the camera for as long as it lasts.
 */

interface Spot {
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
  /** How far the map has to slide for home to be in view, px. Mostly it is already. */
  slide: [number, number];
  nodes: WebNode[];
  edges: WebEdge[];
  /** Traced lines, in stage pixels */
  lines: Line[];
  ink: { far: Rgb; mid: Rgb; near: Rgb };
}

/** Seconds the camera takes each way */
const IN = 1.7;
const OUT = 1.45;
/** Seconds the ripple takes to run out from home to the farthest line */
const RIPPLE = 0.42;
/** How much of the way a hand can take it, before it goes the rest by itself */
const GRIP = 0.3;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Move toward a goal by at most this much */
const toward = (x: number, goal: number, most: number) =>
  x + Math.max(-most, Math.min(most, goal - x));

type Step = [number, number, number, number];

/** One step of a spring toward zero, exact for a step of any length */
function spring(dt: number, omega: number, damping: number): Step {
  const z = Math.min(0.9999, damping);
  const wd = omega * Math.sqrt(1 - z * z);
  const e = Math.exp(-z * omega * dt);
  const c = Math.cos(wd * dt);
  const s = Math.sin(wd * dt) / wd;
  return [e * (c + z * omega * s), e * s, -e * omega * omega * s, e * (c - z * omega * s)];
}

/**
 * One step for the point `k` places from a line's end. The ends lead and the middle follows,
 * as when a slack rope is pulled tight, and heavier swells are slower to turn.
 */
function rope(dt: number, k: number, heavy: number, goal: 0 | 1): Step {
  const end = (1 - (2 * k) / (POINTS - 1)) ** 2;
  return goal
    ? spring(dt, lerp(6.4, 10.5, end) - 1.2 * heavy, lerp(0.8, 1, end))
    : spring(dt, lerp(7, 8.5, end) - 1.4 * heavy, 0.76);
}

export type Crossing = ReturnType<typeof createCrossing>;

export function createCrossing(plan: Plan, start: 0 | 1) {
  const { w, h, mark, nodes, edges, ink } = plan;
  const strands = share(plan);

  const zoom = Math.sqrt((w / mark.w) * (h / mark.h));
  const cx = mark.x + mark.w / 2;
  const cy = mark.y + mark.h / 2;
  /** The map slides over early on, while there is still some of it to see */
  const slide = (e: number) => plan.slide.map((d) => d * smooth(0, 0.35, e));
  // The zoom is about the one point that then carries the mark to the middle of the stage
  const fx = (w / 2 - (cx + plan.slide[0]) * zoom) / (1 - zoom);
  const fy = (h / 2 - (cy + plan.slide[1]) * zoom) / (1 - zoom);

  let goal = start;
  /** Seconds since it last turned, and how many the camera needs */
  let t = 0;
  let span = 1;
  /** Where a hand wants the camera, while it has hold of it */
  let hand: number | null = null;
  /** How far the lines have been let go: seconds, or as much as the hand has earned */
  let slip = 0;
  /** Whether it set off from a standstill, so the lines go one after another */
  let fresh = true;
  /** The camera: 0 on the water, 1 in the web. Equal steps look like equal zooms. */
  let e: number = start;
  let eSpeed = 0;
  let eFrom: number = start;
  let eFromSpeed = 0;
  /** Lines round off into ropes early on the way in. On the way out they keep the swell's
      shape until late, so they can be seen closing round the web again. */
  let loose: number = start;
  /** 0 while lines have the swell's colors, 1 once they have the projects' */
  let dye: number = start;
  /** The most any point still has to go */
  let unrest = 1;
  /** When each project is as good as in place, seconds into the way in */
  let arrivals: Record<string, number> = Object.fromEntries(nodes.map((node) => [node.id, 0]));

  // For each point: how much of it belongs to the web, how fast that is changing, how far it
  // is from home, and when it is let go
  const count = strands.length * POINTS;
  const part = new Float32Array(count).fill(start);
  const speed = new Float32Array(count);
  const away = new Float32Array(count);
  const release = new Float32Array(count);
  const nearest = strands.map((s, n) => {
    let least = Infinity;
    for (let i = 0; i < POINTS; i++) {
      const d = Math.hypot(s.points[i * 2] - cx, s.points[i * 2 + 1] - cy);
      away[n * POINTS + i] = d;
      least = Math.min(least, d);
    }
    return least;
  });
  const farthest = away.reduce((a, b) => Math.max(a, b), 1);
  const pace = Math.max(1500, farthest / RIPPLE);
  strands.forEach((_, n) => {
    const lag = 0.05 * ((n * 0.618) % 1);
    for (let i = n * POINTS; i < (n + 1) * POINTS; i++) {
      // The ripple reaches a line at its nearest point, which gives the rest of it a tug
      release[i] =
        lag + (start ? 0.22 * (1 - away[i] / farthest) : (0.7 * nearest[n] + 0.3 * away[i]) / pace);
    }
  });
  const longest = release.reduce((a, b) => Math.max(a, b), 0.01);

  /** From wherever the camera was, at whatever speed, to a standstill */
  const camera = (time: number) => {
    const s = clamp(time / span);
    return (
      eFrom * (1 - s) ** 2 * (1 + 2 * s) +
      goal * s * s * (3 - 2 * s) +
      eFromSpeed * span * s * (1 - s) ** 2
    );
  };

  /** Where the middle of the web is on the stage, with the camera at `e` */
  const middle = (e: number): [number, number] => {
    const z = zoom ** e;
    const [dx, dy] = slide(e);
    return [fx + (cx + dx - fx) * z, fy + (cy + dy - fy) * z];
  };

  /** Where a spot on the web is on the stage, with the camera at `e` */
  const place = ({ at, to }: Spot, e: number): [number, number] => {
    const settled = smooth(0.35, 0.95, e);
    const [mx, my] = middle(e);
    return [
      mx + (lerp(at[0] * w, to[0], settled) - w / 2) * (mark.w / w) ** (1 - e),
      my + (lerp(at[1] * h, to[1], settled) - h / 2) * (mark.h / h) ** (1 - e),
    ];
  };

  /** Send it on to one side, by itself */
  function turn(next: 0 | 1) {
    // Turning round halfway, or taking over from a hand, everything is loose already
    fresh = e === start && next !== start;
    goal = next;
    hand = null;
    t = 0;
    const way = next - e;
    span = (next ? IN : OUT) * Math.max(0.45, Math.abs(way));
    eFrom = e;
    // No faster than it can stop without running past
    const most = (3 * Math.abs(way)) / span;
    eFromSpeed = Math.max(-most, Math.min(most, eSpeed));
    if (fresh) loose = next;
    for (const s of strands) s.struck = next === 0;

    if (!next) return;
    arrivals = Object.fromEntries(
      nodes.map((node) => {
        let at = span;
        while (at > 0) {
          const [x, y] = place(node, camera(at - 1 / 60));
          if (Math.hypot(x - node.to[0], y - node.to[1]) > 26) break;
          at -= 1 / 60;
        }
        return [node.id, Math.max(0, at)];
      }),
    );
  }

  /** A hand has hold of the camera, and wants it here. 0 to 1, as `e` is. */
  function hold(to: number) {
    goal = start ? 0 : 1;
    hand = clamp(to);
  }

  /** How much of its grip a hand has used: at 1 it is time to let the zoom go on by itself */
  const pulled = () => Math.abs(e - start) / GRIP;
  /** How far from its rest a hand wants it, whether or not it has got there yet */
  const reached = () => (hand === null ? 0 : Math.abs(hand - start));

  function step(dt: number) {
    t += dt;
    const before = e;
    e = hand === null ? camera(t) : e + (hand - e) * (1 - Math.exp(-dt * 20));
    eSpeed = dt > 0 ? (e - before) / dt : 0;
    slip = hand === null ? t : pulled() * longest;
    loose = toward(loose, goal, dt / 0.3);
    if (hand !== null) dye = toward(dye, start ? 1 - clamp(pulled()) : 0, dt / 0.5);
    else if (!goal || t > span * 0.9) dye = toward(dye, goal, dt / 0.5);

    unrest = 0;
    const steps: Record<number, Step[]> = {};
    strands.forEach((s, n) => {
      const all = (steps[s.weight] ??= Array.from({ length: POINTS / 2 }, (_, k) =>
        rope(dt, k, s.weight, goal),
      ));
      let sum = 0;
      for (let j = 0; j < POINTS; j++) {
        const i = n * POINTS + j;
        const k = Math.min(j, POINTS - 1 - j);
        let to: number = goal;
        let m = all[k];
        if (hand !== null) {
          // By hand a line comes loose along its length, and what is given back goes back
          to = lerp(start, goal, smooth(0.7 * release[i], 0.7 * release[i] + 0.3 * longest, slip));
        } else if (fresh) {
          const free = t - release[i];
          if (free <= 0) to = start;
          // Let go partway through this frame: only that much of it counts
          else if (free < dt) m = rope(free, k, s.weight, goal);
        }
        const off = part[i] - to;
        const v = speed[i];
        part[i] = to + off * m[0] + v * m[1];
        speed[i] = off * m[2] + v * m[3];
        sum += part[i];
        unrest = Math.max(unrest, Math.abs(part[i] - goal), Math.abs(speed[i]) * 0.1);
      }
      // Pulled tight, it hums for a moment
      if (!s.struck && e > 0.97 && sum / POINTS > 0.99) {
        s.struck = true;
        s.humSpeed += (150 + 170 * s.weight) * (n % 2 ? 1 : -1);
      }
      const m = spring(dt, 2 * Math.PI * (6.4 - 1.6 * s.weight), 0.1);
      const { hum, humSpeed } = s;
      s.hum = hum * m[0] + humSpeed * m[1];
      s.humSpeed = hum * m[2] + humSpeed * m[3];
    });
  }

  const ropes: Runs = {
    shape: new Float32Array(count * 4),
    color: new Uint8ClampedArray(count * 4),
    run: POINTS,
  };
  const bones: Runs = {
    shape: new Float32Array(edges.length * 8),
    color: new Uint8ClampedArray(edges.length * 8),
    run: 2,
  };
  const dots: Runs = {
    shape: new Float32Array(nodes.length * 4),
    color: new Uint8ClampedArray(nodes.length * 4),
    run: 1,
  };

  /** Everything as it stands: the lines, the web's own fine ones, and its dots. `cooled` is
      how far the web on the page has taken over from this one. */
  function render(cooled: number): Runs[] {
    const z = zoom ** e;
    const [dx, dy] = slide(e);
    const left = 1 - cooled;
    const ends = edges.map(({ a, b }) => [place(a, e), place(b, e)] as const);
    const ironed = smooth(0, 0.35, e);
    const arced = smooth(lerp(0.75, 0.3, loose), lerp(1, 0.75, loose), e);
    // The ripple itself, seen as the bulge it makes in the lines
    const front = slip * pace;
    const swell = goal && !start ? 13 * Math.max(0, 1 - slip / 0.7) : 0;

    strands.forEach((s, n) => {
      const edge = edges[s.edge];
      const [[ax, ay], [bx, by]] = ends[s.edge];
      const long = Math.max(1, Math.hypot(bx - ax, by - ay));
      const own =
        s.time < 0.6
          ? mix(ink.far, ink.mid, smooth(0, 0.6, s.time))
          : mix(ink.mid, ink.near, smooth(0.6, 1, s.time));
      // Between two cards that touch there is no room for a line to show
      const seen = left * (s.short ? 1 - smooth(0.4, 0.8, e) : 1);

      for (let i = 0; i < POINTS; i++) {
        const k = n * POINTS + i;
        const u = s.flip ? 1 - i / (POINTS - 1) : i / (POINTS - 1);
        const inner = 1 - Math.abs(2 * u - 1);

        // In the web: along its connection
        const off = s.hum * (Math.sin(Math.PI * u) * 0.75 + Math.sin(2 * Math.PI * u) * s.wobble);
        const wx = ax + (bx - ax) * u - ((by - ay) / long) * off;
        const wy = ay + (by - ay) * u + ((bx - ax) / long) * off;

        // In the swell, smoother the closer the camera
        let sx = lerp(lerp(s.points[i * 2], s.soft[i * 2], ironed), s.arc[i * 2], arced);
        let sy = lerp(lerp(s.points[i * 2 + 1], s.soft[i * 2 + 1], ironed), s.arc[i * 2 + 1], arced);
        if (swell > 0) {
          const push = (swell / Math.max(24, away[k])) * Math.exp(-(((away[k] - front) / 58) ** 2));
          sx += (sx - cx) * push;
          sy += (sy - cy) * push;
        }
        sx = fx + (sx + dx - fx) * z;
        sy = fy + (sy + dy - fy) * z;

        const m = part[k];
        const p = clamp(m);
        ropes.shape[k * 4] = sx + (wx - sx) * m;
        ropes.shape[k * 4 + 1] = sy + (wy - sy) * m;
        ropes.shape[k * 4 + 2] = lerp(s.look[i * 2], 0.55 + 0.75 * s.weight, p);
        ropes.shape[k * 4 + 3] = 0.3 * p * (1 - 0.5 * p);
        // Color soaks in from the projects at either end
        const soaked = smooth(0, 0.45, dye - inner * 0.55);
        for (let c = 0; c < 3; c++) {
          ropes.color[k * 4 + c] = lerp(own[c], lerp(edge.from[c], edge.to[c], u), soaked);
        }
        ropes.color[k * 4 + 3] = 255 * lerp(s.look[i * 2 + 1], 0.9, clamp(p * 1.6)) * seen;
      }
    });

    edges.forEach((edge, n) =>
      ends[n].forEach(([x, y], k) => {
        const i = (n * 2 + k) * 4;
        bones.shape.set([x, y, lerp(0.32, 0.7, e), 0], i);
        bones.color.set([...(k ? edge.to : edge.from), 255 * 0.34 * left], i);
      }),
    );

    nodes.forEach((node, i) => {
      const [x, y] = place(node, e);
      dots.shape.set([x, y, node.size * (1 + 0.9 * e), 0.35 * smooth(0, 0.3, e)], i * 4);
      // Each gives way to its project as that lands, and is back the moment it folds
      const landed = arrivals[node.id];
      const shown = goal && hand === null ? 1 - smooth(landed, landed + 0.2, t) : 1 - smooth(0.95, 1, e);
      dots.color.set([...node.color, 255 * shown * left], i * 4);
    });

    return [ropes, bones, dots];
  }

  return {
    turn,
    hold,
    pulled,
    reached,
    step,
    render,
    /** The side it set off from */
    start,
    /** How much larger the web is up close than on the chart */
    zoom,
    /** Where the chart is: moved by `slide`, then scaled by `zoom` about a fixed point */
    camera: () => ({ x: fx, y: fy, slide: slide(e), zoom: zoom ** e, e }),
    /** Where the web is, as a matrix from its place up close */
    web: () => {
      const [sx, sy] = [(mark.w / w) ** (1 - e), (mark.h / h) ** (1 - e)];
      const [mx, my] = middle(e);
      return [sx, 0, 0, sy, mx - (w / 2) * sx, my - (h / 2) * sy];
    },
    get goal() {
      return goal;
    },
    get held() {
      return hand !== null;
    },
    /** Whether the camera and every line have stopped */
    atRest: () => t >= span && unrest < 0.0015,
    get arrivals() {
      return arrivals;
    },
    get time() {
      return t;
    },
    get span() {
      return span;
    },
  };
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** A swell line, and the connection it becomes */
interface Strand extends Line {
  /** The same line with its small bends ironed out, and then as one curve: close up, bends
      that belonged to the swell would look like kinks in a rope */
  soft: Float32Array;
  arc: Float32Array;
  edge: number;
  /** Its first point goes to the connection's far end */
  flip: boolean;
  /** The connection is barely longer than the gap between two cards */
  short: boolean;
  hum: number;
  humSpeed: number;
  wobble: number;
  struck: boolean;
}

/**
 * Give every line a connection. Swells from a project's own repo go to that project. The
 * rest are dealt out in order, so neighbours in the swell stay neighbours in the web.
 */
function share({ lines, edges }: Plan): Strand[] {
  const pieces = [...lines];
  // A quiet week has fewer lines than the web has connections, so long ones serve several
  while (pieces.length > 0 && pieces.length < edges.length * 1.25) {
    const longest = pieces.reduce((best, line, i) => (extent(line) > extent(pieces[best]) ? i : best), 0);
    const [line] = pieces.splice(longest, 1);
    pieces.push(half(line, 0), half(line, 1));
  }

  // The order runs across the lines: west to east, or down the page where the chart is turned
  const mid = (line: Line, axis: number) => line.points[POINTS + axis];
  const spread = (axis: number) => {
    const all = pieces.map((line) => mid(line, axis));
    return Math.max(...all) - Math.min(...all);
  };
  const axis = spread(0) >= spread(1) ? 0 : 1;
  const order = edges
    .map((_, i) => i)
    .sort((i, j) => edges[i].a.to[axis] + edges[i].b.to[axis] - edges[j].a.to[axis] - edges[j].b.to[axis]);

  const load = edges.map(() => 0);
  const strands: Strand[] = [];
  const give = (line: Line, edge: number) => {
    load[edge]++;
    const [a, b] = [edges[edge].a.to, edges[edge].b.to];
    const first = line.points.subarray(0, 2);
    const last = line.points.subarray(-2);
    strands.push({
      ...line,
      soft: iron(line.points),
      arc: arc(line.points),
      edge,
      flip: apart(first, b) + apart(last, a) < apart(first, a) + apart(last, b),
      short: apart(a, b) < 48,
      hum: 0,
      humSpeed: 0,
      wobble: 0.35 * Math.cos(strands.length * 1.7),
      struck: false,
    });
  };

  const most = Math.ceil(pieces.length / edges.length) + 1;
  const rest = pieces.filter((line) => {
    const own = order.filter((i) => line.repo && edges[i].repos.includes(line.repo) && load[i] < most);
    if (own.length === 0) return true;
    give(line, own.reduce((best, i) => (load[i] < load[best] ? i : best)));
    return false;
  });
  const bare = order.filter((i) => load[i] === 0);
  const open = bare.length > 0 ? bare : order;
  rest
    .sort((a, b) => mid(a, axis) - mid(b, axis))
    .forEach((line, i) => give(line, open[Math.floor((i * open.length) / rest.length)]));
  return strands;
}

const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const extent = ({ points }: Line) => apart(points, points.subarray(-2));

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
    return (
      points[c] * (1 - u) * (1 - 2 * u) + 4 * middle * u * (1 - u) + points[last + c] * u * (2 * u - 1)
    );
  });
}

function half(line: Line, which: 0 | 1): Line {
  const cut = (all: Float32Array) =>
    all.map((_, i) => {
      const at = ((which + Math.floor(i / 2) / (POINTS - 1)) * (POINTS - 1)) / 2;
      const k = Math.min(POINTS - 2, Math.floor(at)) * 2 + (i % 2);
      return lerp(all[k], all[k + 2], at - Math.floor(k / 2));
    });
  return { ...line, points: cut(line.points), look: cut(line.look) };
}
