/**
 * The palette is the hour. Instead of a dusk / golden-hour switch, every colour on the
 * page follows the real sun over Ocean Beach (and, at night, the real moon).
 *
 * The page colour comes from keyframes on the sun's altitude, with separate morning and
 * evening paths (blue hour before sunrise, plum and rose after sunset). It stays dark
 * until the sun is a degree or two up and crosses to light within a few degrees, so it
 * spends minutes, not hours, at mid-grey.
 *
 * Every ink is then SOLVED against the page colour for a target WCAG contrast, so text
 * stays readable at every hour by construction: foreground 13:1, muted 7:1, faint 4.7:1,
 * accents, routes and states 5:1. Inks flip from light to dark where the page's luminance
 * makes both sides clear 4.5:1. While the ink is dark, <html data-theme="warm"> is set so
 * older rules written for the light theme keep applying.
 */
import { sunPosition } from './ocean';
import { moonIllumination, moonPosition } from './sky';

export type RGB = [number, number, number];
type LCH = [number, number, number];

/* ───────────── colour maths: OKLCH ↔ linear sRGB, WCAG luminance ───────────── */

function oklchToLinear([L, C, H]: LCH): RGB {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const inGamut = (c: RGB) => c.every((v) => v >= -0.0005 && v <= 1.0005);
/** reduce chroma until the colour is displayable */
function fit([L, C, H]: LCH): LCH {
  let c = C;
  while (c > 0 && !inGamut(oklchToLinear([L, c, H]))) c -= 0.005;
  return [L, Math.max(0, c), H];
}
const lum = (lch: LCH) => {
  const [r, g, b] = oklchToLinear(lch).map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (y1: number, y2: number) => (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);
const enc = (v: number) => {
  const x = Math.min(1, Math.max(0, v));
  return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
};
export const toRgb = (lch: LCH): RGB => oklchToLinear(fit(lch)).map(enc) as RGB;
const css = ([L, C, H]: LCH, alpha?: number) => `oklch(${L.toFixed(4)} ${C.toFixed(4)} ${H.toFixed(1)}${alpha != null ? ` / ${alpha.toFixed(3)}` : ''})`;

/**
 * The ink of hue H and chroma C nearest the page colour that still reaches `target`
 * contrast, on the light side or the dark side. Falls back to the extreme it can reach.
 */
function solve(bgY: number, light: boolean, C: number, H: number, target: number): LCH {
  let lo = light ? 0.3 : 0;
  let hi = light ? 1 : 0.75;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const ok = contrast(lum(fit([mid, C, H])), bgY) >= target;
    if (light) ok ? (hi = mid) : (lo = mid);
    else ok ? (lo = mid) : (hi = mid);
  }
  return fit([light ? hi : lo, C, H]);
}

/* ───────────── the page colour through the day ───────────── */

// [sun altitude°, L, C, H]
// Light rises: the page stays dark well past sunrise's first glow and climbs through
// plum, rose and amber over ~15° of sun, so a time-lapse reads as dawn, not a flashbulb.
// By day it settles to the Outer Sunset's pale fog-blue; golden hour runs warm.
const EVENING: number[][] = [
  [-90, 0.135, 0.016, 290],
  [-18, 0.145, 0.016, 292],
  [-12, 0.16, 0.032, 288],
  [-7, 0.19, 0.055, 297],
  [-3, 0.235, 0.075, 316],
  [0, 0.3, 0.085, 334],
  [3, 0.42, 0.085, 350],
  [6, 0.58, 0.075, 18],
  [9, 0.72, 0.065, 42],
  [13, 0.83, 0.055, 62],
  [20, 0.87, 0.04, 75],
  [26, 0.872, 0.008, 140],
  [32, 0.875, 0.026, 205],
  [60, 0.885, 0.032, 228],
  [90, 0.89, 0.032, 230],
];
const MORNING: number[][] = [
  [-90, 0.135, 0.016, 290],
  [-18, 0.145, 0.016, 290],
  [-12, 0.165, 0.032, 275],
  [-7, 0.2, 0.05, 262],
  [-3, 0.25, 0.062, 285],
  [0, 0.31, 0.072, 318],
  [3, 0.43, 0.072, 336],
  [6, 0.59, 0.065, 8],
  [9, 0.73, 0.055, 35],
  [13, 0.84, 0.045, 55],
  [20, 0.875, 0.032, 80],
  [26, 0.876, 0.008, 140],
  [32, 0.877, 0.026, 205],
  [60, 0.885, 0.032, 228],
  [90, 0.89, 0.032, 230],
];

const lerpHue = (a: number, b: number, t: number) => {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
};
const smooth = (t: number) => t * t * (3 - 2 * t);

function background(alt: number, morning: boolean): LCH {
  const k = morning ? MORNING : EVENING;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (alt >= a[0] && alt <= b[0]) {
      const t = smooth((alt - a[0]) / (b[0] - a[0]));
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, lerpHue(a[3], b[3], t)];
    }
  }
  return [k[k.length - 1][1], k[k.length - 1][2], k[k.length - 1][3]];
}

/* ───────────── the palette ───────────── */

const ROUTE_HUES = { core: [0.19, 300], hardware: [0.165, 55], software: [0.15, 160], claude: [0.2, 28], config: [0.15, 268], automation: [0.12, 195] } as const;
const STATUS_HUES = { online: [0.17, 152], deploying: [0.15, 85], standby: [0.045, 250], advisory: [0.19, 38], offline: [0.012, 285] } as const;

export interface Palette {
  t: number;
  sun: { alt: number; az: number };
  moon: { alt: number; az: number; fraction: number; phase: number; angle: number };
  /** 0 night … 1 full day, smooth through twilight */
  daylight: number;
  /** how close the sun is to the horizon, for the sunset glow (0..1) */
  glow: number;
  /** ink is dark (page is light) */
  light: boolean;
  vars: Record<string, string>;
  rgb: {
    bg: RGB; fg: RGB; muted: RGB; faint: RGB; primary: RGB; ember: RGB; pink: RGB;
    /** sky colour at the zenith and just above the horizon */
    zenith: RGB; horizon: RGB; water: RGB; sun: RGB;
    routes: Record<string, RGB>;
  };
}

export function palette(t: number): Palette {
  const sun = sunPosition(t);
  const moonPos = moonPosition(t);
  const moonIl = moonIllumination(t);
  const morning = sun.az < 180;
  let bg = background(sun.alt, morning);

  // moonlight: a bright moon well up lifts the night a touch and cools it
  const night = smooth(Math.min(1, Math.max(0, (-sun.alt - 6) / 10)));
  const moonUp = smooth(Math.min(1, Math.max(0, moonPos.alt / 25)));
  const moonlight = night * moonUp * moonIl.fraction;
  if (moonlight > 0) bg = [bg[0] + 0.03 * moonlight, bg[1] + 0.012 * moonlight, lerpHue(bg[2], 262, 0.5 * moonlight)];

  bg = fit(bg);
  const bgY = lum(bg);

  // the sky and sea behind the text, worked out first so every ink can be solved against
  // the hardest of them, not just the page colour
  const glow = Math.exp(-((sun.alt + 1.5) ** 2) / (2 * 6 ** 2));
  // we face west: a sun behind us (dawn) only blushes the western sky
  const facing = 0.35 + 0.65 * Math.max(0, Math.cos(((sun.az - 270) * Math.PI) / 180));
  const g2 = glow * facing;
  const highSun = smooth(Math.min(1, Math.max(0, (sun.alt - 12) / 20)));
  const day = smooth(Math.min(1, Math.max(0, (bg[0] - 0.3) / 0.4)));
  // near the light/dark crossing the sky flattens toward the page, so whichever ink is in
  // use stays readable over all of it
  const spread = 1 - Math.exp(-(((bg[0] - 0.58) / 0.09) ** 2));
  // mix through OKLab, not round the hue wheel: blue sky into amber haze must not pass through green
  const mixL = (a: LCH, b: LCH, k: number): LCH => {
    const ax = a[1] * Math.cos((a[2] * Math.PI) / 180), ay = a[1] * Math.sin((a[2] * Math.PI) / 180);
    const bx = b[1] * Math.cos((b[2] * Math.PI) / 180), by = b[1] * Math.sin((b[2] * Math.PI) / 180);
    const x = ax + (bx - ax) * k, y = ay + (by - ay) * k;
    return [a[0] + (b[0] - a[0]) * k, Math.hypot(x, y), ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360];
  };
  const toward = (c: LCH): LCH => fit(mixL(bg, c, spread));
  const zenith: LCH = toward(
    mixL([bg[0] * 0.82, bg[1] * 1.1, lerpHue(bg[2], 265, 0.3)], mixL([bg[0] - 0.05, bg[1] + 0.02, bg[2]], [0.8, 0.05, 238], highSun), day),
  );
  const horizonL: LCH = toward(
    mixL(
      [bg[0] + 0.05 * g2 + 0.035, bg[1] + 0.05 * g2, lerpHue(bg[2], morning ? 40 : 30, 0.6 * g2)],
      [Math.min(0.97, bg[0] + 0.07), bg[1] * 0.7 + 0.03 * g2, lerpHue(bg[2], morning ? 55 : 65, 0.5)],
      day,
    ),
  );
  // the sea keeps the sky's hue by day, toward sand at golden hour; at night it cools toward blue
  const water: LCH = toward(mixL([bg[0] * 0.985, bg[1] * 0.8, lerpHue(bg[2], 230, 0.25)], [bg[0] * 0.95, bg[1] * 0.6, lerpHue(bg[2], 35 + 190 * highSun, 0.45)], day));
  const refs = [bgY, lum(zenith), lum(water)];
  // light ink or dark: whichever reaches more contrast against the hardest surface behind it
  const lo = Math.min(...refs), hi = Math.max(...refs);
  const light = (lo + 0.05) / 0.05 > 1.05 / (hi + 0.05);
  const inkLight = !light;
  const refY = inkLight ? hi : lo;

  const fg = solve(refY, inkLight, inkLight ? 0.012 : 0.02, inkLight ? 75 : 50, 13);
  const muted = solve(refY, inkLight, 0.02, inkLight ? 285 : 50, 7);
  const faint = solve(refY, inkLight, 0.02, inkLight ? 285 : 50, 4.7);
  const primary = solve(refY, inkLight, inkLight ? 0.19 : 0.22, 300, 5.2);
  const ember = solve(refY, inkLight, inkLight ? 0.165 : 0.18, inkLight ? 55 : 45, 6);
  const pink = solve(refY, inkLight, 0.21, 345, 5);
  const routes = Object.fromEntries(Object.entries(ROUTE_HUES).map(([k, [c, h]]) => [k, solve(refY, inkLight, c, h, 5)])) as Record<string, LCH>;
  const status = Object.fromEntries(Object.entries(STATUS_HUES).map(([k, [c, h]]) => [k, solve(refY, inkLight, c, h, 5)])) as Record<string, LCH>;
  const destructive = solve(refY, inkLight, 0.2, 25, 5);

  // surfaces lean from the page toward the ink
  const lean = (amt: number): LCH => fit([bg[0] + (fg[0] - bg[0]) * amt, bg[1] * (1 - amt), bg[2]]);
  const surface = lean(inkLight ? 0.035 : 0.025);
  const surface2 = lean(inkLight ? 0.07 : 0.055);
  const popover = lean(inkLight ? 0.065 : 0.015);
  const inkLine = inkLight ? '1 0 0' : '0.3 0.03 50';

  const vars: Record<string, string> = {
    '--background': css(bg),
    '--foreground': css(fg),
    '--surface': css(surface),
    '--surface-2': css(surface2),
    '--card': css(surface, inkLight ? 0.72 : 0.8),
    '--popover': css(popover),
    '--primary': css(primary),
    '--primary-foreground': css(inkLight ? fit([0.16, 0.02, 292]) : fit([0.985, 0.005, 75])),
    '--ember': css(ember),
    '--ember-foreground': css(inkLight ? fit([0.18, 0.03, 50]) : fit([0.985, 0.005, 75])),
    '--dusk-pink': css(pink),
    '--secondary': css(surface2),
    '--muted': css(surface),
    '--muted-foreground': css(muted),
    '--faint-foreground': css(faint),
    '--accent': css(surface2),
    '--destructive': css(destructive),
    '--border': `oklch(${inkLine} / ${inkLight ? 0.08 : 0.12})`,
    '--border-strong': `oklch(${inkLine} / ${inkLight ? 0.14 : 0.2})`,
    '--input': `oklch(${inkLine} / ${inkLight ? 0.12 : 0.18})`,
    '--ring': css(primary, 0.6),
    '--highlight': inkLight ? 'oklch(1 0 0 / 0.04)' : 'oklch(1 0 0 / 0.6)',
    '--grid-dot': `oklch(${inkLine} / ${inkLight ? 0.035 : 0.06})`,
    '--vignette': `radial-gradient(ellipse at 50% 45%, transparent 40%, ${css(fit([bg[0] * (inkLight ? 0.7 : 0.9), bg[1], bg[2]]), inkLight ? 0.55 : 0.35)} 100%)`,
  };
  for (const [k, v] of Object.entries(routes)) vars[`--route-${k}`] = css(v);
  for (const [k, v] of Object.entries(status)) vars[`--status-${k}`] = css(v);

  const daylight = smooth(Math.min(1, Math.max(0, (sun.alt + 6) / 14)));
  const sunCol: LCH = inkLight ? ember : fit([0.975, 0.07, 88]);

  return {
    t,
    sun,
    moon: { ...moonPos, ...moonIl },
    daylight,
    glow: glow * facing,
    light,
    vars,
    rgb: {
      bg: toRgb(bg), fg: toRgb(fg), muted: toRgb(muted), faint: toRgb(faint), primary: toRgb(primary), ember: toRgb(ember), pink: toRgb(pink),
      zenith: toRgb(zenith), horizon: toRgb(horizonL), water: toRgb(water), sun: toRgb(sunCol),
      routes: Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, toRgb(v)])),
    },
  };
}

/* ───────────── applying it ───────────── */

let lastKey = '';
/** Write a palette onto <html>. Cheap to call every frame: skips if nothing visible changed. */
export function applyPalette(p: Palette) {
  if ((window as unknown as { __noPal?: boolean }).__noPal) return;
  const key = `${p.vars['--background']}|${p.vars['--foreground']}|${p.vars['--primary']}`;
  if (key === lastKey) return;
  lastKey = key;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(p.vars)) root.style.setProperty(k, v);
  if (p.light) root.dataset.theme = 'warm';
  else delete root.dataset.theme;
  root.style.colorScheme = p.light ? 'light' : 'dark';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = `rgb(${p.rgb.bg.join(',')})`;
}

/* ───────────── the clock everything reads ───────────── */

/**
 * One shared clock. `offset` previews another hour (the hour dial); `scrub` is the
 * extra time the scroll is turning through. Subscribers are told on every change.
 */
type Listener = () => void;
export const clock = {
  offset: 0,
  scrub: 0,
  listeners: new Set<Listener>(),
  now() {
    return Date.now() + this.offset + this.scrub;
  },
  set(part: 'offset' | 'scrub', v: number) {
    if (this[part] === v) return;
    this[part] = v;
    // the scrub changes every scroll frame; frame loops read now() themselves, so only a
    // change of preview hour is broadcast
    if (part === 'offset') this.listeners.forEach((f) => f());
  },
  subscribe(f: Listener) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  },
};
if (typeof window !== 'undefined') (window as unknown as { __almanacClock: typeof clock }).__almanacClock = clock;
