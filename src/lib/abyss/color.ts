/**
 * Just enough colour science for a palette that is computed, not chosen: OKLCH to sRGB,
 * WCAG contrast, and a solver that nudges a colour's lightness until text in it reads.
 */

export type LCH = [l: number, c: number, h: number];
export type RGB = [r: number, g: number, b: number]; // 0..1, gamma-encoded sRGB

const RAD = Math.PI / 180;

export function oklchToLinear([l, c, h]: LCH): RGB {
  const a = c * Math.cos(h * RAD);
  const b = c * Math.sin(h * RAD);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3, M = m_ ** 3, S = s_ ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

const enc = (x: number) => {
  const v = Math.min(1, Math.max(0, x));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};

export function oklchToRgb(c: LCH): RGB {
  const [r, g, b] = oklchToLinear(c);
  return [enc(r), enc(g), enc(b)];
}

/** relative luminance of an OKLCH colour (clamped into sRGB) */
export function luminance(c: LCH) {
  const [r, g, b] = oklchToLinear(c).map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: LCH, b: LCH) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Move `c`'s lightness away from `bg` (toward white on dark, black on light) until it
 * reaches `min` contrast. Hue and chroma stay; chroma eases off near the extremes so the
 * colour stays inside sRGB.
 */
export function ensureContrast(c: LCH, bg: LCH, min: number, darkInk: boolean): LCH {
  let [l, ch, h] = c;
  for (let i = 0; i < 40 && contrast([l, ch, h], bg) < min; i++) {
    l = darkInk ? l - 0.015 : l + 0.015;
    if (l < 0.12 || l > 0.97) ch *= 0.9;
    l = Math.min(0.99, Math.max(0.05, l));
  }
  return [l, ch, h];
}

export const css = ([l, c, h]: LCH, a?: number) =>
  `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)}${a != null && a < 1 ? ` / ${a.toFixed(3)}` : ''})`;

export const mixLch = (a: LCH, b: LCH, t: number): LCH => {
  let dh = b[2] - a[2];
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (a[2] + dh * t + 360) % 360];
};

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
