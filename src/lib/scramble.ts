// Text decode: characters pass from a dim dash through random glyphs into the
// real letter. Writes straight to the DOM, since it changes every frame.

const HEX_GLYPHS = '0123456789abcdefABCDEF~!@#$%^&*()+=_';
const IDLE_CHAR = '–';

/** What a character is before its turn. While the page is still opening it is a glyph, like all that is around it (cover.ts). */
const idleChar = (i: number, salt: number) =>
  typeof document !== 'undefined' && 'covered' in document.documentElement.dataset ? HEX_GLYPHS[(i * i * 7 + i * 17 + salt) % HEX_GLYPHS.length] : IDLE_CHAR;

/** So that no two lines wait in the same glyphs */
const anySalt = () => Math.floor(Math.random() * 1000);

interface ScrambleOptions {
  duration?: number;
  delay?: number;
  glyphs?: string;
  /** Shortest time between redraws, ms. For when many decode at once. */
  pace?: number;
  /** Keep every letter's place while it decodes, for type that is not monospaced */
  steady?: boolean;
}

/**
 * How a decode looks before it starts, as markup, for the page to be served with. With `steady`
 * the real letters are in it, holding their places.
 */
export function idleMarkup(text: string, steady = false): string {
  const safe = (c: string) => c.replace(/[&<>"]/g, (s) => `&#${s.charCodeAt(0)};`);
  const mark = (c: string) =>
    steady
      ? `<span class="scramble-stand" data-idle="${IDLE_CHAR}">${safe(c)}</span>`
      : `<span class="scramble-idle">${IDLE_CHAR}</span>`;
  const marks = (s: string) => Array.from(s, (c) => (isSpace(c) ? c : mark(c))).join('');
  if (!steady) return marks(text);
  return text
    .split(' ')
    .map((word) => word && `<span class="scramble-word">${marks(word)}</span>`)
    .join(' ');
}

/** Plain or not breaking */
const isSpace = (char: string) => /\s/.test(char);

function glyph(className: string, char: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = char;
  return span;
}

/** A glyph standing where a letter will be */
function stand(state: 'glyph' | 'idle', char: string, letter: string): HTMLSpanElement {
  const span = glyph('scramble-stand', letter);
  span.dataset[state] = char;
  return span;
}

/** Words held together, so that lines break where they will once the letters are in */
function byWord(chars: (string | HTMLElement)[]): (string | HTMLElement)[] {
  const out: (string | HTMLElement)[] = [];
  let word: HTMLElement | null = null;
  for (const char of chars) {
    if (char === ' ') {
      word = null;
      out.push(char);
      continue;
    }
    if (!word) out.push((word = glyph('scramble-word', '')));
    word.append(char);
  }
  return out;
}

export function setIdle(el: HTMLElement, text: string) {
  const salt = anySalt();
  el.replaceChildren(...Array.from(text, (c, i) => (isSpace(c) ? c : glyph('scramble-idle', idleChar(i, salt)))));
}

/**
 * When each character is born, and when it resolves: each at its own moment, with a
 * left-to-right bias so the line reads as directional but organic.
 */
function plan(text: string, duration: number) {
  const birthWindow = duration * 0.3;
  const resolveWindow = duration * 0.7;
  const birth: number[] = [];
  const resolve: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const bias = (i / text.length) * birthWindow * 0.5;
    birth[i] = bias + Math.random() * birthWindow * 0.5;
    resolve[i] = birthWindow + bias + Math.random() * resolveWindow * 0.4;
  }
  return { birth, resolve };
}

/** The same for type in a drawing, which cannot have a color for each of its letters */
export function scrambleDrawn(el: SVGTextElement, text: string, duration = 900) {
  const { birth, resolve } = plan(text, duration);
  const salt = anySalt();
  let start: number | null = null;
  const step = (now: number) => {
    start ??= now;
    const elapsed = now - start;
    el.textContent = Array.from(text, (c, i) =>
      elapsed >= resolve[i] || isSpace(c) ? c : elapsed >= birth[i] ? HEX_GLYPHS[Math.floor(Math.random() * HEX_GLYPHS.length)] : idleChar(i, salt),
    ).join('');
    if (elapsed < duration && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Decode `text` into `el`. Returns a function that stops it. */
export function scramble(
  el: HTMLElement,
  text: string,
  { duration = 900, delay = 0, glyphs = HEX_GLYPHS, pace = 0, steady = false }: ScrambleOptions = {},
): () => void {
  const { birth, resolve } = plan(text, duration);

  const salt = anySalt();
  // A span for each letter, made once. New ones in every frame would all have to be styled again,
  // and there are hundreds at a time as the page opens.
  const letters = Array.from(text);
  const cells = letters.map((c, i) =>
    isSpace(c) ? c : steady ? stand('idle', idleChar(i, salt), c) : glyph('scramble-idle', idleChar(i, salt)),
  );
  el.replaceChildren(...(steady ? byWord(cells) : cells));

  const spin = (cell: HTMLElement) => {
    const char = glyphs[Math.floor(Math.random() * glyphs.length)];
    if (steady) {
      delete cell.dataset.idle;
      cell.dataset.glyph = char;
    } else {
      cell.className = 'scramble-glyph';
      cell.textContent = char;
    }
  };
  const settle = (cell: HTMLElement, letter: string) => {
    cell.className = '';
    delete cell.dataset.glyph;
    cell.textContent = letter;
  };

  let frame = 0;
  let start: number | null = null;
  let drawn = -Infinity;
  const settled = new Set<number>();

  const step = (now: number) => {
    start ??= now;
    const elapsed = now - start;
    if (elapsed >= duration) {
      el.textContent = text;
      return;
    }
    frame = requestAnimationFrame(step);
    if (now - drawn < pace) return;
    drawn = now;
    cells.forEach((cell, i) => {
      if (typeof cell === 'string' || settled.has(i) || elapsed < birth[i]) return;
      if (elapsed < resolve[i]) return spin(cell);
      settled.add(i);
      settle(cell, letters[i]);
    });
  };

  const timer = setTimeout(() => {
    frame = requestAnimationFrame(step);
  }, delay);

  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
