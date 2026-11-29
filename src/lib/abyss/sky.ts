/**
 * The light over Ocean Beach, right now (or at the hour a visitor is previewing), and the
 * whole palette it implies.
 *
 * Nothing here is a theme. The page's colours are a function of where the real sun and
 * moon are and how deep you are: light is brightest at noon on the surface and dies with
 * depth, red first. The UI tokens follow the light, and every text colour is solved for
 * contrast against the background it will sit on, so it reads at every hour and depth.
 */
import { sunPosition, OCEAN_BEACH } from '@/lib/ocean';
import { clamp, contrast, css, ensureContrast, mixLch, oklchToRgb, smooth, type LCH, type RGB } from './color';

const RAD = Math.PI / 180;

/* ───────────── the clock (with a visitor's preview offset) ───────────── */

type Listener = () => void;
const clock = { offset: 0, listeners: new Set<Listener>() };

/** ms the visitor has scrubbed away from now (0 = live) */
export const getOffset = () => clock.offset;
export function setOffset(ms: number) {
  clock.offset = ms;
  clock.listeners.forEach((l) => l());
}
export function onClock(l: Listener) {
  clock.listeners.add(l);
  return () => clock.listeners.delete(l);
}
export const skyNow = () => Date.now() + clock.offset;

/** "?hour=6:30" previews that local (SF) time today. Returns the offset in ms, or 0. */
export function offsetForHour(hhmm: string | null, now = Date.now()): number {
  if (!hhmm) return 0;
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(hhmm.trim());
  if (!m) return 0;
  const target = Number(m[1]) * 60 + Number(m[2] ?? 0);
  const cur = sfMinutes(now);
  let d = target - cur;
  if (d > 720) d -= 1440;
  if (d < -720) d += 1440;
  return d * 60_000;
}

/** minutes past midnight in San Francisco */
export function sfMinutes(t: number) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(t));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const mi = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + mi;
}

export function sfClock(t: number) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t));
}

/* ───────────── the moon (low precision, after suncalc) ───────────── */

const E = RAD * 23.4397;
const ra = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l));
const decl = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l));
const days = (t: number) => t / 86_400_000 - 0.5 + 2440588 - 2451545;

function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: decl(L, 0), ra: ra(L, 0) };
}
function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  return { ra: ra(l, b), dec: decl(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

/** Moon altitude/azimuth (degrees, azimuth clockwise from north) and lit fraction. */
export function moonPosition(t: number, lat = OCEAN_BEACH.lat, lon = OCEAN_BEACH.lon) {
  const d = days(t);
  const c = moonCoords(d);
  const H = RAD * (280.16 + 360.9856235 * d) - RAD * -lon - c.ra;
  const phi = RAD * lat;
  const alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
  const azS = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi));
  const s = sunCoords(d);
  const sd = 149598000;
  const p = Math.acos(Math.sin(s.dec) * Math.sin(c.dec) + Math.cos(s.dec) * Math.cos(c.dec) * Math.cos(s.ra - c.ra));
  const inc = Math.atan2(sd * Math.sin(p), c.dist - sd * Math.cos(p));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - c.ra), Math.sin(s.dec) * Math.cos(c.dec) - Math.cos(s.dec) * Math.sin(c.dec) * Math.cos(s.ra - c.ra));
  return {
    alt: alt / RAD,
    az: ((azS / RAD + 180) % 360 + 360) % 360,
    fraction: (1 + Math.cos(inc)) / 2,
    /** 0 new → 0.5 full → 1 new */
    phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI,
  };
}

export function moonName(phase: number) {
  const names = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
  return names[Math.round(phase * 8) % 8];
}

/* ───────────── light ───────────── */

export interface Sky {
  t: number;
  sun: { alt: number; az: number };
  moon: ReturnType<typeof moonPosition>;
  /** 0 darkest night … 1 high noon, at the surface */
  light: number;
  morning: boolean;
  /** what to call this part of the day */
  phase: string;
}

/** Surface light from the sun's altitude, plus a little from a high full moon. */
function lightFrom(alt: number, moonAlt: number, moonFrac: number) {
  const sun =
    alt < -18 ? 0 :
    alt < -6 ? 0.12 * smooth(-18, -6, alt) :
    alt < -1 ? 0.12 + 0.18 * smooth(-6, -1, alt) :
    alt < 1.5 ? 0.3 + 0.32 * smooth(-1, 1.5, alt) :
    alt < 10 ? 0.62 + 0.23 * smooth(1.5, 10, alt) :
    0.85 + 0.15 * smooth(10, 45, alt);
  const moon = moonAlt > 0 ? 0.05 * moonFrac * smooth(0, 25, moonAlt) : 0;
  return clamp(sun + (alt < -6 ? moon : 0));
}

function phaseName(alt: number, morning: boolean) {
  if (alt < -18) return 'night';
  if (alt < -6) return morning ? 'first light' : 'last light';
  if (alt < -0.8) return morning ? 'dawn' : 'dusk';
  if (alt < 10) return morning ? 'sunrise' : 'golden hour';
  if (alt < 25) return morning ? 'morning' : 'afternoon';
  return 'midday';
}

export function skyAt(t: number): Sky {
  const sun = sunPosition(t);
  const moon = moonPosition(t);
  const morning = sun.az < 180;
  return { t, sun, moon, light: lightFrom(sun.alt, moon.alt, moon.fraction), morning, phase: phaseName(sun.alt, morning) };
}

/* ───────────── colour of the sky and the water ───────────── */

/** the sky straight up, by sun altitude; dawn runs rose, dusk runs violet */
function skyHue(s: Sky): LCH {
  const a = s.sun.alt;
  const K: Array<[number, LCH, LCH]> = [
    // alt, evening, morning
    [-90, [0.13, 0.022, 284], [0.13, 0.022, 284]],
    [-18, [0.14, 0.026, 286], [0.14, 0.026, 280]],
    [-10, [0.17, 0.04, 292], [0.17, 0.036, 276]],
    [-5, [0.21, 0.06, 302], [0.21, 0.05, 296]],
    [-1.5, [0.24, 0.075, 328], [0.245, 0.06, 330]],
    [1.5, [0.83, 0.07, 52], [0.85, 0.05, 22]],
    [6, [0.87, 0.065, 62], [0.88, 0.045, 40]],
    [14, [0.92, 0.04, 74], [0.92, 0.03, 62]],
    [30, [0.955, 0.02, 82], [0.955, 0.018, 78]],
    [90, [0.97, 0.012, 85], [0.97, 0.012, 85]],
  ];
  let i = 0;
  while (i < K.length - 2 && a > K[i + 1][0]) i++;
  const [a0, e0, m0] = K[i];
  const [a1, e1, m1] = K[i + 1];
  const f = clamp((a - a0) / (a1 - a0));
  // the jump across the unreadable middle is a step (CSS eases it); no hour sits in the middle
  const g = a0 === -1.5 ? (f < 0.5 ? 0 : 1) : f;
  const ev = mixLch(e0, e1, g);
  const mo = mixLch(m0, m1, g);
  let c = s.morning ? mo : ev;
  // a bright moon silvers the night a little
  if (s.light < 0.3 && s.moon.alt > 0) c = mixLch(c, [c[0] + 0.03, 0.02, 262], 0.6 * s.moon.fraction * smooth(0, 30, s.moon.alt));
  return c;
}

/** how much light is left at a depth: Beer–Lambert, ~90m scale (sunlit zone ends near 200m) */
export const lightAtDepth = (surface: number, depth: number) => surface * Math.exp(-Math.max(0, depth) / 90);

/**
 * The water's colour at a depth, physically smooth (for the picture). Above 0m this is the
 * sea surface; underwater it darkens and shifts to violet-blue as red is absorbed.
 */
export function waterColor(s: Sky, depth: number): LCH {
  const b = lightAtDepth(s.light, depth);
  const surf = skyHue(s);
  const blueShift = 1 - Math.exp(-Math.max(0, depth) / 55);
  // a little moon and starlight lingers near the top even at night
  const raw = 0.085 + 0.8 * b ** 0.85 + 0.05 * Math.exp(-Math.max(0, depth) / 35) * (1 - s.light);
  // the picture passes quickly through the middle tones, where neither ink would read
  const L = raw < 0.42 ? 0.085 + (raw - 0.085) * (0.215 / 0.335) : raw > 0.58 ? 0.72 + (raw - 0.58) * (0.165 / 0.305) : 0.3 + smooth(0.42, 0.58, raw) * 0.42;
  const h = mixLch(surf, [L, 0.06, 258], 0.55 + 0.45 * blueShift)[2];
  const c = (0.035 + 0.045 * b) * (1 - 0.4 * smooth(600, 3000, depth));
  return [L, c, h];
}

/**
 * The UI background at a depth: the water's colour, except that its lightness never sits
 * in the middle band where neither light nor dark ink reads. It jumps across it quickly.
 */
export function backgroundAt(s: Sky, depth: number): LCH {
  if (depth <= 0) return skyHue(s);
  const w = waterColor(s, depth);
  const img = w[0];
  const dark = 0.1 + (0.26 - 0.1) * clamp((img - 0.085) / (0.51 - 0.085));
  const light = 0.78 + (0.96 - 0.78) * clamp((img - 0.51) / (0.885 - 0.51));
  const L = img < 0.51 ? dark : light;
  return [L, w[1], w[2]];
}

/* ───────────── tokens ───────────── */

const DARK: Record<string, LCH> = {
  primary: [0.7, 0.19, 300], ember: [0.76, 0.165, 55], 'dusk-pink': [0.7, 0.21, 345], destructive: [0.66, 0.2, 25],
  'status-online': [0.79, 0.17, 152], 'status-deploying': [0.83, 0.15, 85], 'status-standby': [0.7, 0.045, 250],
  'status-advisory': [0.7, 0.19, 38], 'status-offline': [0.6, 0.012, 285],
  'route-core': [0.7, 0.19, 300], 'route-hardware': [0.76, 0.165, 55], 'route-software': [0.77, 0.15, 160],
  'route-claude': [0.67, 0.2, 28], 'route-config': [0.68, 0.15, 268], 'route-automation': [0.77, 0.12, 195],
};
const LIGHT: Record<string, LCH> = {
  primary: [0.52, 0.22, 300], ember: [0.56, 0.18, 45], 'dusk-pink': [0.56, 0.22, 345], destructive: [0.55, 0.21, 27],
  'status-online': [0.5, 0.14, 152], 'status-deploying': [0.52, 0.12, 70], 'status-standby': [0.5, 0.05, 250],
  'status-advisory': [0.53, 0.19, 35], 'status-offline': [0.5, 0.012, 50],
  'route-core': [0.52, 0.22, 300], 'route-hardware': [0.56, 0.18, 45], 'route-software': [0.55, 0.14, 160],
  'route-claude': [0.55, 0.21, 27], 'route-config': [0.5, 0.17, 268], 'route-automation': [0.56, 0.11, 200],
};

export const ROUTE_KEYS = ['core', 'hardware', 'software', 'claude', 'config', 'automation'] as const;

export interface Palette {
  bg: LCH;
  darkInk: boolean;
  vars: Record<string, string>;
  rgb: { bg: RGB; fg: RGB; faint: RGB; primary: RGB; ember: RGB; pink: RGB; routes: Record<string, RGB>; status: Record<string, RGB> };
  /** the worst text contrast in this palette (for checks) */
  minContrast: number;
}

export function paletteAt(s: Sky, depth: number): Palette {
  const bg = backgroundAt(s, depth);
  const darkInk = bg[0] > 0.5;
  const fg0: LCH = darkInk ? [0.24, 0.02, 50] : [0.95, 0.012, 75];
  const fg = ensureContrast(fg0, bg, 12, darkInk);
  const muted = ensureContrast(mixLch(fg, bg, 0.28), bg, 7.5, darkInk);
  const faint = ensureContrast(mixLch(fg, bg, 0.45), bg, 5, darkInk);
  const lift = (d: number): LCH => [clamp(bg[0] + (darkInk ? -d : d)), bg[1] + 0.004, bg[2]];
  const base = darkInk ? LIGHT : DARK;
  const acc: Record<string, LCH> = {};
  for (const k in base) acc[k] = ensureContrast(base[k], bg, 5, darkInk);

  const v: Record<string, string> = {
    'color-scheme': darkInk ? 'light' : 'dark',
    '--background': css(bg),
    '--foreground': css(fg),
    '--surface': css(lift(0.03)),
    '--surface-2': css(lift(0.06)),
    '--card': css(lift(0.03), darkInk ? 0.8 : 0.72),
    '--popover': css(lift(0.055), 0.97),
    '--secondary': css(lift(0.09)),
    '--muted': css(lift(0.075)),
    '--accent': css(lift(0.095)),
    '--muted-foreground': css(muted),
    '--faint-foreground': css(faint),
    '--primary-foreground': css(darkInk ? [0.985, 0.005, 75] : [0.16, 0.02, 292]),
    '--ember-foreground': css(darkInk ? [0.985, 0.005, 75] : [0.18, 0.03, 50]),
    '--border': darkInk ? css([0.3, 0.03, 50], 0.13) : 'oklch(1 0 0 / 0.09)',
    '--border-strong': darkInk ? css([0.3, 0.03, 50], 0.22) : 'oklch(1 0 0 / 0.16)',
    '--input': darkInk ? css([0.3, 0.03, 50], 0.18) : 'oklch(1 0 0 / 0.12)',
    '--highlight': darkInk ? 'oklch(1 0 0 / 0.5)' : 'oklch(1 0 0 / 0.04)',
    '--grid-dot': css(fg, darkInk ? 0.06 : 0.035),
    '--ring': css(acc.primary, 0.6),
    '--vignette': `radial-gradient(ellipse at 50% 45%, transparent 42%, ${css(lift(-0.05), 0.5)} 100%)`,
  };
  for (const k in acc) v[`--${k}`] = css(acc[k]);
  // the first paint, before the canvas: the sky and sea as plain gradients
  const sc = skyColors(s);
  const rgbCss = (c: RGB) => `rgb(${c.map((x) => Math.round(x * 255)).join(' ')})`;
  v['--sky-horizon'] = rgbCss(sc.horizon);
  v['--sea'] = rgbCss(oklchToRgb(waterColor(s, 0)));

  const routes: Record<string, RGB> = {};
  for (const r of ROUTE_KEYS) routes[r] = oklchToRgb(acc[`route-${r}`]);
  const status: Record<string, RGB> = {};
  for (const k of ['online', 'deploying', 'standby', 'advisory', 'offline']) status[k] = oklchToRgb(acc[`status-${k}`]);

  const texts = [fg, muted, faint, ...Object.values(acc)];
  return {
    bg,
    darkInk,
    vars: v,
    rgb: { bg: oklchToRgb(bg), fg: oklchToRgb(fg), faint: oklchToRgb(faint), primary: oklchToRgb(acc.primary), ember: oklchToRgb(acc.ember), pink: oklchToRgb(acc['dusk-pink']), routes, status },
    minContrast: Math.min(...texts.map((c) => contrast(c, bg))),
  };
}

export function paletteCss(p: Palette) {
  return `:root{${Object.entries(p.vars).map(([k, v]) => `${k}:${v}`).join(';')}}`;
}

/** sky colours for the picture: zenith, horizon glow, sun, and the sea surface */
export function skyColors(s: Sky) {
  const zen = skyHue(s);
  const near = Math.exp(-((s.sun.alt + 1) ** 2) / (2 * 7 ** 2)); // sunset/sunrise strength
  const horizon: LCH = mixLch([Math.min(0.97, zen[0] + 0.06), zen[1] + 0.02, zen[2]], s.morning ? [0.78, 0.12, 20] : [0.74, 0.15, 48], 0.7 * near);
  const sun: LCH = s.sun.alt > 12 ? [0.98, 0.04, 90] : s.morning ? [0.86, 0.12, 50] : [0.8, 0.16, 55];
  return { zenith: oklchToRgb(zen), horizon: oklchToRgb(horizon), sun: oklchToRgb(sun), glow: near, pink: oklchToRgb([0.66, 0.19, 345]), violet: oklchToRgb([0.6, 0.17, 300]) };
}
