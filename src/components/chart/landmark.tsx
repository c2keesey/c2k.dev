import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogPanel, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Scramble } from '@/components/site/scramble';
import { useType } from '@/hooks/use-type';
import { useView } from '@/hooks/use-view';
import { idleMarkup, scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { useChart } from './chart-state';
import { at } from './frame';

/** The point, inside its button, px */
const POINT = { x: 14, y: 53.5 };
/** From the point across and up to the rule */
const RISE = 19;
/** From the point across to the card's near edge */
const LEAD = 26;
/** Between the card and the edges of the window */
const GAP = 10;
const WIDEST = 400;
const NARROWEST = 284;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * Beside the point where there is room, over it where there is not. It grows out of the point,
 * and belongs to the map, so it goes along when the map is dragged.
 */
function unfold(card: HTMLElement, point: Element) {
  const port = card.closest('[data-layer=water]')!;
  const map = card.offsetParent!.getBoundingClientRect();
  const dot = point.getBoundingClientRect();
  const x = dot.x + dot.width / 2 - map.x;
  const y = dot.y + dot.height / 2 - map.y;
  const near = { x: port.scrollLeft + GAP, y: port.scrollTop + GAP };
  const far = { x: port.scrollLeft + port.clientWidth - GAP, y: port.scrollTop + port.clientHeight - GAP };
  const beside = far.x - (x + LEAD);
  const roomy = beside >= NARROWEST;
  const width = Math.min(WIDEST, roomy ? beside : far.x - near.x);
  card.style.width = `${width}px`;
  card.style.maxHeight = `${far.y - near.y}px`;
  const left = roomy ? x + LEAD : clamp(x - width / 2, near.x, far.x - width);
  const top = clamp(y - card.offsetHeight * 0.4, near.y, far.y - card.offsetHeight);
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  card.style.transformOrigin = `${x - left}px ${y - top}px`;
}

/**
 * A place of mine on the map: a point, a line, and a rule with its symbol and name on it.
 * Pressing it opens a card out of the point, the way projects open on the web.
 */
export function Landmark({
  slot,
  place: [e, n],
  name,
  note,
  hint,
  symbol,
  className,
  swells,
  children,
}: {
  slot: string;
  /** On the ground, from `places.ts` */
  place: [number, number];
  name: string;
  /** What it is to me, under the name */
  note: string;
  /** What there is to do in the card. The note turns into this when it is pointed at. */
  hint: string;
  /** An svg of one from `symbols.tsx`, which stands on the rule */
  symbol: ReactNode;
  /** Colors the point and the symbol */
  className: string;
  /** Whose swells stay lit while it is pointed at or open */
  swells?: string;
  /** The card */
  children: ReactNode;
}) {
  const { setFocus } = useChart();
  const { view } = useView();
  const [open, setOpen] = useState(false);
  const point = useRef<SVGCircleElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const stop = useRef<() => void>(undefined);
  const typed = useType('JetBrains Mono');
  const [sheet, setSheet] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || !swells) return;
    setFocus(swells);
    return () => setFocus(undefined);
  }, [open, swells, setFocus]);

  useEffect(() => {
    if (view === 'web') setOpen(false);
  }, [view]);

  useEffect(() => {
    if (typed) stop.current = scramble(line.current!, note, { delay: 120 });
    return () => stop.current?.();
  }, [typed, note]);

  const near = (on: boolean) => {
    if (!typed) return;
    if (swells && (on || !open)) setFocus(on ? swells : undefined);
    stop.current?.();
    stop.current = scramble(line.current!, on ? hint : note, { duration: 420 });
  };

  return (
    <Dialog
      modal={false}
      open={open}
      onOpenChange={(next) => {
        setSheet(point.current!.closest<HTMLElement>('[data-sheet]'));
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          data-slot={slot}
          data-landmark
          aria-label={`${name}: ${note}`}
          onPointerEnter={(e) => e.pointerType !== 'touch' && near(true)}
          onPointerLeave={(e) => e.pointerType !== 'touch' && near(false)}
          style={{
            ...at(e / 100, n / 100),
            marginLeft: -POINT.x,
            marginTop: -POINT.y,
            paddingLeft: POINT.x + RISE,
          }}
          className={cn(
            'group/landmark pointer-events-auto on-map flex h-[66px] flex-col cursor-pointer rounded-lg pr-2 text-left font-mono whitespace-nowrap outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-current',
            className,
          )}
        >
          <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
            <g data-ready={typed} className="resolves" transform={`translate(${POINT.x} ${POINT.y})`}>
              <path
                d={`M0 0L${RISE} ${-RISE}`}
                fill="none"
                stroke="var(--chart-coast)"
                className="transition-[stroke] group-hover/landmark:stroke-foreground"
              />
              <circle r="6" fill="var(--chart-land)" stroke="currentColor" strokeOpacity="0.5" className="origin-center [transform-box:fill-box] transition-[scale] duration-200 ease-snap group-hover/landmark:scale-130" />
              <circle ref={point} r="2.5" fill="currentColor" />
            </g>
          </svg>
          <span className="block transition-opacity group-data-[state=open]/landmark:opacity-0">
            <span
              style={{ height: POINT.y - RISE + 0.5 }}
              className={cn(
                'flex items-end gap-1.5 border-b pr-1.5 pl-0.5 transition-[border-color] group-hover/landmark:border-foreground',
                typed ? 'border-(--chart-coast)' : 'border-transparent',
              )}
            >
              <span data-ready={typed} className="resolves origin-bottom transition-[scale] duration-300 ease-snap *:block group-hover/landmark:scale-115">
                {symbol}
              </span>
              <span className="pb-[3px] text-[0.75rem] leading-none text-foreground"><Scramble text={name} /></span>
            </span>
            <span
              ref={line}
              dangerouslySetInnerHTML={{ __html: idleMarkup(note) }}
              className="block pt-1 pl-0.5 text-[0.65rem] leading-[1.2] text-fg-tertiary transition-colors group-hover/landmark:text-foreground"
            />
          </span>
        </button>
      </DialogTrigger>
      {sheet && (
        <DialogPanel
          container={sheet}
          ref={(el: HTMLDivElement | null) => {
            if (!el || !point.current) return;
            const place = () => point.current && unfold(el, point.current);
            place();
            window.addEventListener('resize', place);
            return () => window.removeEventListener('resize', place);
          }}
          className="pointer-events-auto z-20 flex cursor-default flex-col *:mb-0"
        >
          <DialogTitle className="sr-only">{name}</DialogTitle>
          <DialogClose asChild>
            <Button
              variant="outline"
              size="none"
              aria-label={`Close ${name}`}
              title="Close (Esc)"
              className="absolute -top-2 -right-2 z-1 grid size-6 place-items-center rounded-full bg-background focus-visible:outline-2 focus-visible:outline-primary"
            >
              <svg className="block size-2.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </Button>
          </DialogClose>
          <div className="min-h-0 overflow-y-auto rounded-2xl bg-(--chart-land) *:mb-0 [scrollbar-color:var(--text-ghost)_transparent] [scrollbar-width:thin]">
            {children}
          </div>
        </DialogPanel>
      )}
    </Dialog>
  );
}
