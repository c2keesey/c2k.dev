import { TRAVEL, type Swell } from '@/lib/voyage';
import { readField } from './field';
import type { Rect } from './frame';
import { overlaps, type Layout } from './swell-chart';

/** Labels for any one name */
const MOST = 3;

/** Room a label needs along its line, either side of the middle */
const REACH = 50;

/**
 * Names the public repos' and MAIA's swells, each along its own line. A label keeps its
 * place on the line as the line comes in, and moves only when something gets in the way.
 */
export function createLabels(g: SVGGElement, { frame, field, blocks, print }: Layout, swells: Swell[]) {
  const named = swells.filter((s) => s.repo !== null);
  const taken = [
    ...blocks.map((b) => ({ x: b.x - 14, y: b.y - 8, w: b.w + 28, h: b.h + 16 })),
    ...print,
  ];
  const wide = frame.up === 'north';
  // Lanes the swell travels down, best first
  const lanes = [0.74, 0.3, 0.52, 0.86, 0.18, 0.63].map((k) => k * (wide ? frame.h : frame.w));
  const length = wide ? frame.x : frame.y;
  const lane = new Map<Swell, number>();
  const texts = named.map((s) => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('text-anchor', 'middle');
    text.textContent = `${s.repo} ×${s.commits}`;
    return text;
  });
  g.replaceChildren(...texts);

  const point = (along: number, across: number): [number, number] =>
    wide ? [along, across] : [across, along];

  /** Where a front that has come this far crosses a lane */
  const cross = (time: number, across: number) => {
    let lo = 0;
    let hi = length;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (readField(field, ...point(mid, across))[0] < time) lo = mid;
      else hi = mid;
    }
    return point(lo, across);
  };

  let drawn = 0;
  return (now: number) => {
    // A pixel of travel is about ten minutes
    if (Math.abs(now - drawn) < 10 * 60_000) return;
    drawn = now;
    const placed: Rect[] = [];
    const count = new Map<string | null, number>();
    named.forEach((s, i) => {
      const time = (now - s.at) / TRAVEL;
      const text = texts[i];
      text.style.display = 'none';
      const shown = count.get(s.repo) ?? 0;
      if (time < 0.04 || time > 0.96 || shown >= MOST) return;
      const known = lane.get(s);
      for (const across of known === undefined ? lanes : [known, ...lanes]) {
        const [x, y] = cross(time, across);
        const [t, depth] = readField(field, x, y);
        if (Math.abs(t - time) > 0.01 || depth < 2 || x < 14 || y < 14) continue;
        const e = 24;
        const gx = readField(field, x + e, y)[0] - readField(field, x - e, y)[0];
        const gy = readField(field, x, y + e)[0] - readField(field, x, y - e)[0];
        let turn = (Math.atan2(gx, -gy) * 180) / Math.PI;
        if (turn > 90) turn -= 180;
        if (turn < -90) turn += 180;
        const w = REACH * Math.abs(Math.cos((turn * Math.PI) / 180)) + 8;
        const h = REACH * Math.abs(Math.sin((turn * Math.PI) / 180)) + 8;
        const box = { x: x - w, y: y - h, w: 2 * w, h: 2 * h };
        if ([...taken, ...placed].some((r) => overlaps(r, box))) continue;
        if (box.x < 0 || box.y < 0 || box.x + box.w > frame.w || box.y + box.h > frame.h) continue;
        placed.push(box);
        count.set(s.repo, shown + 1);
        lane.set(s, across);
        text.setAttribute('transform', `translate(${x} ${y}) rotate(${turn}) translate(0 -6)`);
        text.style.display = '';
        break;
      }
    });
  };
}
