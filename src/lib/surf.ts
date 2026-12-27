import { cached } from './cached';
import { SPOTS, type Spot } from './spots';

const HOUR = 3_600_000;
const FEET = 3.281;

export interface Swell {
  /** Significant height, feet */
  height: number;
  /** Seconds between waves */
  period: number;
  /** Degrees true it comes from */
  from: number;
}

export interface Breakers {
  /** Height of the breaking face, feet: the middling waves, and the sets */
  low: number;
  high: number;
}

export interface Tide {
  /** High and low water at Ocean Beach, feet above the chart's zero, from yesterday on */
  turns: { at: number; height: number }[];
}

export interface Surf {
  buoys: Record<string, Swell>;
  spots: Record<string, Breakers>;
  tide: Tide | null;
}

async function read(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.text();
}

// ── Buoys: NOAA's data buoy center ──

/** The one 18 miles out, then the one on the Bar, then Point Reyes */
export const BUOYS = ['46026', '46237', '46214'];

const buoys = BUOYS.map((id) =>
  cached<Swell & { at: number }>(`buoy-${id}`, { ttl: HOUR / 2, patience: 4_000 }, async () => {
    // #YY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD ... newest first, MM = missing
    const lines = (await read(`https://www.ndbc.noaa.gov/data/realtime2/${id}.txt`)).split('\n');
    for (const line of lines.slice(2, 20)) {
      const f = line.trim().split(/\s+/).map(Number);
      const swell = {
        at: Date.UTC(f[0], f[1] - 1, f[2], f[3], f[4]),
        height: f[8] * FEET,
        period: f[9],
        from: f[11],
      };
      if (Object.values(swell).every(Number.isFinite)) return swell;
    }
    throw new Error('no complete reading');
  }),
);

async function readBuoys() {
  const answers = await Promise.all(buoys.map((buoy) => buoy()));
  return Object.fromEntries(
    answers.flatMap((a, i) => {
      if (!a || Date.now() - a.value.at > 6 * HOUR) return [];
      const { height, period, from } = a.value;
      return [[BUOYS[i], { height, period, from }]];
    }),
  );
}

// ── Surf: CDIP's nearshore model, which carries what the buoys measure in to every beach ──

const MODEL = 'https://thredds.cdip.ucsd.edu/thredds/dodsC/cdip/model/MOP_alongshore';

/** Phase and group speed of a wave in this much water, m/s */
function speeds(period: number, depth: number) {
  const w = (2 * Math.PI) / period;
  let k = (w * w) / 9.81;
  for (let i = 0; i < 40; i++) k = (k + (w * w) / (9.81 * Math.tanh(k * depth))) / 2;
  return { phase: w / k, group: (0.5 * w * (1 + (2 * k * depth) / Math.sinh(2 * k * depth))) / k };
}

/**
 * How high the sets stand when they break, in feet, from the wave height the model gives in
 * `depth` meters. Undo what the shallows have done to it, then Komar and Gaughan (1973).
 */
function breaking(height: number, period: number, depth: number): number {
  const deep = (9.81 * period) / (4 * Math.PI);
  const offshore = height * Math.sqrt(speeds(period, depth).group / deep);
  return 0.39 * 9.81 ** 0.2 * (period * offshore ** 2) ** 0.4 * FEET;
}

async function readSpot({ model }: Spot): Promise<Breakers> {
  const file = `${MODEL}/${model}_nowcast.nc`;
  const hours = Number((await read(`${file}.dds`)).match(/waveTime = (\d+)/)?.[1]);
  const last = `[${hours - 1}]`;
  const body = await read(`${file}.ascii?waveTime${last},waveHs${last},waveTp${last},metaWaterDepth`);
  const value = (name: string) => Number(body.match(new RegExp(`${name}(?:\\[1\\])?[,\\s]+(-?[\\d.]+)\\s*$`, 'm'))?.[1]);
  const [at, height, period, depth] = ['waveTime', 'waveHs', 'waveTp', 'metaWaterDepth'].map(value);
  const high = breaking(height, period, depth);
  if (!Number.isFinite(high) || Date.now() - at * 1000 > 12 * HOUR) throw new Error(`no surf at ${model}`);
  return { low: high * 0.8, high };
}

const spots = cached<Record<string, Breakers>>('surf', { ttl: HOUR, patience: 6_000 }, async () => {
  const answers = await Promise.allSettled(SPOTS.map(readSpot));
  const found = SPOTS.flatMap(({ id }, i) => {
    const a = answers[i];
    return a.status === 'fulfilled' ? [[id, a.value] as const] : [];
  });
  if (found.length === 0) throw new Error('the surf model did not answer');
  return Object.fromEntries(found);
});

// ── Tide: NOAA's predictions for Ocean Beach, outer coast ──

const TIDES = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';

const tide = cached<Tide>('tide', { ttl: 6 * HOUR, patience: 4_000 }, async () => {
  const start = new Date(Date.now() - 24 * HOUR).toISOString().slice(0, 10).replaceAll('-', '');
  const query = new URLSearchParams({
    station: '9414275', product: 'predictions', interval: 'hilo', begin_date: start, range: '96',
    datum: 'MLLW', units: 'english', time_zone: 'gmt', format: 'json',
  });
  const { predictions } = JSON.parse(await read(`${TIDES}?${query}`)) as {
    predictions?: { t: string; v: string }[];
  };
  if (!predictions) throw new Error('no tides');
  return {
    turns: predictions.map(({ t, v }) => ({ at: Date.parse(`${t.replace(' ', 'T')}Z`), height: Number(v) })),
  };
});

/** The sea as it is now. Whatever did not answer is left out. */
export async function readSurf(): Promise<Surf> {
  const [readings, breakers, water] = await Promise.all([readBuoys(), spots(), tide()]);
  const fresh = breakers && Date.now() - breakers.at < 6 * HOUR;
  return { buoys: readings, spots: fresh ? breakers.value : {}, tide: water?.value ?? null };
}
