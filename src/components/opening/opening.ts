import type { Field } from '@/components/chart/field';
import type { Swell } from '@/lib/voyage';
import { LEAST, TAKES, type Take } from './takes';

/**
 * What the page opens on while the rest of it loads, and the way from there to the map. There is
 * more than one take on it: each is a folder here, with what the page is served with (`.astro`)
 * and what takes it to the map once that is ready (`.ts`). This file is what they share.
 */

/** Longest to wait for the name's type, and for anything at all, ms after the page was asked for */
const TYPE = 3000;
const ALL = 5000;
/** The longest a frame counts for. After a stall everything carries on from where it was. */
const FRAME = 90;

/** What the water is drawn through as the camera pulls back */
export interface Lens {
  /** The spot that holds still, on the map */
  x: number;
  y: number;
  zoom: number;
  /** 1 for how the swell looks in the first take's close-up, 0 for how it looks on the map */
  close: number;
  /** How far the map's own lines have come up */
  shown: number;
  /** The window, on the map */
  pane: { x: number; y: number; w: number; h: number };
}

/** The map, for a take to find its way to */
export interface Water {
  port: HTMLElement;
  field: Field;
  /** The swells drawn on it, oldest first */
  swells: Swell[];
  /** How far along each of them is right now, as shares of the trip to the beach */
  lines: () => number[];
}

export interface Opening {
  /** Move everything to where it is by now. Null once it is over. */
  step: () => Lens | null;
  /** Be done with it at once */
  stop: () => void;
  /** The sea is empty until the take has the swells come in from the west (`come`) */
  empty?: boolean;
}

const page = () => document.documentElement;
export const cover = () => document.getElementById('opening');

/** Whether the page is still on its opening picture, or on the way out of it */
export const isOpening = () => typeof document !== 'undefined' && 'loading' in page().dataset;

/** Whether C2K is on its way to the name, which then has to do without its first letters */
export const isLanding = () => 'landing' in page().dataset;

/** The opening picture gives up by itself if it is left too long */
const isCovered = () => isOpening() && getComputedStyle(cover()!).visibility !== 'hidden';

const take = () => page().dataset.take as Take;

/** Whether there is nothing left worth waiting for. `filled`: the commits and the project web are in, and the way into it is ready. */
export function isReady(filled: boolean): boolean {
  const now = performance.now();
  const typed = now > TYPE || [...document.fonts].some((f) => f.family.includes('Satoshi') && f.status === 'loaded');
  const { drawn = 0, held = 0 } = page().dataset;
  const seen = Math.max(Number(drawn) + LEAST[take()], Number(held));
  return now > Math.max(ALL, seen) || (now > seen && filled && typed);
}

/** Take the opening picture away without the way to the map */
export function dismiss() {
  if (!isOpening()) return;
  delete page().dataset.loading;
  const el = cover()!;
  el.style.display = 'block';
  el.style.pointerEvents = 'none';
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out', fill: 'forwards' }).onfinish = () => {
    painter()?.terminate();
    el.remove();
  };
}

/** Null if there is no opening picture to start from */
export function createOpening(water: Water, reveal: () => void, come: () => void): Opening | null {
  const el = cover();
  // One whose drawing never came up has nothing to go on from
  if (!el || !isCovered() || 'plain' in el.dataset) {
    dismiss();
    return null;
  }
  return TAKES[take()](el, water, reveal, come);
}

declare global {
  interface Window {
    /** Draws the opening picture, off the main thread (boot.ts) */
    openingPainter?: Worker;
  }
}
export const painter = () => window.openingPainter;

// ── For the takes ──

export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Gets going gently and takes its time to stop */
export const pull = (t: number) => t ** 2.1 / (t ** 2.1 + (1 - t) ** 2.9);

/** ms since the first time it was asked, less any stalls */
export function stopwatch() {
  let ms = 0;
  let last = 0;
  return () => {
    const now = performance.now();
    ms += Math.min(FRAME, now - (last || now));
    last = now;
    return ms;
  };
}

/** The closest a sheet of the map is ever put, to go on from there unseen */
const FURTHEST = 14;
/** Only these take the camera's zoom as pictures. The canvas is drawn through the lens. */
const SHEETS = '[data-sheet=chart] > svg, [data-sheet=content], [data-sheet=marks]';

/** The opening picture over the map: when one gives way to the other, and the map's sheets as they come up */
export function createScene(el: HTMLElement, port: HTMLElement, reveal: () => void) {
  const sheets = [...port.querySelectorAll<HTMLElement>(SHEETS)].map((sheet) => ({
    sheet,
    kind: sheet.querySelector('use') ? ('land' as const) : ('print' as const),
    // The names on the swells would be all over the place, and the land is a blur close up
    from: sheet.querySelector('[data-slot=swell-names]') ? 1.25 : sheet.querySelector('use') ? 5 : 2.6,
  }));
  let revealed = false;
  /** The map's own things come up, and its text starts to decode */
  const show = (landing = false) => {
    if (revealed) return;
    revealed = true;
    if (landing) page().dataset.landing = '';
    delete page().dataset.loading;
    reveal();
    el.style.display = 'block';
    el.style.pointerEvents = 'none';
  };
  return {
    show,
    /** From here on the map shows through, with nothing on it yet */
    uncover() {
      if (!isOpening() || page().dataset.loading === 'out') return;
      el.style.background = 'none';
      page().dataset.loading = 'out';
    },
    /** Put the map's sheets where the camera has them. `x` and `y` is the spot on the map that holds still. They come up as it gets near, unless told how far. */
    move(x: number, y: number, zoom: number, shown?: (kind: 'land' | 'print') => number | undefined) {
      for (const { sheet, from, kind } of sheets) {
        const opacity = shown?.(kind) ?? 1 - smooth(1, from, zoom);
        const { style } = sheet;
        // What came up slowly when it was drawn would trail behind the camera
        style.transition = 'none';
        style.willChange = 'transform, opacity';
        // Never quite gone, so that its picture is made before it is this big, and never quite
        // solid until it stops (see `move` in use-zoom.ts)
        style.opacity = String(Math.max(0.001, Math.min(0.999, opacity)));
        style.transformOrigin = `${x}px ${y}px`;
        // Further in there is nothing of it to be seen, and the browser would choke on the size
        style.transform = `scale(${Math.min(zoom, FURTHEST)})`;
      }
    },
    /** Over: leave the map as it was */
    end() {
      show();
      for (const { sheet } of sheets)
        for (const key of ['transition', 'willChange', 'opacity', 'transformOrigin', 'transform'] as const) sheet.style[key] = '';
      painter()?.terminate();
      el.remove();
      delete page().dataset.landing;
    },
  };
}
