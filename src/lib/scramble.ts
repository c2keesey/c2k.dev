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
}

/** The placeholder shown before a decode starts. */
export function idleText(text: string): string {
  return text.replace(/[^ ]/g, IDLE_CHAR);
}

function glyph(className: string, char: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = char;
  return span;
}

export function setIdle(el: HTMLElement, text: string) {
  el.replaceChildren(...Array.from(text, (c) => (c === ' ' ? ' ' : glyph('scramble-idle', IDLE_CHAR))));
}

/** Decode `text` into `el`. Returns a function that stops it. */
export function scramble(
  el: HTMLElement,
  text: string,
  { duration = 900, delay = 0, glyphs = HEX_GLYPHS, pace = 0 }: ScrambleOptions = {},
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

  setIdle(el, text);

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
    el.replaceChildren(
      ...Array.from({ length: text.length }, (_, i) => {
        if (text[i] === ' ' || elapsed >= resolve[i]) return text[i];
        if (elapsed >= birth[i]) {
          return glyph('scramble-glyph', glyphs[Math.floor(Math.random() * glyphs.length)]);
        }
        return glyph('scramble-idle', IDLE_CHAR);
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
