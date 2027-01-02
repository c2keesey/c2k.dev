import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';

import { scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { COMBOS, LAYERS, THUMBS, type Combo, type Key, type LayerId } from './corne-keymap';
import { comboSpots, createTyping, spot, thumbSpot, type Moment, type Spot } from './corne-typing';
import { PauseToggle, stillness, useStepLoop } from './demo-kit';
import {
  GlassTabs,
  ShowcaseCaption,
  ShowcaseFacts,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTitle,
} from './kit';

type View = LayerId | 'combos';

const VIEWS: { id: View; name: string; caption: string }[] = [
  { id: 'base', name: 'base', caption: 'The small print on a key is what it does when I hold it.' },
  { id: 'nav', name: 'nav', caption: 'I hold Space for arrows, tabs and windows.' },
  { id: 'fn', name: 'fn', caption: 'I hold Esc for the function keys and the music.' },
  { id: 'num', name: 'num', caption: 'I hold Backspace for a number pad under my left hand.' },
  { id: 'sym', name: 'sym', caption: 'I hold Tab for shortcuts on the left and symbols on the right.' },
  { id: 'sys', name: 'sys', caption: 'I hold Return to switch Bluetooth or reset the keyboard.' },
  { id: 'combos', name: 'combos', caption: 'I press two keys at once for each of these.' },
];

/** How long a layer someone picked stays up before the typing goes on, seconds */
const VISIT = 9;

/** How far each column drops, pinky to index, in key widths */
const STAGGER = [0.18, 0.06, 0, 0.06, 0.13];
/** The thumb keys fan out toward the middle: how far each is turned, and how far it drops */
const FAN = [
  { turn: 0, drop: 0 },
  { turn: 7, drop: 0.05 },
  { turn: 14, drop: 0.2 },
];

/** What is being pointed at, and what there is to say about it */
interface Pointed {
  detail: string;
  spots: Spot[];
}
type Point = (to: Pointed | null, toggle?: boolean) => void;

export function CorneShowcase() {
  const [loop] = useState(() => createTyping(stillness()));
  const { step, paused } = useStepLoop(loop);
  const [visit, setVisit] = useState<View | null>(null);
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // The typing waits while someone looks around, and while the card is off screen
  const away = useRef({ visiting: false, pointing: false, paused: false, seconds: 0 });
  Object.assign(away.current, { visiting: visit !== null, pointing: pointed !== null, paused });
  useEffect(() => {
    let frame = 0;
    let last: number | undefined;
    const run = (now: number) => {
      const seconds = Math.min((now - (last ?? now)) / 1000, 0.1);
      last = now;
      const a = away.current;
      if (a.pointing) a.seconds = 0;
      else if (!a.visiting) loop.tick(seconds);
      else if (!a.paused && (a.seconds += seconds) > VISIT) setVisit(null);
      frame = requestAnimationFrame(run);
    };
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = undefined;
      if (entry.isIntersecting) frame = requestAnimationFrame(run);
    });
    seen.observe(root.current!);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [loop]);

  const [point] = useState<Point>(
    () => (to: Pointed | null, toggle?: boolean) =>
      setPointed((was) => (toggle && was && to && was.detail === to.detail ? null : to)),
  );

  const view: View = visit ?? step.layer;
  const typing = visit === null;
  const caption = pointed?.detail ?? (typing ? step.caption : VIEWS.find(({ id }) => id === visit)!.caption);

  return (
    <ShowcaseShell tint="6, 182, 212">
      <ShowcaseHeader name="Corne" badge="hardware" />
      <ShowcaseTitle
        controls={
          <PauseToggle
            paused={paused}
            onClick={() => {
              if (paused) setVisit(null);
              loop.togglePause();
            }}
          />
        }
      >
        Typing on 36 keys
      </ShowcaseTitle>
      <ShowcaseCaption aria-hidden="true">{caption}</ShowcaseCaption>
      <p className="sr-only">
        A drawing of my split keyboard types three lines by itself, and the last one says I mostly dictate these days. I hold F for Shift and press D and
        F together for Return. While I hold Backspace, the left half is a number pad.
      </p>

      <div ref={root}>
        <Output {...step} />
        <Board
          layer={view === 'combos' ? 'base' : view}
          combos={view === 'combos'}
          down={typing ? step.down : NONE}
          held={typing ? step.held : NONE}
          pressed={typing ? step.combo : undefined}
          pointed={pointed?.spots ?? NONE}
          point={point}
        />
      </div>

      <GlassTabs
        label="Keyboard layer"
        options={VIEWS}
        value={view}
        onPick={(id) => {
          away.current.seconds = 0;
          setPointed(null);
          setVisit(id);
        }}
        className="mt-5"
      />

      <ShowcaseFacts
        made="2024"
        tech={['ZMK', 'C', 'Devicetree', 'Bluetooth']}
        links={[{ href: 'https://github.com/c2keesey/urob-zmk-config-corne', name: 'GitHub' }]}
      />
    </ShowcaseShell>
  );
}

const NONE: Spot[] = [];

/** What has been typed, two lines at a time. A letter arrives in the keyboard's color and settles. */
function Output({ lines, cursor }: Moment) {
  return (
    <div aria-hidden="true" className="@container mt-1 mb-5">
      {/* The longest line is 34 letters, and a phone has to fit it */}
      <div className="h-[3.4em] overflow-hidden font-mono text-[length:min(1rem,4.7cqw)] leading-[1.7] text-fg-secondary">
        <div
          style={{ translate: `0 ${Math.min(0, 1 - cursor.line) * 1.7}em` }}
          className={cn(cursor.line > 1 && 'transition-[translate] duration-300 ease-snap motion-reduce:transition-none')}
        >
          {lines.map((line, l) => (
            <div key={l} className="relative h-[1.7em] whitespace-pre">
              {Array.from(line, (char, i) => (
                <span
                  key={`${i}${char}`}
                  className="transition-colors duration-900 ease-out starting:text-[rgb(var(--tint))]"
                >
                  {char}
                </span>
              ))}
              {cursor.line === l && (
                <span
                  style={{ left: `${cursor.column}ch` }}
                  className="absolute inset-y-[0.22em] w-[2px] bg-[rgb(var(--tint))]"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface BoardProps {
  layer: LayerId;
  /** Show every pair of keys that does something together */
  combos: boolean;
  down: Spot[];
  held: Spot[];
  /** The pair going down now */
  pressed?: Combo;
  pointed: Spot[];
  point: Point;
}

/** Both halves. Everything in them is measured in `--k`, the width of a key. */
function Board({ layer, combos, down, held, pressed, pointed, point }: BoardProps) {
  const half = (side: 'L' | 'R') => {
    const name = side === 'L' ? 'left' : 'right';
    const rows = LAYERS[layer][name];
    const inward = side === 'L' ? 1 : -1;
    const keycap = (key: Key, at: Spot, sweep: number, thumb = false) => (
      <Keycap
        key={at}
        at={at}
        value={key}
        layer={layer}
        sweep={sweep}
        thumb={thumb}
        down={down.includes(at) || pointed.includes(at)}
        held={held.includes(at)}
        quiet={combos && (thumb || !COMBO_SPOTS.has(at))}
        bare={combos}
        point={point}
      />
    );
    return (
      <div className="relative">
        <div className="flex gap-(--g)">
          {STAGGER.map((_, c) => (
            <div
              key={c}
              style={{ marginTop: `calc(var(--k) * ${STAGGER[side === 'L' ? c : 4 - c]})` }}
              className="flex flex-col gap-(--g)"
            >
              {rows.map((row, r) => keycap(row[c], spot(side, r, c), r * 30 + (side === 'L' ? c : 5 + c) * 22))}
            </div>
          ))}
        </div>
        <div
          style={{ translate: `calc(var(--k) * ${0.3 * inward})` }}
          className={cn('mt-[calc(var(--k)*0.16)] flex gap-(--g)', side === 'L' && 'justify-end')}
        >
          {THUMBS[layer][name].map((key, i) => {
            const { turn, drop } = FAN[side === 'L' ? i : 2 - i];
            return (
              <div
                key={i}
                style={{ rotate: `${turn * inward}deg`, translate: `0 calc(var(--k) * ${drop})` }}
              >
                {keycap(key, thumbSpot(side, i), 120 + i * 30, true)}
              </div>
            );
          })}
        </div>
        {COMBOS.filter((combo) => combo.side === side).map((combo) => (
          <Bridge
            key={combo.detail}
            combo={combo}
            shown={combos || combo === pressed}
            lit={combo === pressed || (pointed.length === 2 && comboSpots(combo).every((s) => pointed.includes(s)))}
            live={combos}
            point={point}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="@container">
      <div
        data-device
        aria-hidden="true"
        className="flex justify-center gap-[calc(var(--k)*0.85)] pb-[calc(var(--k)*0.24)] font-mono select-none [--g:calc(var(--k)*0.08)] [--k:8.68cqw]"
      >
        {half('L')}
        {half('R')}
      </div>
    </div>
  );
}

const COMBO_SPOTS = new Set(COMBOS.flatMap(comboSpots));

/** Hover with a mouse, tap on a touch screen */
function pointing(point: Point, to: Pointed | null) {
  if (!to) return {};
  return {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType !== 'touch' && point(to),
    onPointerLeave: (e: React.PointerEvent) => e.pointerType !== 'touch' && point(null),
    onPointerUp: (e: React.PointerEvent) => e.pointerType === 'touch' && point(to, true),
  };
}

/** Legends are as large as their key allows */
const sizeOf = (text: string) => (text.length < 3 ? 0.33 : text.length < 5 ? 0.27 : 0.21);

const Keycap = memo(function Keycap({
  at,
  value,
  layer,
  sweep,
  thumb,
  down,
  held,
  quiet,
  bare,
  point,
}: {
  at: Spot;
  value: Key;
  layer: LayerId;
  /** When its legend starts to decode, ms, so a new layer runs across the board */
  sweep: number;
  thumb: boolean;
  down: boolean;
  held: boolean;
  quiet: boolean;
  /** Without the small print */
  bare: boolean;
  point: Point;
}) {
  const { label, sub, detail } = value;
  // The key that reaches a layer wears the layer's name, and a held letter what it is held for
  const legend = value.mod === 'active' ? layer : held && sub ? sub : label;
  const lit = held || value.mod === 'active';
  return (
    <div
      data-key={at}
      {...pointing(point, detail ? { detail: `${label}: ${detail}`, spots: [at] } : null)}
      className={cn(
        'glass relative grid h-[calc(var(--k)*0.84)] w-(--k) cursor-default place-items-center overflow-hidden rounded-[calc(var(--k)*0.12)] [transition:opacity_0.3s_ease-out] motion-reduce:transition-none',
        thumb && 'h-[calc(var(--k)*0.9)]',
        !legend && 'opacity-25',
        quiet && 'opacity-30',
      )}
      style={{ '--fill': 0.06 } as CSSProperties}
    >
      {/* Fills at once and drains slowly, so fast typing leaves a trail */}
      <span
        className={cn(
          'absolute inset-0 bg-[rgb(var(--tint))] transition-opacity ease-out motion-reduce:transition-none',
          down ? 'opacity-70 duration-40' : lit ? 'opacity-45 duration-200' : 'opacity-0 duration-500',
        )}
      />
      <span className="relative flex flex-col items-center gap-[calc(var(--k)*0.05)] leading-none whitespace-nowrap">
        <Legend text={legend} sweep={held ? 0 : sweep} />
        {sub && !held && !bare && (
          <span className="text-[length:calc(var(--k)*0.2)] text-[color-mix(in_srgb,rgb(var(--tint))_72%,var(--text))]">
            {sub}
          </span>
        )}
      </span>
    </div>
  );
});

function Legend({ text, sweep }: { text: string; sweep: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  // The text is written by the decode, so React leaves the span empty
  useEffect(() => {
    const el = ref.current!;
    if (!text || stillness()) {
      el.textContent = text;
      return;
    }
    return scramble(el, text, { duration: 320, delay: sweep, pace: 32 });
  }, [text, sweep]);
  return (
    <span
      ref={ref}
      style={{ fontSize: `calc(var(--k) * ${sizeOf(text)})` }}
      className="font-medium text-foreground"
    />
  );
}

/** What two keys make together, sitting across them. A pair with a key between them sits under that key. */
function Bridge({
  combo,
  shown,
  lit,
  live,
  point,
}: {
  combo: Combo;
  shown: boolean;
  lit: boolean;
  live: boolean;
  point: Point;
}) {
  const { side, row, c1, c2, output, detail } = combo;
  const skips = c2 - c1 > 1;
  const middle = (c1 + c2) / 2;
  const drop = (c: number) => STAGGER[side === 'L' ? c : 4 - c];
  // In key widths: a column is 1.08 wide and a row 0.92 tall
  const x = middle * 1.08 + 0.5;
  const y = row * 0.92 + (skips ? drop(middle) + 0.8 : (drop(c1) + drop(c2)) / 2 + 0.42);
  return (
    <span
      {...(live ? pointing(point, { detail, spots: comboSpots(combo) }) : {})}
      style={
        {
          left: `calc(var(--k) * ${x})`,
          top: `calc(var(--k) * ${y})`,
          // Solid, since it sits on top of two keys
          backgroundColor: `color-mix(in srgb, rgb(var(--tint)) ${lit ? 75 : 26}%, var(--background))`,
        } as CSSProperties
      }
      className={cn(
        'glass absolute z-1 -translate-1/2 cursor-default rounded-[calc(var(--k)*0.1)] px-[calc(var(--k)*0.09)] py-[calc(var(--k)*0.05)] text-[length:calc(var(--k)*0.21)] leading-none font-semibold text-foreground [transition:opacity_0.2s_ease-out,scale_0.25s_var(--ease-snap)] motion-reduce:transition-none',
        shown ? 'opacity-100' : 'pointer-events-none scale-60 opacity-0',
      )}
    >
      {output}
    </span>
  );
}
