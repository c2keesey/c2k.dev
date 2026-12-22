/**
 * Daylight: the site's palette as a continuous function of the real sun over Ocean Beach.
 *
 * There is no light and dark theme any more. Every token (page, ink, panels, accents,
 * routes, statuses, and the world's own sky, water and chart colours) is computed from the
 * sun's altitude at this instant, so the page is deep violet at night, blue in the blue
 * hour, ember at sunset, warm paper through golden hour and plain paper at noon.
 *
 * Readability is enforced, not hoped for: after the blend, every text token is pushed
 * away from the page colour until it clears its contrast target (WCAG ratio). Around
 * sunrise and sunset the page passes through the middle tones for a few minutes; the ink
 * flips at the crossover so even then nothing drops under 4.5:1.
 *
 * The clock can be offset (the hour scrubber in the corner, or ?hour=6 in the URL) to
 * preview another time of day. The offset moves the sun, sky and tide, never the data.
 */
import { moonPosition, sunPosition } from './ocean';

/* ───────────── colour maths (OKLCH → sRGB, WCAG contrast) ───────────── */

export type LCH = [number, number, number];
export type RGB = [number, number, number]; // 0..255

function oklchToLinear([L, C, h]: LCH): [number, number, number] {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((x) => Math.min(1, Math.max(0, x))) as [number, number, number];
}

const toSrgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

export function lchToRgb(c: LCH): RGB {
  return oklchToLinear(c).map((x) => Math.round(toSrgb(x) * 255)) as RGB;
}

function luminance(c: LCH) {
  const [r, g, b] = oklchToLinear(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: LCH, b: LCH) {
  const A = luminance(a), B = luminance(b);
  return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
}

/** Move a colour's lightness away from the page until it clears `target` against every surface. */
function legible(c: LCH, grounds: LCH[], target: number): LCH {
  const worst = (x: LCH) => Math.min(...grounds.map((g) => contrast(x, g)));
  if (worst(c) >= target) return c;
  const darkGround = luminance(grounds[0]) < 0.18;
  let [L, C, h] = c;
  for (let i = 0; i < 60; i++) {
    L = darkGround ? Math.min(0.995, L + 0.012) : Math.max(0.05, L - 0.012);
    // the gamut narrows at the extremes; keep the hue, give up chroma
    if (L > 0.9 || L < 0.3) C *= 0.94;
    if (worst([L, C, h]) >= target) break;
  }
  return [L, C, h];
}

/* ───────────── keyframes ───────────── */

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixHue = (a: number, b: number, t: number) => {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
};
export const mixLch = (a: LCH, b: LCH, t: number): LCH => [mix(a[0], b[0], t), mix(a[1], b[1], t), mixHue(a[2], b[2], t)];
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The page's own colour family at a sun altitude. Each stop is a moment of the SF day;
 * between stops everything blends. `ink` is the starting foreground before the contrast pass.
 */
interface Stop { alt: number; bg: LCH; ink: LCH; sky: LCH; horizon: LCH; water: LCH; deep: LCH }
const STOPS: Stop[] = [
  // deep night: violet-black, the fog lit from below by sodium lamps
  { alt: -18, bg: [0.13, 0.012, 285], ink: [0.93, 0.01, 80], sky: [0.13, 0.02, 280], horizon: [0.17, 0.025, 290], water: [0.16, 0.03, 265], deep: [0.09, 0.03, 262] },
  // blue hour
  { alt: -8, bg: [0.15, 0.026, 272], ink: [0.94, 0.012, 75], sky: [0.2, 0.06, 268], horizon: [0.3, 0.07, 300], water: [0.2, 0.05, 255], deep: [0.1, 0.04, 258] },
  // just after sunset: the site's original dusk
  { alt: -2.5, bg: [0.145, 0.016, 294], ink: [0.94, 0.012, 75], sky: [0.24, 0.07, 300], horizon: [0.52, 0.14, 40], water: [0.24, 0.05, 245], deep: [0.11, 0.04, 260] },
  // the sun on the water (the flip happens around here)
  { alt: 0.5, bg: [0.16, 0.02, 310], ink: [0.95, 0.012, 75], sky: [0.4, 0.09, 330], horizon: [0.7, 0.15, 55], water: [0.32, 0.06, 230], deep: [0.13, 0.045, 255] },
  { alt: 2.5, bg: [0.955, 0.016, 68], ink: [0.24, 0.025, 45], sky: [0.82, 0.07, 60], horizon: [0.86, 0.11, 65], water: [0.6, 0.08, 215], deep: [0.32, 0.07, 245] },
  // golden hour: the original warm theme
  { alt: 10, bg: [0.972, 0.01, 75], ink: [0.24, 0.02, 50], sky: [0.9, 0.05, 80], horizon: [0.9, 0.07, 70], water: [0.66, 0.07, 210], deep: [0.36, 0.07, 240] },
  // full day: Outer Sunset paper, a little fog in it
  { alt: 35, bg: [0.978, 0.005, 95], ink: [0.23, 0.015, 260], sky: [0.93, 0.03, 235], horizon: [0.95, 0.02, 90], water: [0.68, 0.08, 220], deep: [0.38, 0.08, 245] },
];

function stopAt(alt: number) {
  if (alt <= STOPS[0].alt) return STOPS[0];
  if (alt >= STOPS[STOPS.length - 1].alt) return STOPS[STOPS.length - 1];
  let i = 0;
  while (alt > STOPS[i + 1].alt) i++;
  const a = STOPS[i], b = STOPS[i + 1];
  // the dark→light stops are only two degrees apart; ease inside every segment
  const t = smooth(0, 1, (alt - a.alt) / (b.alt - a.alt));
  const s = {} as Stop;
  for (const k of ['bg', 'ink', 'sky', 'horizon', 'water', 'deep'] as const) s[k] = mixLch(a[k], b[k], t);
  // the minutes the sun sits on the water: the page passes through mid-tones here, so it
  // takes the sunset's colour rather than going grey on the way between night and day
  const bump = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (alt + 1.5) / 5.5))));
  if (bump > 0) {
    s.bg = [s.bg[0], s.bg[1] + 0.07 * bump, mixHue(s.bg[2], 45, 0.9 * bump)];
    s.water = [s.water[0], s.water[1] + 0.03 * bump, mixHue(s.water[2], 255, 0.3 * bump)];
    s.deep = [s.deep[0], s.deep[1] + 0.02 * bump, s.deep[2]];
  }
  s.alt = alt;
  return s;
}

/* accent sets, from app.css: dark (dusk) and light (golden hour) */
const ACCENTS: Record<string, [LCH, LCH, number]> = {
  primary: [[0.7, 0.19, 300], [0.52, 0.22, 300], 4.6],
  ember: [[0.76, 0.165, 55], [0.56, 0.18, 45], 4.5],
  'dusk-pink': [[0.7, 0.21, 345], [0.56, 0.22, 345], 0],
  destructive: [[0.66, 0.2, 25], [0.55, 0.21, 27], 4.5],
  'status-online': [[0.79, 0.17, 152], [0.5, 0.14, 152], 4.5],
  'status-deploying': [[0.83, 0.15, 85], [0.52, 0.12, 70], 4.5],
  'status-standby': [[0.7, 0.045, 250], [0.5, 0.05, 250], 4.5],
  'status-advisory': [[0.7, 0.19, 38], [0.53, 0.19, 35], 4.5],
  'status-offline': [[0.6, 0.012, 285], [0.5, 0.012, 50], 4.5],
  'route-core': [[0.7, 0.19, 300], [0.52, 0.22, 300], 4.5],
  'route-hardware': [[0.76, 0.165, 55], [0.56, 0.18, 45], 4.5],
  'route-software': [[0.77, 0.15, 160], [0.55, 0.14, 160], 4.5],
  'route-claude': [[0.67, 0.2, 28], [0.55, 0.21, 27], 4.5],
  'route-config': [[0.68, 0.15, 268], [0.5, 0.17, 268], 4.5],
  'route-automation': [[0.77, 0.12, 195], [0.56, 0.11, 200], 4.5],
};

export interface Palette {
  /** sun altitude, degrees */
  alt: number;
  az: number;
  /** 0 = night palette, 1 = day palette */
  day: number;
  /** how much sunset is in the sky right now (0..1) */
  glow: number;
  /** 0..1, how dark the sky is (stars out) */
  dark: number;
  light: boolean;
  /** the moment's name, for the hour control */
  phase: string;
  /** the real moon: degrees, and how much of it is lit */
  moon: { alt: number; az: number; fraction: number; waxing: boolean };
  css: Record<string, string>;
  lch: Record<string, LCH>;
  rgb: Record<string, RGB>;
}

const css = ([L, C, h]: LCH, a?: number) => `oklch(${L.toFixed(4)} ${C.toFixed(4)} ${h.toFixed(1)}${a != null ? ` / ${a}` : ''})`;

function phaseOf(alt: number, rising: boolean) {
  if (alt < -18) return 'night';
  if (alt < -6) return rising ? 'first light' : 'blue hour';
  if (alt < -0.833) return rising ? 'dawn' : 'dusk';
  if (alt < 6) return rising ? 'sunrise' : 'sunset';
  if (alt < 15) return 'golden hour';
  return 'day';
}

export function paletteAt(t: number): Palette {
  const { alt, az } = sunPosition(t);
  const rising = sunPosition(t + 600_000).alt > alt;
  return paletteFor(alt, az, rising, moonPosition(t));
}

let deepMemo: Palette | null = null;
/**
 * The palette where no sunlight reaches. Below a few hundred metres the sea is the same
 * at noon as at midnight, so the seafloor, its chart and the network are always drawn
 * in this one, whatever the hour is at the surface.
 */
export function deepPalette(): Palette {
  return (deepMemo ??= paletteFor(-40, 0, false, { alt: -40, az: 0, fraction: 0, waxing: true }));
}

/**
 * The sky behind the writing. The top of the sky stays close to the page colour (that is
 * where the name and the quote sit); the hour's full colour is kept for the band above
 * the horizon. `e` is 0 at the horizon, 1 at the top of the screen.
 */
export function skyLch(p: Pick<Palette, 'lch'>, e: number): LCH {
  const top = mixLch(p.lch.background, p.lch.sky, 0.32);
  const t = Math.min(1, Math.max(0, e / 0.58));
  return mixLch(p.lch.horizon, top, t * t * (3 - 2 * t));
}

function paletteFor(alt: number, az: number, rising: boolean, moon: Palette['moon']): Palette {
  const s = stopAt(alt);
  const day = luminance(s.bg) > 0.18 ? 1 : 0;
  const dayT = smooth(0.5, 2.5, alt);
  const glow = Math.exp(-((alt + 1.5) ** 2) / (2 * 6 ** 2));
  const dark = Math.min(1, Math.max(0, (-alt - 4) / 10));

  const bg = s.bg;
  const lift = (d: number): LCH => [bg[0] + (day ? -d : d), bg[1] + 0.002, bg[2]];
  const surface = lift(0.03);
  const surface2 = lift(0.06);
  const popover = day ? ([Math.min(0.995, bg[0] + 0.015), bg[1] * 0.6, bg[2]] as LCH) : lift(0.055);
  // text also sits straight on the sky (the name, the quote): the sky's colour from the
  // top of the screen down to 40% above the horizon is a ground it has to clear too
  const skyGrounds = [1, 0.4].map((e) => skyLch({ lch: { background: bg, sky: s.sky, horizon: s.horizon } }, e));
  const grounds = [bg, surface, popover, ...skyGrounds];

  const lch: Record<string, LCH> = {
    background: bg,
    surface,
    'surface-2': surface2,
    popover,
    secondary: lift(0.08),
    muted: lift(0.07),
    accent: lift(0.09),
  };
  lch.foreground = legible(s.ink, grounds, 12);
  lch['muted-foreground'] = legible(mixLch(s.ink, bg, 0.3), grounds, 7);
  lch['faint-foreground'] = legible(mixLch(s.ink, bg, 0.45), grounds, 4.8);
  for (const [k, [d, l, target]] of Object.entries(ACCENTS)) {
    const base = mixLch(d, l, dayT);
    lch[k] = target ? legible(base, grounds, target) : base;
  }
  lch['primary-foreground'] = day ? [0.985, 0.005, 75] : [0.16, 0.02, 292];
  lch['ember-foreground'] = day ? [0.985, 0.005, 75] : [0.18, 0.03, 50];
  // the world
  lch.sky = s.sky;
  lch.horizon = s.horizon;
  lch.water = s.water;
  lch.deep = s.deep;
  lch['sky-top'] = skyGrounds[0];
  lch['sky-text'] = skyGrounds[1];

  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(lch)) out[`--${k}`] = css(v);
  const inkA = (a: number) => (day ? `oklch(0.3 0.03 50 / ${a})` : `oklch(1 0 0 / ${a})`);
  out['--card'] = css(surface, day ? 0.8 : 0.72);
  out['--card-foreground'] = out['--foreground'];
  out['--popover-foreground'] = out['--foreground'];
  out['--secondary-foreground'] = out['--foreground'];
  out['--accent-foreground'] = out['--foreground'];
  out['--border'] = inkA(day ? 0.12 : 0.08);
  out['--border-strong'] = inkA(day ? 0.2 : 0.14);
  out['--input'] = inkA(day ? 0.18 : 0.12);
  out['--highlight'] = day ? 'oklch(1 0 0 / 0.6)' : 'oklch(1 0 0 / 0.04)';
  out['--grid-dot'] = inkA(day ? 0.06 : 0.035);
  out['--ring'] = css(lch.primary, day ? 0.5 : 0.6);
  out['--vignette'] = day
    ? `radial-gradient(ellipse at 50% 45%, transparent 45%, ${css([bg[0] - 0.12, bg[1] + 0.02, bg[2]], 0.35)} 100%)`
    : `radial-gradient(ellipse at 50% 45%, transparent 40%, ${css([Math.max(0, bg[0] - 0.045), bg[1], bg[2]], 0.55)} 100%)`;

  const rgb: Record<string, RGB> = {};
  for (const [k, v] of Object.entries(lch)) rgb[k] = lchToRgb(v);

  return { alt, az, day: dayT, glow, dark, light: !!day, phase: phaseOf(alt, rising), moon, css: out, lch, rgb };
}

/* ───────────── the world clock (real time + a preview offset) ───────────── */

let offset = 0;
const listeners = new Set<(p: Palette) => void>();
let current: Palette | null = null;
let timer = 0;

/** ?hour=6 or ?hour=17.5 previews that SF hour today. */
function urlOffset(): number {
  if (typeof location === 'undefined') return 0;
  const q = new URLSearchParams(location.search);
  const h = q.get('hour');
  if (h != null && h !== '' && !Number.isNaN(Number(h))) return offsetForHour(Number(h));
  return 0;
}

/** SF wall-clock hour (0..24) at an instant. */
export function sfHour(t: number) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t));
  const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hh + mm / 60;
}

/** The offset that puts the world clock at `hour` SF time today. */
export function offsetForHour(hour: number) {
  const now = Date.now();
  let d = (hour - sfHour(now)) * 3_600_000;
  if (d > 12 * 3_600_000) d -= 24 * 3_600_000;
  if (d < -12 * 3_600_000) d += 24 * 3_600_000;
  return d;
}

export function worldNow() {
  return Date.now() + offset;
}
export function getOffset() {
  return offset;
}

export function apply(p: Palette, root: HTMLElement = document.documentElement) {
  for (const [k, v] of Object.entries(p.css)) root.style.setProperty(k, v);
  root.style.colorScheme = p.light ? 'light' : 'dark';
  // binary details still keyed on the old attribute (logo inversion and friends)
  if (p.light) root.dataset.theme = 'warm';
  else delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${p.rgb.background.join(',')})`);
}

/**
 * Below the light the page itself is drawn in the palette of the deep. The hour's palette
 * is still what listeners get (the water column needs to know what is overhead).
 */
let inDeep = false;
export function setDeep(v: boolean) {
  if (v === inDeep) return;
  inDeep = v;
  if (current && typeof document !== 'undefined') apply(v ? deepPalette() : current);
}
export const isDeep = () => inDeep;

function refresh() {
  current = paletteAt(worldNow());
  apply(inDeep ? deepPalette() : current);
  listeners.forEach((fn) => fn(current!));
}

export function setOffset(ms: number) {
  offset = ms;
  refresh();
}

export function getPalette(): Palette {
  if (!current) {
    offset = urlOffset();
    current = paletteAt(worldNow());
  }
  return current;
}

/** Start the clock (idempotent). Re-evaluates every 30s; the sun moves ~0.12° in that time. */
export function startDaylight() {
  if (timer || typeof window === 'undefined') return;
  getPalette();
  refresh();
  timer = window.setInterval(refresh, 30_000);
}

export function onPalette(fn: (p: Palette) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
