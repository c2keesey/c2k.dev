import { useEffect, useRef, useState } from 'react';

import { MaiaShowcase } from '@/components/showcases/maia';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogPanel, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useView } from '@/hooks/use-view';
import { COMPANY } from '@/lib/company';
import { useChart } from './chart-state';
import { at } from './frame';
import { OFFICE } from './places';

/** The point, inside its button, px. On a phone the name runs the other way, to stay in view. */
const POINT = { x: 14, y: 42 };
/** From the point across to the rule, and so to the card's near edge */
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
 * The company, at the office in the Mission: a point, a line, and a name on a short rule.
 * Pressing it opens the full card out of the point, the way projects open on the web.
 */
export function Company() {
  const { setFocus } = useChart();
  const { view } = useView();
  const [open, setOpen] = useState(false);
  const point = useRef<SVGCircleElement>(null);
  const [sheet, setSheet] = useState<HTMLElement | null>(null);

  // Its own swells stay lit while it is open
  useEffect(() => {
    if (!open) return;
    setFocus(COMPANY);
    return () => setFocus(undefined);
  }, [open, setFocus]);

  useEffect(() => {
    if (view === 'web') setOpen(false);
  }, [view]);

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
          data-slot="company"
          onPointerEnter={() => setFocus(COMPANY)}
          onPointerLeave={() => !open && setFocus(undefined)}
          style={{ ...at(OFFICE[0] / 100, OFFICE[1] / 100), marginTop: -POINT.y }}
          className="group/company pointer-events-auto on-map -ml-3.5 h-14 w-32 max-md:-ml-[114px] cursor-pointer rounded-lg font-mono outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-cyan"
        >
          <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible max-md:-scale-x-100">
            <g transform={`translate(${POINT.x} ${POINT.y})`}>
              <path
                d={`M0 0L${LEAD - 4} ${4 - LEAD}H${LEAD + 78}`}
                fill="none"
                stroke="var(--chart-coast)"
                className="transition-[stroke] group-hover/company:stroke-foreground"
              />
              <circle r="6" fill="var(--chart-land)" stroke="var(--cyan)" strokeOpacity="0.5" className="origin-center [transform-box:fill-box] transition-[scale] duration-200 ease-snap group-hover/company:scale-130" />
              <circle ref={point} r="2.5" fill="var(--cyan)" />
            </g>
          </svg>
          <span
            style={{ bottom: 56 - POINT.y + LEAD }}
            className="absolute left-[38px] text-[0.7rem] max-md:right-[38px] max-md:left-auto whitespace-nowrap text-fg-secondary transition-[color,opacity] group-hover/company:text-foreground group-data-[state=open]/company:opacity-0 halo-land"
          >
            My Company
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
          <DialogTitle className="sr-only">{COMPANY}</DialogTitle>
          <DialogClose asChild>
            <Button
              variant="outline"
              size="none"
              aria-label="Close"
              title="Close (Esc)"
              className="absolute -top-2 -right-2 z-1 grid size-6 place-items-center rounded-full bg-background focus-visible:outline-2 focus-visible:outline-primary"
            >
              <svg className="block size-2.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </Button>
          </DialogClose>
          <div className="min-h-0 overflow-y-auto rounded-2xl bg-(--chart-land) *:mb-0 [scrollbar-color:var(--text-ghost)_transparent] [scrollbar-width:thin]">
            <MaiaShowcase />
          </div>
        </DialogPanel>
      )}
    </Dialog>
  );
}
