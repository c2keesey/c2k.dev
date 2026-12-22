// Capture stills and timed frame sequences of the dive and the mode switch.
// bun scripts/shoot.ts <outdir> <plan.json>
// plan: [{ name, url, w, h, steps: [{ scroll?: 'rest'|number|frac, wait?, shot?: name, click?: selector, js?: string, frames?: {n, every, prefix} }] }]
import { chromium } from 'playwright';
const [out, planPath] = process.argv.slice(2);
const plan = JSON.parse(await Bun.file(planPath).text());
// A Mac has a GPU behind Metal; a Linux box without one renders WebGL in software.
const gpuArgs = process.platform === 'darwin'
  ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
// SHOOT_CHROME points at a browser when the installed build is not the one this Playwright expects.
const browser = await chromium.launch({ args: gpuArgs, ...(process.env.SHOOT_CHROME ? { executablePath: process.env.SHOOT_CHROME } : {}) });
const errors: string[] = [];
// jobs don't depend on each other: a few at a time (one at a time when measuring frame rate)
const lanes = plan.some((j: any) => j.steps.some((s: any) => s.fps)) ? 1 : 4;
const queue = [...plan];
async function run(job: any) {
  const ctx = await browser.newContext({ viewport: { width: job.w, height: job.h }, deviceScaleFactor: job.dpr ?? 1, reducedMotion: job.reduced ? 'reduce' : 'no-preference', isMobile: !!job.mobile, hasTouch: !!job.mobile, ...(job.video ? { recordVideo: { dir: `${out}/video-${job.name}`, size: { width: job.w, height: job.h } } } : {}) });
  const page = await ctx.newPage();
  page.on('console', (m) => { if ((m.type() === 'error' && !m.text().startsWith('Failed to load resource')) || m.type() === 'warning') errors.push(`[${job.name}] ${m.type()}: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`[${job.name}] ${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => errors.push(`[${job.name}] pageerror: ${e.message}`));
  await page.goto(job.url, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => errors.push(`[${job.name}] goto: ${e.message}`));
  await page.waitForTimeout(job.settle ?? 2500);
  for (const s of job.steps) {
    if (s.scroll !== undefined) {
      await page.evaluate((v) => {
        const rest = document.getElementById('seafloor-rest')!;
        const restY = rest.getBoundingClientRect().top + window.scrollY;
        const y = v === 'rest' ? restY : typeof v === 'string' && v.startsWith('d') ? (() => { const a = document.getElementById('descent')!; const st = a.getBoundingClientRect().top + window.scrollY - innerHeight * 0.5; return st + Number(v.slice(1)) * (restY - st); })() : Number(v);
        window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
      }, s.scroll);
    }
    if (s.click) await page.click(s.click, { timeout: 5000 }).catch((e) => errors.push(`[${job.name}] click ${s.click}: ${e.message.split('\n')[0]}`));
    if (s.hover) await page.hover(s.hover, { timeout: 5000 }).catch((e) => errors.push(`[${job.name}] hover ${s.hover}: ${e.message.split('\n')[0]}`));
    if (s.key) await page.keyboard.press(s.key);
    if (s.js) await page.evaluate(s.js);
    if (s.glide) {
      await page.evaluate(async (o) => {
        const rest = document.getElementById('seafloor-rest')!;
        const restY = rest.getBoundingClientRect().top + window.scrollY;
        const a = document.getElementById('descent')!;
        const st = a.getBoundingClientRect().top + window.scrollY - innerHeight * 0.5;
        const from = st + o.from * (restY - st), to = st + o.to * (restY - st);
        const t0 = performance.now();
        await new Promise<void>((res) => {
          const step = (now: number) => {
            const t = Math.min(1, (now - t0) / o.ms);
            window.scrollTo({ top: from + (to - from) * t, behavior: 'instant' as ScrollBehavior });
            t < 1 ? requestAnimationFrame(step) : res();
          };
          requestAnimationFrame(step);
        });
      }, s.glide);
    }
    if (s.wait) await page.waitForTimeout(s.wait);
    if (s.shot) await page.screenshot({ path: `${out}/${s.shot}.png` });
    if (s.frames) {
      for (let i = 0; i < s.frames.n; i++) {
        if (s.frames.scrollFrom !== undefined) {
          const d = s.frames.scrollFrom + (s.frames.scrollTo - s.frames.scrollFrom) * (i / (s.frames.n - 1));
          await page.evaluate((v) => {
            const rest = document.getElementById('seafloor-rest')!;
            const restY = rest.getBoundingClientRect().top + window.scrollY;
            const a = document.getElementById('descent')!;
            const st = a.getBoundingClientRect().top + window.scrollY - innerHeight * 0.5;
            window.scrollTo({ top: st + v * (restY - st), behavior: 'instant' as ScrollBehavior });
          }, d);
          await page.waitForTimeout(s.frames.every);
        }
        await page.screenshot({ path: `${out}/${s.frames.prefix}-${String(i).padStart(2, '0')}.png` });
        if (s.frames.scrollFrom === undefined) await page.waitForTimeout(s.frames.every);
      }
    }
    if (s.fps) {
      const r = await page.evaluate(async (o) => {
        const times: number[] = [];
        let done = false;
        const loop = (t: number) => { times.push(t); if (!done) requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
        if (o.action) eval(o.action);
        await new Promise((res) => setTimeout(res, o.ms));
        done = true;
        const dts = times.slice(1).map((t, i) => t - times[i]);
        dts.sort((a, b) => a - b);
        return { fps: (dts.length / (o.ms / 1000)).toFixed(1), p50: dts[Math.floor(dts.length / 2)]?.toFixed(1), p95: dts[Math.floor(dts.length * 0.95)]?.toFixed(1), max: dts[dts.length - 1]?.toFixed(1) };
      }, s.fps);
      console.log(`FPS ${job.name} ${s.fps.label}: ${JSON.stringify(r)}`);
    }
  }
  await ctx.close();
}
await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) await run(queue.shift()); }));
await browser.close();
const uniq = [...new Set(errors)];
console.log(uniq.length ? uniq.join('\n') : 'no console errors');
