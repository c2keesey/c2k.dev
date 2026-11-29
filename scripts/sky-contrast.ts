/**
 * Checks the sky palette's text contrast across whole days (every 10 minutes, on the
 * solstices, the equinoxes and today) against the ground and the sky/water behind text.
 * bun scripts/sky-contrast.ts
 */
import { paletteAt, contrast, type LCH } from '../src/lib/sky';

const parse = (s: string): LCH => {
  const m = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(s)!;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const days = ['2026-12-21', '2026-03-20', '2026-06-21', '2026-09-22', new Date().toISOString().slice(0, 10)];
const floors: Record<string, number> = { '--foreground': 12, '--muted-foreground': 7, '--faint-foreground': 4.5, '--primary': 4.5, '--ember': 4.5 };
for (const r of ['core', 'hardware', 'software', 'claude', 'config', 'automation']) floors[`--route-${r}`] = 4.5;
for (const s of ['online', 'deploying', 'standby', 'advisory', 'offline']) floors[`--status-${s}`] = 4.5;
const worst: Record<string, { c: number; at: string }> = {};
let fails = 0;
for (const d of days) {
  const t0 = Date.parse(`${d}T08:00:00Z`); // midnight PST
  for (let t = t0; t < t0 + 86_400_000; t += 600_000) {
    const p = paletteAt(t);
    const grounds = ['--background', '--sky-top', '--sky-horizon', '--water-far', '--water-near'].map((k) => parse(p.vars[k]));
    for (const [k, min] of Object.entries(floors)) {
      const c = Math.min(...grounds.map((g) => contrast(parse(p.vars[k]), g)));
      if (!worst[k] || c < worst[k].c) worst[k] = { c, at: new Date(t).toISOString() };
      if (c < min) fails++;
    }
  }
}
for (const [k, v] of Object.entries(worst)) console.log(k.padEnd(22), v.c.toFixed(2), `(floor ${floors[k]})`, v.at);
console.log(fails ? `${fails} failures` : 'all clear');
process.exit(fails ? 1 : 0);
