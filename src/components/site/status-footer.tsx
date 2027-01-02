import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSiteData, type OnlineStatus } from '@/hooks/use-site-data';
import { cn } from '@/lib/utils';
import { Scramble } from './scramble';

type Mood = 'connecting' | 'nominal' | 'warning' | 'advisory' | 'offline';

const DOT: Record<Mood, string> = {
  connecting: 'bg-[#6b7280] animate-[pulse-connecting_1.5s_ease-in-out_infinite]',
  nominal: 'bg-[#22c55e] animate-[pulse-nominal_3s_ease-in-out_infinite]',
  warning: 'bg-[#eab308] animate-[pulse-warning_2s_ease-in-out_infinite]',
  advisory: 'bg-[#ef4444] animate-[pulse-advisory_1s_ease-in-out_infinite]',
  offline: 'bg-[#6b7280] opacity-50',
};

const MOOD: Record<OnlineStatus['overall'], { mood: Mood; label: string }> = {
  green: { mood: 'nominal', label: 'SERVER OK' },
  yellow: { mood: 'warning', label: 'SERVER WARNING' },
  red: { mood: 'advisory', label: 'SERVER ALERT' },
};

/** Narrow screens keep the state, services and any cron fault; wide ones add vitals. */
function readout({ overall, services, crons, cpu, memory, uptime }: OnlineStatus, wide: boolean) {
  const allUp = services.running === services.total;
  const segments = [
    MOOD[overall].label,
    `${allUp ? services.total : `${services.running}/${services.total}`} SERVICES`,
  ];
  if (crons.error > 0) segments.push(`${crons.error} FAILED ${crons.error === 1 ? 'JOB' : 'JOBS'}`);
  else if (wide) {
    segments.push(`${crons.ok === crons.total ? crons.total : `${crons.ok}/${crons.total}`} SCHEDULED JOBS`);
  }
  if (wide) {
    if (cpu !== null) segments.push(`CPU ${cpu}%`);
    if (memory !== null) segments.push(`RAM ${memory}%`);
    if (uptime) segments.push(`UP ${uptime.toUpperCase()}`);
  }
  return segments.join(' · ');
}

export function StatusFooter({ children }: { children?: ReactNode }) {
  const { link, status, readings } = useSiteData();
  const [wide, setWide] = useState(true);
  useEffect(() => setWide(window.innerWidth >= 640), [readings]);

  let mood: Mood = 'offline';
  let text = 'CHECKING SERVER…';
  if (link === 'connecting') mood = 'connecting';
  else if (link === 'offline') text = 'SERVER STATS UNAVAILABLE';
  else if (link === 'lost') text = 'COULDN’T LOAD SERVER STATS';
  else if (status) {
    mood = MOOD[status.overall].mood;
    text = readout(status, wide);
  }

  // Double-tap the bar to reload at home
  const lastTap = useRef(0);
  const onClick = () => {
    const now = Date.now();
    if (now - lastTap.current < 400) window.location.href = '/' + location.hash;
    lastTap.current = now;
  };

  return (
    <footer
      onClick={onClick}
      className="border-t bg-nav px-[30px] py-[0.6rem] backdrop-blur-[12px] max-md:hidden"
    >
      <div className="flex items-center gap-2">
        <span className={cn('size-1.5 shrink-0 rounded-full', DOT[mood])} />
        <Scramble
          text={text}
          ready={link !== 'connecting'}
          className="min-w-0 truncate font-mono text-[0.7rem] tracking-[0.05em] text-muted-foreground uppercase"
        />
        {children}
      </div>
    </footer>
  );
}
