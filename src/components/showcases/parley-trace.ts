import type { CanvasView } from '@/hooks/use-canvas';
import { PEAKS_PER_SECOND } from './parley-clips';
import { GAP, type Block, type ParleyLoop, type Speaker } from './parley-engine';

// Everything Parley makes audible, on one line. Agents stand above it, you hang
// below it, and the line at the playhead is now: said to the left, waiting to
// the right.

const BAR = 3;
/** Where "now" sits, as a share of the width */
const NOW = 0.4;
/** Where the line sits, as a share of the height */
const AXIS = 0.6;
const LABEL = 14;

export type Inks = Record<Speaker, string> & { line: string };

/** The colors live in CSS, so they follow the theme. */
export function readInks(el: HTMLElement): Inks {
  const css = getComputedStyle(el);
  const ink = (name: string) => css.getPropertyValue(`--${name}`).trim();
  return {
    checkout: ink('checkout'),
    search: ink('search'),
    docs: ink('docs'),
    you: ink('you'),
    line: ink('you'),
  };
}

export function drawTrace(
  { ctx, w, h }: CanvasView,
  loop: ParleyLoop,
  inks: Inks,
  still: boolean,
) {
  const speed = BAR * PEAKS_PER_SECOND;
  const axis = Math.round(h * AXIS);
  // With reduced motion the tape stays put, a page at a time, and "now" moves
  const page = (w * 0.6) / speed;
  const now = still ? w * 0.1 + (loop.tape % page) * speed : w * NOW;
  const x = (tape: number) => now + (tape - loop.tape) * speed;

  ctx.clearRect(0, 0, w, h);

  /** The part of a block between two offsets, its `from` standing at `at`. */
  const bars = (block: Block, from: number, to: number, at: number, alpha: number, grow = 1) => {
    const up = block.speaker !== 'you';
    const reach = (up ? axis - LABEL - 4 : h - axis - LABEL - 2) * grow;
    ctx.fillStyle = `rgba(${inks[block.speaker]}, ${alpha})`;
    for (const { clip, at: start } of block.parts) {
      for (let i = 0; i < clip.peaks.length; i++) {
        const t = start + i / PEAKS_PER_SECOND;
        if (t < from || t >= to) continue;
        const left = x(at + t - from);
        if (left < -BAR || left > w) continue;
        const size = Math.max(1.5, (parseInt(clip.peaks[i], 36) / 35) * reach);
        ctx.fillRect(left, up ? axis - 2 - size : axis + 2, BAR - 1, size);
      }
    }
  };
  const label = (block: Block, at: number, alpha: number) => {
    ctx.fillStyle = `rgba(${inks[block.speaker]}, ${alpha})`;
    ctx.fillText(block.speaker, x(at), block.speaker === 'you' ? h - 3 : LABEL - 4);
  };

  ctx.font = '600 10px "JetBrains Mono", monospace';

  ctx.fillStyle = `rgba(${inks.line}, 0.14)`;
  ctx.fillRect(0, axis - 0.5, w, 1);

  for (const { block, from, to, at } of loop.said) {
    bars(block, from, to, at, 0.95);
    if (from === 0) label(block, at, 0.9);
  }

  const { live } = loop;
  if (live && live.block.speaker !== 'you') {
    bars(live.block, live.offset, live.block.length, loop.tape, 0.38);
  }
  let at = loop.tape + loop.lead;
  for (const { block, from, landed } of loop.queue) {
    const grow = still ? 1 : 1 - (1 - Math.min(1, (loop.clock - landed) / 0.45)) ** 3;
    bars(block, from, block.length, at, 0.38, grow);
    label(block, at, 0.6 * grow);
    at += block.length - from + GAP;
  }

  ctx.fillStyle = `rgba(${inks.line}, 0.55)`;
  ctx.fillRect(Math.round(now) - 0.5, LABEL + 2, 1, h - LABEL - 2);
}
