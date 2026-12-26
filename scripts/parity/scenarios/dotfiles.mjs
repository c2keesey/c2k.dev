import { showcase } from '../showcase.mjs';

async function openSkills(page, root) {
  await root.getByText('slash commands').click();
  await page.waitForTimeout(8500);
  await root.getByText('/dispatch', { exact: true }).hover();
}
// The embedded skills header was never shown, so it was not ported
const skip = ['.skills-header'];

export default showcase('dotfiles', '.df-showcase', {
  extra: { skills: { steps: openSkills }, 'skills-warm': { theme: 'warm', steps: openSkills } },
}).map((s) => ({ ...s, skip }));
