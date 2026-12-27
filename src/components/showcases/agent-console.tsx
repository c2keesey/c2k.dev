import { useEffect, useId } from 'react';

import { Scramble } from '@/components/site/scramble';
import { Badge } from '@/components/ui/badge';
import { useHoverOrTap } from '@/hooks/use-hover-or-tap';
import { cn } from '@/lib/utils';
import { inView, landed, LIVE, STAGES, useFlights, type Flight } from './agent-console-flights';
import { Phone } from './agent-console-phone';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

// The app's icon is a moon going around a dark planet. Here each moon is a
// request: it leaves the phone, goes around, and comes back as a change to it.

const CENTER = 150;
const ORBIT = 104;
const PLANET = 66;
/** Where the orbit passes the phone */
const PHONE = 162;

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

/** Halfway between a stage and the next */
const after = (stage: number) => STAGES[stage].angle + 36;

/**
 * A moon spends each stage crossing that stage's part of the orbit, so it
 * passes the label midway and is never parked, except in the queue.
 */
function Moon({ flight, place }: { flight: Flight; place: number }) {
  const { stage, request } = flight;
  const home = landed(flight);
  let angle = home ? 360 + PHONE : after(stage);
  let ms = home ? 1500 : STAGES[stage].ms;
  let ease = 'linear';
  if (stage === 0) {
    angle = STAGES[0].angle - place * 11;
    ease = 'cubic-bezier(.2, .8, .2, 1)';
  }

  return (
    <g
      className="starting:[transform:rotate(162deg)] motion-reduce:transition-none!"
      style={{
        transform: `rotate(${angle}deg)`,
        transformOrigin: `${CENTER}px ${CENTER}px`,
        transition: `transform ${ms}ms ${ease}, opacity 400ms ease-out ${home ? 1100 : 0}ms`,
        opacity: home ? 0 : 1,
        color: request.color,
      }}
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

function Orbit({ flights, className }: { flights: Flight[]; className?: string }) {
  const id = useId();
  const { active, bind } = useHoverOrTap();
  const lead = flights.find(inView);
  const queue = flights.filter((f) => f.stage === 0);
  const occupied = new Set(flights.filter(inView).map((f) => f.stage));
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
                  'text-[9px] tracking-[0.06em] uppercase transition-[fill] duration-300 group-hover/stage:fill-foreground',
                  lit ? 'fill-foreground' : 'fill-fg-tertiary',
                )}
              >
                {label}
              </text>
            </g>
          );
        })}

        <g className="pointer-events-none">
          {flights.map((f) => (
            <Moon key={f.request.id} flight={f} place={Math.max(0, queue.indexOf(f))} />
          ))}
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-[29%] flex flex-col items-center justify-center text-center text-white warm:text-foreground">
        {told === null ? null : (
          <>
            <Scramble
              key={told}
              text={STAGES[told].label}
              className="font-mono text-[0.7rem] font-semibold tracking-[0.04em]"
            />
            <span className="mt-1 text-[0.6rem] leading-[1.35] text-white/70 warm:text-fg-tertiary">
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

function Demo() {
  const { flights, draft, send, reset } = useFlights();
  const untouched = flights.length === 0;

  // The first one goes on its own, so there is something in the air to look at
  useEffect(() => {
    if (!untouched || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(send, 2200);
    return () => clearTimeout(timer);
  }, [untouched]);

  return (
    <div className="mb-4 flex items-center gap-4 pt-1 pl-[5px] max-[600px]:flex-col max-[600px]:gap-2 max-[600px]:pl-0">
      <Phone
        flights={flights}
        draft={draft}
        onSend={send}
        onReset={reset}
        className="h-[392px] w-[212px] shrink-0 max-[600px]:order-2 max-[600px]:h-[290px] max-[350px]:h-[260px] max-[600px]:w-[calc(100%-10px)]"
      />
      <Orbit
        flights={flights}
        className="min-w-0 flex-1 max-[600px]:-my-3 max-[600px]:w-[250px] max-[600px]:flex-none"
      />
    </div>
  );
}

export function AgentConsoleShowcase() {
  return (
    <ShowcaseShell tint="129, 140, 248">
      <ShowcaseHeader name="agent-console" badge="agents" />
      <ShowcaseTagline>The app I change by asking it</ShowcaseTagline>
      <ShowcaseText className="mb-4">
        My days and my machines, in one app on my phone. When I want it to be different I type that
        into it, and about half an hour later it is. The real one is private. This is a model, sped
        up.
      </ShowcaseText>

      <Demo />

      <TechStack items={['TypeScript', 'React', 'Node.js', 'Claude Agent SDK', 'Web Push', 'systemd']} />

      <ShowcaseFooter>
        <Badge variant="note">442 pull requests merged · Aug to Dec 2026</Badge>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
