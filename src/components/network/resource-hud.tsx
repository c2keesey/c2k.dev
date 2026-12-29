import { useSiteData } from '@/hooks/use-site-data';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

const GREEN = '34, 197, 94';
const RED = '239, 68, 68';

function Meter({
  label,
  percent,
  value,
  tint,
  offline,
  fault,
}: {
  label: string;
  percent: number;
  value: string;
  tint: string;
  offline: boolean;
  fault?: boolean;
}) {
  return (
    <div className="flex items-center gap-[0.4rem]">
      <span className="min-w-16 text-right font-mono text-[0.625rem] tracking-[0.1em] text-fg-tertiary">
        {label}
      </span>
      <Progress className="flex-1" value={percent} tint={tint} aria-label={label} />
      <span
        className={cn(
          'min-w-[3.4rem] text-right font-mono text-[0.625rem]',
          fault ? 'text-status-fault' : offline ? 'text-fg-quaternary' : 'text-fg-tertiary',
        )}
      >
        {value}
      </span>
    </div>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The last seven weekday names, ending today. */
function lastWeek() {
  const today = (new Date().getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => DAYS[(today + 1 + i) % 7]);
}

/** Pushes per day, with a sparkline and a day-by-day breakdown on hover. */
function PushRate() {
  const { activity } = useSiteData();
  const daily = activity?.pushesByDay?.length === 7 ? activity.pushesByDay : null;
  const max = Math.max(...(daily ?? []), 1);
  const points = daily?.map((v, i) => `${i * 7},${12 - (v / max) * 10}`).join(' ');

  return (
    <div className="group/rate relative flex items-center gap-2">
      <span className="min-w-16 text-right font-mono text-[0.625rem] tracking-[0.1em] text-fg-tertiary">
        PUSHES/DAY
      </span>
      <span className="font-mono text-[0.75rem] font-semibold text-[rgba(249,115,22,0.6)] warm:text-orange">
        {activity?.totalPushes != null ? Math.round(activity.totalPushes / 7) : '--'}
      </span>
      <svg className="h-3 w-[42px] shrink-0" viewBox="0 0 42 12" preserveAspectRatio="none">
        {points && (
          <>
            <polygon points={`0,12 ${points} 42,12`} fill="var(--dash-sparkline-fill)" />
            <polyline
              points={points}
              fill="none"
              stroke="var(--dash-sparkline-stroke)"
              strokeWidth="1"
              strokeLinejoin="round"
            />
          </>
        )}
      </svg>
      <div className="pointer-events-none absolute top-[calc(100%+0.5rem)] right-0 z-20 min-w-[200px] transform-[translateY(-4px)] rounded-md border border-hud-tooltip-border bg-node-expanded px-[0.6rem] py-2 opacity-0 backdrop-blur-[12px] transition-[opacity,transform] ease-out group-hover/rate:pointer-events-auto group-hover/rate:transform-[translateY(0)] group-hover/rate:opacity-100">
        <div className="mb-2 font-mono text-[0.625rem] tracking-[0.15em] text-fg-tertiary">PUSHES IN THE LAST 7 DAYS</div>
        <div className="flex items-end gap-1">
          {!daily && <span>{activity === undefined ? 'Loading…' : 'Push history unavailable'}</span>}
          {daily &&
            lastWeek().map((day, i) => {
              const today = i === 6;
              return (
                <div key={day} className="flex min-w-5 flex-1 flex-col items-center gap-[3px]">
                  <div className="flex h-9 w-3.5 items-end overflow-hidden rounded-[2px] bg-code">
                    <div
                      className={cn(
                        'min-h-0.5 w-full rounded-[2px] transition-[height] duration-400 ease-snap',
                        today
                          ? 'bg-[rgba(249,115,22,0.7)] warm:bg-orange shadow-[0_0_6px_rgba(249,115,22,0.3)]'
                          : 'bg-[rgba(249,115,22,0.4)]',
                      )}
                      style={{ height: `${(daily[i] / max) * 100}%` }}
                    />
                  </div>
                  <span
                    className={cn(
                      'font-mono text-[0.625rem] uppercase',
                      today ? 'text-[rgba(249,115,22,0.8)] warm:text-orange' : 'text-fg-tertiary',
                    )}
                  >
                    {day}
                  </span>
                  <span className="order-[-1] font-mono text-[0.625rem] text-fg-tertiary">
                    {daily[i]}
                  </span>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}

const share = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);

/** Agent Console's live readings, top right of the map. */
export function ResourceHud({ className }: { className?: string }) {
  const { link, status } = useSiteData();
  const offline = link === 'offline' || link === 'lost';
  const { cpu = null, memory = null, services, crons } = status ?? {};
  const fault = (crons?.error ?? 0) > 0;

  return (
    <div className={cn('absolute top-4 right-8 z-12 flex min-w-48 flex-col gap-[0.3rem]', className)}>
      <Meter
        label="CPU"
        tint="168, 85, 247"
        offline={offline}
        percent={cpu ?? 0}
        value={cpu !== null ? `${Math.round(cpu)}%` : '--'}
      />
      <Meter
        label="RAM"
        tint="139, 92, 246"
        offline={offline}
        percent={memory ?? 0}
        value={memory !== null ? `${Math.round(memory)}%` : '--'}
      />
      <Meter
        label="SERVICES"
        tint={GREEN}
        offline={offline}
        percent={services ? share(services.running, services.total) : 0}
        value={services ? `${services.running}/${services.total}` : '--'}
      />
      <Meter
        label="JOBS"
        tint={fault ? RED : GREEN}
        offline={offline}
        fault={fault}
        percent={crons ? share(crons.ok, crons.total) : 0}
        value={crons ? `${crons.ok}/${crons.total}${fault ? ` (${crons.error}!)` : ''}` : '--'}
      />
      <div className="my-[0.1rem] h-px bg-code" />
      <PushRate />
    </div>
  );
}
