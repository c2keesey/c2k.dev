/**
 * Scenarios for one showcase, opened the way a visitor would: in the dialog on
 * the desktop map, and inside its card on a phone. `extra` adds states as
 * { suffix: { steps, ...overrides } }; `phone` overrides the phone scenario.
 */
export function showcase(id, selector, { live = [], known = [], extra = {}, phone = {} } = {}) {
  const base = {
    path: '/projects',
    root: { ref: `.dashboard-focus-content > ${selector}`, new: '[data-slot=dialog-content] > :last-child' },
    live,
    known,
  };
  const open = async (page, side) => {
    const node = page.locator(`${side === 'ref' ? '.dashboard-node' : '[data-slot=project-node]'}[data-project="${id}"]`);
    // By keyboard, so no cursor is left resting on the showcase
    await node.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
  };
  const make = (suffix, { steps, ...over } = {}) => ({
    ...base,
    name: `showcase-${id}${suffix}`,
    ...over,
    steps: async (page, side) => {
      await open(page, side);
      await steps?.(page, page.locator(base.root[side]), side);
    },
  });
  return [
    make(''),
    make('-warm', { theme: 'warm' }),
    {
      // Inside its card on a phone
      ...base,
      name: `phone-${id}`,
      width: 390,
      height: 844,
      touch: true,
      root: { ref: `.mn-card[data-project="${id}"]`, new: `[data-slot=project-card][data-project="${id}"]` },
      steps: async (page, side) => {
        const card = page.locator(`${side === 'ref' ? '.mn-card' : '[data-slot=project-card]'}[data-project="${id}"]`);
        for (let i = 0; i < 2; i++) {
          await card.click({ position: { x: 40, y: 15 } });
          await page.waitForTimeout(900);
        }
      },
      ...phone,
    },
    ...Object.entries(extra).map(([k, v]) => make(`-${k}`, v)),
  ];
}
