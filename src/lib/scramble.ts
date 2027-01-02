// Text decode: characters pass from a dim dash through random glyphs into the
// real letter. Writes straight to the DOM, since it changes every frame.

const HEX_GLYPHS = '0123456789abcdefABCDEF~!@#$%^&*()+=_';
const IDLE_CHAR = '–';

interface ScrambleOptions {
  duration?: number;
  delay?: number;
  glyphs?: string;
  /** Shortest time between redraws, ms. For when many decode at once. */
  pace?: number;
  /** Keep every letter's place while it decodes, for type that is not monospaced */
  steady?: boolean;
  /** Leave this many of the first letters out until the end. With `steady`, their places are kept. */
  skip?: number;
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
  el.replaceChildren(...Array.from(text, (c) => (isSpace(c) ? c : glyph('scramble-idle', IDLE_CHAR))));
}

/** Decode `text` into `el`. Returns a function that stops it. */
export function scramble(
  el: HTMLElement,
  text: string,
  { duration = 900, delay = 0, glyphs = HEX_GLYPHS, pace = 0, steady = false, skip = 0 }: ScrambleOptions = {},
): () => void {
  // Each character is born, then resolves, at its own moment, with a
  // left-to-right bias so the line reads as directional but organic.
  const birthWindow = duration * 0.3;
  const resolveWindow = duration * 0.7;
  const birth: number[] = [];
  const resolve: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const bias = (i / text.length) * birthWindow * 0.5;
    birth[i] = bias + Math.random() * birthWindow * 0.5;
    resolve[i] = birthWindow + bias + Math.random() * resolveWindow * 0.4;
  }

  const idle = (letter: string) =>
    steady ? stand('idle', IDLE_CHAR, letter) : glyph('scramble-idle', IDLE_CHAR);
  const spin = (letter: string) => {
    const char = glyphs[Math.floor(Math.random() * glyphs.length)];
    return steady ? stand('glyph', char, letter) : glyph('scramble-glyph', char);
  };

  const show = (chars: (string | HTMLElement)[]) =>
    el.replaceChildren(...(steady ? byWord(chars) : chars));

  const leave = (letter: string) => glyph('scramble-stand', letter);
  show(Array.from(text, (c, i) => (isSpace(c) ? c : i < skip ? leave(c) : idle(c))));

  let frame = 0;
  let start: number | null = null;
  let drawn = -Infinity;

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
    show(
      Array.from({ length: text.length }, (_, i) => {
        if (i < skip) return leave(text[i]);
        if (isSpace(text[i]) || elapsed >= resolve[i]) return text[i];
        return elapsed >= birth[i] ? spin(text[i]) : idle(text[i]);
      }),
    );
  };

  const timer = setTimeout(() => {
    frame = requestAnimationFrame(step);
  }, delay);

  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
