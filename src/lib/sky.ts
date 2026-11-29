/**
 * The real sky over Ocean Beach, and the palette it lights the page with.
 *
 * Everything here is computed, so it needs no network: the sun and moon (SunCalc's
 * low-precision formulas), the moon's phase, the year's solstices and equinoxes, and the
 * site's whole colour system as a continuous function of the sun.
 *
 * The palette has two grounds. While the sun is up the page is light, warming toward
 * apricot as the sun drops; from the moment it sets the page is dark, sliding from
 * violet afterglow through blue hour into night navy. Within each ground every colour
 * moves continuously. The one switch between them happens when the real sun crosses the
 * horizon. A mid-grey ground can't hold readable text, so the page doesn't pass through
 * one: it changes ground in a slow 1.6s fade at sunrise and sunset, the way the street
 * lamps come on.
 *
 * Every text colour is checked against the ground (and the darkest and lightest parts of
 * the sky behind it) and nudged until it clears its contrast floor, so any hour reads.
 */
import { OCEAN_BEACH, sunPosition } from './ocean';

const RAD = Math.PI / 180;
const DAY = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQ = RAD * 23.4397;

const toDays = (t: number) => t / DAY - 0.5 + J1970 - J2000;
const ra = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(OBLIQ) - Math.tan(b) * Math.sin(OBLIQ), Math.cos(l));
const dec = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(OBLIQ) + Math.cos(b) * Math.sin(OBLIQ) * Math.sin(l));

function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: dec(L, 0), ra: ra(L, 0), lon: L };
}

function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  return { ra: ra(l, b), dec: dec(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

/** Moon altitude and azimuth (degrees, azimuth clockwise from north). */
export function moonPosition(t: number, lat = OCEAN_BEACH.lat, lon = OCEAN_BEACH.lon) {
  const d = toDays(t);
  const c = moonCoords(d);
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - c.ra;
  const phi = RAD * lat;
  const alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi));
  return { alt: alt / RAD, az: ((az / RAD + 180) % 360 + 360) % 360 };
}

/** fraction lit (0..1); phase 0 new → 0.5 full → 1 new; waxing while phase < 0.5 */
export function moonIllumination(t: number) {
  const d = toDays(t);
  const s = sunCoords(d);
  const m = moonCoords(d);
  const sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra),
  );
  const fraction = (1 + Math.cos(inc)) / 2;
  const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI;
  return { fraction, phase, waxing: phase < 0.5 };
}

export function moonPhaseName(phase: number) {
  const names = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
  return names[Math.round(phase * 8) % 8];
}

/** Solstices and equinoxes between two times: when the sun's ecliptic longitude crosses a quarter. */
export function seasonMarks(from: number, to: number) {
  const names = ['spring equinox', 'summer solstice', 'autumn equinox', 'winter solstice'];
  const q = (t: number) => {
    const lon = ((sunCoords(toDays(t)).lon / RAD) % 360 + 360) % 360;
    return Math.floor(lon / 90);
  };
  const out: { t: number; name: string }[] = [];
  let prev = q(from);
  for (let t = from + 6 * 3_600_000; t <= to; t += 6 * 3_600_000) {
    const c = q(t);
    if (c !== prev) out.push({ t, name: names[c] });
    prev = c;
  }
  return out;
}

/** Next sunrise/sunset after `from` (within 26h). */
export function nextCrossing(from: number, kind: 'rise' | 'set') {
  const step = 60_000;
  let prev = sunPosition(from).alt + 0.833;
  for (let t = from + step; t < from + 26 * 3_600_000; t += step) {
    const a = sunPosition(t).alt + 0.833;
    if (kind === 'set' && prev > 0 && a <= 0) return t;
    if (kind === 'rise' && prev < 0 && a >= 0) return t;
    prev = a;
  }
  return null;
}

/* ───────────── colour ───────────── */

export type LCH = [number, number, number];
export type RGB = [number, number, number];

/** oklch → linear sRGB → gamma sRGB (0..255, clamped) */
export function oklchToRgb([L, C, H]: LCH): RGB {
  const a = C * Math.cos(H * RAD);
  const b = C * Math.sin(H * RAD);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((v) => {
    const c = Math.min(1, Math.max(0, v));
    return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
  }) as RGB;
}

function luminance([r, g, b]: RGB) {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: LCH, b: LCH) {
  const la = luminance(oklchToRgb(a));
  const lb = luminance(oklchToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Move a text colour's lightness away from its grounds until it clears `min` on every one. */
function guard(c: LCH, grounds: LCH[], min: number, dark: boolean): LCH {
  let [L, C, H] = c;
  for (let i = 0; i < 60; i++) {
    if (grounds.every((g) => contrast([L, C, H], g) >= min + 0.08)) break;
    L = dark ? Math.min(0.995, L + 0.01) : Math.max(0.05, L - 0.01);
  }
  return [L, C, H];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function lerpHue(a: number, b: number, t: number) {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
}
const mix = (a: LCH, b: LCH, t: number): LCH => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerpHue(a[2], b[2], t)];

/** mix through OKLab, so cream into sky-blue passes through pale grey, not green */
function mixLab(a: LCH, b: LCH, t: number): LCH {
  const ax = a[1] * Math.cos(a[2] * RAD), ay = a[1] * Math.sin(a[2] * RAD);
  const bx = b[1] * Math.cos(b[2] * RAD), by = b[1] * Math.sin(b[2] * RAD);
  const x = lerp(ax, bx, t), y = lerp(ay, by, t);
  const C = Math.hypot(x, y);
  return [lerp(a[0], b[0], t), C, C < 1e-4 ? a[2] : ((Math.atan2(y, x) / RAD) + 360) % 360];
}

/** piecewise-linear lookup through altitude stops (ascending alt) */
function stops(at: number, table: [number, LCH][]): LCH {
  if (at <= table[0][0]) return table[0][1];
  for (let i = 0; i < table.length - 1; i++) {
    const [a0, c0] = table[i];
    const [a1, c1] = table[i + 1];
    if (at <= a1) {
      const t = (at - a0) / (a1 - a0);
      return mix(c0, c1, t * t * (3 - 2 * t));
    }
  }
  return table[table.length - 1][1];
}

/* the ground, by sun altitude. Evening and morning differ in hue: dusk is violet and
   amber, dawn is rose and pearl. */
const NIGHT_EVE: [number, LCH][] = [
  [-18, [0.125, 0.018, 262]],
  [-12, [0.138, 0.024, 272]],
  [-6, [0.152, 0.03, 288]],
  [-0.84, [0.17, 0.034, 300]],
];
const NIGHT_MORN: [number, LCH][] = [
  [-18, [0.125, 0.018, 262]],
  [-12, [0.138, 0.024, 276]],
  [-6, [0.155, 0.03, 310]],
  [-0.84, [0.175, 0.032, 340]],
];
const DAY_EVE: [number, LCH][] = [
  [-0.84, [0.925, 0.042, 58]],
  [5, [0.945, 0.03, 68]],
  [14, [0.962, 0.016, 82]],
  [32, [0.972, 0.009, 215]],
];
const DAY_MORN: [number, LCH][] = [
  [-0.84, [0.928, 0.034, 20]],
  [5, [0.95, 0.024, 45]],
  [14, [0.964, 0.014, 90]],
  [32, [0.972, 0.009, 215]],
];

export interface Palette {
  /** sun altitude (deg) the palette was made for */
  alt: number;
  rising: boolean;
  dark: boolean;
  /** 0 at deep night or high noon, 1 when the sun is on the horizon */
  glow: number;
  /** 0..1 how dark the sky is (stars) */
  night: number;
  vars: Record<string, string>;
  /** resolved RGB for the canvas */
  rgb: {
    bg: RGB; fg: RGB; muted: RGB; faint: RGB; primary: RGB; ember: RGB; pink: RGB;
    skyTop: RGB; skyHorizon: RGB; waterFar: RGB; waterNear: RGB;
    routes: Record<string, RGB>;
    status: Record<string, RGB>;
  };
}

const ROUTE_HUES = {
  core: [0.19, 300],
  hardware: [0.165, 55],
  software: [0.15, 160],
  claude: [0.2, 28],
  config: [0.15, 268],
  automation: [0.12, 195],
} as const;
const STATUS_HUES = {
  online: [0.16, 152],
  deploying: [0.14, 80],
  standby: [0.045, 250],
  advisory: [0.19, 36],
  offline: [0.012, 285],
} as const;

const fmt = ([L, C, H]: LCH, a?: number) => `oklch(${L.toFixed(4)} ${C.toFixed(4)} ${H.toFixed(2)}${a != null ? ` / ${a}` : ''})`;

/** The whole palette for a moment in time. */
export function paletteAt(t: number): Palette {
  const { alt } = sunPosition(t);
  const rising = sunPosition(t + 600_000).alt > alt;
  const dark = alt < -0.833;
  const bg = stops(alt, dark ? (rising ? NIGHT_MORN : NIGHT_EVE) : rising ? DAY_MORN : DAY_EVE);
  const glow = Math.exp(-((alt + 1.5) ** 2) / (2 * 7 ** 2));
  const night = Math.min(1, Math.max(0, (-alt - 4) / 10));

  // the sky and water behind the text: kept within a narrow band of the ground so text
  // reads anywhere on them. Day skies lean blue overhead; night skies deepen overhead.
  const skyTop: LCH = dark
    ? [bg[0] - 0.025, bg[1] + 0.006, lerpHue(bg[2], 262, 0.4)]
    : mixLab([bg[0] - 0.045 * (1 - glow * 0.5), bg[1], bg[2]], [bg[0] - 0.045 * (1 - glow * 0.5), 0.04, 238], 0.75 - glow * 0.55);
  const skyHorizon: LCH = dark
    ? [bg[0] + 0.03 * (0.4 + glow), bg[1] + 0.02 * glow, lerpHue(bg[2], 330, glow * 0.5)]
    : mixLab(bg, [Math.min(0.985, bg[0] + 0.012), 0.06, 52], glow * 0.6);
  const waterFar: LCH = dark ? [bg[0] + 0.012, bg[1], bg[2]] : mixLab([bg[0] - 0.012, bg[1], bg[2]], [bg[0] - 0.012, 0.03, 228], 0.4);
  const waterNear: LCH = dark
    ? [bg[0] - 0.02, bg[1] - 0.004, lerpHue(bg[2], 255, 0.3)]
    : mixLab([bg[0] - 0.03, bg[1], bg[2]], [bg[0] - 0.03, 0.035, 222], 0.55);
  const grounds = [bg, skyTop, skyHorizon, waterFar, waterNear];

  const inkHue = dark ? 75 : lerpHue(bg[2], 50, 0.6);
  const fg = guard(dark ? [0.94, 0.012, inkHue] : [0.24, 0.02, inkHue], grounds, 12, dark);
  const muted = guard(dark ? [0.76, 0.02, lerpHue(bg[2], 285, 0.5)] : [0.44, 0.02, inkHue], grounds, 7, dark);
  const faint = guard(dark ? [0.64, 0.02, lerpHue(bg[2], 285, 0.5)] : [0.52, 0.02, inkHue], grounds, 4.8, dark);
  const primary = guard(dark ? [0.7, 0.19, alt < -12 ? 288 : 300] : [0.52, 0.22, 300], grounds, 4.6, dark);
  const ember = guard(dark ? [0.76, 0.165, 55] : [0.56, 0.18, 45], grounds, 4.6, dark);
  const pink: LCH = dark ? [0.7, 0.21, 345] : [0.56, 0.22, 345];

  const surfDelta = dark ? 0.03 : -0.02;
  const surface: LCH = [bg[0] + surfDelta, bg[1] + 0.002, bg[2]];
  const surface2: LCH = [bg[0] + surfDelta * 2, bg[1] + 0.004, bg[2]];
  const popover: LCH = dark ? [bg[0] + 0.055, bg[1] + 0.004, bg[2]] : [0.99, 0.005, bg[2]];

  const routes: Record<string, LCH> = {};
  for (const [k, [c, h]] of Object.entries(ROUTE_HUES)) routes[k] = guard(dark ? [0.72, c, h] : [0.54, c + 0.02, h], grounds, 4.5, dark);
  const status: Record<string, LCH> = {};
  for (const [k, [c, h]] of Object.entries(STATUS_HUES)) status[k] = guard(dark ? [0.78, c, h] : [0.5, c, h], grounds, 4.5, dark);

  const line = dark ? 'oklch(1 0 0' : `oklch(0.3 0.03 ${inkHue.toFixed(0)}`;
  const vars: Record<string, string> = {
    '--background': fmt(bg),
    '--foreground': fmt(fg),
    '--surface': fmt(surface),
    '--surface-2': fmt(surface2),
    '--card': fmt(dark ? surface : [Math.min(0.99, bg[0] + 0.012), bg[1], bg[2]], dark ? 0.72 : 0.8),
    '--popover': fmt(popover),
    '--primary': fmt(primary),
    '--primary-foreground': fmt(dark ? [0.16, 0.02, 292] : [0.985, 0.005, 75]),
    '--ember': fmt(ember),
    '--ember-foreground': fmt(dark ? [0.18, 0.03, 50] : [0.985, 0.005, 75]),
    '--dusk-pink': fmt(pink),
    '--secondary': fmt(surface2),
    '--muted': fmt([bg[0] + surfDelta * 1.6, bg[1], bg[2]]),
    '--muted-foreground': fmt(muted),
    '--faint-foreground': fmt(faint),
    '--accent': fmt([bg[0] + surfDelta * 2.2, bg[1] + 0.004, bg[2]]),
    '--destructive': fmt(dark ? [0.66, 0.2, 25] : [0.55, 0.21, 27]),
    '--border': `${line} / ${dark ? 0.08 : 0.12})`,
    '--border-strong': `${line} / ${dark ? 0.14 : 0.2})`,
    '--input': `${line} / ${dark ? 0.12 : 0.18})`,
    '--ring': fmt(primary, 0.6),
    '--highlight': dark ? 'oklch(1 0 0 / 0.04)' : 'oklch(1 0 0 / 0.6)',
    '--grid-dot': `${line} / ${dark ? 0.035 : 0.06})`,
    '--sky-top': fmt(skyTop),
    '--sky-horizon': fmt(skyHorizon),
    '--water-far': fmt(waterFar),
    '--water-near': fmt(waterNear),
  };
  for (const [k, v] of Object.entries(routes)) vars[`--route-${k}`] = fmt(v);
  for (const [k, v] of Object.entries(status)) vars[`--status-${k}`] = fmt(v);

  const rgbRoutes: Record<string, RGB> = {};
  for (const [k, v] of Object.entries(routes)) rgbRoutes[k] = oklchToRgb(v);
  const rgbStatus: Record<string, RGB> = {};
  for (const [k, v] of Object.entries(status)) rgbStatus[k] = oklchToRgb(v);

  return {
    alt,
    rising,
    dark,
    glow,
    night,
    vars,
    rgb: {
      bg: oklchToRgb(bg), fg: oklchToRgb(fg), muted: oklchToRgb(muted), faint: oklchToRgb(faint),
      primary: oklchToRgb(primary), ember: oklchToRgb(ember), pink: oklchToRgb(pink),
      skyTop: oklchToRgb(skyTop), skyHorizon: oklchToRgb(skyHorizon), waterFar: oklchToRgb(waterFar), waterNear: oklchToRgb(waterNear),
      routes: rgbRoutes, status: rgbStatus,
    },
  };
}

/** What to call this light, for the sky clock. */
export function lightName(alt: number, rising: boolean) {
  if (alt < -18) return 'night';
  if (alt < -12) return rising ? 'first light' : 'nautical dusk';
  if (alt < -6) return rising ? 'dawn' : 'blue hour';
  if (alt < -0.833) return rising ? 'before sunrise' : 'afterglow';
  if (alt < 6) return rising ? 'sunrise' : 'golden hour';
  if (alt < 20) return rising ? 'morning' : 'afternoon';
  return 'midday';
}
