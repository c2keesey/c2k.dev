// `root` is a selector, or one per side. `live` lists original class names whose
// text and size change every frame, `known` differences that are accepted. `steps(page, side)` drives the page first.
const LIVE = ['maia-query', 'hud-', 'dashboard-sync', 'quote-text', 'quote-author'];
const PHONE = { width: 390, height: 844, touch: true };

// The old beacon icon had a transition on a property nothing changed
const DEAD = ['transition-behavior: normal → undefined'];

export default [
  { name: 'home-desktop', root: 'section[data-page="/"]', live: LIVE },
  { name: 'home-desktop-warm', theme: 'warm', root: 'section[data-page="/"]', live: LIVE },
  { name: 'home-phone', ...PHONE, root: 'section[data-page="/"]', live: LIVE },
  { name: 'home-tablet', width: 820, height: 1100, root: 'section[data-page="/"]', live: LIVE },
  { name: 'chrome-desktop', root: 'body', skip: ['section[data-page]'], live: LIVE },
  { name: 'chrome-desktop-warm', theme: 'warm', root: 'body', skip: ['section[data-page]'], live: LIVE },
  { name: 'chrome-phone', ...PHONE, root: 'body', skip: ['section[data-page]'], live: LIVE, known: DEAD },
  { name: 'chrome-phone-projects', ...PHONE, path: '/projects', root: 'body', skip: ['section[data-page]'], live: LIVE, known: DEAD },
];
