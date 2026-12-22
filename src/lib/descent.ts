/**
 * How far down the page has gone, from the bottom of home to the seabed: 0..1.
 *
 * The page marks the dive with two elements: #descent (the scroll distance the dive
 * takes) and #seafloor-rest (the last screen, where the seafloor holds still). The
 * ocean canvas and the seafloor both read this one number, so the waterline, the camera
 * and the light can never disagree about where you are.
 */
/**
 * The dive's beats, as fractions of the descent. Everything that draws the dive reads
 * these, so the surface, the waterline and the water column hand over at the same moment.
 */
export const DIVE = {
  /** the lens touches the water */
  wet: 0.15,
  /** the waterline has crossed the lens: fully under */
  under: 0.27,
  /** looking back up at the surface from below, until here */
  lookUp: 0.44,
  /** the seabed starts to come out of the dark */
  floorInSight: 0.8,
  /** on the seafloor */
  arrived: 0.985,
} as const;

/**
 * How deep the lens is, in metres, at a point in the descent. The page's scroll is not
 * to scale (the first metres get as much of it as the last thousand), but the zones are
 * the sea's own: light enough to see by down to 200 m, twilight to 1,000 m, nothing
 * below that, and the abyssal plain at about 4,000 m off this coast.
 */
const SOUNDINGS: [number, number][] = [
  [DIVE.wet, 0],
  [DIVE.under, 2],
  [DIVE.lookUp, 24],
  [0.56, 200],
  [0.7, 1000],
  [DIVE.floorInSight, 2900],
  [0.96, 4000],
];
export const FLOOR_METRES = 4000;
export function metresAt(d: number): number {
  if (d <= SOUNDINGS[0][0]) return 0;
  for (let i = 0; i < SOUNDINGS.length - 1; i++) {
    const [d0, m0] = SOUNDINGS[i], [d1, m1] = SOUNDINGS[i + 1];
    if (d <= d1) return m0 + ((d - d0) / (d1 - d0)) * (m1 - m0);
  }
  return FLOOR_METRES;
}
export function zoneAt(m: number): string {
  return m <= 0 ? 'surface' : m < 200 ? 'sunlit zone' : m < 1000 ? 'twilight zone' : m < 3900 ? 'midnight zone' : 'abyssal plain';
}
/** how much of the surface's light is left at a depth (0..1) */
export const sunlightAt = (m: number) => Math.exp(-m / 70);
/** how far the water has gone over to the dark that no hour changes (0..1) */
export function darknessAt(m: number) {
  const t = Math.min(1, Math.max(0, (m - 60) / 840));
  return t * t * (3 - 2 * t);
}

let start = 0;
let end = 1;
let measured = false;
const listeners = new Set<(d: number) => void>();
let last = -1;
let raf = 0;

export function measure() {
  const a = document.getElementById('descent');
  const b = document.getElementById('seafloor-rest');
  if (!a || !b) return;
  const vh = window.innerHeight;
  const top = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;
  start = top(a) - vh * 0.5;
  end = top(b);
  measured = true;
}

export function restY() {
  if (!measured) measure();
  return end;
}

export function descent(): number {
  if (!measured) measure();
  return Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, end - start)));
}

function tick() {
  raf = 0;
  const d = descent();
  if (d === last) return;
  last = d;
  listeners.forEach((fn) => fn(d));
}

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', () => {
    measure();
    last = -1;
    kick();
  });
  // home's live panels change height as their data lands
  const ro = new ResizeObserver(() => {
    measure();
    last = -1;
    kick();
  });
  ro.observe(document.body);
}

export function onDescent(fn: (d: number) => void) {
  wire();
  listeners.add(fn);
  fn(descent());
  return () => {
    listeners.delete(fn);
  };
}

/** a smooth programmatic scroll (respecting reduced motion) */
export function glideTo(y: number, ms = 1600) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    return;
  }
  const from = window.scrollY;
  const t0 = performance.now();
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  let cancelled = false;
  const stop = () => (cancelled = true);
  window.addEventListener('wheel', stop, { once: true, passive: true });
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  const step = (now: number) => {
    if (cancelled) return;
    const t = Math.min(1, (now - t0) / ms);
    window.scrollTo({ top: from + (y - from) * ease(t), behavior: 'instant' as ScrollBehavior });
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
