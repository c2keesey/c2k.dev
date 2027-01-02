import type { Opening, Water } from './opening';
import { createLine } from './line/line';
import { createPrint } from './print/print';
import { createShore } from './shore/shore';
import { createSwell } from './swell/swell';

/** Each take on the opening, by the folder it is in */
export const TAKES: Record<Take, (el: HTMLElement, water: Water, reveal: () => void, come: () => void) => Opening> = {
  swell: createSwell,
  print: createPrint,
  shore: createShore,
  line: createLine,
};
export type Take = 'swell' | 'print' | 'shore' | 'line';

/** Nobody gets to see a picture that is gone sooner than this, ms after it came up */
export const LEAST: Record<Take, number> = { swell: 1200, print: 1200, shore: 1300, line: 1900 };
