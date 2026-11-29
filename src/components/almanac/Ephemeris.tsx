import * as React from 'react';
import { Sparkline } from '@/components/system';
import type { NetworkLive } from '@/components/network/shared';
import { clock } from '@/lib/daylight';
import { tideAt, type TideData } from '@/lib/ocean';
import { moonIllumination, moonPhaseName, moonTransit, season, sunEvents } from '@/lib/sky';
import type { Body } from './orrery';
import { fmtDay, fmtHM } from './time';

const SYNODIC = 29.530588;

/** Spring tides come with new and full moons, neaps with the quarters. */
export function oceanTide(phase: number) {
  const d = phase * SYNODIC;
  const toSpring = Math.min(d, Math.abs(d - SYNODIC / 2), SYNODIC - d);
  const toNeap = Math.min(Math.abs(d - SYNODIC / 4), Math.abs(d - (3 * SYNODIC) / 4));
  if (toSpring < 2.5) return 'spring tides';
  if (toNeap < 2.5) return 'neap tides';
  return toSpring < toNeap ? 'toward spring tides' : 'toward neap tides';
}

/**
 * The almanac's column of readings for right now. The ocean's own spring and neap come
 * from the moon; the work's spring and neap compare this week's public commits with the
 * year's median week.
 */
export function Ephemeris({ list, tide, live }: { list: Body[]; tide: TideData | null; live: NetworkLive }) {
  const [t, setT] = React.useState(() => Date.now() + clock.offset);
  React.useEffect(() => {
    const tick = () => setT(Date.now() + clock.offset);
    const id = window.setInterval(tick, 20_000);
    const off = clock.subscribe(tick);
    return () => {
      clearInterval(id);
      off();
    };
  }, []);
  const tn = tide ? tideAt(tide, t) : null;
  const next = tide?.extremes.find((e) => e.t > t) ?? null;
  const moon = moonIllumination(t);
  const s = season(t);
  const transit = moonTransit(t);
  const sun = sunEvents(t).filter((e) => e.t > t).slice(0, 2);

  const weeks = React.useMemo(() => {
    let any = false;
    const out = new Array(52).fill(0);
    for (const b of list) {
      if (!b.weeks) continue;
      any = true;
      b.weeks.slice(-52).forEach((n, i) => (out[i] += n));
    }
    return any ? out : null;
  }, [list]);
  const thisWeek = weeks ? weeks[51] : null;
  const median = weeks ? [...weeks].sort((a, b) => a - b)[26] : null;
  const work = thisWeek == null || median == null ? null : thisWeek > median ? 'spring' : 'neap';

  const days = live.activity?.pushesByDay ?? null;
  const pushes = live.activity ? live.activity.totalPushes : null;

  return (
    <aside aria-label="Readings for now" className="absolute top-16 right-6 z-30 w-[13rem] xl:right-8 xl:w-[15.5rem]">
      <dl className="flex flex-col gap-3 font-mono text-xs">
        <Row k={fmtDay(t)} v={fmtHM(t)} />
        <Row k="tide" v={tn ? `${tn.ft.toFixed(1)} ft ${tn.rising ? 'rising' : 'falling'}` : '--'} sub={next ? `${next.type === 'H' ? 'high' : 'low'} ${next.ft.toFixed(1)} ft at ${fmtHM(next.t)}` : undefined} />
        <Row k="sun" v={sun.map((e) => `${e.kind === 'rise' ? 'rises' : 'sets'} ${fmtHM(e.t)}`).join(', ') || '--'} sub="ember ticks on the dial" />
        <Row k="moon" v={`${moonPhaseName(moon.phase)}, ${Math.round(moon.fraction * 100)}% lit`} sub={`${oceanTide(moon.phase)}${transit ? `, due south ${fmtHM(transit)}` : ''}`} />
        <Row
          k="work tide"
          v={work ? `${work}, ${thisWeek} commits this week` : '--'}
          sub={median != null ? `median week ${median} (public repos, main branches)` : undefined}
        />
        <Row k="season" v={s.season} sub={`${s.next.name} in ${Math.round((s.next.t - t) / 86_400_000)}d`} />
        <div className="flex items-end justify-between gap-3">
          <Row k="pushes / 7d" v={pushes != null ? String(pushes) : '--'} sub="all repos, every branch" />
          {days && <Sparkline values={days} width={64} height={18} label={`${pushes} pushes in the last 7 days`} className="mb-1" />}
        </div>
      </dl>
    </aside>
  );
}

function Row({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-2xs text-faint-foreground">{k}</dt>
      <dd className="text-foreground tabular">
        {v}
        {sub && <span className="block text-2xs text-muted-foreground">{sub}</span>}
      </dd>
    </div>
  );
}

/** How to read the almanac. */
export function OceanKey() {
  return (
    <div className="chrome absolute bottom-5 left-6 z-30 flex max-w-[17rem] flex-col gap-1.5 xl:left-8 xl:max-w-[26rem]">
      <span className="flex items-center gap-3">
        <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-muted-foreground" aria-hidden />project</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-1.5 rotate-45 rounded-[1px] bg-muted-foreground" aria-hidden />small build</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full ring-1 ring-muted-foreground ring-inset" aria-hidden />standby</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap">
        <span className="flex items-center gap-1.5"><span className="inline-block h-px w-4 bg-muted-foreground" aria-hidden />rhythm from commits</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-4 border-t border-dashed border-muted-foreground" aria-hidden />no public history</span>
      </span>
      <span>closer in: busier · angle: how far through its rhythm it is</span>
      <span>outer ring: commits each week for a year · dial: the tide, 12h either side</span>
      <span className="text-faint-foreground">hover the rings to read them</span>
    </div>
  );
}
