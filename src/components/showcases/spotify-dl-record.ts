import type { CanvasView } from '@/hooks/use-canvas';
import { CHECKS, type SearchLoop } from './spotify-dl-search';

// The song as a record nobody has cut yet. Its four rings are the four checks.
// A search result spirals in like a needle and is thrown off at the first ring
// it fails. The one that reaches the middle is downloaded, and the download
// cuts the groove.

export const INK_NAMES = ['pass', 'fail', 'ink', 'ground'] as const;
type Inks = Record<(typeof INK_NAMES)[number], string>;

const TAU = Math.PI * 2;
/** Where each check's ring sits, and the label inside them, as shares of the radius */
const RINGS = [0.88, 0.71, 0.54, 0.37];
const LABEL = 0.23;
/** Where results come from and get thrown back to */
const OUTSIDE = 1.16;
/** Turn between one ring and the next */
const TURN = 1.25;
/** Turns in the groove, and points in each */
const GROOVES = 24;
const POINTS = 420;
/** Seconds per rotation, near enough 33⅓ rpm to look right */
const SPIN = 1.8;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${alpha})`;

/** How far a needle is from the middle after `depth` rings, with a pause at each. */
function reach(depth: number) {
  const stops = [OUTSIDE, ...RINGS, 0];
  const i = Math.min(Math.floor(depth), stops.length - 2);
  return mix(stops[i], stops[i + 1], ease(depth - i));
}

/** The song's loudness at each turn of the groove, the same every time for the same title. */
function loudness(title: string) {
  const seed = [...title].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return (turn: number) => {
    const beat = Math.abs(Math.sin(turn * 7.3 + seed)) ** 1.5;
    const phrase = 0.55 + 0.45 * Math.sin(turn * 0.9 + seed);
    return 0.12 + 0.88 * beat * phrase;
  };
}

export function record(view: CanvasView, loop: SearchLoop, still: boolean) {
  const { ctx } = view;
  let turned = 0;

  return (seconds: number, inks: Inks) => {
    if (view.w === 0) return;
    const { step } = loop;
    const { kind, passes, search, index } = step;
    // With reduced motion every step shows its ending
    const progress = still ? 1 : loop.progress;
    if (!still) turned = (turned + (seconds / SPIN) * TAU) % TAU;

    const x = view.w / 2;
    const y = view.h / 2;
    const size = Math.min(view.w, view.h) / 2 / (OUTSIDE + 0.06);
    const real = kind !== 'want' && !search.found[index].stops;

    const circle = (r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, r * size, 0, TAU);
    };
    const at = (r: number, angle: number) => ({
      x: x + Math.cos(angle) * r * size,
      y: y + Math.sin(angle) * r * size,
    });
    const dot = (p: { x: number; y: number }, r: number, fill: string) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
    };

    ctx.clearRect(0, 0, view.w, view.h);
    ctx.lineCap = 'round';

    // The blank, with the light a record catches as it turns
    circle(1);
    ctx.fillStyle = rgba(inks.ink, 0.045);
    ctx.fill();
    ctx.strokeStyle = rgba(inks.ink, 0.25);
    ctx.lineWidth = 1;
    ctx.stroke();
    const shine = ctx.createConicGradient(turned * 0.12 - 0.6, x, y);
    for (const start of [0, 0.5]) {
      shine.addColorStop(start, rgba(inks.ink, 0));
      shine.addColorStop(start + 0.07, rgba(inks.ink, 0.11));
      shine.addColorStop(start + 0.14, rgba(inks.ink, 0));
    }
    shine.addColorStop(1, rgba(inks.ink, 0));
    circle(1);
    ctx.fillStyle = shine;
    ctx.fill();

    // The groove, cut from the rim inward as the song downloads
    const cut = kind === 'play' ? 1 : kind === 'cut' ? progress : 0;
    if (cut > 0) {
      const loud = loudness(search.wanted.title);
      const total = Math.floor(GROOVES * POINTS * cut);
      const gap = (0.96 - LABEL - 0.03) / GROOVES;
      ctx.beginPath();
      let head = { x, y };
      for (let i = 0; i <= total; i++) {
        const turn = i / POINTS;
        const wave = Math.sin(i * 0.61) * loud(turn) * gap * 0.62;
        head = at(0.96 - turn * gap + wave, turn * TAU + turned);
        if (i === 0) ctx.moveTo(head.x, head.y);
        else ctx.lineTo(head.x, head.y);
      }
      ctx.strokeStyle = rgba(inks.pass, 0.75);
      ctx.lineWidth = 0.8;
      ctx.stroke();
      if (cut < 1) {
        dot(head, 7, rgba(inks.pass, 0.25));
        dot(head, 2.6, rgba(inks.ink, 1));
      }
    }

    // How many rings the result has reached, and whether the last one threw it
    const depth =
      kind === 'want' ? 0 : kind === 'try' ? progress * (passes + 1) : passes + (real ? 1 : 0);
    const thrown = kind === 'verdict' && !real;

    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // The checks are over once the song is being cut
    ctx.globalAlpha = kind === 'cut' ? 1 - ease(progress / 0.25) : kind === 'play' ? 0 : 1;
    CHECKS.forEach((check, i) => {
      const failed = thrown && i === passes;
      const passed = !failed && depth > i + 1 - 0.05 && i < passes;
      const flash = failed ? 1 - ease(progress / 0.9) : 0;
      const ink = failed ? inks.fail : passed ? inks.pass : inks.ink;
      const faded = thrown && passed ? 1 - ease((progress - 0.4) / 0.5) : 1;
      circle(RINGS[i]);
      ctx.strokeStyle = rgba(ink, failed ? 0.95 : passed ? mix(0.22, 0.9, faded) : 0.22);
      ctx.lineWidth = failed ? 1.6 + flash * 3 : passed ? 1.6 : 1;
      ctx.stroke();

      const top = y - RINGS[i] * size;
      ctx.strokeStyle = rgba(inks.ground, 1);
      ctx.lineWidth = 5;
      ctx.strokeText(check, x, top);
      ctx.fillStyle = rgba(ink, failed || passed ? 1 : 0.6);
      ctx.fillText(check, x, top);
    });

    ctx.globalAlpha = 1;

    // The paper label fills in once the song is home
    const home = real && kind !== 'try' ? (kind === 'verdict' ? ease(progress / 0.3) : 1) : 0;
    circle(LABEL);
    ctx.fillStyle = rgba(inks.ground, 1);
    ctx.fill();
    ctx.fillStyle = rgba(inks.pass, 0.9 * home);
    ctx.fill();
    ctx.strokeStyle = rgba(home > 0 ? inks.pass : inks.ink, 0.35);
    ctx.lineWidth = 1;
    ctx.stroke();
    if (home > 0) {
      // A mark on the label, so it can be seen turning
      ctx.beginPath();
      ctx.arc(x, y, LABEL * 0.68 * size, turned, turned + 1.5);
      ctx.strokeStyle = rgba(inks.ground, 0.7 * home);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    dot({ x, y }, 2.5, rgba(home > 0.5 ? inks.ground : inks.ink, 0.8));

    if (kind === 'verdict' && real && progress < 1) {
      circle(LABEL + progress * 0.9);
      ctx.strokeStyle = rgba(inks.pass, 0.7 * (1 - progress));
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // The needle and the path behind it
    const angle = (d: number) => -0.75 + d * TURN;
    if (kind === 'try') {
      const tail = Math.max(0, depth - 1.1);
      for (let i = 0; i < 36; i++) {
        const [a, b] = [mix(tail, depth, i / 36), mix(tail, depth, (i + 1) / 36)];
        const [from, to] = [at(reach(a), angle(a)), at(reach(b), angle(b))];
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = rgba(inks.ink, 0.6 * (i / 36));
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      dot(at(reach(depth), angle(depth)), 4, rgba(inks.ink, 1));
    } else if (thrown) {
      // Off the ring it failed and over the rim
      const out = clamp(progress / 0.4);
      const from = RINGS[passes];
      const swing = angle(passes + 1) + out * 0.9;
      const p = at(mix(from, OUTSIDE + 0.05, 1 - (1 - out) ** 2), swing);
      dot(p, 4, rgba(inks.fail, 1 - ease((progress - 0.25) / 0.15)));
    }
  };
}
