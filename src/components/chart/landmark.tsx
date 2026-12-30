import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogPanel, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useView } from '@/hooks/use-view';
import { scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { useChart } from './chart-state';
import { at } from './frame';

/** Where the symbol stands, inside its button, px */
const FOOT = { x: 20, y: 52 };
/** From there across to the card's near edge */
const LEAD = 26;
/** Between the symbol and its name */
const SPACE = 7;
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
 * A place of mine on the map: its symbol, standing on the spot, and its name on a short rule.
 * Pressing it opens a card out of the symbol, the way projects open on the web.
 */
export function Landmark({
  slot,
  place: [e, n],
  name,
  note,
  hint,
  symbol,
  reach,
  lift = 0,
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
  /** From `symbols.tsx` */
  symbol: ReactNode;
  /** Half the width of the symbol, px */
  reach: number;
  /** How far the name is raised beside a tall one, px */
  lift?: number;
  /** Colors the symbol */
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
  const [sheet, setSheet] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || !swells) return;
    setFocus(swells);
    return () => setFocus(undefined);
  }, [open, swells, setFocus]);

  useEffect(() => {
    if (view === 'web') setOpen(false);
  }, [view]);

  const near = (on: boolean) => {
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
          aria-label={`${name}: ${note}`}
          onPointerEnter={(e) => e.pointerType !== 'touch' && near(true)}
          onPointerLeave={(e) => e.pointerType !== 'touch' && near(false)}
          style={{
            ...at(e / 100, n / 100),
            marginLeft: -FOOT.x,
            marginTop: -FOOT.y,
            paddingLeft: FOOT.x + reach + SPACE,
          }}
          className={cn(
            'group/landmark pointer-events-auto on-map flex h-[60px] cursor-pointer flex-col justify-end rounded-lg pr-3 pb-1.5 text-left whitespace-nowrap outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-current',
            className,
          )}
        >
          <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
            <g transform={`translate(${FOOT.x} ${FOOT.y})`}>
              <circle ref={point} r="1" cy="-10" fill="none" />
              <g className="transition-[scale] duration-300 ease-snap group-hover/landmark:scale-112 group-active/landmark:scale-100">
                {/* Clears the contours from around it */}
                <g className="stroke-(--chart-land) stroke-[5] text-(--chart-land) [stroke-linejoin:round]">{symbol}</g>
                {symbol}
              </g>
            </g>
          </svg>
          <span style={{ marginBottom: lift }} className="flex flex-col transition-opacity group-data-[state=open]/landmark:opacity-0">
            <span className="border-b border-(--chart-coast) pb-px font-map text-[1.0625rem] leading-[1.2] text-foreground transition-[border-color] group-hover/landmark:border-foreground halo-land">
              {name}
            </span>
            <span ref={line} className="pt-0.5 font-mono text-[0.65rem] leading-[1.3] text-fg-tertiary transition-colors group-hover/landmark:text-foreground halo-land">
              {note}
            </span>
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
