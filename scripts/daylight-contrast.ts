// Contrast of every text token against page, surface, popover and the sky behind the
// writing, every 5 minutes for a day; then the same for the palette of the deep.
// bun scripts/daylight-contrast.ts [YYYY-MM-DD]
import { paletteAt, deepPalette, contrast } from '../src/lib/daylight';
const day = process.argv[2] ? Date.parse(process.argv[2] + 'T08:00:00Z') : Date.now() - (Date.now() % 86_400_000) + 8 * 3_600_000;
const TEXT: Record<string, number> = { foreground: 12, 'muted-foreground': 7, 'faint-foreground': 4.5, primary: 4.5, ember: 4.5, destructive: 4.5,
  'status-online': 4.5, 'status-deploying': 4.5, 'status-standby': 4.5, 'status-advisory': 4.5, 'status-offline': 4.5,
  'route-core': 4.5, 'route-hardware': 4.5, 'route-software': 4.5, 'route-claude': 4.5, 'route-config': 4.5, 'route-automation': 4.5 };
const worst: Record<string, { v: number; at: string }> = {};
for (let m = 0; m < 24 * 60; m += 5) {
  const t = day + m * 60_000;
  const p = paletteAt(t);
  for (const [k, target] of Object.entries(TEXT)) {
    const v = Math.min(...['background', 'surface', 'popover', 'sky-top', 'sky-text'].map((g) => contrast(p.lch[k], p.lch[g])));
    if (!worst[k] || v < worst[k].v) worst[k] = { v, at: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')} PT alt ${p.alt.toFixed(1)}` };
  }
}
let fail = 0;
for (const [k, { v, at }] of Object.entries(worst)) { const ok = v >= Math.min(TEXT[k], 4.5); if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${k.padEnd(18)} worst ${v.toFixed(2)} at ${at}`); }
{ const p = deepPalette(); for (const [k, target] of Object.entries(TEXT)) { const v = Math.min(...['background', 'surface', 'popover'].map((g) => contrast(p.lch[k], p.lch[g]))); const ok = v >= Math.min(target, 4.5); if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} deep ${k.padEnd(18)} ${v.toFixed(2)}`); } }
for (const h of [0, 6, 7, 9, 12, 15, 16.5, 17, 18, 21]) { const p = paletteAt(day + h * 3_600_000); console.log(String(h).padStart(5), p.phase.padEnd(12), 'alt', p.alt.toFixed(1).padStart(6), 'bg', p.css['--background']); }
process.exit(fail ? 1 : 0);
