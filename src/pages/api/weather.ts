export const prerender = false;

/**
 * The weather over the water at Ocean Beach, hour by hour from yesterday to two days out:
 * low cloud (the fog), wind, and the sea state (wave height, swell period) from
 * Open-Meteo's forecast and marine models. The night sea draws its fog, its chop and the
 * rhythm of its waves from these. Cached 30 minutes; a failure serves the last good copy,
 * and with no copy at all the page simply draws no fog and an average sea.
 */
const LAT = 37.7594;
const LON = -122.5107;
const TTL = 30 * 60 * 1000;
let cache: { at: number; body: string } | null = null;

interface Hourly {
  time: string[];
  [k: string]: Array<number | null> | string[];
}

export async function GET() {
  if (cache && Date.now() - cache.at < TTL) return respond(cache.body);
  try {
    const q = `latitude=${LAT}&longitude=${LON}&past_days=1&forecast_days=2&timezone=GMT`;
    const [wx, sea] = await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?${q}&hourly=cloud_cover,cloud_cover_low,visibility,wind_speed_10m,wind_direction_10m`, {
        signal: AbortSignal.timeout(5000),
      }).then((r) => (r.ok ? (r.json() as Promise<{ hourly: Hourly }>) : null)),
      fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${LAT}&longitude=-122.53&past_days=1&forecast_days=2&timezone=GMT&hourly=wave_height,swell_wave_height,swell_wave_period`, {
        signal: AbortSignal.timeout(5000),
      }).then((r) => (r.ok ? (r.json() as Promise<{ hourly: Hourly }>) : null)),
    ]);
    if (!wx?.hourly) throw new Error('no forecast');
    const t = (s: string) => Date.parse(`${s}:00Z`);
    const marine = new Map<number, { wave: number | null; swellHeight: number | null; swellPeriod: number | null }>();
    if (sea?.hourly) {
      sea.hourly.time.forEach((s, i) =>
        marine.set(t(s), {
          wave: (sea.hourly.wave_height as number[])[i] ?? null,
          swellHeight: (sea.hourly.swell_wave_height as number[])[i] ?? null,
          swellPeriod: (sea.hourly.swell_wave_period as number[])[i] ?? null,
        }),
      );
    }
    const h = wx.hourly;
    const hours = h.time.map((s, i) => ({
      t: t(s),
      cloud: (h.cloud_cover as number[])[i] ?? null,
      cloudLow: (h.cloud_cover_low as number[])[i] ?? null,
      visibility: (h.visibility as number[])[i] ?? null,
      wind: (h.wind_speed_10m as number[])[i] ?? null,
      windDir: (h.wind_direction_10m as number[])[i] ?? null,
      ...(marine.get(t(s)) ?? { wave: null, swellHeight: null, swellPeriod: null }),
    }));
    const body = JSON.stringify({ source: 'open-meteo', hours });
    cache = { at: Date.now(), body };
    return respond(body);
  } catch {
    if (cache) return respond(cache.body);
    return new Response(JSON.stringify({ status: 'unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

function respond(body: string) {
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' } });
}
