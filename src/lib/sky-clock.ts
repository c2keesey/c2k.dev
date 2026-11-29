/**
 * The page's clock: the real time, unless a visitor is previewing another hour with the
 * sky clock. Everything that depends on the sun (palette, sky, water light, the moon)
 * reads `skyNow()`. Data readings (pushes, commits, tide) are never shifted by a preview.
 *
 * `applyPalette` writes the palette for `skyNow()` onto <html> as CSS variables. It runs
 * on load (inline, before first paint, see AppLayout), every 30 seconds, and on every
 * preview change.
 */
import { paletteAt, type Palette } from './sky';

let previewOffset = 0;
const listeners = new Set<() => void>();
let palette: Palette | null = null;

function devOffset(): number {
  if (typeof location === 'undefined') return 0;
  const m = /^([+-]?\d+)(h|m)$/.exec(new URLSearchParams(location.search).get('sky') ?? '');
  return m ? Number(m[1]) * (m[2] === 'h' ? 3_600_000 : 60_000) : 0;
}
const queryOffset = devOffset();

export const skyNow = () => Date.now() + queryOffset + previewOffset;
export const isPreviewing = () => previewOffset !== 0 || queryOffset !== 0;
export const getPreviewOffset = () => previewOffset;

export function setPreviewOffset(ms: number) {
  previewOffset = ms;
  applyPalette(true);
}

export function onSky(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function currentPalette(): Palette {
  return (palette ??= paletteAt(skyNow()));
}

export function applyPalette(quick = false) {
  const next = paletteAt(skyNow());
  const root = document.documentElement;
  const flipped = palette && palette.dark !== next.dark;
  root.style.setProperty('--sky-fade', flipped && !quick ? '1.6s' : quick ? '0.35s' : '1s');
  for (const [k, v] of Object.entries(next.vars)) root.style.setProperty(k, v);
  if (next.dark) delete root.dataset.theme;
  else root.dataset.theme = 'warm';
  root.style.colorScheme = next.dark ? 'dark' : 'light';
  palette = next;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${next.rgb.bg.join(',')})`);
  listeners.forEach((fn) => fn());
}

let started = false;
export function startSkyClock() {
  if (started || typeof window === 'undefined') return;
  started = true;
  applyPalette();
  window.setInterval(() => applyPalette(), 30_000);
  document.addEventListener('visibilitychange', () => !document.hidden && applyPalette(true));
}
