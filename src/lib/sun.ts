const RAD = Math.PI / 180;
const OCEAN_BEACH = { lat: 37.7594, lon: -122.5107 };

/** Degrees above the horizon, and compass bearing, of the sun seen from Ocean Beach */
export function sunPosition(t: number, { lat, lon } = OCEAN_BEACH) {
  const d = t / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const H = (gmst * 15 + lon) * RAD - ra;
  const phi = lat * RAD;
  const alt = Math.asin(
    Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H),
  );
  const az = Math.atan2(
    Math.sin(H),
    Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi),
  );
  return {
    alt: alt / RAD,
    az: (az / RAD + 540) % 360,
    /** Bearing of that day's sunset: 241° at the winter solstice, 300° at the summer one */
    setAz: 360 - Math.acos(Math.sin(dec) / Math.cos(phi)) / RAD,
  };
}
