// Stills down the whole page at fractions of its scroll height.
// bun scripts/tour.ts <outdir> <name> <url> <w> <h> <frac,frac,...> [mobile]
import { chromium } from 'playwright';
const [out, name, url, w, h, fracs, mobile] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: !!mobile, hasTouch: !!mobile });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log(`[${name}] pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) console.log(`[${name}] ${m.text()}`); });
await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => console.log(`goto: ${e.message}`));
await page.waitForTimeout(3000);
for (const f of fracs.split(',')) {
  await page.evaluate((v) => window.scrollTo({ top: v * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' as ScrollBehavior }), +f);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/${name}-${f.replace('.', '_')}.png` });
}
console.log(name, await page.evaluate(() => document.documentElement.scrollHeight));
await browser.close();
