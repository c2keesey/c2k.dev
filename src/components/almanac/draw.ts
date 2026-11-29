/**
 * Everything line-like in the almanac, on one canvas: the year ring, the tide dial, the
 * orbits, and the routes in both of their forms (polar in ocean mode, the metro map in
 * graph mode), plus every shape in between while the mode switch winds or unwinds.
 */
import type { Palette, RGB } from '@/lib/daylight';
import type { TideData } from '@/lib/ocean';
import { tideAt } from '@/lib/ocean';
import { moonIllumination, moonTransit, season, sunEvents } from '@/lib/sky';
import { EDGES, PROJECT_BY_ID } from '@/data/projects';
import type { RoutedEdge } from '@/components/network/layout';
import { clamp, smoothstep } from './scene';
import { fmtHM, localHours } from './time';

export type Pt = { x: number; y: number };
const TAU = Math.PI * 2;
const N = 44; // points per route when morphing

export interface DrawState {
  W: number;
  H: number;
  cx: number;
  cy: number;
  R: number;
  /** 0 ocean … 1 graph */
  u: number;
  /** 0 → 1 as the almanac draws itself in */
  reveal: number;
  /** per-body morph progress 0..1 */
  k: Record<string, number>;
  /** per-body polar position in ocean form */
  polarOf: Record<string, { r: number; th: number }>;
  /** per-body on-screen position this frame */
  pos: Record<string, Pt>;
  /** per-body ring radius and whether its history is charted */
  rings: { id: string; r: number; dashed: boolean; route: string; th: number }[];
  routed: RoutedEdge[];
  litEdges: Set<number> | null;
  litRing: string | null;
  pal: Palette;
  time: number;
  /** almanac time (real, no scroll scrub) */
  now: number;
  tide: TideData | null;
  weeks: number[] | null;
  game: { flow: (i: number) => number; density: (i: number) => number; level: (i: number) => number };
  reduced: boolean;
  /** how fast the orrery is turning right now (0 stopped … 1) */
  rate?: number;
  /** display seconds per revolution, per body */
  periods?: Record<string, number>;
  /** phones draw the bodies on the canvas (no DOM stations) */
  compact?: boolean;
  bodies?: { id: string; satellite: boolean; hollow: boolean; name: string; hidden?: boolean }[];
}

const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a).toFixed(3)})`;
const P = (cx: number, cy: number, r: number, th: number): Pt => ({ x: cx + r * Math.sin(th), y: cy - r * Math.cos(th) });
const angDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

/** A route in ocean form: along the dependency's orbit to the dependent's angle, then a spoke out (or in) to it. */
function polarRoute(a: { r: number; th: number }, b: { r: number; th: number }, cx: number, cy: number): Pt[] {
  const d = angDiff(a.th, b.th);
  const arc = Math.abs(d) * a.r;
  const spoke = Math.abs(b.r - a.r);
  const total = arc + spoke || 1;
  const pts: Pt[] = [];
  for (let i = 0; i < N; i++) {
    const s = (i / (N - 1)) * total;
    if (s <= arc) pts.push(P(cx, cy, a.r, a.th + d * (arc ? s / arc : 0)));
    else pts.push(P(cx, cy, a.r + (b.r - a.r) * ((s - arc) / (spoke || 1)), b.th));
  }
  return pts;
}

/** resample a polyline to N points evenly by length */
function resample(pts: Pt[]): Pt[] {
  const seg: number[] = [];
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    seg.push(l);
    L += l;
  }
  const out: Pt[] = [];
  let j = 0, acc = 0;
  for (let i = 0; i < N; i++) {
    const s = (i / (N - 1)) * L;
    while (j < seg.length - 1 && acc + seg[j] < s) acc += seg[j++];
    const f = seg[j] ? (s - acc) / seg[j] : 0;
    const p0 = pts[j], p1 = pts[Math.min(j + 1, pts.length - 1)];
    out.push({ x: p0.x + (p1.x - p0.x) * f, y: p0.y + (p1.y - p0.y) * f });
  }
  return out;
}

const graphCache = new WeakMap<RoutedEdge, Pt[]>();
function graphPts(r: RoutedEdge) {
  let g = graphCache.get(r);
  if (!g) {
    g = resample(r.pts);
    graphCache.set(r, g);
  }
  return g;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function strokePts(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

function pointAlong(pts: Pt[], f: number): Pt {
  let L = 0;
  const seg: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
    seg.push(l);
    L += l;
  }
  let s = f * L;
  for (let i = 0; i < seg.length; i++) {
    if (s <= seg[i]) {
      const t = seg[i] ? s / seg[i] : 0;
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t };
    }
    s -= seg[i];
  }
  return pts[pts.length - 1];
}

export function drawAlmanac(ctx: CanvasRenderingContext2D, s: DrawState) {
  const { W, H, cx, cy, R, u, reveal, pal } = s;
  const words = !s.compact;
  ctx.clearRect(0, 0, W, H);
  if (reveal <= 0.001) return;
  const fg = pal.rgb.fg;
  const faint = pal.rgb.faint;
  const ember = pal.rgb.ember;
  const route = (id: string) => pal.rgb.routes[PROJECT_BY_ID[id].route] ?? fg;
  const dialA = clamp(1 - u * 1.8) * smoothstep(0.1, 0.7, reveal);
  const iris = 1 + 0.18 * ease(clamp(u * 1.4)); // the dials open outward as the network takes over

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // at night the almanac is an instrument lit from within; by day it's printed in ink;
  // in the mid-tones of twilight it is simply drawn
  const night = !pal.light && pal.daylight < 0.5;
  const printed = pal.light;

  // ── the plate: the dials sit on a ring of their own, lit or papered ──
  if (dialA > 0.01) {
    const r0 = R * 0.82 * iris, r1 = R * 1.14 * iris;
    const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    if (night) {
      g.addColorStop(0, rgba(fg, 0));
      g.addColorStop(0.35, rgba(fg, 0.035 * dialA));
      g.addColorStop(0.75, rgba(fg, 0.02 * dialA));
      g.addColorStop(1, rgba(fg, 0));
    } else if (printed) {
      g.addColorStop(0, rgba([255, 255, 255], 0));
      g.addColorStop(0.25, rgba([255, 255, 255], 0.38 * dialA));
      g.addColorStop(0.85, rgba([255, 255, 255], 0.3 * dialA));
      g.addColorStop(1, rgba([255, 255, 255], 0));
    } else g.addColorStop(0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, 0, TAU);
    ctx.arc(cx, cy, r0, 0, TAU, true);
    ctx.fill();
    // the bezel
    ctx.strokeStyle = rgba(fg, (night ? 0.22 : 0.42) * dialA);
    ctx.lineWidth = night ? 1 : 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.94 * iris, 0, TAU);
    ctx.stroke();
    if (night) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(fg, 0.05 * dialA);
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.restore();
    }
  }

  // ── the year: 52 weeks of commits, this week at the meridian, older anticlockwise ──
  if (dialA > 0.01) {
    const Ry = R * 1.0 * iris;
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(fg, 0.12 * dialA);
    ctx.beginPath();
    ctx.arc(cx, cy, Ry, 0, TAU * smoothstep(0.1, 0.6, reveal));
    ctx.stroke();
    if (s.weeks) {
      const max = Math.max(1, ...s.weeks);
      const sorted = [...s.weeks].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      for (let i = 0; i < 52; i++) {
        const n = s.weeks[51 - i] ?? 0;
        const th = -((i + 0.5) / 52) * TAU;
        const len = n > 0 ? 2 + (n / max) * R * 0.1 : 0;
        if (!len) {
          const p = P(cx, cy, Ry + 2, th);
          ctx.fillStyle = rgba(fg, 0.16 * dialA);
          ctx.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
          continue;
        }
        const a = P(cx, cy, Ry + 2, th);
        const b = P(cx, cy, Ry + 2 + len * smoothstep(0.3, 0.9, reveal), th);
        const spring = n > median;
        ctx.strokeStyle = i === 0 ? rgba(ember, 0.95 * dialA) : rgba(fg, (spring ? (night ? 0.42 : 0.6) : night ? 0.2 : 0.32) * dialA);
        ctx.lineWidth = TAU * Ry / 52 * 0.3;
        ctx.lineCap = 'butt';
        if (night) ctx.globalCompositeOperation = 'lighter';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.lineCap = 'round';
    }
    // the turning points of the year
    ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    const se = season(s.now);
    for (const m of [se.prev, se.next]) {
      const th = ((m.t - s.now) / (365.2422 * 86_400_000)) * TAU;
      const a = P(cx, cy, Ry - 4, th);
      const b = P(cx, cy, Ry + R * 0.13, th);
      ctx.strokeStyle = rgba(faint, 0.6 * dialA);
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const lp = P(cx, cy, Ry + R * 0.13 + 8, th);
      if (!words) continue;
      ctx.fillStyle = rgba(faint, dialA);
      ctx.textAlign = Math.sin(th) > 0.2 ? 'left' : Math.sin(th) < -0.2 ? 'right' : 'center';
      const days = Math.round((m.t - s.now) / 86_400_000);
      ctx.fillText(`${m.name} ${days > 0 ? `in ${days}d` : `${-days}d ago`}`, lp.x, lp.y);
    }
  }

  // ── the tide dial: 24 hours, now at the top, the coming hours clockwise ──
  if (dialA > 0.01) {
    const Rt = R * 0.885 * iris;
    const band = R * 0.04;
    const hrs = (t: number) => ((t - s.now) / 86_400_000) * TAU;
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(fg, 0.1 * dialA);
    ctx.beginPath();
    ctx.arc(cx, cy, Rt - band, 0, TAU);
    ctx.stroke();
    // night: the hours the sun is down, a heavier arc on the inside of the dial
    const ev = sunEvents(s.now);
    const from = s.now - 12 * 3_600_000, to = s.now + 12 * 3_600_000;
    const marks = [{ t: from, kind: 'start' as const }, ...ev.filter((e) => e.t > from && e.t < to), { t: to, kind: 'end' as const }];
    const downAt = (t: number) => {
      const before = [...ev].reverse().find((e) => e.t <= t);
      return before ? before.kind === 'set' : false;
    };
    for (let i = 0; i < marks.length - 1; i++) {
      const a = marks[i].t, b = marks[i + 1].t;
      if (!downAt((a + b) / 2)) continue;
      ctx.strokeStyle = rgba(fg, 0.12 * dialA);
      ctx.lineWidth = 4;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(cx, cy, Rt - band - 4, hrs(a) - Math.PI / 2, hrs(b) - Math.PI / 2);
      ctx.stroke();
      ctx.lineCap = 'round';
    }
    for (const e of ev.filter((e) => e.t > from && e.t < to)) {
      const a = P(cx, cy, Rt - band - 8, hrs(e.t));
      const b = P(cx, cy, Rt + band, hrs(e.t));
      ctx.strokeStyle = rgba(ember, 0.75 * dialA);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // (the times are in the readings; inside the dial they'd sit on the orbits)
    }
    // hour ticks, with the hour every three
    ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
    const h0 = localHours(s.now);
    for (let k = -12; k <= 12; k++) {
      const hh = Math.floor(h0) + k;
      const th = ((hh - h0) / 24) * TAU;
      const big = ((hh % 24) + 24) % 3 === 0;
      const a = P(cx, cy, Rt - band, th);
      const b = P(cx, cy, Rt - band + (big ? 6 : 3), th);
      ctx.strokeStyle = rgba(fg, (big ? 0.4 : 0.22) * dialA);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const hour = ((hh % 24) + 24) % 24;
      if (hour % 6 === 0 && Math.abs(k) > 0 && words) {
        const lp = P(cx, cy, Rt - band + 15, th);
        ctx.fillStyle = rgba(faint, 0.9 * dialA);
        ctx.textAlign = 'center';
        ctx.fillText(String(hour).padStart(2, '0'), lp.x, lp.y);
      }
    }
    // the tide itself, as a polar curve: higher water further out
    if (s.tide) {
      const vals = s.tide.extremes.map((e) => e.ft);
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const rOf = (ft: number) => Rt - band + ((ft - lo) / Math.max(0.1, hi - lo)) * band * 2;
      for (const half of [-1, 1]) {
        ctx.beginPath();
        let first = true;
        for (let i = 0; i <= 72; i++) {
          const t = s.now + half * (i / 72) * 12 * 3_600_000;
          const tn = tideAt(s.tide, t);
          if (!tn) continue;
          const p = P(cx, cy, rOf(tn.ft), hrs(t));
          first ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
          first = false;
        }
        if (night) {
          // lit: a soft bloom under the trace
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba(fg, (half > 0 ? 0.12 : 0.05) * dialA);
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = rgba(fg, (half > 0 ? (night ? 0.8 : 0.85) : 0.32) * dialA);
        ctx.lineWidth = night ? 1.4 : 1.8;
        ctx.stroke();
      }
      ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
      for (const e of s.tide.extremes) {
        if (e.t < from || e.t > to) continue;
        const th = hrs(e.t);
        const p = P(cx, cy, rOf(e.ft), th);
        ctx.fillStyle = rgba(fg, 0.85 * dialA);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, TAU);
        ctx.fill();
        const lp = P(cx, cy, Rt + band + 9, th);
        if (!words) continue;
        ctx.fillStyle = rgba(faint, dialA * (e.t < s.now ? 0.7 : 1));
        ctx.textAlign = Math.sin(th) > 0.25 ? 'left' : Math.sin(th) < -0.25 ? 'right' : 'center';
        ctx.fillText(`${e.type === 'H' ? 'high' : 'low'} ${e.ft.toFixed(1)}ft ${fmtHM(e.t)}`, lp.x, lp.y);
      }
      const tn = tideAt(s.tide, s.now);
      if (tn) {
        const p = P(cx, cy, rOf(tn.ft), 0);
        ctx.fillStyle = rgba(ember, dialA);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, TAU);
        ctx.fill();
      }
    }
    // the moon at the hour it crosses the meridian (high water follows it), wearing its phase
    const transit = moonTransit(s.now - 12 * 3_600_000);
    if (transit && transit < to) {
      const th = hrs(transit);
      const m = P(cx, cy, Rt - band - 24, th);
      drawMoon(ctx, m.x, m.y, 6.5, moonIllumination(transit), fg, dialA);
    }
  }

  // ── the meridian: now ──
  if (dialA > 0.01) {
    ctx.strokeStyle = rgba(ember, 0.5 * dialA);
    ctx.lineWidth = 1;
    ctx.setLineDash([1, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - R * 0.07);
    ctx.lineTo(cx, cy - R * 1.14 * iris);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ── orbits, unrolling into threads as the network takes over ──
  for (const ring of s.rings) {
    const k = ease(s.k[ring.id] ?? 0);
    const lit = s.litRing === ring.id;
    const draw = smoothstep(0.15, 0.85, reveal);
    // the unwinding is the moment: threads brighten as they straighten, then dissolve
    const a = ((lit ? 0.5 : 0.13) * (1 - k) + 0.42 * Math.sin(Math.PI * Math.min(1, k * 1.15))) * draw;
    if (a < 0.005) continue;
    const col = route(ring.id);
    ctx.strokeStyle = rgba(col, a);
    ctx.lineWidth = lit ? 1.25 : 1 + 0.5 * Math.sin(Math.PI * k);
    if (ring.dashed) ctx.setLineDash([2, 5]);
    if (k < 0.001) {
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, ring.th - Math.PI / 2, ring.th - Math.PI / 2 + TAU * draw);
      ctx.stroke();
    } else {
      // opened at the body and pulled straight, centred on where it's going
      const end = s.pos[ring.id];
      const L = Math.min(TAU * ring.r * 0.5, W * 0.4);
      const pts: Pt[] = [];
      for (let j = 0; j <= 96; j++) {
        const f = j / 96;
        const o = P(cx, cy, ring.r, ring.th + f * TAU);
        const tx = end.x + (f - 0.5) * L, ty = end.y;
        pts.push({ x: o.x + (tx - o.x) * k, y: o.y + (ty - o.y) * k });
      }
      strokePts(ctx, pts);
    }
    ctx.setLineDash([]);
  }

  // ── light: each body glows on the water at night and casts a shadow away from the sun by day ──
  {
    const lightA = smoothstep(0.4, 1, reveal);
    const sunAz = (pal.sun.az * Math.PI) / 180;
    // seen from above, west is up and north is to the right
    const sx = Math.cos(sunAz), sy = Math.sin(sunAz);
    const len = Math.min(26, Math.max(5, 11 / Math.tan((Math.max(pal.sun.alt, 4) * Math.PI) / 180)));
    for (const ring of s.rings) {
      const k = s.k[ring.id] ?? 0;
      const q = s.pos[ring.id];
      if (!q || k > 0.6) continue;
      const a = lightA * (1 - k / 0.6);
      const col = route(ring.id);
      if (night) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 26);
        g.addColorStop(0, rgba(col, 0.38 * a));
        g.addColorStop(0.35, rgba(col, 0.12 * a));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(q.x - 26, q.y - 26, 52, 52);
        ctx.restore();
      } else if (printed && pal.sun.alt > 0) {
        const x = q.x - sx * len, y = q.y - sy * len;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
        g.addColorStop(0, rgba(fg, 0.22 * a));
        g.addColorStop(1, rgba(fg, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        ctx.fill();
      }
    }
  }

  // ── wakes: each body trails the last few seconds of its orbit ──
  if (s.periods && (s.rate ?? 0) > 0.02 && !s.reduced) {
    for (const ring of s.rings) {
      const k = s.k[ring.id] ?? 0;
      if (k > 0.05) continue;
      const per = s.periods[ring.id];
      if (!per) continue;
      const len = Math.min(1.1, (TAU * 7) / per) * (s.rate ?? 0) * (1 - k * 20);
      const col = route(ring.id);
      const n = 10;
      ctx.lineWidth = 2;
      for (let j = 0; j < n; j++) {
        const a0 = ring.th - (len * (j + 1)) / n, a1 = ring.th - (len * j) / n;
        ctx.strokeStyle = rgba(col, 0.42 * (1 - j / n) ** 1.6 * smoothstep(0.5, 1, reveal));
        ctx.beginPath();
        ctx.arc(cx, cy, ring.r, a0 - Math.PI / 2, a1 - Math.PI / 2);
        ctx.stroke();
      }
    }
  }

  // ── conjunctions: connected bodies lining up on the same spoke light the line between them ──
  if (u < 0.05) {
    EDGES.forEach((e) => {
      const a = s.polarOf[e.from], b = s.polarOf[e.to];
      if (!a || !b) return;
      const d = Math.abs(angDiff(a.th, b.th));
      if (d > 0.06) return;
      const f = 1 - d / 0.06;
      const pa = P(cx, cy, a.r, a.th), pb = P(cx, cy, b.r, b.th);
      const g = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
      g.addColorStop(0, rgba(route(e.from), 0.9 * f));
      g.addColorStop(1, rgba(route(e.to), 0.9 * f));
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      ctx.globalAlpha = 0.25 * f;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  // ── routes: polar in ocean mode, the metro map in graph mode ──
  const timeS = s.reduced ? 0 : s.time;
  EDGES.forEach((e, i) => {
    const gr = s.routed[i];
    const ka = s.k[e.from] ?? 0, kb = s.k[e.to] ?? 0;
    const k = ease(Math.max(0, Math.min(ka, kb) * 0.5 + Math.max(ka, kb) * 0.5));
    const pa = s.polarOf[e.from], pb = s.polarOf[e.to];
    if (!pa || !pb) return;
    let pts: Pt[];
    if (k <= 0.001 || !gr) pts = polarRoute(pa, pb, cx, cy);
    else if (k >= 0.999) pts = gr.pts;
    else {
      const o = polarRoute(pa, pb, cx, cy);
      const g = graphPts(gr);
      pts = o.map((p, j) => ({ x: p.x + (g[j].x - p.x) * k, y: p.y + (g[j].y - p.y) * k }));
    }
    const lit = s.litEdges?.has(i) ?? false;
    const dim = !!s.litEdges && !lit;
    const oceanA = lit ? 0.85 : dim ? 0.04 : 0.16;
    const graphA = lit ? 1 : dim ? 0.12 : 0.5;
    const alpha = (oceanA + (graphA - oceanA) * k) * smoothstep(0.5, 1, reveal);
    if (alpha < 0.005) return;
    const ra = route(e.from), rb = route(e.to);
    const A = pts[0], B = pts[pts.length - 1];
    let stroke: string | CanvasGradient = rgba(ra, alpha);
    if (PROJECT_BY_ID[e.from].route !== PROJECT_BY_ID[e.to].route) {
      const g = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
      g.addColorStop(0.2, rgba(ra, alpha));
      g.addColorStop(0.8, rgba(rb, alpha));
      stroke = g;
    }
    const level = s.game.level(i);
    const flow = s.game.flow(i);
    if (lit) {
      ctx.strokeStyle = stroke;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 6;
      strokePts(ctx, pts);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lit ? 1.75 : 1.25 + level * 0.35 * k;
    ctx.setLineDash([6, 4]);
    // the dashes flow from dependency toward dependent: 16px per 1.2s lit, per 3s otherwise
    ctx.lineDashOffset = -((timeS / ((lit ? 1.2 : 3) / flow)) * 16) % 10;
    strokePts(ctx, pts);
    ctx.setLineDash([]);

    // packets, once the routes are routes
    if (k > 0.98 && gr && !s.reduced) {
      const density = s.game.density(i);
      const dur = Math.max(2.5, gr.length / (55 * flow));
      for (let q = 0; q < density; q++) {
        const begin = ((i * 1.37 + q * 0.5) % 1) * dur;
        const f = ((timeS + begin) % dur) / dur;
        const p = pointAlong(gr.pts, f);
        const r = lit ? 2.2 : 1.6;
        ctx.fillStyle = rgba(ra, 0.25 * (dim ? 0.3 : 1));
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = rgba(ra, dim ? 0.3 : 1);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
      }
    }
  });

  // ── bodies (phones) ──
  if (s.bodies) {
    const a = smoothstep(0.4, 1, reveal);
    const placed: { l: number; t: number; r: number; b: number }[] = [];
    ctx.font = '500 10px "JetBrains Mono Variable", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    const order = [...s.bodies].sort((x, y) => Number(x.satellite) - Number(y.satellite));
    for (const b of order) {
      if (b.hidden) continue;
      const q = s.pos[b.id];
      if (!q) continue;
      const col = route(b.id);
      ctx.fillStyle = b.hollow ? rgba(pal.rgb.bg, a) : rgba(col, a);
      ctx.strokeStyle = rgba(col, a);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      if (b.satellite) {
        ctx.moveTo(q.x, q.y - 3.6);
        ctx.lineTo(q.x + 3.6, q.y);
        ctx.lineTo(q.x, q.y + 3.6);
        ctx.lineTo(q.x - 3.6, q.y);
        ctx.closePath();
      } else ctx.arc(q.x, q.y, 4.2, 0, TAU);
      ctx.fill();
      if (b.hollow) ctx.stroke();
      if (b.satellite) continue;
      const ox = q.x - cx, oy = q.y - cy;
      const len = Math.hypot(ox, oy) || 1;
      const w = ctx.measureText(b.name).width;
      const right = ox >= 0;
      const lx = q.x + (ox / len) * 7 + (right ? 5 : -5 - w);
      const ly = q.y + (oy / len) * 7;
      const box = { l: lx - 2, t: ly - 7, r: lx + w + 2, b: ly + 7 };
      if (box.l < 2 || box.r > W - 2 || placed.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t)) continue;
      placed.push(box);
      ctx.fillStyle = rgba(col, a);
      ctx.textAlign = 'left';
      ctx.fillText(b.name, lx, ly);
    }
  }

  // ── the centre ──
  const cA = clamp(1 - u * 2) * smoothstep(0, 0.5, reveal);
  if (cA > 0.01) {
    const cr = R * (night ? 0.12 : 0.07);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
    g.addColorStop(0, rgba(ember, (night ? 0.7 : 0.55) * cA));
    g.addColorStop(0.45, rgba(pal.rgb.pink, 0.18 * cA));
    g.addColorStop(1, rgba(pal.rgb.primary, 0));
    ctx.fillStyle = g;
    if (night) ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** a little moon: lit fraction and which side, drawn as a disc and a terminator ellipse */
export function drawMoon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, m: { fraction: number; phase: number }, fg: RGB, a: number) {
  ctx.save();
  ctx.fillStyle = rgba(fg, 0.14 * a);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(fg, 0.35 * a);
  ctx.lineWidth = 0.75;
  ctx.stroke();
  // lit part: half disc on the lit side + an ellipse that grows (gibbous) or eats (crescent)
  const waxing = m.phase < 0.5;
  const k = 2 * m.fraction - 1; // -1 new … 1 full
  ctx.fillStyle = rgba(fg, 0.9 * a);
  ctx.beginPath();
  // in the northern sky the waxing moon is lit on the right
  const side = waxing ? 1 : -1;
  ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, side < 0);
  ctx.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) !== (side > 0));
  ctx.fill();
  ctx.restore();
}
