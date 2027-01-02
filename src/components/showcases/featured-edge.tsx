import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { stillness } from './demo-kit';

// Light on a featured card's own edge, drawn from what its demo is doing. Inside a card in the
// phone's stack it is that card's edge, since the showcase has none of its own there.

interface Point {
  x: number;
  y: number;
}

/** Between two places the edge is measured at, px */
const STEP = 5;
/** From the card's edge to the middle of the line */
const INSET = 0.75;

/** The edge as a line to draw on. Places on it are in pixels, clockwise from the top left. */
export class Edge {
  w = 0;
  h = 0;
  length = 0;
  /** Canvas pixels to one of the page's */
  scale = 1;
  private points: Point[] = [];

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly card: HTMLElement,
  ) {}

  resize(w: number, h: number, radius: number) {
    this.w = w;
    this.h = h;
    const r = Math.max(0, radius - INSET);
    const [x0, y0, x1, y1] = [INSET, INSET, w - INSET, h - INSET];
    const [across, down, bend] = [x1 - x0 - 2 * r, y1 - y0 - 2 * r, (Math.PI / 2) * r];
    const arc = (x: number, y: number, from: number, s: number): Point => {
      const a = from + s / (r || 1);
      return { x: x + r * Math.cos(a), y: y + r * Math.sin(a) };
    };
    const { PI } = Math;
    const runs: [length: number, at: (s: number) => Point][] = [
      [across, (s) => ({ x: x0 + r + s, y: y0 })],
      [bend, (s) => arc(x1 - r, y0 + r, -PI / 2, s)],
      [down, (s) => ({ x: x1, y: y0 + r + s })],
      [bend, (s) => arc(x1 - r, y1 - r, 0, s)],
      [across, (s) => ({ x: x1 - r - s, y: y1 })],
      [bend, (s) => arc(x0 + r, y1 - r, PI / 2, s)],
      [down, (s) => ({ x: x0, y: y1 - r - s })],
      [bend, (s) => arc(x0 + r, y0 + r, PI, s)],
    ];
    this.length = runs.reduce((sum, [length]) => sum + length, 0);
    const count = Math.round(this.length / STEP);
    this.points = Array.from({ length: count }, (_, i) => {
      let s = (i / count) * this.length;
      for (const [length, at] of runs) {
        if (s <= length) return at(s);
        s -= length;
      }
      return runs[0][1](0);
    });
  }

  at(s: number): Point {
    const { points } = this;
    const i = (((s / this.length) % 1) + 1) % 1 * points.length;
    const [a, b] = [points[Math.floor(i) % points.length], points[(Math.floor(i) + 1) % points.length]];
    const t = i % 1;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** Where a line from the middle of the card leaves it, in degrees clockwise from three o'clock. */
  toward(degrees: number): number {
    const a = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const reach = Math.min(this.w / 2 / Math.abs(cos || 1e-9), this.h / 2 / Math.abs(sin || 1e-9));
    return this.nearest({ x: this.w / 2 + cos * reach, y: this.h / 2 + sin * reach });
  }

  /** The place on the edge closest to a point. */
  nearest({ x, y }: Point): number {
    const { points } = this;
    let best = 0;
    let least = Infinity;
    points.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < least) [best, least] = [i, d];
    });
    // Between that one and its neighbours, so what moves along the edge moves smoothly
    const [a, b] = [points.at(best - 1)!, points[(best + 1) % points.length]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
    return ((best - 1 + 2 * Math.max(0, Math.min(1, t))) / points.length) * this.length;
  }

  /** How far apart two places are, the short way round. */
  between(a: number, b: number): number {
    const d = Math.abs(a - b) % this.length;
    return Math.min(d, this.length - d);
  }

  /** On a whole canvas pixel along a straight side, so two pieces meet there without a seam. */
  private joint(s: number): Point {
    const { x, y } = this.at(s);
    const snap = (v: number) => Math.round(v * this.scale) / this.scale;
    if (y === INSET || y === this.h - INSET) return { x: snap(x), y };
    if (x === INSET || x === this.w - INSET) return { x, y: snap(y) };
    return { x, y };
  }

  /** Draw from one place to another, asking for the paint and width of each short piece. */
  stroke(from: number, to: number, paint: (s: number) => [color: string, width: number] | null) {
    const { ctx } = this;
    const count = Math.max(1, Math.ceil((to - from) / STEP));
    const piece = (to - from) / count;
    ctx.lineCap = 'butt';
    let a = this.joint(from);
    for (let i = 0; i < count; i++) {
      const s = from + i * piece;
      const b = this.joint(s + piece);
      const look = paint(s + piece / 2);
      if (look) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        [ctx.strokeStyle, ctx.lineWidth] = look;
        ctx.stroke();
      }
      a = b;
    }
  }

  /** Light falling from the edge into the card. */
  glow(s: number, rgb: string, radius: number, alpha: number) {
    const { ctx } = this;
    const { x, y } = this.at(s);
    const paint = ctx.createRadialGradient(x, y, 0, x, y, radius);
    paint.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    paint.addColorStop(0.4, `rgba(${rgb}, ${alpha * 0.35})`);
    paint.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = paint;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
}

export interface EdgeArt {
  /** Once per frame. `fresh` means the canvas is blank or the theme has turned. */
  draw: (seconds: number, fresh: boolean) => void;
  /** After the card has changed size */
  place?: () => void;
}

/** Goes in a shell's `backdrop`. `setup` also gets an element inside the shell, for its colors. */
export function EdgeLight({ setup }: { setup: (edge: Edge, shell: Element, still: boolean) => EdgeArt }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [card, setCard] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const el = anchor.current!;
    setCard(el.closest<HTMLElement>('[data-slot=project-card]') ?? el.closest<HTMLElement>('[data-slot=card]'));
  }, []);

  useEffect(() => {
    if (!card) return;
    const el = canvas.current!;
    const edge = new Edge(el.getContext('2d')!, card);
    const art = setup(edge, anchor.current!, stillness());
    let fresh = true;
    let last: number | undefined;

    const fit = () => {
      const { clientWidth: w, clientHeight: h } = card;
      if (!w || !h) return;
      // The dialog is zoomed, and so are its pixels
      const scale = (window.devicePixelRatio || 1) * (card.getBoundingClientRect().width / card.offsetWidth || 1);
      el.width = Math.round(w * scale);
      el.height = Math.round(h * scale);
      edge.ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const css = getComputedStyle(card);
      edge.scale = scale;
      edge.resize(w, h, parseFloat(css.borderTopLeftRadius) - parseFloat(css.borderTopWidth));
      art.place?.();
      // Sizing a canvas blanks it, and this runs after the frame was drawn
      art.draw(0, true);
    };
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(card);
    const theme = new MutationObserver(() => (fresh = true));
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });

    let frame = requestAnimationFrame(function loop(time) {
      // A long gap means the page was in the background
      const seconds = Math.min((time - (last ?? time)) / 1000, 0.1);
      last = time;
      if (edge.length) art.draw(seconds, fresh);
      fresh = false;
      frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      theme.disconnect();
    };
  }, [card]);

  return (
    <>
      <span ref={anchor} hidden />
      {card &&
        createPortal(
          <canvas
            ref={canvas}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full"
          />,
          card,
        )}
    </>
  );
}

/** On paper, light is ink: nothing glows there. */
export const onPaper = () => document.documentElement.dataset.theme === 'warm';
