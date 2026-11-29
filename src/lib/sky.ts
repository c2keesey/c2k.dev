/**
 * The sky over Ocean Beach at any moment: where the sun and moon are, how much of the
 * moon is lit, the sidereal time the real stars turn by, and the palette the whole site
 * takes from that light.
 *
 * Astronomy follows the low-precision formulas popularised by suncalc (V. Agafonkin,
 * after Meeus); good to a fraction of a degree, which is plenty for a picture of the sky.
 */
import { OCEAN_BEACH } from './ocean';

const RAD = Math.PI / 180;
const DAY = 86_400_000;
const J2000 = 2451545;
const E = RAD * 23.4397; // obliquity

const days = (t: number) => t / DAY + 2440587.5 - J2000;
const ra = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l));
const dec = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l));
/** local sidereal time, radians */
const sidereal = (d: number, lon: number) => RAD * (280.16 + 360.9856235 * d) + lon * RAD;

function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { ra: ra(L, 0), dec: dec(L, 0) };
}

function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  return { ra: ra(l, b), dec: dec(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

/** altitude and azimuth (degrees, azimuth clockwise from north) of an RA/Dec */
function horizontal(raR: number, decR: number, lst: number, lat: number) {
  const H = lst - raR;
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(decR) + Math.cos(phi) * Math.cos(decR) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decR) * Math.cos(phi));
  return { alt: alt / RAD, az: (((az / RAD + 180) % 360) + 360) % 360 };
}

export interface SkyState {
  t: number;
  sun: { alt: number; az: number };
  moon: { alt: number; az: number; /** 0..1 lit */ fraction: number; /** 0 new → .5 full → 1 */ phase: number; /** bright limb angle, radians */ angle: number };
  /** local sidereal time, radians */
  lst: number;
  /** is the sun on its way up (dawn side of the day) */
  rising: boolean;
  /** hour angles (hours, -12..12): 0 = crossing the meridian */
  sunHA: number;
  moonHA: number;
}

export function skyAt(t: number, lat = OCEAN_BEACH.lat, lon = OCEAN_BEACH.lon): SkyState {
  const d = days(t);
  const lst = sidereal(d, lon);
  const s = sunCoords(d);
  const m = moonCoords(d);
  const sun = horizontal(s.ra, s.dec, lst, lat);
  const moonH = horizontal(m.ra, m.dec, lst, lat);
  // illumination
  const sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra),
  );
  const fraction = (1 + Math.cos(inc)) / 2;
  const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI;
  const later = horizontal(sunCoords(d + 0.01).ra, sunCoords(d + 0.01).dec, sidereal(d + 0.01, lon), lat);
  const ha = (r: number) => {
    let h = ((lst - r) / Math.PI) * 12;
    h = ((h % 24) + 36) % 24 - 12;
    return h;
  };
  return { t, sun, moon: { ...moonH, fraction, phase, angle }, lst, rising: later.alt > sun.alt, sunHA: ha(s.ra), moonHA: ha(m.ra) };
}

/** Next moment (from t) the sun is at or below `alt` degrees, within 30h. t itself if it already is. */
export function nextDark(t: number, alt = -15): number {
  if (skyAt(t).sun.alt <= alt) return t;
  for (let k = 1; k < 30 * 12; k++) {
    const u = t + k * 5 * 60_000;
    if (skyAt(u).sun.alt <= alt) return u;
  }
  return t + 8 * 3_600_000;
}

export function moonPhaseName(phase: number) {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.03 || p > 0.97) return 'new moon';
  if (p < 0.22) return 'waxing crescent';
  if (p < 0.28) return 'first quarter';
  if (p < 0.47) return 'waxing gibbous';
  if (p < 0.53) return 'full moon';
  if (p < 0.72) return 'waning gibbous';
  if (p < 0.78) return 'last quarter';
  return 'waning crescent';
}

/* ═══════════════════════════ palette ═══════════════════════════
 * Colours are OKLCH triples. Keyframes are anchored on the sun's altitude; text tokens
 * are not interpolated at all, they're solved: each one keeps its hue and chroma and
 * gets the lightness closest to its design that still clears its contrast floor against
 * both the page background and the sky behind the hero.
 */
export type LCH = [number, number, number];

interface Key {
  alt: number;
  skyTop: LCH;
  skyMid: LCH;
  skyHor: LCH;
  sea: LCH;
  /** sun glow strength */
  glow: number;
}

/** sunset/dusk side of the day; dawn is derived (cooler, rosier) */
const KEYS: Key[] = [
  { alt: -90, skyTop: [0.1, 0.018, 282], skyMid: [0.13, 0.024, 285], skyHor: [0.17, 0.03, 292], sea: [0.115, 0.02, 270], glow: 0 },
  { alt: -18, skyTop: [0.105, 0.02, 282], skyMid: [0.135, 0.026, 286], skyHor: [0.18, 0.035, 295], sea: [0.12, 0.022, 272], glow: 0 },
  { alt: -12, skyTop: [0.14, 0.035, 280], skyMid: [0.18, 0.045, 290], skyHor: [0.26, 0.07, 312], sea: [0.15, 0.03, 280], glow: 0.08 },
  { alt: -6, skyTop: [0.22, 0.07, 285], skyMid: [0.31, 0.1, 300], skyHor: [0.46, 0.13, 10], sea: [0.21, 0.05, 290], glow: 0.55 },
  { alt: -2.2, skyTop: [0.36, 0.1, 292], skyMid: [0.5, 0.13, 320], skyHor: [0.64, 0.16, 40], sea: [0.32, 0.07, 305], glow: 1 },
  // the crossover: background leaps from night to day over ~1.5° (a few minutes of real time)
  { alt: -0.6, skyTop: [0.7, 0.07, 290], skyMid: [0.76, 0.1, 330], skyHor: [0.8, 0.14, 50], sea: [0.6, 0.06, 320], glow: 1 },
  { alt: 2, skyTop: [0.78, 0.065, 275], skyMid: [0.84, 0.08, 340], skyHor: [0.86, 0.13, 60], sea: [0.68, 0.06, 40], glow: 0.85 },
  { alt: 7, skyTop: [0.84, 0.05, 255], skyMid: [0.89, 0.05, 40], skyHor: [0.91, 0.09, 72], sea: [0.74, 0.05, 60], glow: 0.45 },
  { alt: 18, skyTop: [0.87, 0.04, 240], skyMid: [0.92, 0.03, 200], skyHor: [0.94, 0.04, 85], sea: [0.78, 0.04, 225], glow: 0.12 },
  { alt: 90, skyTop: [0.88, 0.04, 238], skyMid: [0.93, 0.025, 215], skyHor: [0.95, 0.025, 90], sea: [0.8, 0.035, 228], glow: 0 },
];


/**
 * The page background (and so every UI surface) on its own curve. The sky above moves
 * smoothly, but the UI must never sit on a mid-grey where neither dark nor light text
 * reads, so it crosses from night to day across a tenth of a degree of sun (well under a
 * minute of real time; a few pixels of scroll).
 */
const BG_KEYS: Array<[number, LCH]> = [
  [-90, [0.135, 0.014, 290]],
  [-18, [0.14, 0.015, 290]],
  [-12, [0.15, 0.018, 291]],
  [-6, [0.17, 0.024, 292]],
  [-1.45, [0.2, 0.03, 295]],
  [-1.35, [0.915, 0.026, 62]],
  [2, [0.945, 0.022, 68]],
  [7, [0.96, 0.016, 75]],
  [18, [0.968, 0.01, 80]],
  [90, [0.972, 0.008, 82]],
];
function bgAt(alt: number): LCH {
  let i = 0;
  while (i < BG_KEYS.length - 2 && BG_KEYS[i + 1][0] < alt) i++;
  const [a0, a] = BG_KEYS[i], [b0, b] = BG_KEYS[i + 1];
  return mixLCH(a, b, clamp((alt - a0) / (b0 - a0), 0, 1));
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
function lerpHue(a: number, b: number, t: number) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + d * t + 360) % 360;
}
export function mixLCH(a: LCH, b: LCH, t: number): LCH {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerpHue(a[2], b[2], t)];
}

/* OKLCH → linear sRGB → relative luminance */
export function lchToLinear([L, C, h]: LCH): [number, number, number] {
  const a = C * Math.cos(h * RAD);
  const b = C * Math.sin(h * RAD);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, 0, 1),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, 0, 1),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s, 0, 1),
  ];
}
export function luminance(c: LCH) {
  const [r, g, b] = lchToLinear(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: LCH, b: LCH) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export function lchToSrgb8(c: LCH): [number, number, number] {
  return lchToLinear(c).map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))) as [number, number, number];
}
const css = ([L, C, h]: LCH, alpha?: number) => `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${h.toFixed(1)}${alpha != null ? ` / ${alpha}` : ''})`;

/**
 * The lightness for a text colour of this hue and chroma closest to `design` that clears
 * `floor` against every backdrop. Searches toward whichever side of the backdrops has room.
 */
function solve(design: LCH, backs: LCH[], floor: number): LCH {
  const ok = (L: number) => backs.every((b) => contrast([L, design[1], design[2]], b) >= floor);
  if (ok(design[0])) return design;
  const avg = backs.reduce((s, b) => s + luminance(b), 0) / backs.length;
  const dir = avg < 0.18 ? 1 : -1;
  for (let L = design[0]; L >= 0 && L <= 1; L += dir * 0.01) if (ok(L)) return [L, design[1], design[2]];
  return [dir > 0 ? 0.98 : 0.12, Math.min(design[1], 0.02), design[2]];
}

const ROUTE_DESIGN: Record<string, { dark: LCH; light: LCH }> = {
  core: { dark: [0.7, 0.19, 300], light: [0.52, 0.22, 300] },
  hardware: { dark: [0.76, 0.165, 55], light: [0.56, 0.18, 45] },
  software: { dark: [0.77, 0.15, 160], light: [0.55, 0.14, 160] },
  claude: { dark: [0.67, 0.2, 28], light: [0.55, 0.21, 27] },
  config: { dark: [0.68, 0.15, 268], light: [0.5, 0.17, 268] },
  automation: { dark: [0.77, 0.12, 195], light: [0.56, 0.11, 200] },
};
const STATUS_DESIGN: Record<string, { dark: LCH; light: LCH }> = {
  online: { dark: [0.79, 0.17, 152], light: [0.5, 0.14, 152] },
  deploying: { dark: [0.83, 0.15, 85], light: [0.52, 0.12, 70] },
  standby: { dark: [0.7, 0.045, 250], light: [0.5, 0.05, 250] },
  advisory: { dark: [0.7, 0.19, 38], light: [0.53, 0.19, 35] },
  offline: { dark: [0.6, 0.012, 285], light: [0.5, 0.012, 50] },
};

export interface Palette {
  /** 0 = full night, 1 = full day (for the UI); steep through the crossover */
  day: number;
  /** how dark the sky is for stars: 0 day .. 1 astronomical night */
  dark: number;
  glow: number;
  skyTop: LCH;
  skyMid: LCH;
  skyHor: LCH;
  sea: LCH;
  bg: LCH;
  fg: LCH;
  routes: Record<string, LCH>;
  ember: LCH;
  pink: LCH;
  primary: LCH;
  /** CSS custom properties for documentElement */
  vars: Record<string, string>;
}

export function paletteFor(sky: SkyState): Palette {
  const alt = sky.sun.alt;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].alt < alt) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const f = clamp((alt - a.alt) / (b.alt - a.alt), 0, 1);
  const k = {
    skyTop: mixLCH(a.skyTop, b.skyTop, f),
    skyMid: mixLCH(a.skyMid, b.skyMid, f),
    skyHor: mixLCH(a.skyHor, b.skyHor, f),
    sea: mixLCH(a.sea, b.sea, f),
    glow: lerp(a.glow, b.glow, f),
  };
  // dawn: same light, cooler above and rosier on the horizon
  if (sky.rising && alt > -14 && alt < 12) {
    const w = 1 - Math.abs(alt + 1) / 13;
    k.skyTop = mixLCH(k.skyTop, [k.skyTop[0], k.skyTop[1], 250], 0.5 * w);
    k.skyHor = mixLCH(k.skyHor, [k.skyHor[0], k.skyHor[1], 20], 0.55 * w);
    k.skyMid = mixLCH(k.skyMid, [k.skyMid[0], k.skyMid[1], 345], 0.35 * w);
  }
  // moonlight lifts the night sky and the water toward blue
  const moonUp = clamp(sky.moon.alt / 12, 0, 1) * sky.moon.fraction;
  const night = clamp((-alt - 6) / 12, 0, 1);
  const lift = 0.055 * moonUp * night;
  if (lift > 0) {
    k.skyTop = mixLCH(k.skyTop, [k.skyTop[0] + lift, k.skyTop[1] + 0.012, 255], 0.6 * moonUp);
    k.skyMid = [k.skyMid[0] + lift * 0.9, k.skyMid[1], lerpHue(k.skyMid[2], 260, 0.4 * moonUp)];
    k.skyHor = [k.skyHor[0] + lift * 0.7, k.skyHor[1], k.skyHor[2]];
    k.sea = [k.sea[0] + lift * 0.6, k.sea[1] + 0.006, lerpHue(k.sea[2], 250, 0.5 * moonUp)];
  }

  const kbg = bgAt(alt);
  const day = clamp((kbg[0] - 0.2) / 0.72, 0, 1);
  const light = day > 0.5;
  const pick = (d: { dark: LCH; light: LCH }) => mixLCH(d.dark, d.light, day < 0.5 ? 0 : 1);
  const bg = kbg;
  // the hero's text sits straight on the upper sky
  const heroSky = mixLCH(k.skyTop, k.skyMid, 0.35);
  const backs = [bg, heroSky];
  const card: LCH = light ? [Math.min(0.99, bg[0] + 0.015), bg[1] * 0.7, bg[2]] : [bg[0] + 0.03, bg[1] + 0.002, bg[2]];

  const fg = solve(light ? [0.24, 0.02, 50] : [0.94, 0.012, 75], backs, 10);
  const muted = solve(light ? [0.45, 0.02, 50] : [0.74, 0.02, 285], backs, 6.5);
  const faint = solve(solve(light ? [0.51, 0.02, 50] : [0.62, 0.02, 285], [bg, card], 4.6), [bg, card, heroSky], 4.5);
  // the three sunset stops also paint the name over the sky (large text: 3:1 there)
  const primary = solve(solve(pick({ dark: [0.7, 0.19, 300], light: [0.52, 0.22, 300] }), [bg, card], 4.6), [bg, card, heroSky], 3.2);
  const ember = solve(solve(pick({ dark: [0.76, 0.165, 55], light: [0.56, 0.18, 45] }), [bg, card], 4.6), [bg, card, heroSky], 3.2);
  const pink = solve(pick({ dark: [0.7, 0.21, 345], light: [0.56, 0.22, 345] }), [bg, heroSky], 3.2);
  const routes: Record<string, LCH> = {};
  for (const [r, d] of Object.entries(ROUTE_DESIGN)) routes[r] = solve(pick(d), [bg, card], 4.6);
  const statuses: Record<string, LCH> = {};
  for (const [s, d] of Object.entries(STATUS_DESIGN)) statuses[s] = solve(pick(d), [bg, card], 4.6);

  const surface: LCH = light ? [bg[0] - 0.02, bg[1] + 0.003, bg[2]] : [bg[0] + 0.03, bg[1] + 0.002, bg[2]];
  const surface2: LCH = light ? [bg[0] - 0.045, bg[1] + 0.006, bg[2]] : [bg[0] + 0.06, bg[1] + 0.004, bg[2]];
  const popover: LCH = light ? [Math.min(0.99, bg[0] + 0.02), bg[1] * 0.6, bg[2]] : [bg[0] + 0.055, bg[1] + 0.004, bg[2]];
  const ink = light ? 'oklch(0.3 0.03 50' : 'oklch(1 0 0';

  const vars: Record<string, string> = {
    '--background': css(bg),
    '--foreground': css(fg),
    '--card-foreground': css(fg),
    '--popover-foreground': css(fg),
    '--secondary-foreground': css(fg),
    '--accent-foreground': css(fg),
    '--surface': css(surface),
    '--surface-2': css(surface2),
    '--card': css(card, light ? 0.8 : 0.72),
    '--popover': css(popover),
    '--primary': css(primary),
    '--primary-foreground': css(light ? [0.985, 0.005, 75] : [0.16, 0.02, 292]),
    '--ember': css(ember),
    '--ember-foreground': css(light ? [0.985, 0.005, 75] : [0.18, 0.03, 50]),
    '--dusk-pink': css(pink),
    '--secondary': css(surface2),
    '--muted': css(surface),
    '--muted-foreground': css(muted),
    '--faint-foreground': css(faint),
    '--accent': css(surface2),
    '--border': `${ink} / ${light ? 0.12 : 0.08})`,
    '--border-strong': `${ink} / ${light ? 0.2 : 0.14})`,
    '--input': `${ink} / ${light ? 0.18 : 0.12})`,
    '--ring': css(primary, 0.6),
    '--highlight': light ? 'oklch(1 0 0 / 0.6)' : 'oklch(1 0 0 / 0.04)',
    '--grid-dot': `${ink} / ${light ? 0.06 : 0.035})`,
    '--vignette': light
      ? `radial-gradient(ellipse at 50% 45%, transparent 45%, ${css([bg[0] - 0.12, bg[1] + 0.02, bg[2]], 0.35)} 100%)`
      : `radial-gradient(ellipse at 50% 45%, transparent 40%, ${css([Math.max(0.05, bg[0] - 0.05), bg[1], bg[2]], 0.55)} 100%)`,
  };
  for (const [r, c] of Object.entries(routes)) vars[`--route-${r}`] = css(c);
  for (const [s, c] of Object.entries(statuses)) vars[`--status-${s}`] = css(c);

  const dark = clamp((-alt - 3) / 13, 0, 1) * (1 - 0.35 * moonUp);
  return { day, dark, glow: k.glow, skyTop: k.skyTop, skyMid: k.skyMid, skyHor: k.skyHor, sea: k.sea, bg, fg, routes, ember, pink, primary, vars };
}

/* ═══════════════ text on the sky itself ═══════════════
 * The hero and the dusk clock sit straight on the rendered sky, not on a token surface.
 * The world reads back the actual pixels under them; these pick text colours that clear
 * their floors against every one of those pixels (the darkest for dark text, the
 * brightest for light), and a halo of the opposite polarity for what's left.
 */
const grayOf = (Y: number): LCH => [Math.cbrt(Math.max(0, Y)), 0, 0];

export interface SkyText {
  vars: Record<string, string>;
  /** contrast actually reached by the body text against the worst backdrop pixel */
  reached: number;
}

export function textOnSky(Ymin: number, Ymax: number): SkyText {
  // which polarity can do better against this backdrop?
  const darkBest = (Ymin + 0.05) / 0.05;
  const lightBest = 1.05 / (Ymax + 0.05);
  const dark = darkBest >= lightBest;
  const worst = grayOf(dark ? Ymin : Ymax);
  const pickL = (design: LCH, floor: number): LCH => {
    const ok = (L: number) => contrast([L, design[1], design[2]], worst) >= floor;
    if (ok(design[0])) return design;
    for (let L = design[0]; L >= 0 && L <= 1; L += dark ? -0.01 : 0.01) if (ok(L)) return [L, design[1], design[2]];
    return [dark ? 0.08 : 0.99, Math.min(design[1], 0.03), design[2]];
  };
  const fg = pickL(dark ? [0.24, 0.02, 50] : [0.95, 0.012, 75], 10);
  const muted = pickL(dark ? [0.36, 0.02, 50] : [0.84, 0.02, 285], 7);
  const faint = pickL(dark ? [0.42, 0.02, 50] : [0.78, 0.02, 285], 5.3);
  const primary = pickL(dark ? [0.48, 0.22, 300] : [0.78, 0.15, 300], 5.3);
  const pink = pickL(dark ? [0.5, 0.22, 345] : [0.78, 0.15, 345], 3.6);
  const ember = pickL(dark ? [0.52, 0.18, 45] : [0.82, 0.14, 55], 3.6);
  const halo = dark ? 'oklch(0.98 0.01 80 / 0.7)' : 'oklch(0.12 0.02 290 / 0.65)';
  // a backdrop that spans both sides of mid-grey defeats any single text colour: lay a
  // soft scrim of the opposite polarity under the text, as strong as the shortfall
  const reachedFaint = contrast(faint, worst);
  // pure black or white against the worst pixel: if even that can't give body text 7:1, scrim
  const best = Math.max(darkBest, lightBest);
  const scrim = Math.min(0.8, Math.max(0, ((8 - best) / 8) * 2.4, ((5.3 - reachedFaint) / 5.3) * 2.2));
  const c = (x: LCH) => `oklch(${x[0].toFixed(3)} ${x[1].toFixed(3)} ${x[2].toFixed(1)})`;
  return {
    vars: {
      '--foreground': c(fg),
      '--muted-foreground': c(muted),
      '--faint-foreground': c(faint),
      '--primary': c(primary),
      '--dusk-pink': c(pink),
      '--ember': c(ember),
      '--sky-halo': halo,
      // --sunset is resolved where it's declared, so restate it here for the local stops
      '--sunset': 'linear-gradient(90deg, var(--primary), var(--dusk-pink), var(--ember))',
      '--sky-scrim': scrim > 0.01 ? (dark ? `oklch(0.97 0.012 80 / ${scrim.toFixed(2)})` : `oklch(0.14 0.02 290 / ${scrim.toFixed(2)})`) : 'transparent',
    },
    reached: reachedFaint,
  };
}
