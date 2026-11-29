/**
 * The scroll is a clock. Below the home page, the voyage section turns the day: the
 * first stretch runs the sky, the tide and the palette through the next 24 hours, the
 * second lifts you off the beach and tips your view straight down onto the almanac.
 *
 * Everything is a pure function of scroll position, so scrolling back up runs it all
 * backwards. Under reduced motion the clock never scrubs and the view cuts between two
 * still frames instead of tilting.
 */
import { clock } from '@/lib/daylight';
import { sunPosition } from '@/lib/ocean';
import { scene, smoothstep, clamp } from './scene';
import { BASE } from '@/lib/site';

export const TURN_END = 0.6;
export const DESCENT = [0.44, 0.9] as const;

export const voyage = {
  /** 0 at the top of the voyage section … 1 at the bottom (the almanac, pinned) */
  p: 0,
  listeners: new Set<() => void>(),
};

/**
 * Scroll → hours, with twilight lingering: the stretch where the sun is within a few
 * degrees of the horizon takes about four times as much scroll as the middle of the
 * night or day, so dawn and dusk unfold as light rising and falling over the water.
 */
let table: { base: number; cdf: Float64Array } | null = null;
const SAMPLES = 288;
function hoursFor(turn: number) {
  const base = Date.now() + clock.offset;
  if (!table || Math.abs(table.base - base) > 10 * 60_000) {
    const w = new Float64Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      const alt = sunPosition(base + ((i + 0.5) / SAMPLES) * 86_400_000).alt;
      w[i] = 1 + 3.2 * Math.exp(-(((alt - 3) / 9) ** 2));
    }
    const cdf = new Float64Array(SAMPLES + 1);
    for (let i = 0; i < SAMPLES; i++) cdf[i + 1] = cdf[i] + w[i];
    for (let i = 0; i <= SAMPLES; i++) cdf[i] /= cdf[SAMPLES];
    table = { base, cdf };
  }
  const c = table.cdf;
  let lo = 0, hi = SAMPLES;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c[mid] <= turn) lo = mid;
    else hi = mid;
  }
  const f = c[hi] > c[lo] ? (turn - c[lo]) / (c[hi] - c[lo]) : 0;
  return ((lo + f) / SAMPLES) * 24;
}

export function initVoyage(section: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let atAlmanac: boolean | null = null;

  const update = () => {
    const top = section.getBoundingClientRect().top + window.scrollY;
    const span = section.offsetHeight - window.innerHeight;
    const p = clamp((window.scrollY - top) / Math.max(1, span));
    voyage.p = p;
    const turn = smoothstep(0, TURN_END, p);
    clock.set('scrub', reduced ? 0 : hoursFor(turn) * 3_600_000);
    scene.descent = reduced ? (p > 0.66 ? 1 : 0) : smoothstep(DESCENT[0], DESCENT[1], p);
    scene.almanacVisible = p > 0.5;
    voyage.listeners.forEach((f) => f());

    // the address bar follows you: /next on the beach, /next/projects at the almanac
    const here = p > 0.97;
    if (here !== atAlmanac) {
      atAlmanac = here;
      const path = here ? `${BASE}/projects` : `${BASE}/`;
      if (location.pathname.replace(/\/$/, '') !== path.replace(/\/$/, '')) {
        history.replaceState(history.state, '', path + (here ? location.search + location.hash : ''));
      }
    }
  };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
  return update;
}

/** Land at the almanac (direct /projects links), and stay there while the page above finishes loading. */
export function landAtAlmanac() {
  history.scrollRestoration = 'manual';
  const pin = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' as ScrollBehavior });
  pin();
  const ro = new ResizeObserver(pin);
  ro.observe(document.body);
  const stop = () => {
    ro.disconnect();
    for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(e, stop, true);
  };
  for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, stop, { capture: true, passive: true });
  setTimeout(stop, 6000);
}
