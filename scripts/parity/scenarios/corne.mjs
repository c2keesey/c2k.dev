import { showcase } from '../showcase.mjs';

const layer = (name) => async (page, card, side) => {
  await card.getByRole(side === 'ref' ? 'button' : 'tab', { name, exact: true }).click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(900);
};

const layers = Object.fromEntries(
  ['nav', 'fn', 'num', 'sym', 'sys', 'combos'].map((name) => [name, { steps: layer(name) }]),
);

export default showcase('corne', '.crn-showcase', {
  extra: {
    ...layers,
    'combos-warm': { theme: 'warm', steps: layer('combos') },
    'sys-warm': { theme: 'warm', steps: layer('sys') },
    // A key with a hint, tapped open, then the bar folded with its text kept
    hint: { steps: (_, card) => card.getByText('A', { exact: true }).first().hover() },
    'hint-closed': {
      steps: async (page, card) => {
        await card.getByText('A', { exact: true }).first().hover();
        await page.mouse.move(2, 2);
      },
    },
    'combo-hint': {
      steps: async (page, card, side) => {
        await layer('combos')(page, card, side);
        await card.getByText('X + V', { exact: true }).hover();
      },
    },
  },
});
