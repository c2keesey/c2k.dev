/**
 * The rest of the sky over Ocean Beach: the moon (position and phase), sidereal time for
 * turning the stars, sun events and the season. Low-precision ephemerides (after
 * Meeus / Vladimir Agafonkin's SunCalc): good to a fraction of a degree, which is far
 * finer than a pixel at this scale. Pure functions, no network.
 */
import { OCEAN_BEACH, sunPosition } from './ocean';

const RAD = Math.PI / 180;
const DAY = 86_400_000;
const J2000 = 2451545;
const e = RAD * 23.4397;

const toDays = (t: number) => t / DAY + 2440587.5 - J2000;
const rightAscension = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
const declination = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));

/** Local sidereal time in radians at longitude `lon` (degrees east). */
export function siderealTime(t: number, lon = OCEAN_BEACH.lon) {
  return RAD * (280.16 + 360.9856235 * toDays(t)) + lon * RAD;
}

function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist };
}

/** Equatorial (ra, dec in radians) → horizontal: altitude and azimuth in degrees (az clockwise from north). */
export function toHorizontal(ra: number, dec: number, t: number, lat = OCEAN_BEACH.lat, lon = OCEAN_BEACH.lon) {
  const H = siderealTime(t, lon) - ra;
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { alt: alt / RAD, az: ((az / RAD + 180) % 360 + 360) % 360 };
}

export function moonPosition(t: number) {
  const c = moonCoords(toDays(t));
  return toHorizontal(c.ra, c.dec, t);
}

/**
 * The moon's lit fraction (0..1), its phase (0 new → 0.5 full → 1 new) and whether it's
 * waxing. `angle` is the position angle of the bright limb (radians), for drawing.
 */
export function moonIllumination(t: number) {
  const d = toDays(t);
  const s = sunCoords(d);
  const m = moonCoords(d);
  const sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  const fraction = (1 + Math.cos(inc)) / 2;
  const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI;
  return { fraction, phase, angle, waxing: phase < 0.5 };
}

export function moonPhaseName(phase: number) {
  const names = ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'];
  return names[Math.round(phase * 8) % 8];
}

/** The moon's next upper transit (when it crosses the meridian, due south), within ~25h. */
export function moonTransit(from: number) {
  let prev = moonHourAngle(from);
  for (let t = from + 5 * 60_000; t < from + 26 * 3_600_000; t += 5 * 60_000) {
    const h = moonHourAngle(t);
    if (prev < 0 && h >= 0) return t;
    prev = h;
  }
  return null;
}
function moonHourAngle(t: number) {
  const c = moonCoords(toDays(t));
  let h = (siderealTime(t) - c.ra) % (2 * Math.PI);
  if (h > Math.PI) h -= 2 * Math.PI;
  if (h < -Math.PI) h += 2 * Math.PI;
  return h;
}

/** Sun events around a time: last/next sunrise and sunset by scanning altitude (−0.833°). */
export function sunEvents(t: number) {
  const step = 2 * 60_000;
  const out: { t: number; kind: 'rise' | 'set' }[] = [];
  let prev = sunPosition(t - 26 * 3_600_000).alt + 0.833;
  for (let x = t - 26 * 3_600_000 + step; x < t + 26 * 3_600_000; x += step) {
    const a = sunPosition(x).alt + 0.833;
    if (prev < 0 && a >= 0) out.push({ t: x, kind: 'rise' });
    if (prev > 0 && a <= 0) out.push({ t: x, kind: 'set' });
    prev = a;
  }
  return out;
}

/** Where we are in the year's light: next solstice/equinox and the season (northern hemisphere). */
export function season(t: number) {
  const y = new Date(t).getUTCFullYear();
  // mean dates are within a day of the real ones, plenty for a label
  const marks = [y - 1, y, y + 1].flatMap((yy) => [
    { t: Date.UTC(yy, 2, 20, 9), name: 'spring equinox', season: 'spring' },
    { t: Date.UTC(yy, 5, 21, 3), name: 'summer solstice', season: 'summer' },
    { t: Date.UTC(yy, 8, 22, 19), name: 'autumn equinox', season: 'autumn' },
    { t: Date.UTC(yy, 11, 21, 15), name: 'winter solstice', season: 'winter' },
  ]);
  const prev = [...marks].reverse().find((m) => m.t <= t)!;
  const next = marks.find((m) => m.t > t)!;
  return { season: prev.season, next, prev, progress: (t - prev.t) / (next.t - prev.t) };
}

/** Fraction of the year since the winter solstice: 0 = midwinter, 0.5 = midsummer. */
export function yearPhase(t: number) {
  const s = season(t);
  const y = new Date(t).getUTCFullYear();
  const ws = [Date.UTC(y - 1, 11, 21, 15), Date.UTC(y, 11, 21, 15)].filter((x) => x <= t).pop()!;
  void s;
  return ((t - ws) / (365.2422 * DAY)) % 1;
}
