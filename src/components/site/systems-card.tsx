import { useEffect, useRef } from 'react';

import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { useSiteData } from '@/hooks/use-site-data';

const NOISE = '░▒╳·';

function noiseFor(char: string) {
  if (/[0-9]/.test(char)) return String(Math.floor(Math.random() * 10));
  if (char === '%' || char === '/') return char;
  return NOISE[Math.floor(Math.random() * NOISE.length)];
}

/** Decode a reading out of noise: dim while it settles, a green flash as it lands. */
function decodeStat(el: HTMLElement, target: string, delay: number, duration = 550) {
  let frame = 0;
  const timers: ReturnType<typeof setTimeout>[] = [];

  const run = () => {
    el.style.color = 'var(--text-quaternary)';
    el.style.transition = 'none';
    const start = Date.now();
    const step = () => {
      const progress = Math.min((Date.now() - start) / duration, 1);
      if (progress < 1) {
        el.textContent = Array.from(target, (c, i) =>
          progress * 1.4 - (i / target.length) * 0.4 >= 1 ? c : noiseFor(c),
        ).join('');
        frame = requestAnimationFrame(step);
        return;
      }
      el.textContent = target;
      el.style.transition = 'color 0.12s ease-out';
      el.style.color = 'var(--green)';
      timers.push(
        setTimeout(() => {
          el.style.transition = 'color 0.4s ease-out';
          el.style.color = 'var(--text-secondary)';
        }, 120),
      );
    };
    frame = requestAnimationFrame(step);
  };
  timers.push(setTimeout(run, delay));

  return () => {
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
  };
}

function Stat({ label, value, idle, delay }: { label: string; value?: string; idle: string; delay: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { readings } = useSiteData();

  useEffect(() => {
    if (value !== undefined) return decodeStat(ref.current!, value, delay);
    ref.current!.textContent = idle;
    ref.current!.style.removeProperty('color');
  }, [value, idle, delay, readings]);

  return (
    <div className="flex flex-col items-center gap-[0.15rem]">
      <span ref={ref} className="font-mono text-[0.85rem] font-semibold text-fg-secondary">
        {idle}
      </span>
      <span className="font-mono text-[0.6rem] tracking-[0.05em] text-fg-faint uppercase">
        {label}
      </span>
    </div>
  );
}

const percent = (n: number | null) => (n !== null ? `${n}%` : '--');

/** Agent Console's live readings of the machine serving this page. */
export function SystemsCard() {
  const { link, status } = useSiteData();

  return (
    <Card className="overflow-hidden border-green-border">
      <CardHeader>
        <span className="size-1.5 shrink-0 animate-[building-glow_3s_ease-in-out_infinite] rounded-full bg-green shadow-[0_0_6px_var(--green-glow)]" />
        <CardTitle>
          {status ? 'This server' : link === 'connecting' ? 'Checking server…' : 'Server stats unavailable'}
        </CardTitle>
      </CardHeader>
      <div className="grid grid-cols-2 gap-x-2 gap-y-3 px-4 pt-3 pb-4">
        <Stat
          label="services"
          idle="--"
          delay={0}
          value={status ? `${status.services.running}/${status.services.total}` : undefined}
        />
        <Stat
          label="jobs"
          idle="--"
          delay={90}
          value={status ? `${status.crons.ok}/${status.crons.total}` : undefined}
        />
        <Stat label="cpu" idle="--%" delay={180} value={status ? percent(status.cpu) : undefined} />
        <Stat label="RAM" idle="--%" delay={270} value={status ? percent(status.memory) : undefined} />
      </div>
    </Card>
  );
}
