import { showcase } from '../showcase.mjs';

// The context gauge never rests, so stop it at the same reading on both sides
const hold = (page) =>
  page.evaluate(() => {
    for (let i = 0; i < 10_000; i++) clearInterval(i);
    const gauge = [...document.querySelectorAll('#sl-showcase span, [data-slot=dialog-content] span, [data-slot=project-card] span')].find(
      (el) => !el.children.length && /^\d+%$/.test(el.textContent),
    );
    gauge.textContent = '50%';
    gauge.style.color = 'rgb(0, 255, 0)';
  });
const expand = async (page, root) => {
  await hold(page);
  await root.getByText(/tap to explore|What the numbers mean/).click();
};

export default showcase('statusline', '#sl-showcase', {
  // The old arrow had a transition on a property nothing changed
  known: ['transition-behavior: normal → undefined'],
  extra: {
    rest: { steps: hold },
    expanded: { steps: expand },
    'expanded-warm': { theme: 'warm', steps: expand },
    tooltip: {
      steps: async (page, root) => {
        await hold(page);
        await root.getByText(/~\/(repos\/c2k\.dev|projects\/site)/).hover();
      },
    },
  },
})
  .slice(2) // At rest, the gauge has to be held
  .map((s) => (s.name.startsWith('phone') ? { ...s, steps: async (page, side) => {
    await s.steps(page, side);
    await hold(page);
  } } : s));
