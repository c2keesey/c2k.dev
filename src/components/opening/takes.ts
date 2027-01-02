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

/** Nobody gets to see a picture that is gone sooner than this, ms after the page was asked for */
export const LEAST: Record<Take, number> = { swell: 1200, print: 1500, shore: 1700, line: 2000 };
