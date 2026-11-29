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
import { scene, smoothstep, clamp } from './scene';
import { BASE } from '@/lib/site';

export const TURN_END = 0.6;
export const DESCENT = [0.44, 0.9] as const;

export const voyage = {
  /** 0 at the top of the voyage section … 1 at the bottom (the almanac, pinned) */
  p: 0,
  listeners: new Set<() => void>(),
};

export function initVoyage(section: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let atAlmanac: boolean | null = null;

  const update = () => {
    const top = section.getBoundingClientRect().top + window.scrollY;
    const span = section.offsetHeight - window.innerHeight;
    const p = clamp((window.scrollY - top) / Math.max(1, span));
    voyage.p = p;
    const turn = smoothstep(0, TURN_END, p);
    clock.set('scrub', reduced ? 0 : turn * 24 * 3_600_000);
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
