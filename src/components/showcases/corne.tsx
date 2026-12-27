import { useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { COMBOS, LAYERS, THUMBS, type Combo, type Key, type LayerId } from './corne-keymap';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcasePhoto,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

type View = LayerId | 'combos';
type Side = Combo['side'];

const VIEWS: View[] = ['base', 'nav', 'fn', 'num', 'sym', 'sys', 'combos'];

/** Pixels each column drops, pinky to index */
const STAGGER = [8, 3, 0, 3, 6];

const COMBO_KEYS = new Set(
  COMBOS.flatMap((c) => [`${c.side}-${c.row}-${c.c1}`, `${c.side}-${c.row}-${c.c2}`]),
);

const comboLabel = ({ side, row, c1, c2 }: Combo) => {
  const keys = LAYERS.base[side === 'L' ? 'left' : 'right'][row];
  return `${keys[c1].label} + ${keys[c2].label}`;
};

/** Handlers that show a line in the detail bar: hover with a mouse, tap to toggle on touch. */
type Hint = (text: string | undefined) => React.HTMLAttributes<HTMLElement>;

function useDetailBar() {
  const [bar, setBar] = useState({ text: '', open: false });
  const touch = useRef(false);

  const hint: Hint = (text) => {
    if (!text) return {};
    return {
      onPointerDown: (e) => {
        touch.current = e.pointerType === 'touch';
      },
      onMouseEnter: () => {
        if (!touch.current) setBar({ text, open: true });
      },
      onMouseLeave: () => {
        if (!touch.current) setBar((b) => ({ ...b, open: false }));
      },
      onClick: () => setBar((b) => ({ text, open: !(b.open && b.text === text) })),
    };
  };
  // The text stays while the bar folds away
  const close = () => setBar((b) => ({ ...b, open: false }));

  return { bar, hint, close };
}

const MOD_STYLE: Record<NonNullable<Key['mod']>, string> = {
  hrm: 'border-purple-glow bg-purple-bg-subtle',
  mod: 'border-[rgba(59,130,246,calc(0.2*var(--press)))] bg-[rgba(59,130,246,0.08)]',
  nav: 'border-[rgba(var(--tint),calc(0.2*var(--press)))] bg-[rgba(var(--tint),0.08)]',
  active: 'border-[rgba(var(--tint),calc(0.4*var(--press)))] bg-[rgba(var(--tint),0.15)]',
};

function Keycap({
  value,
  thumb = false,
  combo,
  hint,
}: {
  value: Key;
  thumb?: boolean;
  /** On the combo view, whether this key is part of one */
  combo?: 'member' | 'other';
  hint: Hint;
}) {
  return (
    <div
      className={cn(
        'flex h-7 w-8 cursor-default flex-col items-center justify-center rounded-sm border border-fg-ghost bg-[rgba(255,255,255,0.04)] warm:bg-white transition-[background,border-color] duration-150 max-[500px]:h-6 max-[500px]:w-[26px]',
        thumb &&
          'h-[26px] w-[34px] rounded-[4px_4px_8px_8px] max-[500px]:h-[22px] max-[500px]:w-7',
        value.mod && MOD_STYLE[value.mod],
        !value.label && 'opacity-30',
        combo === 'other' && 'opacity-25',
        combo === 'member'
          ? 'border-[rgba(var(--tint),0.5)] bg-[rgba(var(--tint),0.12)]'
          : 'hover:border-[rgba(var(--tint),0.3)] hover:bg-[rgba(var(--tint),0.08)]',
      )}
      {...hint(value.detail)}
    >
      <span
        data-key-label
        className="font-mono text-[0.55rem] leading-[1] font-medium text-fg-secondary max-[500px]:text-[0.45rem]"
      >
        {value.label}
      </span>
      {value.sub && (
        <span className="mt-px font-mono text-[0.4rem] leading-[1] text-purple-dim max-[500px]:text-[0.35rem]">
          {value.sub}
        </span>
      )}
    </div>
  );
}

function Half({
  side,
  rows,
  thumbs,
  combos,
  hint,
}: {
  side: Side;
  rows: Key[][];
  thumbs: Key[];
  combos: boolean;
  hint: Hint;
}) {
  const columns = rows[0].length;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-[3px]">
        {rows[0].map((_, c) => (
          <div
            key={c}
            className="flex flex-col gap-[3px]"
            style={{ marginTop: STAGGER[side === 'R' ? columns - 1 - c : c] }}
          >
            {rows.map((row, r) => (
              <Keycap
                key={r}
                value={row[c]}
                combo={
                  combos ? (COMBO_KEYS.has(`${side}-${r}-${c}`) ? 'member' : 'other') : undefined
                }
                hint={hint}
              />
            ))}
          </div>
        ))}
      </div>
      <div className={cn('flex gap-[3px] pt-1', side === 'L' ? 'justify-end' : 'justify-start')}>
        {thumbs.map((key, i) => (
          <Keycap key={i} thumb value={key} combo={combos ? 'other' : undefined} hint={hint} />
        ))}
      </div>
    </div>
  );
}

const GLYPHS = '0123456789abcdefABCDEF~#$%&';
const DECODE_MS = 350;

/** Decode every keycap under `board`, sweeping from the top left. */
function decodeKeys(board: HTMLElement) {
  const stops = Array.from(board.querySelectorAll<HTMLElement>('[data-key-label]'), (el, i) => {
    const target = el.textContent ?? '';
    if (!target.trim()) return () => {};

    el.textContent = target.replace(/[^ ]/g, '–');
    let frame = 0;
    const timer = setTimeout(
      () => {
        let start: number | null = null;
        const step = (now: number) => {
          start ??= now;
          const progress = Math.min((now - start) / DECODE_MS, 1);
          if (progress === 1) {
            el.textContent = target;
            return;
          }
          let out = '';
          for (let c = 0; c < target.length; c++) {
            // Resolves between 55% and 85%, so one-letter keys still visibly scramble
            if (target[c] === ' ' || progress > 0.55 + (c / target.length) * 0.3) out += target[c];
            else if (progress > 0.08) out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            else out += '–';
          }
          el.textContent = out;
          frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      },
      Math.floor(i / 5) * 30 + (i % 5) * 20,
    );

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  });
  return () => stops.forEach((stop) => stop());
}

/** One layer of the keyboard. Remounts per layer, so its keys are always fresh. */
function Board({ view, decode, hint }: { view: View; decode: boolean; hint: Hint }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (decode ? decodeKeys(ref.current!) : undefined), [decode]);

  const combos = view === 'combos';
  const layer = combos ? 'base' : view;
  return (
    <>
      <div ref={ref} className="flex justify-center gap-6 max-[500px]:gap-2">
        <Half
          side="L"
          rows={LAYERS[layer].left}
          thumbs={THUMBS[layer].left}
          combos={combos}
          hint={hint}
        />
        <Half
          side="R"
          rows={LAYERS[layer].right}
          thumbs={THUMBS[layer].right}
          combos={combos}
          hint={hint}
        />
      </div>
      {combos && (
        <div className="mt-2 grid grid-cols-[1fr_1fr] gap-px border-t pt-2 max-[500px]:grid-cols-[1fr]">
          {COMBOS.map((combo) => (
            <div
              key={combo.detail}
              className="flex cursor-default items-center gap-[0.4rem] rounded-xs px-2 py-1 font-mono text-[0.65rem] transition-[background] duration-150 hover:bg-[rgba(var(--tint),0.08)] max-[500px]:px-[0.4rem] max-[500px]:py-[0.2rem] max-[500px]:text-[0.6rem]"
              {...hint(combo.detail)}
            >
              <span className="min-w-[42px] font-medium text-[rgba(var(--tint),calc(0.8*var(--press)))]">
                {comboLabel(combo)}
              </span>
              <span className="text-[0.55rem] text-fg-ghost">→</span>
              <span className="font-semibold text-fg-tertiary">{combo.output}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Keymap() {
  const [view, setView] = useState<View>('base');
  /** The first board just appears; layers picked after it decode in */
  const [switched, setSwitched] = useState(false);
  const { bar, hint, close } = useDetailBar();

  return (
    <Tabs
      value={view}
      onValueChange={(next) => {
        setView(next as View);
        setSwitched(true);
        close();
      }}
      className="mb-3 overflow-hidden rounded-lg border bg-overlay"
    >
      <TabsList className="flex border-b">
        {VIEWS.map((id) => (
          <TabsTrigger
            key={id}
            value={id}
            className={cn(
              'flex-1 border-r p-[0.4rem] font-mono text-[0.6rem] tracking-[0.05em] uppercase transition-[background,color] duration-150 last:border-r-0',
              id === view
                ? 'bg-[rgba(var(--tint),0.1)] text-[rgba(var(--tint),calc(0.9*var(--press)))]'
                : 'text-fg-quaternary hover:bg-[rgba(var(--tint),0.06)] hover:text-fg-tertiary',
            )}
          >
            {id}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={view} className="p-3 max-[500px]:p-2">
        <Board key={view} view={view} decode={switched} hint={hint} />
      </TabsContent>
      <div
        data-open={bar.open}
        className="max-h-0 overflow-hidden border-t border-transparent font-mono text-[0.65rem] leading-[1.4] text-fg-tertiary opacity-0 transition-[max-height,opacity,padding] data-[open=true]:max-h-10 data-[open=true]:border-border data-[open=true]:px-3 data-[open=true]:py-[0.4rem] data-[open=true]:opacity-100"
      >
        {bar.text}
      </div>
    </Tabs>
  );
}

const REPO = 'c2keesey/urob-zmk-config-corne';

/** GitHub stars and forks, once there are enough of either to mention. */
function RepoStats() {
  const [stats, setStats] = useState('');
  useEffect(() => {
    let live = true;
    fetch(`https://api.github.com/repos/${REPO}`)
      .then((r) => r.json())
      .then(({ stargazers_count: stars = 0, forks_count: forks = 0 }) => {
        const parts = [stars > 5 && `★ ${stars}`, forks > 5 && `⑂ ${forks}`].filter(Boolean);
        if (live) setStats(parts.join('  '));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <span className="font-mono text-[0.7rem] whitespace-nowrap text-[rgba(var(--tint),calc(0.5*var(--press)))]">
      {stats}
    </span>
  );
}

const FEATURES = [
  'homerow mods',
  'smart-shift',
  'combos',
  'mod-morphs',
  'tri-state swappers',
  '7 layers',
  'tented',
];

export function CorneShowcase() {
  return (
    <ShowcaseShell tint="6, 182, 212">
      <ShowcaseHeader name="C2K-Corne" badge="keyboard" />
      <ShowcaseTagline>42-key split keyboard</ShowcaseTagline>
      <ShowcaseText>
        Custom Corne running ZMK, forked from urob's config. Homerow mods, smart-shift, combos,
        mod-morphs, tri-state swappers, app shortcuts. Seven layers, 42 keys, no number row.
      </ShowcaseText>

      <ShowcasePhoto src="/corne.gif" alt="C2K-Corne keyboard" />

      <Keymap />

      <div className="mb-[0.6rem] flex flex-wrap gap-[0.35rem]">
        {FEATURES.map((feature) => (
          <Badge
            key={feature}
            variant="tech"
            className="border border-[rgba(var(--tint),calc(0.12*var(--press)))] bg-[rgba(var(--tint),0.08)] py-[0.12rem] text-[0.6rem] text-[rgba(var(--tint),calc(0.6*var(--press)))]"
          >
            {feature}
          </Badge>
        ))}
      </div>

      <TechStack items={['ZMK', 'C', 'Devicetree', 'Bluetooth']} />

      <ShowcaseFooter>
        <Badge
          variant="note"
          className="border-[rgba(var(--tint),0.12)] bg-[rgba(var(--tint),0.06)] text-[rgba(var(--tint),calc(0.45*var(--press)))]"
        >
          hand-assembled · hand-configured · 2024
        </Badge>
        <div className="flex items-center gap-3">
          <RepoStats />
          <ShowcaseLink href={`https://github.com/${REPO}`}>{`github.com/${REPO} ↗`}</ShowcaseLink>
        </div>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
