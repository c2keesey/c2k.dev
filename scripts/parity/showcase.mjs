/**
 * Scenarios for one showcase: opened in the desktop dialog on the old site, on
 * the preview page here. `extra` is { suffix: { steps, ...overrides } }.
 */
export function showcase(id, selector, { live = [], known = [], extra = {} } = {}) {
  const base = {
    path: '/projects',
    newPath: `/showcase-preview?id=${id}`,
    root: { ref: `.dashboard-focus-content > ${selector}`, new: '#preview > *' },
    live,
    known,
  };
  const open = async (page, side) => {
    if (side !== 'ref') return;
    const node = page.locator(`.dashboard-node[data-project="${id}"]`);
    await node.click();
    await page.waitForTimeout(500);
    await node.click({ position: { x: 20, y: 20 } });
    await page.waitForTimeout(500);
  };
  const make = (suffix, { steps, ...over } = {}) => ({
    ...base,
    name: `showcase-${id}${suffix}`,
    ...over,
    steps: async (page, side) => {
      await open(page, side);
      await steps?.(page, page.locator(side === 'ref' ? base.root.ref : '#preview'), side);
    },
  });
  return [
    make(''),
    make('-warm', { theme: 'warm' }),
    ...Object.entries(extra).map(([k, v]) => make(`-${k}`, v)),
  ];
}
