// Checks the shadcn port against the site it was ported from.
//
//   scripts/parity/build.sh && node scripts/parity/run.mjs [name filter...]
//
// REF is a build of the original Astro site and NEW is this one, each on its own
// port. For every scenario it walks both pages element by element and compares
// tag, text, box and every computed style, at rest and with :hover forced, plus
// ::before/::after and running animations. It also saves a side-by-side picture.
import { mkdirSync, readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import sharp from 'sharp';

const dir = new URL('./scenarios/', import.meta.url);
const scenarios = (await Promise.all(readdirSync(dir).map((f) => import(new URL(f, dir))))).flatMap((m) => m.default);

const REF = process.env.REF ?? 'http://localhost:5401';
const NEW = process.env.NEW ?? 'http://localhost:5402';
const OUT = process.env.OUT ?? '/tmp/parity';
const LIMIT = Number(process.env.LIMIT ?? 40);
mkdirSync(OUT, { recursive: true });

const STATUS = {
  status: 'online', overall: 'red', cpu: 12, memory: 43, uptime: '8d 10h',
  services: { running: 6, total: 7 }, system: { running: 5, total: 5 },
  crons: { ok: 9, error: 1, total: 10 },
};
const ACTIVITY = {
  repos: [
    { name: 'c2k.dev', url: 'https://github.com/c2keesey/c2k.dev', description: '', lastCommit: 'Collect design preferences', pushedAt: '2026-12-01T00:00:00Z' },
    { name: 'spotify-dl', url: 'https://github.com/c2keesey/spotify-dl', description: '', lastCommit: 'downloader: a cleanup that cannot kill workers, and counts that match', pushedAt: '2026-11-24T00:00:00Z' },
  ],
  private: { repos: 15, pushes: 108 }, totalPushes: 110, pushesByDay: [3, 0, 8, 20, 31, 62, 17],
};

// Runs in the page: flatten the subtree at `root` into comparable records.
function capture({ root, skip, states, dropHidden }) {
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (c) => {
    if (!cache.has(c)) {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = c;
      paint.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
      // Low alpha loses channel precision on the way through the canvas
      const q = a < 40 ? 24 : a < 128 ? 6 : 1;
      cache.set(c, a === 0 ? 'clear' : `rgb(${Math.round(r / q) * q} ${Math.round(g / q) * q} ${Math.round(b / q) * q} / ${a})`);
    }
    return cache.get(c);
  };
  const COLOR = /(?:rgba?|oklab|oklch|color|lab|hsla?)\((?:[^()]|\([^()]*\))*\)/g;
  const num = (v) => v.replace(/-?\d*\.\d+/g, (n) => String(Math.round(n * 50) / 50));
  const norm = (v) => num(v.replace(COLOR, rgba));

  const read = (el, pseudo) => {
    const cs = getComputedStyle(el, pseudo);
    const out = {};
    for (const p of cs) {
      if (/^(--.*|appearance|-webkit-(locale|text-size-adjust|tap-highlight-color)|tab-size|vertical-align|animation-name|transform-box|transition-property|will-change|perspective-origin|transform-origin|translate|rotate|scale|transform|(block|inline)-size|(min|max)-(block|inline)-size|(border|margin|padding|inset|overflow|scroll|overscroll)-(block|inline).*|border-(start|end)-.*|text-size-adjust)$/.test(p)) continue;
      out[p] = norm(cs.getPropertyValue(p));
    }
    const m = new DOMMatrix();
    if (cs.translate !== 'none') { const [x, y = 0] = cs.translate.split(' ').map(parseFloat); m.translateSelf(cs.translate.includes('%') ? (x / 100) * el.offsetWidth : x, y); }
    if (cs.rotate !== 'none') m.rotateSelf(parseFloat(cs.rotate));
    if (cs.scale !== 'none') { const [x, y = x] = cs.scale.split(' ').map(parseFloat); m.scaleSelf(x, y); }
    if (cs.transform !== 'none') m.multiplySelf(new DOMMatrix(cs.transform));
    out['(transform)'] = [m.a, m.b, m.c, m.d, m.e, m.f].map((n) => Math.round(n * 20) / 20).join(' ');
    out['box-shadow'] = (out['box-shadow'].match(/(?:rgb\([^)]*\)|clear)[^,]*/g) ?? []).map((s) => s.trim()).filter((s) => !s.startsWith('clear')).join(', ');
    out['backdrop-filter'] = out['backdrop-filter']?.trim();
    for (const s of ['top', 'right', 'bottom', 'left']) {
      if (out[`border-${s}-width`] === '0px') { delete out[`border-${s}-style`]; delete out[`border-${s}-color`]; }
    }
    if (out['outline-style'] === 'none') for (const k of ['outline-color', 'outline-width', 'outline-offset', 'outline-style']) delete out[k];
    if (cs.animationName === 'none') for (const k of Object.keys(out)) if (k.startsWith('animation-')) delete out[k];
    if (out['align-items'] === 'normal') out['align-items'] = 'stretch';
    for (const k of ['align-items', 'justify-content', 'align-self']) out[k] = out[k]?.replace('flex-', '');
    if (out['font-family']) out['font-family'] = out['font-family'].split(',')[0];
    if (pseudo && parseFloat(cs.paddingTop) + parseFloat(cs.paddingLeft) + parseFloat(cs.borderTopWidth) === 0) delete out['box-sizing'];
    for (const k of Object.keys(out)) if (k.endsWith('-radius') && (out[k] === '50%' || out[k].includes('e+'))) out[k] = 'round';
    for (const k of ['row-gap', 'column-gap']) if (out[k] === 'normal') out[k] = '0px';
    // Type settings only matter where there is type
    const typed = pseudo || [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || /^(INPUT|TEXTAREA)$/.test(el.tagName);
    if (!typed) for (const k of Object.keys(out)) if (/^(font|line-height|letter-spacing|text-|white-space|word-|overflow-wrap|hyphens)/.test(k)) delete out[k];
    if (el.tagName === 'CANVAS') delete out['aspect-ratio'];
    if (el.tagName === 'IMG') { delete out['max-width']; delete out.height; }
    // A list of one repeated value means the same as the value
    for (const k of Object.keys(out)) if (k.startsWith('transition-') || k.startsWith('animation-')) {
      const parts = out[k].split(/, (?![^(]*\))/);
      if (parts.every((x) => x === parts[0])) out[k] = parts[0];
    }
    if (out['transition-duration'] === '0s') for (const k of Object.keys(out)) if (k.startsWith('transition-')) delete out[k];
    return out;
  };

  const nodes = [];
  const walk = (el, depth) => {
    if (skip.some((s) => el.matches(s)) || ['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK'].includes(el.tagName)) return;
    // Something not displayed and something not rendered are the same to a visitor
    if (dropHidden && getComputedStyle(el).display === 'none') return;
    // Boxless wrappers do not count as structure
    if (el.tagName === 'ASTRO-ISLAND' || getComputedStyle(el).display === 'contents') return [...el.children].forEach((c) => walk(c, depth));
    const r = el.getBoundingClientRect();
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).filter(Boolean).join(' ');
    const rec = {
      tag: el.tagName.toLowerCase(), depth, text,
      label: `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : ''} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`,
      hidden: r.width === 0 && r.height === 0,
      box: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 2) / 2),
      css: read(el),
    };
    for (const p of ['::before', '::after']) {
      if (!['none', 'normal'].includes(getComputedStyle(el, p).content)) rec[p] = read(el, p);
    }
    if (states) rec.anim = window.__anims?.get(el) ?? [];
    nodes.push(rec);
    // Glyph spans inside decoding text come and go
    if (el.matches('.text-scramble')) return;
    if (el.tagName !== 'svg' || true) [...el.children].forEach((c) => walk(c, depth + 1));
  };
  const el = document.querySelector(root);
  if (!el) return null;
  walk(el, 0);
  // Boxes are measured from the root's corner
  const [x, y] = nodes[0].box;
  for (const n of nodes) n.box = [n.box[0] - x, n.box[1] - y, n.box[2], n.box[3]];
  return nodes;
}

// Runs in the page: record animations, then stop everything at its resting style.
function freeze() {
  window.__anims = new Map();
  for (const a of document.getAnimations()) {
    const { target, pseudoElement } = a.effect;
    if (a instanceof CSSAnimation && !pseudoElement) {
      const t = a.effect.getTiming();
      const frames = a.effect.getKeyframes().map(({ composite, computedOffset, ...k }) => JSON.stringify(k));
      const list = window.__anims.get(target) ?? [];
      list.push(`${t.duration}ms ${t.delay} ${t.iterations} ${t.direction} ${t.fill} ${frames.join('')}`);
      window.__anims.set(target, list);
    }
    if (a.effect.getTiming().iterations === Infinity) a.cancel();
    else a.finish();
  }
}

function compare(ref, neu, ignoreText) {
  const out = [];
  if (!ref || !neu) return [`root missing: ref=${!!ref} new=${!!neu}`];
  const shape = (n) => `${n.depth}${n.tag}`;
  for (let i = 0; i < Math.max(ref.length, neu.length); i++) {
    const a = ref[i], b = neu[i];
    if (!a || !b || shape(a) !== shape(b)) {
      out.push(`STRUCTURE at #${i}: ref ${a ? `${a.depth} ${a.label}` : 'ended'} | new ${b ? `${b.depth} ${b.label}` : 'ended'}`);
      break;
    }
    const diffs = [];
    const live = ignoreText.some((c) => a.label.includes(c));
    if (a.text !== b.text && !live) diffs.push(`text: "${a.text}" → "${b.text}"`);
    if (a.hidden !== b.hidden) diffs.push(`hidden: ${a.hidden} → ${b.hidden}`);
    if (a.hidden && b.hidden) { if (diffs.length) out.push(`${a.label}\n     ${diffs.join('\n     ')}`); continue; }
    if (!live && a.box.some((v, k) => Math.abs(v - b.box[k]) > 1)) diffs.push(`box: ${a.box} → ${b.box}`);
    for (const part of ['css', '::before', '::after']) {
      if (!a[part] !== !b[part]) { diffs.push(`${part}: ${!!a[part]} → ${!!b[part]}`); continue; }
      for (const k in { ...a[part], ...b[part] }) {
        if (a[part][k] === b[part][k]) continue;
        // Live text may be empty on one side, and then has no type settings
        if (live && (a[part][k] ?? b[part][k]) !== undefined && !(k in a[part] && k in b[part])) continue;
        // Sizes show up in `box`; a sub-pixel difference is not a difference
        if (/^(width|height|top|left|right|bottom|grid-template-(rows|columns))$/.test(k) && part === 'css') continue;
        diffs.push(`${part === 'css' ? '' : part + ' '}${k}: ${a[part][k]} → ${b[part][k]}`);
      }
    }
    if (a.anim && JSON.stringify(a.anim) !== JSON.stringify(b.anim)) diffs.push(`animation: ${a.anim} → ${b.anim}`);
    if (diffs.length) out.push(`${a.label}\n     ${diffs.join('\n     ')}`);
  }
  return out;
}

async function open(browser, url, s, side) {
  const page = await browser.newPage({
    viewport: { width: s.width ?? 1440, height: s.height ?? 900 }, deviceScaleFactor: 1,
    hasTouch: !!s.touch,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/404|Failed to load/.test(m.text()) && errors.push(m.text()));
  await page.route('**/api/status', (r) => r.fulfill({ json: s.status ?? STATUS }));
  await page.route('**/api/activity', (r) => r.fulfill({ json: ACTIVITY }));
  await page.route('**/api/feature/current', (r) => r.fulfill({ json: s.feature ?? { status: 'idle', history: [] } }));
  if (s.theme) await page.addInitScript((t) => localStorage.setItem('c2k-theme', t), s.theme);
  if (s.storage) await page.addInitScript((kv) => Object.entries(kv).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))), s.storage);
  await page.goto(url + ((side === 'new' && s.newPath) || s.path || '/'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(s.settle ?? 3800);
  if (s.steps) await s.steps(page, side);
  await page.waitForTimeout(700);
  return { page, errors };
}

const picked = scenarios.filter((s) => process.argv.length < 3 ? !s.private : process.argv.slice(2).some((f) => s.name.includes(f)));
const browser = await chromium.launch();
let bad = 0;

async function sideOf(s, side, root) {
  const { page, errors } = await open(browser, side === 'ref' ? REF : NEW, s, side);
  await page.screenshot({ path: `${OUT}/${s.name}.${side}.png` });
  await page.evaluate(freeze);
  const arg = { root: root[side], skip: ['.showcases-source', '[data-radix-focus-guard]', ...(s.skip ?? [])], states: true, dropHidden: !!s.private };
  const rest = await page.evaluate(capture, arg);
  // Force :hover on everything at once, so every hover rule is compared
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { nodes } = await cdp.send('DOM.getFlattenedDocument', { depth: -1 });
  await Promise.all(nodes.filter((n) => n.nodeType === 1).map((n) => cdp.send('CSS.forcePseudoState', { nodeId: n.nodeId, forcedPseudoClasses: ['hover'] }).catch(() => {})));
  await page.waitForTimeout(100);
  await page.evaluate(freeze);
  const hover = await page.evaluate(capture, { ...arg, states: false });
  await page.close();
  return { rest, hover, errors };
}

async function check(s) {
  const root = typeof s.root === 'object' ? s.root : { ref: s.root ?? 'body', new: s.root ?? 'body' };
  const [r, n] = await Promise.all([sideOf(s, 'ref', root), sideOf(s, 'new', root)]);
  const got = { ref: r, new: n };
  const ignore = s.live ?? [];
  const known = (d) => !(s.known ?? []).some((k) => d.includes(k));
  const rest = compare(got.ref.rest, got.new.rest, ignore).filter(known);
  const seen = new Set(rest);
  const hover = compare(got.ref.hover, got.new.hover, ignore).filter((d) => !seen.has(d) && known(d));
  const all = [...rest, ...hover.map((d) => `[hover] ${d}`), ...got.new.errors.map((e) => `CONSOLE ${e}`)];

  const [a, b] = await Promise.all(['ref', 'new'].map((x) => sharp(`${OUT}/${s.name}.${x}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  let px = 0;
  for (let i = 0; i < a.data.length; i += 3) if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > 24) px++;
  const { width, height } = a.info;
  await sharp({ create: { width: width * 2 + 8, height, channels: 3, background: '#f0f' } })
    .composite([{ input: `${OUT}/${s.name}.ref.png`, left: 0, top: 0 }, { input: `${OUT}/${s.name}.new.png`, left: width + 8, top: 0 }])
    .png().toFile(`${OUT}/${s.name}.png`);

  if (all.length) bad++;
  console.log([
    `${all.length ? '✗' : '✓'} ${s.name}: ${got.ref.rest?.length ?? 0} elements, ${all.length} differ, ${((px / (width * height)) * 100).toFixed(2)}% pixels`,
    ...all.slice(0, LIMIT).map((d) => '   ' + d),
    ...(all.length > LIMIT ? [`   … ${all.length - LIMIT} more`] : []),
  ].join('\n'));
}

const queue = [...picked];
await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 4) }, async () => {
  for (let s; (s = queue.shift()); ) await check(s).catch((e) => { bad++; console.log(`✗ ${s.name}: ${e.message}`); });
}));
await browser.close();
process.exit(bad ? 1 : 0);
