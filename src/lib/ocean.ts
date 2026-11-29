/**
 * The view west from the Outer Sunset: where the sun is, and what the tide is doing.
 * Sun position is computed (no network); tide comes from /api/tide (NOAA predictions).
 */

export const OCEAN_BEACH = { lat: 37.7594, lon: -122.5107 };

const RAD = Math.PI / 180;

/** Solar altitude and azimuth (degrees; azimuth clockwise from north) at a time and place. */
export function sunPosition(t: number, lat = OCEAN_BEACH.lat, lon = OCEAN_BEACH.lon) {
  const d = t / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = ((gmst * 15 + lon) * RAD - ra);
  const phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { alt: alt / RAD, az: ((az / RAD + 180) % 360 + 360) % 360 };
}

/** Next time the sun crosses the horizon going down (set) or up (rise), within 26h. */
export function nextSunEvent(from: number, kind: 'set' | 'rise'): number | null {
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

export interface TideExtreme { t: number; ft: number; type: 'H' | 'L' }
export interface TideData { station: string; place: string; extremes: TideExtreme[] }

/** Height now by cosine interpolation between the surrounding high and low. */
export function tideAt(tide: TideData, t: number) {
  const ex = tide.extremes;
  for (let i = 0; i < ex.length - 1; i++) {
    const a = ex[i], b = ex[i + 1];
    if (t >= a.t && t <= b.t) {
      const p = (t - a.t) / (b.t - a.t);
      const ft = a.ft + (b.ft - a.ft) * (1 - Math.cos(Math.PI * p)) / 2;
      return { ft, rising: b.ft > a.ft, next: b };
    }
  }
  return null;
}

/** 0 = lowest, 1 = highest of the extremes we have — where the waterline sits. */
export function tideLevel(tide: TideData, ft: number) {
  const vals = tide.extremes.map((e) => e.ft);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  return hi > lo ? (ft - lo) / (hi - lo) : 0.5;
}

/**
 * Where the moon is and how much of it is lit (low-precision, after suncalc / Meeus):
 * altitude and azimuth in degrees (azimuth clockwise from north), fraction lit 0..1,
 * and whether it's waxing (lit on the right, seen from here).
 */
export function moonPosition(t: number, lat = OCEAN_BEACH.lat, lon = OCEAN_BEACH.lon) {
  const d = t / 86_400_000 - 0.5 + 2440588 - 2451545;
  const e = RAD * 23.4397;
  const ra = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const decl = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  // moon
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  const mRa = ra(l, b), mDec = decl(l, b);
  // sun, for the phase
  const sM = RAD * (357.5291 + 0.98560028 * d);
  const sC = RAD * (1.9148 * Math.sin(sM) + 0.02 * Math.sin(2 * sM) + 0.0003 * Math.sin(3 * sM));
  const sL = sM + sC + RAD * 102.9372 + Math.PI;
  const sRa = ra(sL, 0), sDec = decl(sL, 0);
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - mRa;
  const phi = RAD * lat;
  const alt = Math.asin(Math.sin(phi) * Math.sin(mDec) + Math.cos(phi) * Math.cos(mDec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(mDec) * Math.cos(phi));
  const sdist = 149598000;
  const el = Math.acos(Math.sin(sDec) * Math.sin(mDec) + Math.cos(sDec) * Math.cos(mDec) * Math.cos(sRa - mRa));
  const inc = Math.atan2(sdist * Math.sin(el), dist - sdist * Math.cos(el));
  const angle = Math.atan2(Math.cos(sDec) * Math.sin(sRa - mRa), Math.sin(sDec) * Math.cos(mDec) - Math.cos(sDec) * Math.sin(mDec) * Math.cos(sRa - mRa));
  return { alt: alt / RAD, az: ((az / RAD + 180) % 360 + 360) % 360, fraction: (1 + Math.cos(inc)) / 2, waxing: angle < 0 };
}
