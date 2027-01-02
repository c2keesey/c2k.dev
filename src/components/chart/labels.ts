import { scrambleDrawn } from '@/lib/scramble';
import { ageOf, TRAVEL, type Swell } from '@/lib/voyage';
import { readField, readTime } from './field';
import { toPage, type Rect } from './frame';
import { overlaps, type Layout } from './swell-chart';

/** Labels for any one name, and in all */
const MOST = 2;
const ALL = 14;

/** Columns to put them in, kilometers north of Ocean Beach, best first */
const COLUMNS = [-4, 2.5, -10.5, 8.5, -17, 14, -23.5, 19];

/** How far down a column of the map the front that has come this far is */
function meet({ frame, field }: Layout, time: number, x: number): number {
  let lo = 0;
  let hi = frame.y;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (readTime(field, x, mid) < time) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Names the swells, each along its own line. A label rides in on its line, and changes columns
 * only when something gets in the way.
 */
export function createLabels(g: SVGGElement, layout: Layout, swells: Swell[]) {
  const { frame, blocks, print } = layout;
  const read = (x: number, y: number) => readField(layout.field, x, y);
  const taken = [
    ...blocks.map((b) => ({ x: b.x - 14, y: b.y - 8, w: b.w + 28, h: b.h + 16 })),
    ...print,
  ];
  const columns = COLUMNS.map((n) => toPage(frame, 0, n * 100)[0]);
  // Big swells have first call on the room
  const named = swells
    .filter((s) => s.repo !== null)
    .sort((a, b) => b.commits - a.commits)
    .map((swell) => {
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('text-anchor', 'middle');
      text.textContent = swell.repo;
      text.style.opacity = '0';
      /** Room it needs along its line, either side of the middle */
      const reach = swell.repo!.length * 3 + 8;
      return { swell, text, reach, column: undefined as number | undefined, shown: false };
    });
  g.replaceChildren(...named.map(({ text }) => text));

  // Where a label would go, or null if it does not fit there
  const fit = (time: number, x: number, reach: number, placed: Rect[]) => {
    const y = meet(layout, time, x);
    const [t, depth] = read(x, y);
    if (Math.abs(t - time) > 0.01 || depth < 2) return null;
    const e = 24;
    const gx = read(x + e, y)[0] - read(x - e, y)[0];
    const gy = read(x, y + e)[0] - read(x, y - e)[0];
    let turn = (Math.atan2(gx, -gy) * 180) / Math.PI;
    if (turn > 90) turn -= 180;
    if (turn < -90) turn += 180;
    const w = reach * Math.abs(Math.cos((turn * Math.PI) / 180)) + 10;
    const h = reach * Math.abs(Math.sin((turn * Math.PI) / 180)) + 10;
    const box = { x: x - w, y: y - h, w: 2 * w, h: 2 * h };
    if (box.x < 0 || box.y < 0 || box.x + box.w > frame.w || box.y + box.h > frame.h) return null;
    if ([...taken, ...placed].some((r) => overlaps(r, box))) return null;
    return { box, move: `translate(${x} ${y}) rotate(${turn}) translate(0 -6)` };
  };

  return (now: number, front: number) => {
    const placed: Rect[] = [];
    const count = new Map<string | null, number>();
    // Labels already up have first call on the room
    for (const label of [...named.filter((l) => l.shown), ...named.filter((l) => !l.shown)]) {
      const { swell, text, reach, column } = label;
      const time = ageOf(swell.at, now) / TRAVEL;
      const used = count.get(swell.repo) ?? 0;
      let spot: ReturnType<typeof fit> = null;
      if (time > 0.05 && time < 0.95 && used < MOST && placed.length < ALL) {
        for (const x of column === undefined ? columns : [column, ...columns]) {
          spot = fit(time, x, reach, placed);
          if (!spot) continue;
          // Only while it is out of sight can it change columns without a jump
          if (label.shown && x !== column) spot = null;
          else label.column = x;
          break;
        }
      }
      if (spot) {
        placed.push(spot.box);
        count.set(swell.repo, used + 1);
        text.setAttribute('transform', spot.move);
      }
      // One that is not in yet keeps its room, or those already in would take it all
      const shown = spot !== null && time < front - 0.1;
      if (label.shown !== shown) {
        label.shown = shown;
        text.style.opacity = shown ? '1' : '0';
        // As it comes in with the first of them, it decodes like everything else
        if (shown && front < Infinity) scrambleDrawn(text, swell.repo!);
      }
    }
  };
}
