/**
 * The water column: which zone each project lives in, where it floats, and how scroll
 * position maps to metres.
 *
 * Depth is cadence. The things that run all the time live in the sunlit zone, near the
 * light; the scheduled ones in the twilight; the dormant ones in the midnight zone, with
 * the hardware on standby resting on the abyssal floor.
 */
import { PROJECTS, type Project } from '@/data/projects';
import type { Route } from '@/components/system';

export type ZoneId = 'sunlit' | 'twilight' | 'midnight';

export interface Zone {
  id: ZoneId;
  name: string;
  from: number; // metres
  to: number;
  /** what living here means, in plain words */
  says: string;
  heartbeat: string;
}

export const ZONES: Zone[] = [
  { id: 'sunlit', name: 'Sunlit zone', from: 0, to: 200, says: 'Running all the time', heartbeat: 'heartbeat 2s' },
  { id: 'twilight', name: 'Twilight zone', from: 200, to: 1000, says: 'Running on a schedule', heartbeat: 'heartbeat 5s' },
  { id: 'midnight', name: 'Midnight zone', from: 1000, to: 4000, says: 'Dormant, or on the bench', heartbeat: 'heartbeat 8s' },
];
export const FLOOR_M = 4000;

export const zoneOf = (p: Project): ZoneId => (p.activity === 'active' ? 'sunlit' : p.activity === 'periodic' ? 'twilight' : 'midnight');

/** the form each route's projects take in the water */
export const FORMS: Record<Route, { form: string; why: string }> = {
  core: { form: 'medusa', why: 'the core stack: big bells that carry the rest' },
  config: { form: 'nautilus', why: 'the shell everything else lives in' },
  claude: { form: 'siphonophore', why: 'agent tools: a colony of linked parts' },
  automation: { form: 'comb jelly', why: 'automations: rows that beat on a schedule' },
  software: { form: 'radiolarian', why: 'apps: small lattices of logic' },
  hardware: { form: 'coral', why: 'hardware: branching, soldered, built by hand' },
};

const ROUTE_RANK: Record<Route, number> = { core: 0, config: 1, claude: 2, automation: 3, software: 4, hardware: 5 };

/* ───────────── layout in the column ───────────── */

export interface Slot {
  id: string;
  zone: ZoneId;
  /** px from the top of the deep section */
  y: number;
  /** 0..1 across the usable width */
  x: number;
  /** metres */
  depth: number;
  /** rests on the floor */
  floor: boolean;
}

export interface Column {
  height: number; // px of the deep section
  zoneTops: Record<ZoneId, number>; // px where each zone's heading sits
  slots: Slot[];
  floorY: number; // px
  /** metres at px (from the top of the deep section) */
  metresAt: (y: number) => number;
  pxAt: (m: number) => number;
}

/**
 * Lay the column out for a viewport. Each zone opens with its heading, then its projects
 * (bigger rows) and small builds (shorter rows) alternate across the width.
 */
export function layoutColumn(vw: number, vh: number): Column {
  const mobile = vw < 700;
  const HEAD = vh * (mobile ? 0.5 : 0.22);
  const ROW_P = vh * (mobile ? 0.42 : 0.3);
  const ROW_S = vh * (mobile ? 0.3 : 0.19);
  const TAIL = vh * 0.22;
  // the first two rows of a zone stay right of its heading
  const LANES = mobile ? [0.3, 0.68, 0.36, 0.62] : [0.62, 0.84, 0.3, 0.7, 0.46, 0.18, 0.86, 0.56, 0.26, 0.74];

  const slots: Slot[] = [];
  const zoneTops = {} as Record<ZoneId, number>;
  const bands: Array<{ px0: number; px1: number; m0: number; m1: number }> = [];
  let y = vh * 0.16; // a breath of open water below the surface
  bands.push({ px0: 0, px1: y, m0: 6, m1: 14 });
  let lane = 0;
  for (const z of ZONES) {
    lane = 0;
    const top = y;
    zoneTops[z.id] = top;
    y += HEAD;
    const members = PROJECTS.filter((p) => zoneOf(p) === z.id).sort(
      (a, b) => ROUTE_RANK[a.route] - ROUTE_RANK[b.route] || (a.kind === b.kind ? 0 : a.kind === 'project' ? -1 : 1),
    );
    // the floor dwellers (dormant hardware) go last, on the bottom
    const floaters = members.filter((p) => !(z.id === 'midnight' && p.route === 'hardware'));
    const floorers = members.filter((p) => z.id === 'midnight' && p.route === 'hardware');
    for (const p of floaters) {
      const row = p.kind === 'project' ? ROW_P : ROW_S;
      slots.push({ id: p.id, zone: z.id, y: y + row * 0.5, x: LANES[lane++ % LANES.length], depth: 0, floor: false });
      y += row;
    }
    if (floorers.length) {
      y += vh * 0.25;
      floorers.forEach((p, i) => {
        slots.push({ id: p.id, zone: z.id, y: y + vh * 0.3 + i * vh * (mobile ? 0.14 : 0.05), x: mobile ? [0.26, 0.72][i % 2] : [0.26, 0.6][i % 2], depth: 0, floor: true });
      });
      y += vh * 0.5;
    }
    y += TAIL;
    bands.push({ px0: top, px1: y, m0: z.from === 0 ? 14 : z.from, m1: z.to });
  }
  // the floor line runs just behind the hardware resting on it
  const firstFloor = slots.filter((s) => s.floor).reduce((m, s) => Math.min(m, s.y), Infinity);
  const floorY = Number.isFinite(firstFloor) ? firstFloor - vh * 0.06 : y - vh * 0.1;
  const height = y + vh * 0.2;
  bands[bands.length - 1].px1 = floorY;
  bands.push({ px0: floorY, px1: height, m0: FLOOR_M, m1: FLOOR_M });

  const metresAt = (py: number) => {
    if (py <= 0) return bands[0].m0 * Math.max(0, 1 + py / (vh * 0.5));
    for (const b of bands) if (py <= b.px1) return b.m0 + ((py - b.px0) / Math.max(1, b.px1 - b.px0)) * (b.m1 - b.m0);
    return FLOOR_M;
  };
  const pxAt = (m: number) => {
    for (const b of bands) if (m <= b.m1 && b.m1 > b.m0) return b.px0 + ((m - b.m0) / (b.m1 - b.m0)) * (b.px1 - b.px0);
    return floorY;
  };
  for (const s of slots) s.depth = metresAt(s.y);
  return { height, zoneTops, slots, floorY, metresAt, pxAt };
}
