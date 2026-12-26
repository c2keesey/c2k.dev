const base = {
  path: '/projects',
  root: { ref: '.dashboard', new: '[data-slot=desktop-network]' },
  // The old site kept the empty showcase overlay inside the map
  skip: ['.dashboard-focus-overlay'],
  live: ['dashboard-sync', 'dashboard-header', 'dashboard-tp-rate', 'game-hud', 'game-tp'],
  settle: 5200,
};

const node = (page, side, id) =>
  page.locator(`${side === 'ref' ? '.dashboard-node' : '[data-slot=project-node]'}[data-project="${id}"]`);
const open = (id) => async (page, side) => {
  await node(page, side, id).click();
  await page.mouse.move(700, 480);
};

export default [
  { ...base, name: 'desktop-rest' },
  { ...base, name: 'desktop-rest-warm', theme: 'warm' },
  { ...base, name: 'desktop-rest-1100', width: 1100, height: 760 },
  { ...base, name: 'desktop-offline', status: { status: 'offline' } },
  { ...base, name: 'desktop-hover-card', steps: (page, side) => node(page, side, 'dotfiles').hover() },
  { ...base, name: 'desktop-hover-point', steps: (page, side) => node(page, side, 'panecmd').hover({ position: { x: 74, y: 28 } }) },
  { ...base, name: 'desktop-expanded', steps: open('c2k') },
  { ...base, name: 'desktop-expanded-warm', theme: 'warm', steps: open('spotify') },
  { ...base, name: 'desktop-expanded-maia', steps: open('maia') },
  { ...base, name: 'desktop-expanded-edge', width: 1100, height: 760, steps: open('polymarket') },
  { ...base, name: 'desktop-expanded-wip', steps: open('secretgate') },
  {
    ...base,
    name: 'desktop-optimizer',
    steps: async (page, side) => {
      await node(page, side, 'corne').click({ button: 'right' });
      await page.mouse.move(700, 300);
    },
  },
  {
    // Progress already made: upgraded nodes and connections, and an upgrade in reach
    ...base,
    name: 'desktop-optimizer-levels',
    storage: {
      'network-optimizer': {
        activated: true,
        tp: 500,
        nodes: Object.fromEntries(
          [['corne', 1], ['dotfiles', 2], ['c2k', 3], ['maia', 1], ['vibe', 3]].map(([id, level]) => [id, { id, level, baseRate: 0.1 }]),
        ),
        edges: Array.from({ length: 39 }, (_, index) => ({ index, level: index < 3 ? 1 : index < 6 ? 2 : 0 })),
      },
    },
    steps: (page, side) => node(page, side, 'corne').click({ button: 'right' }),
  },
  {
    ...base,
    name: 'desktop-focus-dialog',
    root: { ref: '.dashboard-focus-content', new: '[data-slot=dialog-scroll]' },
    // The old ✕ was inside the scroll box, clipped out of sight
    skip: ['.focus-close'],
    // Its size and place now sit on the box around the scroll area
    known: ['div.dashboard-focus-content'],
    // The old showcase's map never ran here, so it was a line shorter
    live: ['maia-', 'dashboard-focus-content'],
    steps: async (page, side) => {
      await node(page, side, 'maia').click();
      await page.waitForTimeout(500);
      await node(page, side, 'maia').click({ position: { x: 20, y: 20 } });
      await page.waitForTimeout(600);
    },
  },
];
