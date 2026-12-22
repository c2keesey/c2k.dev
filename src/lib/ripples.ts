/**
 * Wind ripples as a tile of numbers, shared by the sea seen from above and the same
 * surface seen from below, so the two sides of the waterline are the same water.
 *
 * A few dozen wave trains with whole-number wave vectors (so the tile repeats without a
 * seam), mostly running the way the swell runs, steeper as they get shorter.
 *   R, G  slope along x and z, scaled so 1 is three times the RMS slope
 *   B     how much the surface focuses light there (its curvature), same scaling:
 *         above 0.5 the water is a lens, below it spreads the light out
 */
export const RIPPLE_N = 256;

export function rippleData(): Uint8Array {
  const N = RIPPLE_N;
  let seed = 20261222;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const sx = new Float32Array(N * N), sz = new Float32Array(N * N), cv = new Float32Array(N * N);
  const TAU = Math.PI * 2;
  const cosT = new Float32Array(N), sinT = new Float32Array(N);
  for (let i = 0; i < 64; i++) {
    const kmag = 2 + rnd() ** 1.7 * 34;
    const th = (rnd() - 0.5) * 1.7;
    const kx = Math.round(kmag * Math.sin(th));
    const kz = Math.max(1, Math.round(kmag * Math.cos(th)));
    const k = Math.hypot(kx, kz);
    const a = k ** -1.45;
    const ph = rnd() * TAU;
    // a train is one cosine along (kx, kz): tabulate it once and index by phase
    for (let j = 0; j < N; j++) {
      cosT[j] = Math.cos((TAU * j) / N + ph);
      sinT[j] = Math.sin((TAU * j) / N + ph);
    }
    // the long trains do the focusing; the short ones only roughen it
    const lens = a * k * k * Math.exp(-((k / 14) ** 2));
    for (let j = 0; j < N; j++) for (let x = 0; x < N; x++) {
      const p = (kx * x + kz * j) & (N - 1);
      const o = j * N + x;
      sx[o] += cosT[p] * a * kx;
      sz[o] += cosT[p] * a * kz;
      cv[o] += sinT[p] * lens;
    }
  }
  let s2 = 0, c2 = 0;
  for (let i = 0; i < N * N; i++) {
    s2 += sx[i] * sx[i] + sz[i] * sz[i];
    c2 += cv[i] * cv[i];
  }
  const ks = 1 / (3 * Math.sqrt(s2 / (N * N)));
  const kc = 1 / (3 * Math.sqrt(c2 / (N * N)));
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = byte(sx[i] * ks);
    data[i * 4 + 1] = byte(sz[i] * ks);
    data[i * 4 + 2] = byte(cv[i] * kc);
    data[i * 4 + 3] = 255;
  }
  return data;
}
