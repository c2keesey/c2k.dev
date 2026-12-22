// Stills of any page at fractions of its scroll height.
// bun scripts/shoot-frac.ts <outdir> <name> <url> <w> <h> <frac,frac,...>
import { chromium } from 'playwright';
const [out, name, url, w, h, fr] = process.argv.slice(2);
const gpuArgs = process.platform === 'darwin'
  ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: gpuArgs, ...(process.env.SHOOT_CHROME ? { executablePath: process.env.SHOOT_CHROME } : {}) });
const mobile = Number(w) < 500;
const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => console.log('goto', e.message));
await page.waitForTimeout(4000);
for (const f of fr.split(',')) {
  await page.evaluate((v) => window.scrollTo({ top: v * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' as ScrollBehavior }), Number(f));
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/${name}-${f}.png` });
}
await browser.close();
