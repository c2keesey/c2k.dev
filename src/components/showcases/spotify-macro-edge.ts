import type { Edge, EdgeArt } from './featured-edge';
import { onPaper } from './featured-edge';
import { place as placeOf } from './spotify-macro-culture';
import { FOLDER_IDS, type FolderId } from './spotify-macro-library';
import type { SorterLoop } from './spotify-macro-loop';

// The card is the dish the library grows in. Each folder has stained the stretch of rim nearest
// to it. A folder's stain wakes as it pulls on a song, and blooms when the song lands.

/** When a song has reached its seat, as the share of the step that files it */
const LANDS = 0.84;
/** How long a bloom takes to sink back, seconds */
const FADE = 2.6;

interface Stain {
  id: FolderId;
  rgb: [number, number, number];
  /** Its place on the rim */
  s: number;
  /** 1 the moment a song lands, then down to 0 */
  bloom: number;
  /** How hard it is pulling on the song, eased */
  pull: number;
}

export function rim(edge: Edge, shell: Element, still: boolean, loop: SorterLoop, dish: () => HTMLElement): EdgeArt {
  const stains: Stain[] = FOLDER_IDS.map((id) => ({ id, rgb: [0, 0, 0], s: 0, bloom: 0, pull: 0 }));
  let counted = false;

  return {
    place() {
      const card = edge.card.getBoundingClientRect();
      const box = dish().getBoundingClientRect();
      const zoom = card.width / edge.card.offsetWidth || 1;
      const [w, h] = [box.width / zoom, box.height / zoom];
      for (const stain of stains) {
        const [x, y] = placeOf(stain.id, w, h);
        const [cx, cy] = [(box.x - card.x) / zoom + x * w, (box.y - card.y) / zoom + y * h];
        // The ones along the top of the dish stain the top of the card, the others its sides
        const side = x < 0.25 ? 0 : x > 0.75 ? edge.w : cx;
        stain.s = edge.nearest({ x: side, y: side === cx ? 0 : cy });
      }
    },
    draw(seconds, fresh) {
      const { step, progress } = loop;
      const dt = loop.getSnapshot().paused ? 0 : seconds;
      const scoring = step.kind === 'score' ? Math.min(1, progress * 2) : step.kind === 'settle' ? 1 - Math.min(1, progress * 1.6) : 0;
      const landing = step.kind === 'settle' && progress >= LANDS;
      let moving = false;
      for (const stain of stains) {
        if (still) {
          stain.bloom = step.kind === 'settle' && step.into.includes(stain.id) ? 0.55 : 0;
          continue;
        }
        if (landing && !counted && step.into.includes(stain.id)) stain.bloom = 1;
        else stain.bloom = Math.max(0, stain.bloom - dt / FADE);
        const pull = step.song.scores[stain.id] * scoring;
        stain.pull += (pull - stain.pull) * Math.min(1, dt * 8);
        if (stain.bloom > 0 || Math.abs(pull) > 0.002 || stain.pull > 0.002) moving = true;
      }
      counted = landing;
      // At rest the last picture stays up
      if (!moving && !fresh && !still) return;

      const css = getComputedStyle(shell);
      if (fresh) for (const stain of stains) stain.rgb = css.getPropertyValue(`--${stain.id}`).split(',').map(Number) as Stain['rgb'];
      const paper = onPaper();
      const { ctx } = edge;
      ctx.clearRect(0, 0, edge.w, edge.h);

      // A card on a phone is a third as wide, and so are its stains
      const size = Math.min(1, edge.length / 2400);
      const now = stains.map(({ rgb, s, bloom, pull }) => {
        // Out fast, then back slowly
        const spread = 1 - (1 - bloom) ** 2;
        return {
          rgb,
          s,
          bloom,
          reach: (105 + 150 * (bloom > 0 ? 1 - bloom ** 3 : 0) * spread + 30 * pull) * size,
          strength: Math.min(1, (paper ? 0.85 : 0.7) + 0.3 * pull + 0.7 * spread),
        };
      });

      for (const { rgb, s, bloom } of now) {
        if (bloom <= 0) continue;
        const heat = bloom * bloom * (3 - 2 * bloom);
        edge.glow(s, rgb.join(), (150 + 130 * (1 - bloom)) * size, heat * (paper ? 0.12 : 0.42));
      }

      edge.stroke(0, edge.length, (s) => {
        let [r, g, b, total, wide] = [0, 0, 0, 0, 0];
        for (const stain of now) {
          const near = edge.between(s, stain.s) / stain.reach;
          if (near > 2.6) continue;
          const weight = Math.exp(-near * near) * stain.strength;
          r += stain.rgb[0] * weight;
          g += stain.rgb[1] * weight;
          b += stain.rgb[2] * weight;
          total += weight;
          wide += weight * stain.bloom;
        }
        if (total < 0.01) return null;
        const alpha = Math.min(1, total);
        return [
          `rgba(${Math.round(r / total)}, ${Math.round(g / total)}, ${Math.round(b / total)}, ${alpha.toFixed(3)})`,
          2 + Math.min(1, wide) * 2.5,
        ];
      });
    },
  };
}
