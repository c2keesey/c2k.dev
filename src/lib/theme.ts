export type Theme = 'dark' | 'warm';

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'warm' ? 'warm' : 'dark';
}

/** Canvases read this every frame, so it stays a plain DOM lookup. */
export function isWarmTheme(): boolean {
  return getTheme() === 'warm';
}

export function setTheme(theme: Theme) {
  if (theme === 'dark') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = theme;
  localStorage.setItem('c2k-theme', theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'warm' ? '#f8fcfe' : '#7c3aed');
}

/**
 * Day and night both come out of the east, which is the bottom of the map: the new theme
 * climbs the page behind a band of sunset. The motion is in app.css, under `data-sun`.
 */
export function turnTheme(theme: Theme) {
  const root = document.documentElement;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !document.startViewTransition) return setTheme(theme);
  root.dataset.sun = '';
  const turn = document.startViewTransition(() => setTheme(theme));
  turn.finished.finally(() => delete root.dataset.sun);
}
