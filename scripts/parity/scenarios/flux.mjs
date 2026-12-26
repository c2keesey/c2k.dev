import { showcase } from '../showcase.mjs';

const press = (name) => async (page, card) => {
  await card.getByRole('button', { name, exact: true }).click();
  await page.mouse.move(2, 2);
};

export default showcase('flux', '.fg-showcase', {
  // The CSS minifier drops the implied `0%` from the glow's gradients
  known: ['background-image: radial-gradient(at 30% 20%'],
  extra: { fire: { steps: press('fire') }, 'pew-warm': { theme: 'warm', steps: press('pew') } },
});
