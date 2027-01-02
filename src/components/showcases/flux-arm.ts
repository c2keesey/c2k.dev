import type { CanvasView } from '@/hooks/use-canvas';
import { LEDS, RING_SIZES, RINGS } from './flux-effects';
import { FINGERS, type Finger, type Gauntlet } from './flux-engine';

// Draws the gauntlet on my arm. Everything is placed from the wrist: x runs toward the
// fingertips, y across. The arm comes in from the left and goes up a little to the hand.

/** The drawing at full size, px */
const WIDE = 584;
const TALL = 280;
const WRIST = { x: 388, y: 147 };
const TILT = -0.13;
const cos = Math.cos(TILT);
const sin = Math.sin(TILT);

/** The color of the page's own light on this card */
const EMBER = '255, 138, 76';

const GAP = 21.5;
const ringX = (ring: number) => -18 - (RINGS - 1 - ring) * GAP;
/** An arm is not as thin at the wrist as the LED counts are, and no thinner at the first ring */
const ringR = (ring: number) => 35 + ((RING_SIZES[ring || 2] - 10) / 17) * 36;
/** How round a ring looks from here */
const ROUND = 0.24;

/** Where every LED sits. `near` is on this side of the arm. */
const SPOTS = RING_SIZES.flatMap((size, ring) =>
  Array.from({ length: size }, (_, j) => {
    const a = (j / size) * Math.PI * 2;
    return {
      x: ringX(ring) + Math.cos(a) * ringR(ring) * ROUND,
      y: Math.sin(a) * ringR(ring),
      depth: Math.cos(a),
      near: Math.cos(a) > -0.05,
    };
  }),
);

interface Digit {
  base: [number, number];
  /** Radians from straight ahead */
  angle: number;
  /** Lengths of the bones */
  bones: number[];
  /** How far each joint turns at rest */
  curl: number;
  width: number;
}
const DIGITS: Record<Finger, Digit> = {
  thumb: { base: [34, -24], angle: -1.02, bones: [38, 30], curl: 0.34, width: 21 },
  index: { base: [88, -29], angle: -0.17, bones: [31, 22, 17], curl: 0.05, width: 18 },
  middle: { base: [94, -9], angle: -0.03, bones: [35, 24, 18], curl: 0.02, width: 18.5 },
  ring: { base: [91, 11], angle: 0.1, bones: [32, 22, 17], curl: 0, width: 18 },
  pinky: { base: [82, 29], angle: 0.27, bones: [25, 17, 14], curl: -0.02, width: 15.5 },
};

/** The joints of a finger, base to tip. It pulls in as it presses. */
function joints({ base, angle, bones, curl }: Digit, press: number): [number, number][] {
  const points = [base];
  let a = angle;
  let [x, y] = base;
  for (const bone of bones) {
    x += Math.cos(a) * bone * (1 - press * 0.12);
    y += Math.sin(a) * bone * (1 - press * 0.12);
    a += curl + press * 0.1;
    points.push([x, y]);
  }
  return points;
}

/** The arm and palm, as one shape */
const LIMB = (() => {
  const side = [
    [-430, 60],
    ...RING_SIZES.map((_, ring) => [ringX(ring), ringR(ring) - 2.5]),
    [6, 33],
    [28, 36],
  ];
  const top = side.map(([x, y]) => [x, -y]);
  const bottom = side.toReversed();
  return [...top, [60, -42], [90, -37], [102, -8], [96, 20], [82, 38], [52, 41], ...bottom];
})();

function smooth(ctx: CanvasRenderingContext2D, points: number[][]) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    ctx.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2);
  }
  const [x, y] = points[points.length - 1];
  ctx.lineTo(x, y);
}

function scratch() {
  const canvas = document.createElement('canvas');
  return { canvas, ctx: canvas.getContext('2d')! };
}

/** The drawing ends at the right edge, and fits every ring in. The arm goes on past the left one. */
function frame({ w, h }: { w: number; h: number }) {
  const scale = Math.min(h / TALL, w / (WIDE - 34));
  return { scale, left: Math.min(0, w - WIDE * scale), top: (h - TALL * scale) / 2 };
}

/** The finger whose button is at this point of the canvas */
export function fingerAt(size: { w: number; h: number }, x: number, y: number): Finger | undefined {
  const { scale, left, top } = frame(size);
  const near = FINGERS.map((finger) => {
    const [tx, ty] = joints(DIGITS[finger], 0).at(-1)!;
    const px = left + scale * (WRIST.x + tx * cos - ty * sin);
    const py = top + scale * (WRIST.y + tx * sin + ty * cos);
    return { finger, away: Math.hypot(px - x, py - y) };
  }).sort((a, b) => a.away - b.away)[0];
  return near.away < 24 ? near.finger : undefined;
}

export function drawArm(view: CanvasView, gauntlet: Gauntlet) {
  const { ctx } = view;
  // Light is drawn small and stretched, which blurs it
  const glow = scratch();
  const haze = scratch();
  /** How far along its wire each press has got, 0 to 1 */
  const spark = Object.fromEntries(FINGERS.map((f) => [f, 1])) as Record<Finger, number>;
  const was = Object.fromEntries(FINGERS.map((f) => [f, false])) as Record<Finger, boolean>;

  function place(on: CanvasRenderingContext2D, zoom: number) {
    const { scale, left, top } = frame(view);
    on.setTransform(zoom * scale, 0, 0, zoom * scale, zoom * left, zoom * top);
    on.translate(WRIST.x, WRIST.y);
    on.rotate(TILT);
  }

  const color = (i: number, alpha: number, lift = 0) => {
    const [r, g, b] = [0, 1, 2].map((c) => {
      const value = gauntlet.leds[i * 3 + c];
      return Math.round(value + (255 - value) * lift);
    });
    return `rgba(${r},${g},${b},${alpha})`;
  };
  const level = (i: number) =>
    Math.max(gauntlet.leds[i * 3], gauntlet.leds[i * 3 + 1], gauntlet.leds[i * 3 + 2]) / 255;

  /** Light the air around the LEDs on one side of the arm */
  function shine(near: boolean, dpr: number) {
    const { ctx: g, canvas } = glow;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    place(g, 0.25);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < LEDS; i++) {
      const spot = SPOTS[i];
      if (spot.near !== near || level(i) < 0.03) continue;
      g.fillStyle = color(i, near ? 0.75 : 0.6);
      g.beginPath();
      g.arc(spot.x, spot.y, near ? 6 : 8, 0, 7);
      g.fill();
    }
    if (near) {
      for (const finger of FINGERS) {
        const press = gauntlet.pressed[finger];
        if (press < 0.02) continue;
        const [x, y] = joints(DIGITS[finger], press).at(-1)!;
        g.fillStyle = `rgba(${EMBER},${press * 0.9})`;
        g.beginPath();
        g.arc(x, y, 8, 0, 7);
        g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';

    const h = haze.canvas;
    haze.ctx.clearRect(0, 0, h.width, h.height);
    haze.ctx.drawImage(canvas, 0, 0, h.width, h.height);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.7;
    ctx.drawImage(canvas, 0, 0, view.w, view.h);
    ctx.globalAlpha = 1;
    ctx.drawImage(h, 0, 0, view.w, view.h);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function limb(hand: [Finger, [number, number][]][]) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const skin = ctx.createLinearGradient(0, -70, 0, 70);
    skin.addColorStop(0, '#201d27');
    skin.addColorStop(0.5, '#15131a');
    skin.addColorStop(1, '#0e0d12');
    // All of it a little larger, then all of it again: what is left showing is the outline
    for (const [grow, paint] of [
      [1.2, 'rgb(92,87,101)'],
      [0, skin],
    ] as const) {
      ctx.fillStyle = paint;
      ctx.strokeStyle = paint;
      smooth(ctx, LIMB);
      ctx.fill();
      if (grow) {
        ctx.lineWidth = grow * 2;
        ctx.stroke();
      }
      for (const [finger, points] of hand) {
        ctx.lineWidth = DIGITS[finger].width + grow * 2;
        smooth(ctx, points);
        ctx.stroke();
      }
    }
  }

  return (seconds: number) => {
    const { w, h } = view;
    if (!w) return;
    const dpr = ctx.canvas.width / w;
    const [gw, gh] = [Math.ceil(w / 4), Math.ceil(h / 4)];
    if (glow.canvas.width !== gw || glow.canvas.height !== gh) {
      Object.assign(glow.canvas, { width: gw, height: gh });
      Object.assign(haze.canvas, { width: Math.ceil(w / 22), height: Math.ceil(h / 22) });
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';

    shine(false, dpr);

    place(ctx, dpr);
    const hand = FINGERS.map(
      (finger) => [finger, joints(DIGITS[finger], gauntlet.pressed[finger])] as [Finger, [number, number][]],
    );
    limb(hand);

    // The bands the LEDs are on
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'butt';
    for (let ring = 0; ring < RINGS; ring++) {
      const r = ringR(ring);
      ctx.beginPath();
      ctx.ellipse(ringX(ring), 0, r * ROUND, r, 0, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
    }

    // A button on each fingertip, wired to the gauntlet
    hand.forEach(([finger, points], n) => {
      const press = gauntlet.pressed[finger];
      const down = press > 0.5;
      if (down && !was[finger]) spark[finger] = 0;
      was[finger] = down;
      spark[finger] = Math.min(1, spark[finger] + seconds / 0.22);

      const wire = [...points.toReversed(), [14, -12 + n * 6], [ringX(RINGS - 1) + 6, -10 + n * 5]];
      smooth(ctx, wire);
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255,255,255,${finger === gauntlet.finger ? 0.24 : 0.1})`;
      ctx.stroke();
      if (spark[finger] < 1) {
        ctx.setLineDash([26, 400]);
        ctx.lineDashOffset = -spark[finger] * 190;
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = `rgba(${EMBER},${1 - spark[finger] ** 3})`;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const [x, y] = points.at(-1)!;
      const mine = finger === gauntlet.finger;
      ctx.beginPath();
      ctx.arc(x, y, 4.4 - press * 0.7, 0, 7);
      ctx.fillStyle = `rgba(${EMBER},${0.12 + press * 0.88})`;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = mine ? `rgba(${EMBER},0.95)` : 'rgba(255,255,255,0.4)';
      ctx.stroke();
    });

    // Every LED on this side, lit or not
    for (let i = 0; i < LEDS; i++) {
      const spot = SPOTS[i];
      if (!spot.near) continue;
      const edge = 0.45 + 0.55 * Math.max(0, spot.depth);
      const on = Math.min(1, level(i) * 1.6);
      const dot = (r: number, paint: string) => {
        ctx.beginPath();
        ctx.ellipse(spot.x, spot.y, r * (0.7 + 0.3 * edge), r * edge, 0, 0, 7);
        ctx.fillStyle = paint;
        ctx.fill();
      };
      if (on < 1) dot(1.5, `rgba(255,255,255,${0.2 * edge * (1 - on)})`);
      if (on > 0.03) dot(2.9, color(i, on, level(i) * 0.4));
    }

    shine(true, dpr);
  };
}
