import { frameOf, toPage } from '@/components/chart/frame';
import { clamp, createScene, painter, smooth, stopwatch, type Opening, type Water } from '../opening';
import { GONE, type Order } from './paint';

/**
 * From one line to the map. The line is pulled out of C2K and lies down as the coast, the land
 * fills in under it, and the week's swells come in from the west.
 */

/** When things happen, ms from the start */
const LAND = [950, 1750];
const PRINT = [1400, 2200];
const SWELLS = 900;
const NAME = 1450;
/** The camera comes up a little as it does */
const PULL = [0, 2300];
const CLOSE = 1.5;

/** Every this many px */
const APART = 1.5;
/** Anything with fewer points than this is an island */
const ISLAND = 1000;
/** Where the coast turns in by more than this it is a strait, and the line goes over it, px */
const STRAIT = 60;

/** How far down the window the coast is, all the way across. The page has the coast in it already (index.astro). */
function findCoast(port: HTMLElement): { coast: Float32Array; from: number } {
  const sheet = port.firstElementChild as HTMLElement;
  const frame = frameOf(sheet.offsetWidth, sheet.offsetHeight);
  const { left, top } = port.getBoundingClientRect();
  const from = -60;
  const coast = new Float32Array(Math.ceil((port.clientWidth + 120) / APART)).fill(Infinity);
  for (const piece of document.getElementById('coast')!.getAttribute('d')!.split('M').slice(1)) {
    const steps = piece.match(/-?[\d.]+/g)!.map(Number);
    if (steps.length < 2 * ISLAND) continue;
    let [e, n] = [0, 0];
    let last: [number, number] | null = null;
    for (let i = 0; i < steps.length; i += 2) {
      const [x, y] = toPage(frame, (e += steps[i]), (n += steps[i + 1]));
      const at: [number, number] = [(x - port.scrollLeft + left - from) / APART, y - port.scrollTop + top];
      if (last) {
        const [a, b] = last[0] < at[0] ? [last, at] : [at, last];
        for (let c = Math.max(0, Math.ceil(a[0])); c <= Math.min(coast.length - 1, b[0]); c++)
          coast[c] = Math.min(coast[c], b[0] === a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (c - a[0])) / (b[0] - a[0]));
      }
      last = at;
    }
  }
  // Straight over the Gate
  let shore = -1;
  for (let c = 0; c < coast.length; c++) {
    if (!Number.isFinite(coast[c]) || (shore >= 0 && coast[c] - coast[shore] > STRAIT && coast.subarray(c, c + 400).some((y) => y - coast[shore] < STRAIT))) continue;
    for (let k = shore + 1; k < c; k++) coast[k] = shore < 0 ? coast[c] : coast[shore] + ((coast[c] - coast[shore]) * (k - shore)) / (c - shore);
    shore = c;
  }
  for (let k = shore + 1; k < coast.length; k++) coast[k] = shore < 0 ? port.clientHeight : coast[shore];
  return { coast, from };
}

export function createLine(el: HTMLElement, { port }: Water, reveal: () => void, come: () => void): Opening {
  const box = el.getBoundingClientRect();
  const corner = port.getBoundingClientRect();
  const tell = (order: Order) => painter()?.postMessage(order);
  const shore = findCoast(port);
  tell({ ...shore, apart: APART });
  /** What holds still as the camera comes up, in the window: on the coast, where the name is */
  const hold = [box.width * 0.4, shore.coast[Math.round((box.width * 0.4 - shore.from) / APART)]];
  const [x, y] = [hold[0] - corner.x + port.scrollLeft, hold[1] - corner.y + port.scrollTop];

  const scene = createScene(el, port, reveal);
  const clock = stopwatch();
  let coming = false;
  return {
    empty: true,
    stop: scene.end,
    step() {
      const ms = clock();
      scene.uncover();
      const zoom = CLOSE ** (1 - clamp((ms - PULL[0]) / (PULL[1] - PULL[0]))) ** 2.4;
      tell({ ms, zoom, x: hold[0], y: hold[1] });
      scene.move(x, y, zoom, (sheet) => smooth(...((sheet === 'land' ? LAND : PRINT) as [number, number]), ms));
      el.style.opacity = String(1 - smooth(GONE[0], GONE[1], ms));
      if (ms > NAME) scene.show();
      if (ms > SWELLS && !coming) {
        coming = true;
        come();
      }
      if (ms >= GONE[1]) {
        scene.end();
        return null;
      }
      return {
        x, y, zoom, close: 0, shown: 1,
        pane: { x: port.scrollLeft - corner.x, y: port.scrollTop - corner.y, w: box.width, h: box.height },
      };
    },
  };
}
