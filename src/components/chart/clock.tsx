import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { ageOf, DAY, TRAVEL } from '@/lib/voyage';
import { useChart } from './chart-state';

const STEP = 30 * 60_000;

const label = (ms: number) =>
  new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric' });

/**
 * The time on the chart, which runs by itself. Drag the needle to go anywhere in the two
 * weeks. The bars are when each line reaches the beach, tall for ten commits.
 */
export function Clock() {
  const { swells, report, loadFailed, offset, running, setOffset, setRunning, subscribe } = useChart();
  const slider = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const [going, setGoing] = useState(true);

  useEffect(() => {
    let shown = NaN;
    const show = () => {
      setGoing(running.current);
      // The needle moves a pixel in an hour, so it does not need to hear about every frame
      if (Math.abs(offset.current - shown) < STEP / 2) return;
      shown = offset.current;
      const text = label(Date.now() + shown);
      slider.current!.value = String(shown);
      if (time.current!.textContent !== text) {
        time.current!.textContent = text;
        slider.current!.setAttribute('aria-valuetext', text);
      }
    };
    show();
    return subscribe(show);
  }, [offset, running, subscribe]);

  const { bars, days } = useMemo(() => {
    // The server's clock is not the reader's, so dates wait for the first report
    if (!report) return { bars: [], days: [] };
    const start = Date.now() - TRAVEL;
    const x = (ms: number) => ((ms - start) / (2 * TRAVEL)) * 100;
    const midnight = new Date(start).setHours(24, 0, 0, 0);
    return {
      bars: swells.map((s) => ({ x: x(start + ageOf(start, s.at + TRAVEL)), h: 3 + s.commits * 2.1 })),
      days: Array.from({ length: 14 }, (_, i) => ({
        x: x(midnight + i * DAY),
        name: new Date(midnight + i * DAY).toLocaleString('en-US', { weekday: 'narrow' }),
      })),
    };
  }, [report, swells]);

  return (
    <section aria-label="My git commits. Each wave takes a week to reach Ocean Beach." className="font-mono text-[0.7rem] text-fg-tertiary">
      <div className="flex h-6 items-center justify-between gap-3">
        <span ref={time} className="text-fg-secondary" />
        <Button variant="link" size="none" className="text-[0.7rem]" onClick={() => setRunning(!running.current)}>
          {going ? 'Pause' : 'Play'}
        </Button>
      </div>
      <div className="relative mt-1 h-11">
        <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
          <defs>
            <linearGradient id="landing" x1="0" x2="1">
              <stop stopColor="var(--swell-near)" />
              <stop offset="0.5" stopColor="var(--swell-near)" />
              <stop offset="0.75" stopColor="var(--swell-mid)" />
              <stop offset="1" stopColor="var(--swell-far)" />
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
          aria-label="Date and time on the map"
          min={-TRAVEL}
          max={TRAVEL}
          step={STEP}
          defaultValue={0}
          onChange={(e) => setOffset(Number(e.target.value))}
          className="chart-clock absolute inset-x-[-1px] top-[-4px] h-[36px] w-[calc(100%+2px)]"
        />
      </div>
      <div className="mt-2 flex items-center gap-3 text-fg-quaternary">
        {swells.length ? (
          <>
            <Key width={0.6} label="1" />
            <Key width={1.6} label="5" />
            <Key width={3} label="10 commits per wave" />
          </>
        ) : (
          <span role="status">
            {loadFailed ? 'Couldn’t load commits.' : report?.swells ? 'No recent commits.' : 'Loading commits…'}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5" aria-label="North is to the right">
          N
          <svg width="14" height="8" aria-hidden="true">
            <path d="M0 4H13M9.5 1L13 4L9.5 7" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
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
