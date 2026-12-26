import { memo, useEffect, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCanvas } from '@/hooks/use-canvas';
import { scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import {
  CONTROLS,
  CONTROL_BY_ID,
  controlAt,
  controlToward,
  padDoes,
  PANEL,
  partInfo,
  type Control,
} from './dj-trainer-controls';
import { createMixer, type Mixer } from './dj-trainer-mix';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

const TINT = '236, 72, 153';

const nameOf = (c: Control) => `${partInfo(c.part).name}${c.pad ? ` ${c.pad}` : ''}`;
const whereOf = (c: Control) => (c.deck ? `deck ${c.deck}` : 'mixer');

// ── The drawing ──

const LINE = 'stroke-fg-faint [stroke-width:2.5]';
const FACE = 'fill-surface';
/** Lit from inside, as the unit's orange buttons are */
const LAMP =
  'transition-[fill,stroke] duration-100 data-[lit=true]:fill-[color-mix(in_srgb,var(--orange)_35%,transparent)] data-[lit=true]:stroke-orange';

function Knob({ c }: { c: Control }) {
  const r = c.r!;
  return (
    <>
      <circle r={r} className={cn(FACE, LINE)} />
      <circle r={r * 0.68} className="fill-fg-ghost" />
      <g data-moves={c.id} data-axis="turn">
        <line y1={-r * 0.2} y2={-r * 0.92} className="stroke-fg-secondary [stroke-width:4]" />
      </g>
    </>
  );
}

function Slider({ c }: { c: Control }) {
  const across = c.part === 'crossfader';
  const w = c.w!;
  const h = c.h!;
  const cap = across ? { w: 30, h: 74 } : { w: c.part === 'tempo' ? 62 : 78, h: 40 };
  const travel = across ? w - cap.w : h - cap.h;
  const marks = across ? [-0.5, 0.5] : [-0.5, -0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5];
  return (
    <>
      {marks.map((m) =>
        across ? (
          <line
            key={m}
            x1={m * travel}
            x2={m * travel}
            y1={-h / 2}
            y2={h / 2}
            className="stroke-fg-ghost [stroke-width:2.5]"
          />
        ) : (
          <line
            key={m}
            y1={m * travel}
            y2={m * travel}
            x1={-w / 2}
            x2={w / 2}
            className="stroke-fg-ghost [stroke-width:2.5]"
          />
        ),
      )}
      <line
        {...(across ? { x1: -w / 2, x2: w / 2 } : { y1: -h / 2, y2: h / 2 })}
        className="stroke-fg-faint [stroke-linecap:round] [stroke-width:8]"
      />
      <g data-moves={c.id} data-axis={across ? 'x' : 'y'} data-travel={travel}>
        <rect
          x={-cap.w / 2}
          y={-cap.h / 2}
          width={cap.w}
          height={cap.h}
          rx={5}
          className={cn(FACE, 'stroke-fg-tertiary [stroke-width:2.5]')}
        />
        <line
          {...(across
            ? { y1: -cap.h / 2 + 5, y2: cap.h / 2 - 5 }
            : { x1: -cap.w / 2 + 5, x2: cap.w / 2 - 5 })}
          className="stroke-fg-secondary [stroke-width:4]"
        />
      </g>
    </>
  );
}

function Jog({ c }: { c: Control }) {
  return (
    <>
      <circle r={c.r} className={cn(FACE, LINE)} />
      <g data-moves={c.id} data-axis="jog">
        {Array.from({ length: 32 }, (_, i) => (
          <line
            key={i}
            y1={-240}
            y2={-218}
            transform={`rotate(${i * 11.25})`}
            className="stroke-fg-ghost [stroke-width:5]"
          />
        ))}
        <circle r={206} className="fill-code stroke-fg-ghost [stroke-width:2.5]" />
        <line y1={-198} y2={-104} className="stroke-fg-faint [stroke-linecap:round] [stroke-width:5]" />
      </g>
      <circle r={92} className="fill-none stroke-fg-ghost [stroke-dasharray:2_6] [stroke-width:12]" />
      <circle r={66} className="fill-none stroke-fg-tertiary [stroke-width:7]" />
      <text className="fill-fg-tertiary text-[44px]">{c.deck}</text>
    </>
  );
}

function Meters() {
  return [-1, 1].map((side, channel) => (
    <g key={side}>
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          data-segment={i}
          data-channel={channel + 1}
          x={side * 14 - 5}
          y={50 - i * 31}
          width={10}
          height={24}
          rx={3}
          className={cn(
            'fill-fg-ghost',
            i < 2
              ? 'data-[lit=true]:fill-green'
              : i < 4
                ? 'data-[lit=true]:fill-orange'
                : 'data-[lit=true]:fill-red',
          )}
        />
      ))}
    </g>
  ));
}

function Face({ c }: { c: Control }) {
  const { kind, label } = partInfo(c.part);
  if (kind === 'knob') return <Knob c={c} />;
  if (kind === 'slider') return <Slider c={c} />;
  if (kind === 'jog') return <Jog c={c} />;
  if (kind === 'meter') return <Meters />;

  const box = c.r
    ? null
    : { x: -c.w! / 2, y: -c.h! / 2, width: c.w, height: c.h, rx: kind === 'pad' ? 8 : 5 };
  if (kind === 'switch') {
    return (
      <>
        <rect {...box} className={cn(FACE, LINE)} />
        <g data-moves={c.id} data-axis="switch">
          <rect x={-13} y={-11} width={26} height={22} rx={4} className="fill-fg-tertiary" />
        </g>
      </>
    );
  }

  const look = cn(
    FACE,
    LINE,
    kind === 'pad' ? 'stroke-[color-mix(in_srgb,var(--orange)_55%,transparent)]' : LAMP,
    c.part === 'play' &&
      'data-[lit=true]:fill-[color-mix(in_srgb,var(--green)_25%,transparent)] data-[lit=true]:stroke-green',
  );
  const lamp = kind === 'pad' || c.part === 'shift' || c.part === 'load' ? undefined : c.id;
  const size = c.r ? (c.r > 40 ? 22 : c.part === 'smartFader' ? 12 : 15) : 14;
  return (
    <>
      {box ? (
        <rect {...box} data-lamp={lamp} className={look} />
      ) : (
        <circle r={c.r} data-lamp={lamp} className={look} />
      )}
      {label && (
        <text className="fill-fg-tertiary" style={{ fontSize: size }}>
          {label}
        </text>
      )}
    </>
  );
}

/** Words printed on the panel beside the controls: [x, y, text] */
const PRINT: [number, number, string][] = [
  ...[0, 1136].flatMap((dx): [number, number, string][] => [
    [113 + dx, 180, 'IN'],
    [205 + dx, 180, 'OUT'],
    [297 + dx, 180, '4 BEAT'],
    [426 + dx, 180, 'CUE/LOOP'],
    [112 + dx, 750, 'SHIFT'],
    [551 + dx, 1034, 'TEMPO'],
  ]),
  ...[828, 972].flatMap((x): [number, number, string][] => [
    [x, 229, 'TRIM'],
    [x, 309, 'HI'],
    [x, 398, 'MID'],
    [x, 486, 'LOW'],
    [x, 574, 'CFX'],
  ]),
  [783, 160, 'LOAD'],
  [1017, 160, 'LOAD'],
  [694, 398, 'MIC'],
  [694, 580, 'SMART'],
  [694, 682, 'MIX'],
  [694, 778, 'LEVEL'],
  [694, 884, 'SMART'],
  [1105, 217, 'MASTER'],
  [1105, 460, 'BEAT FX'],
  [1105, 502, '1 · 2 · 1&2'],
  [1105, 590, 'SELECT'],
  [1105, 682, 'BEAT'],
  [1105, 772, 'DEPTH'],
  [1105, 884, 'ON/OFF'],
];

const Panel = memo(function Panel() {
  return (
    <>
      <rect x={31} y={129} width={1738} height={960} rx={36} className={cn('fill-overlay', LINE)} />
      {[622, 1178].map((x) => (
        <line key={x} x1={x} x2={x} y1={130} y2={1088} className="stroke-fg-ghost [stroke-width:2.5]" />
      ))}
      {PRINT.map(([x, y, text], i) => (
        <text key={i} x={x} y={y} className="fill-fg-quaternary text-[17px]">
          {text}
        </text>
      ))}
    </>
  );
});

const Drawn = memo(function Drawn({ c }: { c: Control }) {
  return <Face c={c} />;
});

/** The ring around a control: picked, pointed at, or reachable with SHIFT. */
function Ring({ c, tone }: { c: Control; tone: 'picked' | 'near' | 'shifted' }) {
  const gap = tone === 'picked' ? 5 : 4;
  const look = cn(
    'pointer-events-none fill-none [stroke-width:5]',
    tone === 'picked' && 'stroke-[rgb(var(--tint))] drop-shadow-[0_0_10px_rgba(var(--tint),0.8)]',
    tone === 'near' && 'stroke-[rgba(var(--tint),0.55)]',
    tone === 'shifted' && 'stroke-orange opacity-70',
  );
  return c.r ? (
    <circle r={c.r + gap} className={look} />
  ) : (
    <rect
      x={-c.w! / 2 - gap}
      y={-c.h! / 2 - gap}
      width={c.w! + gap * 2}
      height={c.h! + gap * 2}
      rx={10}
      className={look}
    />
  );
}

// ── Finding your way around it ──

/** On a phone the whole board is too small to tap, so the picked part comes closer. */
const CLOSE_UP = 2.4;
const PHONE = '(max-width: 500px)';

interface Camera {
  zoom: number;
  x: number;
  y: number;
}
const WHOLE: Camera = { zoom: 1, x: 0, y: 0 };

function closeUp(c: Control): Camera {
  const w = PANEL.w / CLOSE_UP;
  const h = PANEL.h / CLOSE_UP;
  const fit = (center: number, size: number, full: number) =>
    Math.min(full - size, Math.max(0, center - size / 2));
  return { zoom: CLOSE_UP, x: fit(c.x - PANEL.x, w, PANEL.w), y: fit(c.y - PANEL.y, h, PANEL.h) };
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** A slider or knob being dragged with the mouse */
interface Drag {
  c: Control;
  x: number;
  y: number;
  from: number;
  moved: boolean;
}

function Board({
  board,
  mixer,
  picked,
  onPick,
}: {
  board: React.RefObject<SVGSVGElement | null>;
  mixer: React.RefObject<Mixer | null>;
  picked: Control | null;
  onPick: (c: Control, press: boolean) => void;
}) {
  const [near, setNear] = useState<string | null>(null);
  const [camera, setCamera] = useState(WHOLE);
  const drag = useRef<Drag | null>(null);
  /** The browser sends a click after a drag; it is not one */
  const dragged = useRef(false);

  const locate = (e: React.MouseEvent) => {
    const box = board.current!.getBoundingClientRect();
    const scale = PANEL.w / box.width / camera.zoom;
    return {
      x: (e.clientX - box.left) * scale + camera.x + PANEL.x,
      y: (e.clientY - box.top) * scale + camera.y + PANEL.y,
      scale,
    };
  };
  const at = (e: React.MouseEvent) => {
    const { x, y, scale } = locate(e);
    return controlAt(x, y, 14 * scale);
  };

  const pick = (c: Control) => {
    onPick(c, true);
    setCamera(window.matchMedia(PHONE).matches ? closeUp(c) : WHOLE);
  };

  const hint = near && near !== picked?.id ? CONTROL_BY_ID[near] : null;
  const shifted = picked?.part === 'shift';
  /** One stop for the Tab key; arrows move between controls */
  const tabStop = picked?.id ?? 'jog-1';

  return (
    <div className="relative mb-3 max-[500px]:mb-1">
      <div className="overflow-hidden rounded-lg">
        <svg
          ref={board}
          viewBox={`0 0 ${PANEL.w} ${PANEL.h}`}
          role="group"
          aria-label="DDJ-FLX4 controller. Arrow keys move between controls."
          className={cn(
            'block h-auto w-full select-none font-mono [&_text]:pointer-events-none [&_text]:[dominant-baseline:central] [&_text]:[text-anchor:middle]',
            hint && 'cursor-pointer',
          )}
          onPointerDown={(e) => {
            dragged.current = false;
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            const c = at(e);
            const kind = c && partInfo(c.part).kind;
            if (kind === 'knob' || kind === 'slider') {
              const from = mixer.current!.value(c!.id);
              drag.current = { c: c!, x: e.clientX, y: e.clientY, from, moved: false };
            }
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'touch') return;
            const d = drag.current;
            if (!d) {
              setNear(at(e)?.id ?? null);
              return;
            }
            const across = d.c.part === 'crossfader';
            const by = across ? e.clientX - d.x : d.y - e.clientY;
            if (!d.moved && Math.abs(by) < 4) return;
            if (!d.moved) {
              d.moved = true;
              board.current!.setPointerCapture(e.pointerId);
              onPick(d.c, false);
            }
            const slides = partInfo(d.c.part).kind === 'slider';
            const { scale } = locate(e);
            const travel = slides ? (across ? 142 : d.c.h! - 40) / scale : 90;
            mixer.current!.set(d.c.id, d.from + by / travel);
          }}
          onPointerUp={() => {
            dragged.current = !!drag.current?.moved;
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onPointerLeave={() => setNear(null)}
          onClick={(e) => {
            // Enter and Space on a control are handled below
            if (dragged.current) return;
            const c = at(e);
            if (c) pick(c);
          }}
          onKeyDown={(e) => {
            const id = (e.target as SVGElement).dataset.control;
            const c = id ? CONTROL_BY_ID[id] : undefined;
            if (!c) return;
            const arrow = ARROWS[e.key];
            if (arrow) {
              const next = controlToward(c, ...arrow);
              if (next) {
                board.current!.querySelector<SVGElement>(`[data-control="${next.id}"]`)!.focus();
              }
            } else if (e.key === 'Enter' || e.key === ' ') {
              pick(c);
            } else {
              return;
            }
            e.preventDefault();
          }}
        >
          <g
            className="transition-transform duration-350 ease-snap [transform-box:view-box] [transform-origin:0_0] motion-reduce:transition-none"
            style={{
              transform: `scale(${camera.zoom}) translate(${-camera.x}px, ${-camera.y}px)`,
            }}
          >
            <g transform={`translate(${-PANEL.x} ${-PANEL.y})`}>
              <Panel />
              {CONTROLS.map((c) => {
                const isPicked = picked?.id === c.id;
                return (
                  <g
                    key={c.id}
                    data-control={c.id}
                    role="button"
                    aria-label={`${nameOf(c)}, ${whereOf(c)}`}
                    aria-pressed={isPicked}
                    tabIndex={c.id === tabStop ? 0 : -1}
                    transform={`translate(${c.x} ${c.y})`}
                    className="outline-none"
                    onFocus={(e) => e.currentTarget.matches(':focus-visible') && setNear(c.id)}
                    onBlur={() => setNear(null)}
                  >
                    <Drawn c={c} />
                    {isPicked ? (
                      <Ring c={c} tone="picked" />
                    ) : near === c.id ? (
                      <Ring c={c} tone="near" />
                    ) : (
                      shifted && partInfo(c.part).shift && <Ring c={c} tone="shifted" />
                    )}
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
      </div>

      {hint && (
        <div
          className="pointer-events-none absolute z-2 -translate-x-1/2 -translate-y-full rounded-xs border border-hud-tooltip-border bg-hud-tooltip px-[0.4rem] py-[0.15rem] font-mono text-[0.6rem] whitespace-nowrap text-fg-secondary"
          style={{
            left: `clamp(3.5rem, ${(((hint.x - PANEL.x - camera.x) * camera.zoom) / PANEL.w) * 100}%, calc(100% - 3.5rem))`,
            top: `calc(${(((hint.y - (hint.r ?? hint.h! / 2) - PANEL.y - camera.y) * camera.zoom) / PANEL.h) * 100}% - 0.35rem)`,
          }}
        >
          {nameOf(hint)}
        </div>
      )}

      <div className="mt-1 hidden h-6 items-center font-mono text-[0.65rem] text-fg-quaternary max-[500px]:flex">
        {camera.zoom > 1 ? (
          <Button
            variant="ghost"
            size="none"
            onClick={() => setCamera(WHOLE)}
            className="h-full pr-3 text-[rgba(var(--tint),0.85)]"
          >
            ← whole board
          </Button>
        ) : (
          'tap to move in closer'
        )}
      </div>
    </div>
  );
}

// ── What it says ──

function Readout({
  picked,
  mixer,
}: {
  picked: Control | null;
  mixer: React.RefObject<Mixer | null>;
}) {
  const name = useRef<HTMLSpanElement>(null);
  const status = useRef<HTMLSpanElement>(null);

  // The name decodes; the status follows the control as it moves
  useEffect(() => {
    if (!picked) return;
    const text = nameOf(picked);
    const el = name.current!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = still ? () => {} : scramble(el, text, { duration: 420 });
    let frame = requestAnimationFrame(function follow() {
      const now = mixer.current!.status(picked);
      if (status.current!.textContent !== now) status.current!.textContent = now;
      frame = requestAnimationFrame(follow);
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
      el.textContent = text;
    };
  }, [picked, mixer]);

  if (!picked) {
    return (
      <div className={READOUT}>
        <p className="text-[0.8rem] leading-[1.5] text-fg-tertiary">
          Pick any of the {CONTROLS.length} controls. It says what it does, then does it to the two
          tracks above.
        </p>
      </div>
    );
  }

  const { does, use, shift } = partInfo(picked.part);
  return (
    <div className={READOUT}>
      <div className="mb-1 flex items-baseline gap-2 font-mono" aria-hidden="true">
        <span
          key={picked.id}
          ref={name}
          className="text-[0.85rem] font-semibold text-[rgba(var(--tint),0.95)]"
        >
          {nameOf(picked)}
        </span>
        <span className="text-[0.6rem] tracking-[0.06em] text-fg-quaternary uppercase">
          {whereOf(picked)}
        </span>
        <span
          ref={status}
          className="ml-auto text-[0.6rem] tracking-[0.06em] whitespace-nowrap text-fg-tertiary"
        />
      </div>
      <div aria-live="polite">
        <span className="sr-only">{`${nameOf(picked)}, ${whereOf(picked)}. `}</span>
        <p className="text-[0.8rem] leading-[1.45] text-fg-secondary">
          {picked.pad ? padDoes(mixer.current!.padMode(picked.deck!), picked.pad) : does}
        </p>
        {use && <p className="mt-1 text-[0.75rem] leading-[1.45] text-fg-tertiary">{use}</p>}
        {shift && (
          <p className="mt-1 text-[0.75rem] leading-[1.45] text-fg-tertiary">
            <span className="mr-1.5 rounded-xs border border-fg-faint px-1 font-mono text-[0.55rem] tracking-[0.05em]">
              + SHIFT
            </span>
            {shift}
          </p>
        )}
      </div>
    </div>
  );
}

const READOUT =
  'mb-3 min-h-[6.6rem] rounded-lg border bg-overlay px-3 py-2.5 max-[500px]:min-h-[8.4rem]';

function Trainer() {
  const board = useRef<SVGSVGElement>(null);
  const mixer = useRef<Mixer>(null);
  const [picked, setPicked] = useState<Control | null>(null);

  const strips = useCanvas((view) => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mixer.current = createMixer(view, board.current!, still);
    return mixer.current.frame;
  });

  return (
    <>
      <div className="mb-3">
        <div
          className="mb-1 grid grid-cols-[60%_40%] font-mono text-[0.55rem] tracking-[0.06em] text-fg-quaternary uppercase"
          aria-hidden="true"
        >
          <span className="pr-2 text-right">what the room hears</span>
          <span className="pl-2">coming up</span>
        </div>
        <div className="relative rounded-lg border bg-overlay py-1.5">
          <canvas ref={strips} className="block h-[84px] w-full" aria-hidden="true" />
          {[1, 2].map((n) => (
            <span
              key={n}
              className="absolute left-1.5 rounded-xs bg-hud-tooltip px-1 font-mono text-[0.55rem] text-fg-tertiary"
              style={{ top: n === 1 ? 6 : 50 }}
            >
              {n}
            </span>
          ))}
        </div>
      </div>
      <Board
        board={board}
        mixer={mixer}
        picked={picked}
        onPick={(c, press) => {
          if (press) mixer.current!.press(c);
          setPicked(c);
        }}
      />
      <Readout picked={picked} mixer={mixer} />
    </>
  );
}

export function DjTrainerShowcase() {
  return (
    <ShowcaseShell tint={TINT}>
      <ShowcaseHeader name="DJ Trainer" badge="learning" />
      <ShowcaseTagline>What does this knob do?</ShowcaseTagline>
      {/* A phone's card has just said this, and has little room */}
      <ShowcaseText className="max-[500px]:hidden">
        Click any control on a Pioneer DDJ-FLX4 and it tells you what that one does.
      </ShowcaseText>
      <Trainer />
      <ShowcaseFooter>
        <TechStack items={['JavaScript', 'Python', 'CoreML', 'SAM']} className="mb-0" />
        <Badge variant="note" className="max-[500px]:hidden">
          started december 2025
        </Badge>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
