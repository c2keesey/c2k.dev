import { cached } from './cached';

/** What the San Francisco Bar buoy last measured (NDBC station 46237, public data). */
export interface Buoy {
  /** ms */
  at: number;
  /** Significant wave height, meters */
  height: number;
  /** Dominant period, seconds */
  period: number;
  /** Degrees true the swell comes from */
  from: number;
}

const URL = 'https://www.ndbc.noaa.gov/data/realtime2/46237.txt';
const HOUR = 3_600_000;

const read = cached<Buoy>('buoy', { ttl: HOUR / 2, patience: 4_000 }, async () => {
  const res = await fetch(URL, { signal: AbortSignal.timeout(6_000) });
  if (!res.ok) throw new Error(`NDBC ${res.status}`);
  // #YY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD ... newest first, MM = missing
  for (const line of (await res.text()).split('\n').slice(2, 14)) {
    const f = line.trim().split(/\s+/).map(Number);
    const [year, month, day, hour, minute] = f;
    const buoy = {
      at: Date.UTC(year, month - 1, day, hour, minute),
      height: f[8],
      period: f[9],
      from: f[11],
    };
    if (Object.values(buoy).every(Number.isFinite)) return buoy;
  }
  throw new Error('NDBC: no complete reading');
});

/** The last reading, or null once it is too old to call current. */
export async function readBuoy(): Promise<Buoy | null> {
  const buoy = (await read())?.value;
  return buoy && Date.now() - buoy.at < 6 * HOUR ? buoy : null;
}
