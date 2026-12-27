import { useEffect, useMemo, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { DAY, TRAVEL, type Swell } from '@/lib/voyage';
import { useChart } from './chart-state';

const STEP = 30 * 60_000;
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

const clock = (ms: number) =>
  new Date(ms).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric',
  });

/** What the water looks like at a moment, in words */
function outlook(swells: Swell[], now: number) {
  const atSea = swells.filter((s) => s.at <= now && s.at > now - TRAVEL);
  const commits = atSea.reduce((n, s) => n + s.commits, 0);
  const next = atSea[0];
  return {
    sea: next ? `${commits} commits at sea` : 'flat',
    next: next
      ? `Next ashore ${new Date(next.at + TRAVEL).toLocaleString('en-US', { weekday: 'short', hour: 'numeric' })}`
      : 'Nothing on the way yet',
  };
}

/**
 * The chart's clock. Drag it back to watch last week arrive, or ahead to see what this
 * week's commits do. The bars are when each swell lands, tall for ten commits.
 */
export function Forecast() {
  const { swells, report, offset, setOffset, runTo, subscribe } = useChart();
  const slider = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const sea = useRef<HTMLSpanElement>(null);
  const next = useRef<HTMLSpanElement>(null);
  const back = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const show = () => {
      const ms = offset.current;
      const words = outlook(swells, Date.now() + ms);
      const label = Math.abs(ms) < STEP / 2 ? 'Now' : clock(Date.now() + ms);
      slider.current!.value = String(ms);
      slider.current!.setAttribute('aria-valuetext', `${label}, ${words.sea}`);
      time.current!.textContent = label;
      sea.current!.textContent = report?.swells ? words.sea : 'reading the water';
      next.current!.textContent = report?.swells ? words.next : '';
      back.current!.style.visibility = Math.abs(ms) < STEP / 2 ? 'hidden' : 'visible';
    };
    show();
    const unsubscribe = subscribe(show);
    const timer = setInterval(show, 60_000);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [swells, report, offset, subscribe]);

  const { bars, days } = useMemo(() => {
    // The server's clock is not the reader's, so dates wait for the first report
    if (!report) return { bars: [], days: [] };
    const start = Date.now() - TRAVEL;
    const x = (ms: number) => ((ms - start) / (2 * TRAVEL)) * 100;
    const midnight = new Date(start).setHours(24, 0, 0, 0);
    return {
      bars: swells
        .map((s) => ({ x: x(s.at + TRAVEL), h: 3 + s.commits * 2.1 }))
        .filter((b) => b.x >= 0 && b.x <= 100),
      days: Array.from({ length: 14 }, (_, i) => ({
        x: x(midnight + i * DAY),
        name: new Date(midnight + i * DAY).toLocaleString('en-US', { weekday: 'narrow' }),
      })),
    };
  }, [report, swells]);

  const buoy = report?.buoy;
  return (
    <section aria-label="Swell forecast" className="font-mono text-[0.7rem] text-fg-tertiary">
      <div className="flex h-6 items-center justify-between gap-3">
        <span ref={time} className="text-[0.85rem] font-medium text-foreground" />
        <Button ref={back} variant="link" size="none" className="text-[0.7rem]" onClick={() => runTo(0)}>
          back to now
        </Button>
      </div>

      <div className="relative mt-1 h-11">
        <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
          <defs>
            <linearGradient id="landing" x1="0" x2="1">
              <stop stopColor="var(--orange)" />
              <stop offset="0.5" stopColor="var(--orange)" />
              <stop offset="0.75" stopColor="var(--swell-mid)" />
              <stop offset="1" stopColor="var(--purple)" />
            </linearGradient>
            <mask id="landing-bars">
              {bars.map((b, i) => (
                <rect key={i} x={`${b.x}%`} y={28 - b.h} width="1.5" height={b.h} fill="#fff" />
              ))}
            </mask>
          </defs>
          <rect width="100%" height="28" fill="url(#landing)" mask="url(#landing-bars)" />
          <line x1="0" x2="100%" y1="28.5" y2="28.5" stroke="var(--chart-coast)" />
          {days.map((d) => (
            <g key={d.x} className="fill-fg-quaternary text-[10px]">
              <line x1={`${d.x}%`} x2={`${d.x}%`} y1="28" y2="32" stroke="var(--chart-coast)" />
              <text x={`${d.x + 100 / 28}%`} y="42" textAnchor="middle">
                {d.name}
              </text>
            </g>
          ))}
        </svg>
        <input
          ref={slider}
          type="range"
          aria-label="Chart time"
          min={-TRAVEL}
          max={TRAVEL}
          step={STEP}
          defaultValue={0}
          onChange={(e) => {
            const ms = Number(e.target.value);
            setOffset(Math.abs(ms) < 2 * STEP ? 0 : ms);
          }}
          className="chart-clock absolute inset-x-[-1px] top-[-4px] h-[36px] w-[calc(100%+2px)]"
        />
      </div>

      <div className="mt-1.5 flex justify-between gap-3">
        <span ref={sea} />
        <span ref={next} />
      </div>

      <div className="mt-3 flex items-center gap-3 text-fg-quaternary">
        <Key width={0.6} label="1" />
        <Key width={1.6} label="5" />
        <Key width={3} label="10 commits a line" />
      </div>
      <p className="mt-1.5 leading-[1.6] text-fg-quaternary">
        Seven days from commit to Ocean Beach, bent by the real bottom.{' '}
        {buoy
          ? `Angle from the SF Bar buoy: ${COMPASS[Math.round(buoy.from / 22.5) % 16]}, ${Math.round(buoy.period)} s.`
          : 'The buoy is quiet, so the angle is the usual one.'}{' '}
        Depths in fathoms.
      </p>
    </section>
  );
}

function Key({ width, label }: { width: number; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="18" height="10" aria-hidden="true">
        <path d="M1 7Q9 1 17 5" fill="none" stroke="var(--swell-mid)" strokeWidth={width} strokeLinecap="round" />
      </svg>
      {label}
    </span>
  );
}
