import { showcase } from '../showcase.mjs';

// Hovering the mini nav stops it cycling, so both sides rest on the same page
const rest = (name) => (page, root) =>
  root.locator('span').filter({ hasText: new RegExp(`^${name}$`) }).first().hover();

export default showcase('c2k', '.c2k-showcase', {
  live: ['c2k-dots', 'c2k-dim.c2k-dots'],
  extra: {
    projects: { steps: rest('Projects') },
    'projects-warm': { theme: 'warm', steps: rest('Projects') },
  },
}).filter((s) => s.name !== 'showcase-c2k' && s.name !== 'showcase-c2k-warm')
  .map((s) => (s.name.startsWith('phone') ? { ...s, steps: async (page, side) => {
    await s.steps(page, side);
    await rest('Projects')(page, page.locator(s.root[side]));
  } } : s));
