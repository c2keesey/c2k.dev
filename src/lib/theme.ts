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
    ?.setAttribute('content', theme === 'warm' ? '#9333ea' : '#7c3aed');
}
