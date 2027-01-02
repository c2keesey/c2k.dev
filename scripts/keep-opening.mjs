#!/usr/bin/env node
/**
 * Keeps one take on the opening and takes the others out, along with what was there to choose
 * between them, and this script:
 *
 *   node scripts/keep-opening.mjs print     # or swell, shore, line
 *
 * It changes files and commits nothing. Run `bun run typecheck` after it. It stops before it has
 * changed anything if a piece of code it is to take out has been changed since.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

const TAKES = ['swell', 'print', 'shore', 'line'];
const keep = process.argv[2];
if (!TAKES.includes(keep)) throw new Error(`Keep which one? ${TAKES.join(', ')}`);
const gone = TAKES.filter((take) => take !== keep);
const title = (take) => take[0].toUpperCase() + take.slice(1);
const OPENING = 'src/components/opening';

const files = new Map();
/** Each change is a text or a pattern that has to be there, and what goes in its place */
const change = (path, ...changes) => {
  let text = files.get(path) ?? readFileSync(path, 'utf8');
  for (const [from, to] of changes) {
    const next = text.replace(from, () => to);
    if (next === text) throw new Error(`${path} has changed, do this one by hand: ${from}`);
    text = next;
  }
  files.set(path, text);
};

// ── Choosing ──
change('src/pages/index.astro',
  ["import Picker from '../components/opening/picker.astro';\nimport { pickTake } from '../components/opening/picker';\n", ''],
  ['    <script is:inline set:html={`(${pickTake})()`} />\n', ''],
  ['    <Picker />\n', '']);
const least = readFileSync(`${OPENING}/takes.ts`, 'utf8').match(new RegExp(`${keep}: (\\d+)`))[1];
change(`${OPENING}/opening.ts`,
  ["import { LEAST, TAKES, type Take } from './takes';", `import { create${title(keep)} } from './${keep}/${keep}';`],
  [/There is\n \* more than one take on it: each is a folder here, with what the page is served with \(`\.astro`\)\n \* and what takes it to the map once that is ready \(`\.ts`\)\. This file is what they share\./,
    `\`${keep}/\`\n * has the picture, and what takes it to the map. This file knows when the map is ready, and has the\n * parts of the way there that the map has to know about.`],
  ["const take = () => page().dataset.take as Take;\n\n", ''],
  ['const ALL = 5000;', `const ALL = 5000;`.concat(`\n/** Nobody gets to see a picture that is gone sooner than this, ms after it came up */\nconst LEAST = ${least};`)],
  ['  const { drawn = 0, held = 0 } = page().dataset;\n  const seen = Math.max(Number(drawn) + LEAST[take()], Number(held));',
    keep === 'swell' ? '  const seen = LEAST;' : '  const seen = Number(page().dataset.drawn ?? 0) + LEAST;'],
  ['TAKES[take()](el, water, reveal, come)', `create${title(keep)}(el, water, reveal${keep === 'line' ? ', come' : ''})`],
  ['// ── For the takes ──', '// ── For the way to the map ──']);
change(`${OPENING}/opening.astro`,
  [/ There are four takes on it to choose from,[\s\S]*?\n \*\//, `\n * \`opening.ts\` takes it from here.\n */`],
  ...gone.flatMap((take) => [[`import ${title(take)} from './${take}/${take}.astro';\n`, ''], [`  <${title(take)} />\n`, '']]),
  [/  #opening > \[data-for\] \{\n    display: none;\n  \}\n(  \[data-take='\w+'\] #opening > \[data-for='\w+'\][,{ ]*\n?)+/, `  #opening > [data-for='${keep}'] {\n`]);

// ── What only some of them need ──
if (keep === 'swell') {
  change(`${OPENING}/opening.astro`,
    [/  \/\* Drawn by a worker[\s\S]*?(?=  \/\* What is in the corners)/, ''],
    [/  <p data-part="plain".*\n/, '']);
  change(`${OPENING}/opening.ts`,
    [/declare global \{[\s\S]*?window\.openingPainter;\n\n/, ''],
    [/    painter\(\)\?\.terminate\(\);\n/, ''],
    [/      painter\(\)\?\.terminate\(\);\n/, ''],
    ["  // One whose drawing never came up has nothing to go on from\n  if (!el || !isCovered() || 'plain' in el.dataset) {", '  if (!el || !isCovered()) {']);
} else {
  change(`${OPENING}/boot.ts`,
    ['function start(take: string, paint', 'function start(paint'],
    ['  if (root.dataset.take !== take) return;\n', ''],
    ['/** The script for a take. `most`', '/** The script for the page. `most`'],
    ['boot = (take: string, paint', 'boot = (paint'],
    ['${JSON.stringify(take)},', '']);
  change(`${OPENING}/${keep}/${keep}.astro`, [`boot('${keep}', `, 'boot(']);
  if (keep === 'print') change(`${OPENING}/print/print.astro`, ["!painter || document.documentElement.dataset.take !== 'print'", '!painter']);
  // The look of the first one close up, and its letters in the name
  change('src/components/chart/water.ts',
    ["import { BENDS, SLIDE } from '@/components/opening/swell/close-up';\n", ''],
    [/uniform vec3 lens;.*\nuniform vec2 near_look;.*\nuniform vec4 pane;.*\n/, 'uniform vec3 lens;         // as the page opens: what the camera pulls back from, and how close it is\nuniform float shown;       // and how far the lines are up\n'],
    [/\/\/ The bends of the opening picture[\s\S]*?\n\}\n\n/, ''],
    ['  float close = near_look.x, zoom = lens.z;\n  vec2 share = (p - pane.xy) / pane.zw;\n  if (close > 0.0) p.y -= bend(share) * close;\n', '  float zoom = lens.z;\n'],
    ['max(close, smoothstep(0.0, 64.0, length(d)))', 'smoothstep(0.0, 64.0, length(d))'],
    ['mix(mix(0.62, 1.0, smoothstep(0.1, 0.8, t)) * f.a, 1.0, close)', 'mix(0.62, 1.0, smoothstep(0.1, 0.8, t)) * f.a'],
    ['    s.g = mix(s.g, 0.45 + 0.55 * s.g, close);\n', ''],
    [/mix\((pow\(0\.5 \+ 0\.5 \* cos\(.*?\), 3\.0\)), 0\.55, close\)/, 'pow(0.5 + 0.5 * cos(6.28318 * (clock / period - t * 3.2) + drift * 0.25), 3.0)'],
    ['mix(t, share.y, close)', 't'],
    ['quiet * near_look.y', 'quiet * shown'],
    ['min(1.0 - close, 1.0 - smoothstep(1.2, 4.5, zoom))', '1.0 - smoothstep(1.2, 4.5, zoom)'],
    ['front lens near_look pane', 'front lens shown'],
    ['      gl.uniform2f(u.near_look, lens?.close ?? 0, lens?.shown ?? 1);\n', '      gl.uniform1f(u.shown, lens?.shown ?? 1);\n'],
    [/      gl\.uniform4f\(u\.pane.*\n/, '']);
  change(`${OPENING}/opening.ts`,
    [/  \/\*\* 1 for how the swell looks in the first take.*\n  close: number;\n/, ''],
    [/  \/\*\* The window, on the map \*\/\n  pane: .*\n/, ''],
    [/\/\*\* Whether C2K is on its way[\s\S]*?dataset;\n\n/, ''],
    ['show = (landing = false) =>', 'show = () =>'],
    ["    if (landing) page().dataset.landing = '';\n", ''],
    ['      delete page().dataset.landing;\n', '']);
  change(`${OPENING}/${keep}/${keep}.ts`, [/ close: 0,/, ''], [/ *pane: \{.*\n/, '']);
  change('src/components/site/home-panel.tsx',
    ['dismiss, isLanding, isOpening', 'dismiss, isOpening'],
    ['        // C2K comes ashore as the first letters (opening.ts)\n', ''],
    [', skip: isLanding() ? 1 : 0,', ',']);
  change('src/lib/scramble.ts',
    [/  \/\*\* Leave this many of the first letters out.*\n  skip\?: number;\n/, ''],
    [', skip = 0 }', ' }'],
    ["  const leave = (letter: string) => glyph('scramble-stand', letter);\n", ''],
    ['(c, i) => (isSpace(c) ? c : i < skip ? leave(c) : idle(c))', '(c) => (isSpace(c) ? c : idle(c))'],
    ['        if (i < skip) return leave(text[i]);\n', '']);
}
if (keep !== 'line') {
  change(`${OPENING}/opening.ts`,
    [/  \/\*\* The sea is empty until.*\n  empty\?: boolean;\n/, ''],
    [', come: () => void)', ')']);
  change('src/components/chart/swell-chart.tsx',
    ['        const { empty } = opening.current;\n', ''],
    ['if (!empty) land();', 'land();'],
    ['}, reveal, come);', '}, reveal);'],
    ['} else if (!opening.current.empty) front', '} else front']);
}
if (keep === 'swell' || keep === 'print') {
  change(`${OPENING}/opening.ts`,
    [' They come up as it gets near, unless told how far. */', ' They come up as it gets near. */'],
    [", shown?: (kind: 'land' | 'print') => number | undefined)", ')'],
    ['{ sheet, from, kind }', '{ sheet, from }'],
    ['shown?.(kind) ?? 1 -', '1 -'],
    [/    kind: sheet.*\n/, '']);
}
change('CLAUDE.md', [/- \*\*The opening picture\*\*.*\n/, NOTE()]);

for (const [path, text] of files) writeFileSync(path, text);
for (const take of gone) rmSync(`${OPENING}/${take}`, { recursive: true });
if (keep === 'swell') rmSync(`${OPENING}/boot.ts`);
for (const path of [`${OPENING}/picker.astro`, `${OPENING}/picker.ts`, `${OPENING}/takes.ts`, 'scripts/keep-opening.mjs']) rmSync(path);
console.log(`Kept ${keep}. Now: bun run typecheck`);

/** What CLAUDE.md says about it from now on */
function NOTE() {
  const what = {
    swell: "the swell close up with C2K afloat on it, then a zoom out to the map. `swell.astro` is plain HTML and CSS that only slides and fades, so it runs smoothly however busy the scripts are. Each wave on it moves onto a real swell line, `water.ts` draws those as they look close up (`Lens`), and C, 2 and K land as the first letters of the name. Its waves and the shader's share `close-up.ts`.",
    print: "a sea of type, which the swells decode as they go through: each row is a project, its commits and the day. Then the rows bend into the map's own swell lines and the camera pulls back until type is line. `paint.ts` draws it, and `entries.ts` is what it says.",
    shore: 'Ocean Beach from overhead with C2K in the sand, then a wave over all of it and straight up to the map. `paint.ts` draws it.',
    line: 'one line that writes C2K, then is pulled straight and lies down as the coast. The swells come in after it (`come`). `paint.ts` draws it, and `findCoast` in `line.ts` reads the coast out of the page.',
  }[keep];
  const worker = keep === 'swell' ? '' : ' It is drawn in a worker that the page has in its HTML (`boot.ts`), so nothing on the main thread can hold it up, and so a painter can use nothing from outside of its function. A browser without WebGL in a worker gets C2K in plain type.';
  return `- **The opening picture** (\`src/components/opening/\`) covers all of that: ${what}${worker} Everything heavy happens behind it, including putting the project web on the page and the zoom's dry run, and \`isReady\` in \`opening.ts\` says what it waits for and for how long. \`<html data-loading>\` is there while it is up. A link to \`/projects\` gets the picture without the way to the map, and reduced motion gets it still.\n`;
}
