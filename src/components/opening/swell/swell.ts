import { readTime } from '@/components/chart/field';
import { clamp, createScene, mix, pull, smooth, stopwatch, type Opening, type Water } from '../opening';
import { DECODE, FROM, GLYPHS, SLIDE, TO } from './close-up';

/**
 * From the swell close up (swell.astro) out to the map. Each wave on the opening picture moves
 * onto a real swell line and becomes it, the camera pulls back until the whole coast is in view,
 * and C2K goes ashore as the first letters of Christopher Carson Keesey.
 */

/** When things happen, ms from the start. They overlap, so it is all one movement. */
const STEER = [0, 560];
const SWAP = [430, 660];
/** The waves go once the lines under them are up, so there is never a moment with neither */
const GONE = 200;
const PULL = [320, 2800];
const LETTERS = { leave: 700, each: 90, flight: 1600 };
/** When the name starts to decode around its first letters, and when they are its own */
const NAME = 1900;
const OWN = 3000;
const FADE = 200;
/** How close it starts, and how close it may start to find a good stretch of water */
const CLOSEST = [9, 10, 11, 12, 13, 14];
/** Lines there should be in view at first */
const LINES = 6;

/** The stretch of water to start on: how far down the window, and how close */
function findWater({ port, field, lines }: Water, hold: number, w: number, h: number) {
  const all = lines();
  let best = { y: 0.25 * h, zoom: 12 };
  let least = Infinity;
  for (let y = 0.06 * h; y < 0.46 * h; y += 3) {
    for (const zoom of CLOSEST) {
      const x = port.scrollLeft + hold + (w / 2 - hold) / zoom;
      const top = readTime(field, x, port.scrollTop + y - y / zoom);
      const bottom = readTime(field, x, port.scrollTop + y + (h - y) / zoom);
      const seen = all.filter((t) => t > top && t < bottom).sort((a, b) => a - b);
      const edges = [top, ...seen, bottom].map((t) => (t - top) / (bottom - top));
      // As many as there should be, and spread out
      const uneven = edges.slice(1).reduce((sum, t, i) => sum + (t - edges[i]) ** 2, 0);
      const cost = Math.abs(seen.length - LINES) * 0.14 + uneven;
      if (cost < least) [best, least] = [{ y, zoom }, cost];
    }
  }
  return best;
}

/** Which wave becomes which line: in order, and with the least moving about */
function pair(waves: number[], lines: number[]): (number | undefined)[] {
  const [few, many] = waves.length <= lines.length ? [waves, lines] : [lines, waves];
  // cost[i][j]: the first i of the few, among the first j of the many
  const cost = Array.from({ length: few.length + 1 }, (_, i) => new Array<number>(many.length + 1).fill(i ? Infinity : 0));
  for (let i = 1; i <= few.length; i++)
    for (let j = i; j <= many.length; j++)
      cost[i][j] = Math.min(cost[i][j - 1], cost[i - 1][j - 1] + (few[i - 1] - many[j - 1]) ** 2);
  const out = new Array<number | undefined>(waves.length).fill(undefined);
  for (let i = few.length, j = many.length; i > 0; j--) {
    if (cost[i][j] === cost[i][j - 1]) continue;
    i--;
    if (few === waves) out[i] = j - 1;
    else out[j - 1] = i;
  }
  return out;
}

/** Where the first letter of each of the name's words is going to be in the window, and its color */
function findName(title: HTMLElement, port: HTMLElement) {
  const ink = ['far', 'mid', 'near'].map((name) => `var(--swell-${name})`);
  const across = title.getBoundingClientRect();
  return [...title.children].map((word) => {
    const walk = document.createTreeWalker(word, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    range.setStart(walk.nextNode()!, 0);
    range.setEnd(walk.currentNode, 1);
    const box = range.getBoundingClientRect();
    const along = (2 * (box.x + box.width / 2 - across.x)) / across.width;
    const [a, b] = along < 1 ? ink : ink.slice(1);
    return {
      x: box.x,
      y: box.y + port.scrollTop,
      left: port.scrollLeft,
      size: parseFloat(getComputedStyle(word).fontSize),
      color: `color-mix(in srgb, ${b} ${Math.round(100 * (along % 1))}%, ${a})`,
    };
  });
}

export function createSwell(el: HTMLElement, water: Water, reveal: () => void): Opening {
  const { port, field, lines } = water;
  const { clientWidth: w, clientHeight: h } = port;
  const { width: W, height: H } = el.getBoundingClientRect();
  const corner = port.getBoundingClientRect();
  const title = port.querySelector('h1')!;
  const name = findName(title, port);
  /** The camera pulls back from over the name's left edge, so that is where the name stays */
  const hold = name[0].x - corner.x;
  const spot = findWater(water, hold, w, h);

  // The sea is so close that every line is straight and as steep as the next
  const middle = w / 2 - hold;
  const [x0, y0] = [port.scrollLeft + hold + middle / spot.zoom, port.scrollTop + spot.y];
  const near = h / 2 / spot.zoom;
  const t0 = readTime(field, x0, y0);
  const down = (readTime(field, x0, y0 + near) - readTime(field, x0, y0 - near)) / (2 * near);
  const aside = w / 2 / spot.zoom;
  const right = (readTime(field, x0 + aside, y0) - readTime(field, x0 - aside, y0)) / (2 * aside);
  const slope = -right / down;
  /** How far down the window a line is, in the middle */
  const place = (t: number, zoom: number) => corner.y + spot.y + ((t - t0) / down) * zoom + slope * middle * (1 - zoom / spot.zoom);

  // ── The waves on the opening picture ──
  const crests = [...el.querySelectorAll<HTMLElement>('[data-part=crest]')].map((crest) => {
    const [run] = crest.getAnimations();
    const { duration, delay } = run.effect!.getComputedTiming();
    const along = ((((Number(run.currentTime) - Number(delay)) / Number(duration)) % 1) + 1) % 1;
    // They keep the color they have
    for (const ink of crest.children) ink.getAnimations().forEach((a) => a.pause());
    return { el: crest, run, y: mix(FROM, TO, along) * H, speed: ((TO - FROM) * H) / Number(duration) };
  });
  crests.sort((a, b) => a.y - b.y);
  const seen = lines()
    .map((t, i) => ({ i, y: place(t, spot.zoom) }))
    .filter(({ y }) => y > -0.12 * H && y < 1.12 * H)
    .sort((a, b) => a.y - b.y);
  const pairs = pair(crests.map((c) => c.y), seen.map((s) => s.y)).map((j) => (j === undefined ? null : seen[j].i));

  // ── The letters ──
  const marks = [...el.querySelectorAll<HTMLElement>('[data-part=letter]')].map((letter, i) => {
    const art = letter.querySelector('svg')!;
    const box = letter.getBoundingClientRect();
    const [cool] = art.querySelectorAll<SVGPathElement>('[data-part=cool]');
    cool.style.fill = name[i].color;
    return {
      letter, art, cool,
      ride: art.getAnimations()[0],
      gap: art.querySelector<SVGPathElement>('[data-part=gap]')!,
      paths: art.querySelectorAll('path'),
      x: box.x, y: box.y,
      size: parseFloat(getComputedStyle(letter).fontSize),
      afloat: null as DOMMatrix | null,
    };
  });

  const scene = createScene(el, port, reveal);
  const clock = stopwatch();
  /** When the lines were all the way up, and when the name had all its letters */
  let swapped = Infinity;
  let owned = Infinity;
  return {
    stop: scene.end,
    step() {
      const ms = clock();
      scene.uncover();

      const e = pull(clamp((ms - PULL[0]) / (PULL[1] - PULL[0])));
      const zoom = Math.exp(Math.log(spot.zoom) * (1 - e));
      const shown = smooth(SWAP[0], SWAP[1], ms);

      // ── The waves ──
      const gone = smooth(0, GONE, ms - swapped);
      if (shown === 1) swapped = Math.min(swapped, ms);
      if (gone < 1) {
        const steer = smooth(STEER[0], STEER[1], ms);
        const ages = lines();
        crests.forEach((crest, i) => {
          const goal = pairs[i];
          const y = crest.y + crest.speed * ms;
          const to = goal === null ? y : mix(y, place(ages[goal], zoom), steer);
          const x = SLIDE * (to / H - 0.5) * W;
          // Turned about the middle of the window, which has moved along the wave
          crest.run.cancel();
          crest.el.style.transformOrigin = `${W / 2 - x}px 0`;
          crest.el.style.transform = `translate(${x}px, ${to}px) skewY(${Math.atan(slope * steer)}rad)`;
          crest.el.style.opacity = String(goal === null ? 1 - smooth(0, 300, ms) : 1 - gone);
        });
      } else if (crests.length) crests.splice(0).forEach((crest) => crest.el.remove());

      // ── The letters ──
      // They go to the name where it is, or while that is out of the window, to where it comes in
      const [first] = name;
      const room = 0.6 * (H - (first.y - port.scrollTop));
      const below = (first.y - port.scrollTop - corner.y - spot.y) * (zoom - 1);
      const shore = first.y - port.scrollTop + below / (1 + (below / room) ** 3) ** (1 / 3);
      const grown = Math.min(1.6, zoom);
      marks.forEach((m, i) => {
        const t = clamp((ms - LETTERS.leave - (marks.length - 1 - i) * LETTERS.each) / LETTERS.flight);
        if (t > 0 && !m.afloat) {
          m.afloat = new DOMMatrix(getComputedStyle(m.art).transform);
          m.ride.cancel();
        }
        if (!m.afloat) return;
        // Off the swell, then down to the beach on a curve. The last goes first, and ends up under the others.
        const on = pull(t);
        const settle = 1 - smooth(0, 0.6, t);
        const a = m.afloat;
        m.art.style.transform = `translateY(${a.f * settle}px) rotate(${Math.atan2(a.b, a.a) * settle}rad)`;
        const goal = name[i];
        const scale = Math.exp(Math.log((goal.size * grown) / m.size) * on ** 1.5);
        const x = mix(m.x, first.x + first.left - port.scrollLeft + (goal.x - first.x) * grown, on ** 1.25);
        const y = mix(m.y, shore + (goal.y - first.y) * grown, on ** 0.9);
        m.letter.style.transform = `translate(${x - m.x}px, ${y - m.y}px) scale(${scale})`;
        m.gap.style.opacity = String(1 - smooth(0.1, 0.5, t));
        m.cool.setAttribute('opacity', String(smooth(0.5, 0.95, t)));
        if (i === 1) {
          const glyph = GLYPHS[DECODE[Math.floor(smooth(0.42, 0.86, t) * (DECODE.length - 1) + 0.001)]];
          if (m.letter.dataset.glyph !== glyph.d) m.paths.forEach((path) => path.setAttribute('d', glyph.d));
          m.letter.dataset.glyph = glyph.d;
        }
      });

      // ── The map ──
      scene.move(port.scrollLeft + hold, port.scrollTop + spot.y, zoom);
      if (ms > NAME) scene.show(true);
      // Its first letters are left out until the rest have decoded
      if (ms > OWN && !title.querySelector('.scramble-stand')) owned = Math.min(owned, ms);
      el.style.opacity = String(1 - smooth(0, FADE, ms - owned));
      if (ms - owned >= FADE) {
        scene.end();
        return null;
      }
      return {
        x: port.scrollLeft + hold, y: port.scrollTop + spot.y,
        zoom, shown, close: smooth(0.12, 0.8, 1 - e),
        pane: { x: port.scrollLeft - corner.x, y: port.scrollTop - corner.y, w: W, h: H },
      };
    },
  };
}
