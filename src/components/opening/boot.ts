/**
 * Gets an opening picture going before any other script has loaded, and keeps it going while
 * they do: it is drawn in a worker, so nothing on the main thread can hold it up. The worker is
 * written into the page with the picture's code in it, since anything it had to fetch would come
 * too late. So a painter is one function that uses nothing from outside of itself.
 */

/** What a painter is told first. After that it gets whatever its take sends it. */
export interface Start {
  canvas: OffscreenCanvas;
  w: number;
  h: number;
  dpr: number;
  /** When the page was asked for, ms since 1970 */
  born: number;
  /** Someone who would rather nothing moved */
  still: boolean;
  warm: boolean;
  /** Colors from the theme, 0 to 1 */
  ink: Record<Color, [number, number, number]>;
}
export type Color = (typeof COLORS)[number];
const COLORS = ['background', 'swell-far', 'swell-mid', 'swell-near', 'chart-land', 'chart-coast', 'chart-shoal', 'text'] as const;

/** In the page, right after the canvas it is to draw on */
function start(take: string, paint: string, colors: readonly string[], most: number) {
  const root = document.documentElement;
  if (root.dataset.take !== take) return;
  const canvas = document.currentScript!.previousElementSibling as HTMLCanvasElement;
  const fail = () => document.getElementById('opening')?.setAttribute('data-plain', '');
  try {
    const style = getComputedStyle(root);
    const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const rgb = (name: string) => {
      dot.fillStyle = style.getPropertyValue(`--${name}`).trim();
      dot.clearRect(0, 0, 1, 1);
      dot.fillRect(0, 0, 1, 1);
      return [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
    };
    const [w, h] = [window.innerWidth, window.innerHeight];
    const worker = new Worker(URL.createObjectURL(new Blob([`(${paint})()`], { type: 'text/javascript' })));
    worker.onerror = fail;
    // One that says nothing for this long is not going to draw
    const late = setTimeout(fail, 2500);
    worker.onmessage = (e) => {
      clearTimeout(late);
      if (e.data === 'failed') fail();
      else root.dataset.drawn = String(Math.round(performance.now()));
    };
    const off = canvas.transferControlToOffscreen();
    worker.postMessage(
      {
        canvas: off, w, h,
        dpr: Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(most / (w * h))),
        born: performance.timeOrigin,
        still: matchMedia('(prefers-reduced-motion: reduce)').matches,
        warm: root.dataset.theme === 'warm',
        ink: Object.fromEntries(colors.map((name) => [name, rgb(name)])),
      },
      [off],
    );
    window.openingPainter = worker;
  } catch {
    fail();
  }
}

/** The script for a take. `most`: how many pixels it is drawn at, at the most. */
export const boot = (take: string, paint: () => void, most = 3_000_000) =>
  `(${start})(${JSON.stringify(take)},${JSON.stringify(String(paint))},${JSON.stringify(COLORS)},${most})`.replaceAll('</', '<\\/');
