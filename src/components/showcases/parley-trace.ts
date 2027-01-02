import type { CanvasView } from '@/hooks/use-canvas';
import { PEAKS_PER_SECOND } from './parley-clips';
import type { ParleyLoop, Speaker } from './parley-engine';

// The conversation on one line, like a tape that is being recorded. Claude stands above it, you
// hang below it, and what is being said now is at the right.

const BAR = 3;
/** Where "now" sits, as a share of the width */
const NOW = 0.72;
/** Where the line sits, as a share of the height */
const AXIS = 0.5;
const LABEL = 14;

export type Inks = Record<Speaker, string>;

/** The colors live in CSS, so they follow the theme. */
export function readInks(el: HTMLElement): Inks {
  const css = getComputedStyle(el);
  const ink = (name: string) => css.getPropertyValue(`--${name}`).trim();
  return { claude: ink('claude'), you: ink('you') };
}

export function drawTrace({ ctx, w, h }: CanvasView, loop: ParleyLoop, inks: Inks, still: boolean) {
  const speed = BAR * PEAKS_PER_SECOND;
  const axis = Math.round(h * AXIS);
  // With reduced motion the tape stays put, a page at a time, and "now" moves
  const page = (w * 0.8) / speed;
  const now = still ? w * 0.1 + (loop.tape % page) * speed : w * NOW;

  ctx.clearRect(0, 0, w, h);
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillStyle = `rgba(${inks.you}, 0.14)`;
  ctx.fillRect(0, axis - 0.5, w, 1);

  for (const { line, at, to } of loop.said) {
    const up = line.speaker === 'claude';
    const reach = (up ? axis : h - axis) - LABEL - 4;
    const left = now + (at - loop.tape) * speed;
    ctx.fillStyle = `rgba(${inks[line.speaker]}, 0.95)`;
    const { peaks } = line.clip;
    for (let i = 0; i < peaks.length && i / PEAKS_PER_SECOND < to; i++) {
      const x = left + i * BAR;
      if (x < -BAR) continue;
      // A bar grows as it is said
      const grown = Math.min(1, (to - i / PEAKS_PER_SECOND) / 0.12);
      const size = Math.max(1.5, (parseInt(peaks[i], 36) / 35) * reach * grown);
      ctx.fillRect(x, up ? axis - 2 - size : axis + 2, BAR - 1, size);
    }
    // "Send it" follows your message, which is labelled already
    if (line.clip.length > 0.5) ctx.fillText(line.speaker, left, up ? LABEL - 4 : h - 3);
  }

  ctx.fillStyle = `rgba(${inks.you}, 0.4)`;
  ctx.fillRect(Math.round(now) - 0.5, LABEL + 2, 1, h - 2 * LABEL - 4);
}
