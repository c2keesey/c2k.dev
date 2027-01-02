// Photographs project cards the way a visitor opens them, in both themes, on a desktop and a phone.
// It also lists text that is too small, and anything wider than the card.
//
//   C2K_ENV=production bun run build && PORT=5371 HOST=127.0.0.1 node dist/server/entry.mjs &
//   node scripts/cards.mjs http://127.0.0.1:5371 <out dir> flux corne ...      [WAIT=6000]
//
// `school` and `company` are the two that open on the water instead.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [base, out, ...ids] = process.argv.slice(2);
const wait = Number(process.env.WAIT ?? 6000);
mkdirSync(out, { recursive: true });

// Whichever headless shell is installed, newest first
const cache = join(homedir(), '.cache/ms-playwright');
const shell = readdirSync(cache)
  .filter((d) => d.startsWith('chromium_headless_shell-'))
  .sort()
  .reverse()
  .map((d) => join(cache, d, 'chrome-headless-shell-linux64/chrome-headless-shell'))
  .find(existsSync);
const browser = await chromium.launch({
  executablePath: shell,
  args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'],
});

/** Runs in the page */
function check(el) {
  // On a phone the card has its own row above the showcase, which is not the showcase's to fix
  const card = el.querySelector('[data-slot=card-showcase]') ?? el;
  const edge = card.getBoundingClientRect();
  const small = new Set();
  const wide = new Set();
  const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement;
    const text = walk.currentNode.textContent.trim();
    if (!text || el.closest('.sr-only, svg, [data-device]')) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 10.3) small.add(`${size.toFixed(1)}px "${text.slice(0, 24)}"`);
  }
  for (const el of card.querySelectorAll('*')) {
    if (el.getBoundingClientRect().right > edge.right + 1 && !el.closest('.overflow-x-auto, .overflow-hidden, svg'))
      wide.add(`${el.tagName.toLowerCase()} "${(el.textContent ?? '').slice(0, 24)}"`);
  }
  return { height: Math.round(edge.height), cut: card.scrollHeight > card.clientHeight + 2, small: [...small], wide: [...wide] };
}

for (const id of ids) {
  for (const theme of ['dark', 'warm']) {
    for (const phone of [false, true]) {
      const page = await browser.newPage({
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1200 },
        hasTouch: phone,
        deviceScaleFactor: 1.5,
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript((t) => localStorage.setItem('c2k-theme', t), theme);
      const onWater = id === 'school' || id === 'company';
      await page.goto(onWater ? base : `${base}/projects`);
      const node = onWater
        ? page.locator(`[data-slot=${id}]`)
        : page.locator(`[data-slot=${phone ? 'project-card' : 'project-node'}][data-project="${id}"]`);
      await node.waitFor();
      await page.waitForTimeout(2200);
      for (let i = 0; i < (onWater ? 1 : 2); i++) {
        if (onWater) await node.evaluate((el) => el.click());
        else if (phone) await node.click({ position: { x: 40, y: 15 } });
        else {
          await node.focus();
          await page.keyboard.press('Enter');
        }
        await page.waitForTimeout(700);
      }
      await page.waitForTimeout(wait);
      const card = onWater
        ? page.locator('[data-slot=dialog-panel]')
        : phone
          ? node
          : page.locator('[data-slot=dialog-scroll] [data-slot=card]').first();
      const name = `${id}-${theme}${phone ? '-phone' : ''}`;
      await card.screenshot({ path: join(out, `${name}.png`) });
      console.log(name, JSON.stringify({ ...(await card.evaluate(check)), errors }));
      await page.close();
    }
  }
}
await browser.close();
