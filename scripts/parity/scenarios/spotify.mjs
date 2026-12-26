import { showcase } from '../showcase.mjs';

const pick = (name) => ({ steps: (page, root) => root.getByText(name, { exact: true }).click() });

export default showcase('spotify', '.sm-showcase', {
  extra: {
    classify: pick('classifier'),
    daily: pick('daily likes'),
    save: pick('save current'),
    sync: pick('playlist sync'),
  },
});
