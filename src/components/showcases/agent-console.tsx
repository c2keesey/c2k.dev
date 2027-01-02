import { useCallback, useId, useRef, useState, useSyncExternalStore } from 'react';

import { Scramble } from '@/components/site/scramble';
import { useHoverOrTap } from '@/hooks/use-hover-or-tap';
import { cn } from '@/lib/utils';
import { outerOrbit } from './agent-console-edge';
import { caption, landed, LIVE, REQUESTS, STAGES, Tower, type Flight } from './agent-console-flights';
import { Phone } from './agent-console-phone';
import { PauseToggle, stillness } from './demo-kit';
import { EdgeLight } from './featured-edge';
import { ShowcaseCaption, ShowcaseFacts, ShowcaseHeader, ShowcaseShell, ShowcaseTitle } from './kit';

// The app's icon is a moon going around a dark planet. Here each moon is a
// request: it leaves the phone, goes around, and comes back as a change to it.

const CENTER = 150;
const ORBIT = 104;
const PLANET = 66;

function at(angle: number, radius: number) {
  const a = (angle * Math.PI) / 180;
  return [CENTER + radius * Math.cos(a), CENTER + radius * Math.sin(a)] as const;
}

/** An arc of the orbit ending at three o'clock, for a moon's wake. */
function wake(from: number, to: number) {
  const [x1, y1] = at(-from, ORBIT);
  const [x2, y2] = at(-to, ORBIT);
  return `M${x1} ${y1}A${ORBIT} ${ORBIT} 0 0 1 ${x2} ${y2}`;
}

const LABEL: { dx: number; dy: number; anchor: 'start' | 'middle' | 'end' }[] = [
  { dx: -11, dy: -5, anchor: 'end' },
  { dx: 0, dy: -13, anchor: 'middle' },
  { dx: 11, dy: -5, anchor: 'start' },
  { dx: 9, dy: 15, anchor: 'start' },
  { dx: -9, dy: 15, anchor: 'end' },
];

/** One request. The tower's clock turns it, so React only draws it once a stage. */
function Moon({ flight, bind }: { flight: Flight; bind: (id: string, el: SVGGElement | null) => void }) {
  const { stage, request } = flight;
  const ref = useCallback((el: SVGGElement | null) => bind(request.id, el), [bind, request.id]);
  return (
    <g
      ref={ref}
      style={{ transformOrigin: `${CENTER}px ${CENTER}px`, color: `rgb(${request.color})` }}
      className="warm:brightness-75"
    >
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={wake((i + 1) * 7, i * 7)}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4 - i * 0.5}
          strokeOpacity={stage === 0 ? 0 : 0.6 - i * 0.15}
          className="transition-[stroke-opacity] duration-500"
        />
      ))}
      <circle cx={CENTER + ORBIT} cy={CENTER} r="9" fill="currentColor" opacity="0.22" />
      <circle cx={CENTER + ORBIT} cy={CENTER} r="4.2" fill="currentColor" />
      <circle cx={CENTER + ORBIT} cy={CENTER} r="1.8" fill="#fff" />
    </g>
  );
}

function Orbit({
  flights,
  bindMoon,
  className,
}: {
  flights: Flight[];
  bindMoon: (id: string, el: SVGGElement | null) => void;
  className?: string;
}) {
  const id = useId();
  const { active, bind } = useHoverOrTap();
  const flying = flights.filter((f) => !landed(f));
  const lead = flying[0];
  const occupied = new Set(flying.map((f) => f.stage));
  // With nothing in the air, the planet says where the last one ended up
  const told = active ?? lead?.stage ?? (flights.length > 0 ? LIVE : null);

  return (
    <div className={cn('relative aspect-square', className)}>
      <svg viewBox="0 0 300 300" className="block size-full overflow-visible font-mono select-none">
        <defs>
          <linearGradient id={`${id}rim`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0.1" stopColor="#a78bfa" />
            <stop offset="0.9" stopColor="#38bdf8" />
          </linearGradient>
          <filter id={`${id}glow`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
        </defs>

        <circle
          cx={CENTER}
          cy={CENTER}
          r={ORBIT}
          fill="none"
          stroke="rgb(var(--tint))"
          strokeOpacity="0.28"
        />

        <circle
          cx={CENTER}
          cy={CENTER}
          r={PLANET + 1}
          fill={`url(#${id}rim)`}
          filter={`url(#${id}glow)`}
          className="transition-opacity duration-700"
          opacity={lead ? 0.75 : 0.45}
        />
        <circle cx={CENTER} cy={CENTER} r={PLANET + 0.8} fill={`url(#${id}rim)`} opacity="0.8" />
        <circle cx={CENTER} cy={CENTER} r={PLANET} className="fill-[#0b0a12] warm:fill-white" />

        {STAGES.map(({ label, angle }, i) => {
          const [x, y] = at(angle, ORBIT);
          const { dx, dy, anchor } = LABEL[i];
          const lit = occupied.has(i) || told === i;
          const { onClick, ...hover } = bind(i);
          return (
            <g
              key={label}
              role="button"
              tabIndex={0}
              aria-label={`${label}. ${STAGES[i].text}`}
              className="group/stage cursor-pointer outline-none"
              {...hover}
              onClick={onClick}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                onClick();
              }}
            >
              <circle cx={x} cy={y} r="22" fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r="3"
                className="fill-background stroke-[rgb(var(--tint))] transition-[stroke-opacity] group-focus-visible/stage:[stroke-width:3]"
                strokeOpacity={lit ? 1 : 0.45}
              />
              <text
                x={x + dx}
                y={y + dy}
                textAnchor={anchor}
                className={cn(
                  'text-[8.5px] transition-[fill] duration-300 group-hover/stage:fill-foreground',
                  lit ? 'fill-foreground' : 'fill-fg-tertiary',
                )}
              >
                {label}
              </text>
            </g>
          );
        })}

        <g className="pointer-events-none">
          {flying.map((f) => (
            <Moon key={f.request.id} flight={f} bind={bindMoon} />
          ))}
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-[29%] flex flex-col items-center justify-center text-center text-white warm:text-foreground">
        {told === null ? null : (
          <>
            <Scramble
              key={told}
              text={STAGES[told].label}
              className="font-mono text-body font-semibold"
            />
            <span className="mt-1 text-label leading-[1.35] text-white/70 warm:text-fg-tertiary">
              {STAGES[told].text}
            </span>
          </>
        )}
      </div>
      <span className="sr-only" role="status">
        {lead && `${lead.request.ask}: ${STAGES[lead.stage].label}`}
      </span>
    </div>
  );
}

export function AgentConsoleShowcase() {
  const [tower] = useState(() => new Tower(stillness()));
  const { flights, paused } = useSyncExternalStore(tower.subscribe, tower.getSnapshot, tower.getSnapshot);

  // The edge keeps the clock, and turns the moons with it, so the two orbits never drift apart
  const moons = useRef(new Map<string, SVGGElement>());
  const turn = useCallback(() => {
    for (const flight of tower.flights) {
      const el = moons.current.get(flight.request.id);
      if (el) el.style.transform = `rotate(${tower.place(flight).angle}deg)`;
    }
  }, [tower]);
  const bindMoon = useCallback(
    (id: string, el: SVGGElement | null) => {
      if (el) moons.current.set(id, el);
      else moons.current.delete(id);
      turn();
    },
    [turn],
  );

  return (
    <ShowcaseShell
      tint="129, 140, 248"
      cardClassName="border-transparent"
      backdrop={
        <EdgeLight
          setup={(edge, shell) => {
            const orbit = outerOrbit(edge, shell, tower);
            return {
              ...orbit,
              draw: (seconds, fresh) => {
                orbit.draw(seconds, fresh);
                turn();
              },
            };
          }}
        />
      }
    >
      <ShowcaseHeader name="Agent Console" badge="agents" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={tower.togglePause} />}>
        Requesting a feature from my phone
      </ShowcaseTitle>
      <ShowcaseCaption>{caption(flights)}</ShowcaseCaption>

      <div className="mt-4 flex items-center gap-7 pt-1 pl-[5px] max-[600px]:mt-1 max-[600px]:flex-col max-[600px]:gap-2 max-[600px]:pl-0">
        <Phone
          flights={flights}
          draft={REQUESTS.at(flights.length)}
          onSend={tower.send}
          onReset={tower.reset}
          className="h-[408px] w-[226px] shrink-0 max-[600px]:order-2 max-[600px]:h-[290px] max-[350px]:h-[260px] max-[600px]:w-[calc(100%-10px)]"
        />
        <Orbit
          flights={flights}
          bindMoon={bindMoon}
          className="min-w-0 flex-1 max-[600px]:-my-3 max-[600px]:w-[250px] max-[600px]:flex-none"
        />
      </div>

      <ShowcaseFacts
        made="2026"
        tech={['TypeScript', 'React', 'Node.js', 'Claude Agent SDK', 'Web Push', 'systemd']}
        note="442 pull requests merged from Aug to Dec 2026."
      />
    </ShowcaseShell>
  );
}
