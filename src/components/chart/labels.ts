import { ageOf, TRAVEL, type Swell } from '@/lib/voyage';
import { readField, readTime } from './field';
import { toPage, type Rect } from './frame';
import { overlaps, type Layout } from './swell-chart';

/** Labels for any one name, and in all */
const MOST = 2;
const ALL = 14;

/** Rows to put them in, kilometers north of Ocean Beach, best first */
const ROWS = [4, -6, 10, -2, 7, -10, -16, 14, -22];

/** Where the front that has come this far crosses a row of the map */
function meet({ frame, field }: Layout, time: number, y: number): number {
  let lo = 0;
  let hi = frame.x;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (readTime(field, mid, y) < time) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Names the swells, each along its own line. A label rides in on its line, and changes rows
 * only when something gets in the way.
 */
export function createLabels(g: SVGGElement, layout: Layout, swells: Swell[]) {
  const { frame, blocks, print } = layout;
  const read = (x: number, y: number) => readField(layout.field, x, y);
  const taken = [
    ...blocks.map((b) => ({ x: b.x - 14, y: b.y - 8, w: b.w + 28, h: b.h + 16 })),
    ...print,
  ];
  const rows = ROWS.map((n) => toPage(frame, 0, n * 100)[1]);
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
      return { swell, text, reach, row: undefined as number | undefined, shown: false };
    });
  g.replaceChildren(...named.map(({ text }) => text));

  // Where a label would go, or null if it does not fit there
  const fit = (time: number, y: number, reach: number, placed: Rect[]) => {
    const x = meet(layout, time, y);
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

  return (now: number) => {
    const placed: Rect[] = [];
    const count = new Map<string | null, number>();
    // Labels already up have first call on the room
    for (const label of [...named.filter((l) => l.shown), ...named.filter((l) => !l.shown)]) {
      const { swell, text, reach, row } = label;
      const time = ageOf(swell.at, now) / TRAVEL;
      const used = count.get(swell.repo) ?? 0;
      let spot: ReturnType<typeof fit> = null;
      if (time > 0.05 && time < 0.95 && used < MOST && placed.length < ALL) {
        for (const y of row === undefined ? rows : [row, ...rows]) {
          spot = fit(time, y, reach, placed);
          if (!spot) continue;
          // Only while it is out of sight can it change rows without a jump
          if (label.shown && y !== row) spot = null;
          else label.row = y;
          break;
        }
      }
      if (spot) {
        placed.push(spot.box);
        count.set(swell.repo, used + 1);
        text.setAttribute('transform', spot.move);
      }
      if (label.shown !== !!spot) {
        label.shown = !!spot;
        text.style.opacity = spot ? '1' : '0';
      }
    }
  };
}
