import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowUpIcon,
  BellIcon,
  CalendarCheck2Icon,
  CheckIcon,
  MessageSquareIcon,
  MicIcon,
  RotateCcwIcon,
  TowerControlIcon,
  type LucideIcon,
} from 'lucide-react';

import { Scramble } from '@/components/site/scramble';
import { cn } from '@/lib/utils';
import {
  landed,
  report,
  STAGES,
  type Flight,
  type Request,
  type RequestId,
} from './agent-console-flights';

// Agent Console in miniature: its own black-and-white look, three of its tabs,
// and made-up content.

const DARK = {
  '--p-bg': '#0a0a0a',
  '--p-card': '#141414',
  '--p-line': 'rgba(255,255,255,0.12)',
  '--p-ink': '#fafafa',
  '--p-soft': '#a1a1a1',
  '--p-wash': '#262626',
  '--p-go': '#34d399',
};
const LIGHT: typeof DARK = {
  '--p-bg': '#ffffff',
  '--p-card': '#ffffff',
  '--p-line': '#e2e2e2',
  '--p-ink': '#0a0a0a',
  '--p-soft': '#666666',
  '--p-wash': '#efefef',
  '--p-go': '#0a9a63',
};

const TABS = [
  { id: 'habits', label: 'Habits', icon: CalendarCheck2Icon },
  { id: 'chat', label: 'Chat', icon: MessageSquareIcon },
  { id: 'tower', label: 'Tower', icon: TowerControlIcon },
] as const satisfies { id: string; label: string; icon: LucideIcon }[];
type Tab = (typeof TABS)[number]['id'];

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rings whatever a request just added to the phone. */
function Added({ by, children, className }: { by: Flight; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // Not again when a tab is reopened later
    if (still() || performance.now() - by.down > 500) return;
    ref.current!.animate(
      [
        { boxShadow: `0 0 0 0 rgb(${by.request.color})`, transform: 'scale(0.4)', opacity: 0 },
        { boxShadow: `0 0 0 3px rgb(${by.request.color})`, transform: 'scale(1)', opacity: 1, offset: 0.3 },
        { boxShadow: `0 0 0 12px transparent`, transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 1400, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    );
  }, [by]);
  return (
    <span ref={ref} className={cn('inline-flex shrink-0 items-center justify-center', className)}>
      {children}
    </span>
  );
}

const PRESS =
  'relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-(--p-ink) text-(--p-bg) transition-[scale,opacity] duration-150 after:absolute after:-inset-1.5 active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--p-ink) disabled:opacity-30';

function Track({ stage }: { stage: number }) {
  return (
    <span className="mt-1.5 flex items-center" aria-hidden="true">
      {STAGES.map(({ label }, i) => (
        <span key={label} className={cn('flex items-center', i > 0 && 'flex-1')}>
          {i > 0 && (
            <span className="mx-[2px] h-px flex-1 bg-(--p-line)">
              <span
                className="block h-full bg-(--p-go) transition-[width] duration-500"
                style={{ width: i <= stage ? '100%' : 0 }}
              />
            </span>
          )}
          <span
            className={cn(
              'size-[5px] rounded-full transition-colors duration-500',
              i <= stage ? 'bg-(--p-go)' : 'bg-(--p-line)',
              i === stage && 'shadow-[0_0_0_2px_color-mix(in_srgb,var(--p-go)_30%,transparent)]',
            )}
          />
        </span>
      ))}
    </span>
  );
}

function FlightCard({ flight, track }: { flight: Flight; track: boolean }) {
  const { request, stage } = flight;
  return (
    <li className="animate-in rounded-[10px] border border-(--p-line) bg-(--p-card) px-2 py-1.5 duration-300 fade-in-0 slide-in-from-top-2 motion-reduce:animate-none">
      <span className="flex items-baseline gap-1.5">
        <span
          className="size-[5px] shrink-0 -translate-y-px rounded-full"
          style={{ background: `rgb(${request.color})` }}
        />
        <span className="text-[0.62rem] leading-[1.3] font-semibold">{request.ask}</span>
      </span>
      <span className="block pl-[11px] text-[0.55rem] leading-[1.4] text-(--p-soft)">
        {landed(flight) ? request.result : STAGES[stage].label}
      </span>
      {track && !landed(flight) && <Track stage={stage} />}
    </li>
  );
}

function Tower({
  flights,
  draft,
  shipped,
  onSend,
  onReset,
}: {
  flights: Flight[];
  draft?: Request;
  shipped: (id: RequestId) => Flight | undefined;
  onSend: () => void;
  onReset: () => void;
}) {
  const newest = flights.toReversed();
  const groups = [
    { label: 'In progress', items: newest.filter((f) => !landed(f)) },
    { label: 'Live', items: newest.filter(landed) },
  ];
  const voice = shipped('voice');
  const done = groups[1].items.length === flights.length;

  return (
    <>
      <div className="rounded-xl border border-(--p-line) bg-(--p-card) p-1.5">
        <span className="block px-1 pb-1 text-[0.55rem] font-semibold">Request a change</span>
        <div className="flex min-h-11 items-end gap-1 rounded-[10px] border border-(--p-line) p-1 pl-2">
          <span className="min-w-0 flex-1 self-center text-[0.68rem] leading-[1.3]">
            {draft && <Scramble key={draft.id} text={draft.ask} delay={150} />}
          </span>
          {voice && (
            <Added by={voice} className="size-8 rounded-lg bg-(--p-wash)">
              <MicIcon className="size-3.5" aria-hidden="true" />
            </Added>
          )}
          {draft ? (
            <button type="button" aria-label={`Send: ${draft.ask}`} className={PRESS} onClick={onSend}>
              <ArrowUpIcon className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Start over"
              className={PRESS}
              disabled={!done}
              onClick={onReset}
            >
              <RotateCcwIcon className="size-3.5" />
            </button>
          )}
        </div>
      </div>
      {groups.map(
        ({ label, items }) =>
          items.length > 0 && (
            <div key={label}>
              <span className="mt-2.5 mb-1 block pl-0.5 font-mono text-[0.5rem] tracking-[0.08em] text-(--p-soft) uppercase">
                {label} {items.length}
              </span>
              <ul className="flex list-none flex-col gap-1">
                {items.map((f) => (
                  <FlightCard key={f.request.id} flight={f} track={!!shipped('track')} />
                ))}
              </ul>
            </div>
          ),
      )}
    </>
  );
}

const QUESTION = 'What’s still in progress?';
const WORD_MS = 90;

/** Ask, and the answer streams in a word at a time from where the flights are now. */
function Chat({ flights }: { flights: Flight[] }) {
  const [answer, setAnswer] = useState<string[] | null>(null);
  const [shown, setShown] = useState(0);
  const total = answer?.length ?? 0;

  useEffect(() => {
    if (shown >= total) return;
    // The first word waits for the lookup
    const timer = setTimeout(() => setShown(shown + 1), shown === 0 ? 700 : WORD_MS);
    return () => clearTimeout(timer);
  }, [shown, total]);

  const ask = () => {
    const words = report(flights).split(' ');
    setAnswer(words);
    setShown(still() ? words.length : 0);
  };
  const streaming = shown < total;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 text-[0.68rem] leading-[1.45]">
        {answer && (
          <>
            <p className="ml-6 w-fit justify-self-end rounded-xl rounded-br-[3px] bg-(--p-wash) px-2.5 py-1.5">
              {QUESTION}
            </p>
            <p className="my-2 text-[0.58rem] text-(--p-soft)">
              {shown === 0 ? 'Checking Tower' : 'Checked Tower'}
            </p>
            <p aria-hidden={streaming} className="min-h-14">
              {answer.slice(0, shown).join(' ')}
              {streaming && shown > 0 && (
                <span className="ml-0.5 inline-block h-[0.7em] w-[2px] animate-[blink_0.8s_steps(1)_infinite] bg-(--p-ink)" />
              )}
            </p>
            <span className="sr-only" role="status">
              {streaming ? '' : answer.join(' ')}
            </span>
          </>
        )}
      </div>
      <div className="mb-1 flex min-h-11 items-center gap-1 rounded-xl border border-(--p-line) bg-(--p-card) p-1 pl-2.5">
        <span className="flex-1 text-[0.65rem] leading-[1.3]">{QUESTION}</span>
        <button
          type="button"
          aria-label={`Ask: ${QUESTION}`}
          className={cn(PRESS, 'rounded-full')}
          disabled={streaming}
          onClick={ask}
        >
          <ArrowUpIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Past days as bars, oldest first; today's is the last and follows the check. */
const HABITS = [
  { name: 'Stretch', past: '1110111011011111' },
  { name: 'Read ten pages', past: '0110111101110111' },
  { name: 'Practice piano', past: '1011001110110110' },
  { name: 'Lights out by eleven', past: '1101110011101011' },
];

function streak(past: string, today: boolean) {
  return past.length - 1 - past.lastIndexOf('0') + (today ? 1 : 0);
}

function Habits({ checked, onToggle }: { checked: boolean[]; onToggle: (i: number) => void }) {
  return (
    <>
      <div className="flex items-baseline justify-between px-0.5">
        <span className="text-[0.85rem] font-bold">Today</span>
        <span className="text-[1.25rem] leading-none font-semibold tabular-nums">
          {checked.filter(Boolean).length}
          <span className="font-normal text-(--p-soft)">/{HABITS.length}</span>
        </span>
      </div>
      <ul className="mt-1.5 list-none">
        {HABITS.map(({ name, past }, i) => (
          <li key={name}>
            <button
              type="button"
              role="checkbox"
              aria-checked={checked[i]}
              onClick={() => onToggle(i)}
              className="block w-full rounded-md py-1 text-left focus-visible:outline-2 focus-visible:outline-(--p-ink)"
            >
              <span className="flex gap-[2px]" aria-hidden="true">
                {[...past, checked[i] ? '1' : '0'].map((day, d) => (
                  <span
                    key={d}
                    className={cn(
                      'h-[2px] flex-1 transition-colors duration-300',
                      day === '1' ? 'bg-(--p-ink)' : 'bg-(--p-line)',
                    )}
                  />
                ))}
              </span>
              <span className="flex min-h-9 items-center gap-2">
                <span
                  className={cn(
                    'flex size-4 items-center justify-center rounded-full border transition-colors duration-200',
                    checked[i]
                      ? 'border-(--p-ink) bg-(--p-ink) text-(--p-bg)'
                      : 'border-(--p-soft) text-transparent',
                  )}
                >
                  <CheckIcon className="size-2.5" strokeWidth={3} />
                </span>
                <span
                  className={cn(
                    'flex-1 text-[0.68rem] transition-colors',
                    checked[i] && 'text-(--p-soft)',
                  )}
                >
                  {name}
                </span>
                <span className="font-mono text-[0.72rem] tabular-nums">
                  {streak(past, checked[i])}
                  <span className="text-[0.5rem] text-(--p-soft)"> days</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Phone({
  className,
  ...tower
}: {
  className?: string;
  flights: Flight[];
  draft?: Request;
  onSend: () => void;
  onReset: () => void;
}) {
  const { flights } = tower;
  const [tab, setTab] = useState<Tab>('tower');
  const [checked, setChecked] = useState([true, false, false, false]);
  const shipped = (id: RequestId) => flights.find((f) => f.request.id === id && landed(f));
  const live = flights.filter(landed).length;
  const version = shipped('version');
  const bell = shipped('bell');

  return (
    <div
      role="group"
      data-device
      aria-label="Agent Console demo"
      className={cn(
        'flex flex-col overflow-hidden rounded-[26px] border border-(--p-line) bg-(--p-bg) text-(--p-ink) shadow-[0_0_0_4px_#1b1b20,0_0_0_5px_rgba(255,255,255,0.14),0_18px_40px_-18px_rgba(0,0,0,0.8)] transition-colors duration-700',
        className,
      )}
      style={(shipped('light') ? LIGHT : DARK) as CSSProperties}
    >
      <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-(--p-line) px-3.5 pt-1">
        <span className="text-[0.75rem] font-bold">{TABS.find((t) => t.id === tab)!.label}</span>
        {version && (
          <Added
            by={version}
            className="rounded-full border border-(--p-line) px-1.5 py-px font-mono text-[0.5rem] text-(--p-soft) tabular-nums"
          >
            v1.{live}.0
          </Added>
        )}
        {bell && (
          <Added by={bell} className="relative ml-auto size-6 rounded-full">
            <BellIcon className="size-3.5" aria-hidden="true" />
            <span className="absolute top-0 right-0 flex size-3 items-center justify-center rounded-full bg-(--p-ink) text-[0.42rem] font-bold text-(--p-bg)">
              {live}
            </span>
          </Added>
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pt-2 pb-2 [scrollbar-width:none]">
        {tab === 'tower' && <Tower {...tower} shipped={shipped} />}
        {tab === 'chat' && <Chat flights={flights} />}
        {tab === 'habits' && (
          <Habits
            checked={checked}
            onToggle={(i) => setChecked(checked.map((c, j) => (i === j ? !c : c)))}
          />
        )}
      </div>

      <div
        role="tablist"
        aria-label="Agent Console tabs"
        className="m-1.5 mt-0 flex shrink-0 rounded-[18px] border border-(--p-line) bg-(--p-card) p-1"
      >
        {TABS.map(({ id, label, icon: Icon }) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={label}
              onClick={() => setTab(id)}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-[14px] text-[0.62rem] font-semibold transition-[flex-grow,background-color,color] duration-300 ease-snap focus-visible:outline-2 focus-visible:outline-(--p-ink)',
                selected
                  ? 'flex-[2.2] bg-(--p-ink) text-(--p-bg)'
                  : 'flex-1 text-(--p-soft) hover:text-(--p-ink)',
              )}
            >
              <Icon className="size-3.5" strokeWidth={selected ? 2.35 : 1.8} />
              {selected && label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
