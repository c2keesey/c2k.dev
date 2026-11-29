/**
 * How far down the page has gone, from the bottom of home to the seabed: 0..1.
 *
 * The page marks the dive with two elements: #descent (the scroll distance the dive
 * takes) and #seafloor-rest (the last screen, where the seafloor holds still). The
 * ocean canvas and the seafloor both read this one number, so the waterline, the camera
 * and the light can never disagree about where you are.
 */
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
  start = top(a) - vh * 0.55;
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
