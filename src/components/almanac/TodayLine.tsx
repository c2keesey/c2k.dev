import * as React from 'react';
import { clock } from '@/lib/daylight';
import { tideAt, sunPosition } from '@/lib/ocean';
import { moonIllumination, moonPhaseName, season, sunEvents } from '@/lib/sky';
import { useTide } from './data';
import { fmtDay, fmtHM } from './time';
import { BASE } from '@/lib/site';

/**
 * The almanac's entry for right now, along the bottom of the home screen: the date and
 * hour, the tide, the moon, the sun and the season. Every value is computed or comes from
 * NOAA; a value we can't get reads "--".
 */
export default function TodayLine() {
  const tide = useTide();
  const [t, setT] = React.useState<number | null>(null);
  React.useEffect(() => {
    const tick = () => setT(Date.now() + clock.offset);
    tick();
    const id = window.setInterval(tick, 20_000);
    const off = clock.subscribe(tick);
    return () => {
      clearInterval(id);
      off();
    };
  }, []);

  const now = t ?? 0;
  const tn = t && tide ? tideAt(tide, now) : null;
  const nextEx = t && tide ? tide.extremes.find((e) => e.t > now) ?? null : null;
  const moon = t ? moonIllumination(now) : null;
  const ev = t ? sunEvents(now).filter((e) => e.t > now)[0] : null;
  const sunUp = t ? sunPosition(now).alt > -0.833 : false;
  const s = t ? season(now) : null;
  const toMark = s ? Math.round((s.next.t - now) / 86_400_000) : null;

  const jump = (e: React.MouseEvent) => {
    e.preventDefault();
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    // once there, hand keyboard focus to the almanac so Tab carries on inside it
    const t0 = performance.now();
    const wait = () => {
      const stage = document.getElementById('almanac-stage');
      if (stage && stage.dataset.interactive === 'true') stage.focus({ preventScroll: true });
      else if (performance.now() - t0 < 4000) requestAnimationFrame(wait);
    };
    requestAnimationFrame(wait);
  };

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 font-mono text-xs sm:flex sm:flex-wrap sm:gap-x-7">
        <Item k={t ? fmtDay(now) : 'today'} v={t ? fmtHM(now) : '--'} />
        <Item
          k="tide"
          v={tn ? `${tn.ft.toFixed(1)} ft ${tn.rising ? 'rising' : 'falling'}` : '--'}
          sub={nextEx ? `${nextEx.type === 'H' ? 'high' : 'low'} ${nextEx.ft.toFixed(1)} at ${fmtHM(nextEx.t)}` : undefined}
        />
        <Item k="moon" v={moon ? moonPhaseName(moon.phase) : '--'} sub={moon ? `${Math.round(moon.fraction * 100)}% lit` : undefined} />
        <Item k="sun" v={ev ? `${ev.kind === 'set' ? 'sets' : 'rises'} ${fmtHM(ev.t)}` : '--'} sub={t ? (sunUp ? 'up' : 'down') : undefined} />
        <Item k="season" v={s ? s.season : '--'} sub={s && toMark != null ? `${s.next.name} in ${toMark}d` : undefined} />
      </dl>
      <a href={`${BASE}/projects`} onClick={jump} className="chrome group inline-flex items-center gap-2 self-start whitespace-nowrap text-muted-foreground hover:text-foreground sm:self-end">
        <span className="inline-block h-4 w-px bg-current opacity-60 transition-transform duration-300 group-hover:translate-y-0.5" aria-hidden />
        Scroll to turn the day, or open the almanac
      </a>
    </div>
  );
}

function Item({ k, v, sub }: { k: string; v: string; sub?: string }) {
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
