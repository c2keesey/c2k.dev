const base = {
  width: 390,
  height: 844,
  touch: true,
  path: '/projects',
  root: { ref: '.mobile-network', new: 'section[data-page="/projects"] > :last-child' },
};

// The old site measured the stack once, before its font arrived, so its lines sat
// a few pixels off until the first tap. A resize makes it measure again.
const settle = async (page, side) => {
  if (side === 'ref') await page.evaluate(() => window.dispatchEvent(new Event('resize')));
};

const card = (page, id, side) =>
  page.locator(`${side === 'ref' ? '.mn-card' : '[data-slot="project-card"]'}[data-project="${id}"]`);

const tap = (id, times = 1) => async (page, side) => {
  for (let i = 0; i < times; i++) {
    await card(page, id, side).click({ position: { x: 60, y: 12 } });
    await page.waitForTimeout(700);
  }
};

// Two elements shared an id on the old site, so the map in this copy of the MAIA
// showcase never ran. Give its query line some text, so the heights match.
const openMaia = async (page, side) => {
  if (side === 'ref') {
    await page.evaluate(() => document.querySelectorAll('.maia-query').forEach((q) => q.append('> ')));
  }
  await tap('maia', 2)(page, side);
};

// The star canvas only follows height changes over 10px, so it may stop short.
const LIVE = ['mobile-canvas', 'maia-query'];

// The old line layer kept its tallest height after a card closed.
const TALL = ['svg ""\n     box: 0,0,'];

export default [
  { name: 'mobile-rest', ...base, steps: settle },
  { name: 'mobile-rest-warm', ...base, theme: 'warm', steps: settle },
  { name: 'mobile-tablet', ...base, width: 820, height: 1100, steps: settle },
  { name: 'mobile-expanded', ...base, steps: tap('dotfiles'), live: LIVE },
  { name: 'mobile-expanded-maia', ...base, steps: tap('maia'), live: LIVE },
  { name: 'mobile-expanded-c2k', ...base, steps: tap('c2k'), live: LIVE },
  { name: 'mobile-expanded-wip-warm', ...base, theme: 'warm', steps: tap('secretgate'), live: LIVE },
  { name: 'mobile-showcase-maia', ...base, steps: openMaia, live: LIVE, known: TALL },
  { name: 'mobile-showcase-maia-warm', ...base, theme: 'warm', steps: openMaia, live: LIVE, known: TALL },
];
