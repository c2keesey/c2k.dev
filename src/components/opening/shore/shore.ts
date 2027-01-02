import { frameOf, toPage } from '@/components/chart/frame';
import { clamp, createScene, mix, painter, pull, smooth, stopwatch, type Opening, type Water } from '../opening';
import { EDGE, type Shot } from './paint';

/**
 * From C2K in the sand up to the map. A wave comes all the way up the beach and takes it, and
 * the camera goes straight up from there until that beach is Ocean Beach on the map.
 */

/** When things happen, ms from the start */
const WASH = [0, 1050];
const BACK = [1100, 2400];
const PULL = [560, 3500];
const NAME = 2700;

/** The stretch of beach, in tens of meters east and north of the map's middle */
const SPOT = [-1, -100] as const;
/** How much bigger than on the map it starts */
const CLOSE = 300;
/** Between these it goes over into the map itself */
const OVER = [9, 2.4];

export function createShore(el: HTMLElement, { port }: Water, reveal: () => void): Opening {
  const { scrollLeft: left, scrollTop: top } = port;
  const sheet = port.firstElementChild as HTMLElement;
  const box = el.getBoundingClientRect();
  const corner = port.getBoundingClientRect();
  const spot = toPage(frameOf(sheet.offsetWidth, sheet.offsetHeight), ...SPOT);
  /** Where that is in the window once the map has opened, and where it is now */
  const goal = [corner.x + spot[0] - left, corner.y + spot[1] - top];
  const from = [box.width / 2, EDGE * box.height];

  const scene = createScene(el, port, reveal);
  const clock = stopwatch();
  return {
    stop: scene.end,
    step() {
      const ms = clock();
      scene.uncover();
      const out = pull(clamp((ms - PULL[0]) / (PULL[1] - PULL[0])));
      if (out === 1) {
        scene.end();
        return null;
      }
      const zoom = CLOSE ** (1 - out);
      // It keeps its place in the window for most of the way, and the map's for the rest
      const held = (1 - out) ** 1.5;
      const x = mix(goal[0], from[0], held);
      const y = mix(goal[1], from[1], held);
      const wash = clamp((ms - WASH[0]) / (WASH[1] - WASH[0]));
      const reach = box.height * 1.02;
      const shot: Shot = {
        x, y,
        scale: zoom / CLOSE,
        front: mix(-EDGE * box.height - 80, reach - EDGE * box.height + 60, 1 - (1 - wash) ** 1.7) - smooth(BACK[0], BACK[1], ms) * (reach - EDGE * box.height),
        foam: 1 - smooth(BACK[0] - 350, BACK[1], ms),
        fade: 1 - smooth(Math.log(OVER[0]), Math.log(OVER[1]), Math.log(zoom)),
      };
      painter()?.postMessage(shot);

      // The same camera, as a spot on the map that holds still
      const pivot = [(x - goal[0] * zoom) / (1 - zoom) - corner.x + left, (y - goal[1] * zoom) / (1 - zoom) - corner.y + top];
      // The land is there under the sand before that goes
      scene.move(pivot[0], pivot[1], zoom, (sheet) => (sheet === 'land' ? 1 - smooth(6, 12, zoom) : undefined));
      if (ms > NAME) scene.show();
      return {
        x: pivot[0], y: pivot[1], zoom, close: 0,
        shown: smooth(Math.log(14), Math.log(4), Math.log(zoom)),
        pane: { x: left - corner.x, y: top - corner.y, w: box.width, h: box.height },
      };
    },
  };
}
