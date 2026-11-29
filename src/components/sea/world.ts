/**
 * The sea as a real place: a camera over a water plane, looking west.
 *
 * World units are metres. z runs out to sea from the waterline (z = 0), y is up, x runs
 * along the beach. Home is the view from the sand; the field is the view from high over
 * the swells. Scrolling moves the camera between the two, so everything in the water
 * (the ambient swell, the week's pushes, the project trains) moves with true parallax.
 */
export interface Cam {
  z: number;
  h: number;
  /** pitch in radians, positive looks down */
  pitch: number;
  f: number;
  W: number;
  H: number;
}

export interface Pose {
  z: number;
  h: number;
  pitch: number;
}

export function homePose(W: number, H: number): Pose {
  const f = focal(W, H);
  const horizon = W < 700 ? 0.66 : 0.62;
  return { z: -3.4, h: 2, pitch: Math.atan(((0.5 - horizon) * H) / f) };
}

export function fieldPose(W: number, H: number): Pose {
  const f = focal(W, H);
  const horizon = W < 700 ? 0.1 : 0.125;
  return { z: 120, h: 26, pitch: Math.atan(((0.5 - horizon) * H) / f) };
}

export const focal = (W: number, H: number) => Math.max(H, W * 0.55);

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  // rise first, then pitch over: the flight reads as lifting off the beach and looking down
  // out over the water first (so the swells grow toward you from the start of the scroll),
  // climbing as you go, and only then tipping the view down onto the field
  const tz = 1 - (1 - t) ** 2.2;
  const th = easeInOut(Math.min(1, t * 1.1));
  const tp = easeInOut(Math.max(0, (t - 0.18) / 0.82));
  // height is interpolated in log space so the climb feels even
  const h = Math.exp(Math.log(a.h) + (Math.log(b.h) - Math.log(a.h)) * th);
  return { z: a.z + (b.z - a.z) * tz, h, pitch: a.pitch + (b.pitch - a.pitch) * tp };
}

export const cam = (p: Pose, W: number, H: number): Cam => ({ ...p, f: focal(W, H), W, H });

/** world → screen. Returns null behind the camera. */
export function project(c: Cam, x: number, y: number, z: number, out: { x: number; y: number; zc: number }) {
  const dy = y - c.h;
  const dz = z - c.z;
  const s = Math.sin(c.pitch), co = Math.cos(c.pitch);
  const zc = dz * co - dy * s;
  if (zc < 0.5) return false;
  const yc = dy * co + dz * s;
  out.x = c.W / 2 + (c.f * x) / zc;
  out.y = c.H / 2 - (c.f * yc) / zc;
  out.zc = zc;
  return true;
}

export const horizonY = (c: Cam) => c.H / 2 - c.f * Math.tan(c.pitch);

/** the water depth (z) seen at screen row sy, for camera c */
export function depthAtRow(c: Cam, sy: number) {
  const v = (c.H / 2 - sy) / c.f;
  const s = Math.sin(c.pitch), co = Math.cos(c.pitch);
  const dirY = -s + v * co;
  const dirZ = co + v * s;
  if (dirY >= 0) return Infinity;
  return c.z + (-c.h / dirY) * dirZ;
}

/** camera-space depth of a water point at world z (y = 0) */
export function camDepth(c: Cam, z: number) {
  return (z - c.z) * Math.cos(c.pitch) + c.h * Math.sin(c.pitch);
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Where each train sits in the water. True perspective: the trains are evenly spaced in
 * the world, all the same width and on the same height scale, so the near swells are big
 * and the far ones compress toward the horizon. The spacing is chosen so that, from the
 * field pose, the nearest crest sits low on the screen and the last measured one about a
 * third of the way down; the unmeasured carry on further out, into the fog.
 */
export interface Slot {
  z: number;
  /** half-width in world metres */
  hw: number;
  /** crest height for a full-scale day, metres */
  amp: number;
  /** screen row at the field pose */
  row: number;
  /** spacing to the next train out, metres */
  gap: number;
  /** world x of the span's centre (spans sit right of centre, leaving room for names) */
  xShift: number;
  /** crest half-width across the swell, metres */
  w: number;
}

export function layoutSlots(n: number, W: number, H: number, measured = n): Slot[] {
  const c = cam(fieldPose(W, H), W, H);
  const mobile = W < 700;
  const nearRow = H * (mobile ? 0.84 : 0.79);
  const lastRow = H * (mobile ? 0.3 : 0.33);
  const m = Math.max(2, Math.min(measured, n));
  const z0 = depthAtRow(c, nearRow);
  const zl = depthAtRow(c, lastRow);
  const G = (zl - z0) / (m - 1);
  const zc0 = camDepth(c, z0);
  // the nearest crest spans the screen (less the name column); the rest share its width
  const left = mobile ? 0.36 : 0.16;
  const right = mobile ? 0.97 : 0.93;
  const hw = (((right - left) * W) / 2) * zc0 / c.f;
  const xShift = (((left + right) / 2 - 0.5) * W * zc0) / c.f;
  // a full-scale day stands about a quarter of the screen tall on the nearest crest
  const amp = (H * (mobile ? 0.13 : 0.16) * zc0) / (c.f * Math.cos(c.pitch));
  const slots: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const z = z0 + i * G;
    const out = { x: 0, y: 0, zc: 0 };
    project(c, 0, 0, z, out);
    slots.push({ z, hw, amp, row: out.y, gap: G, xShift, w: G * 0.46 });
  }
  return slots;
}
