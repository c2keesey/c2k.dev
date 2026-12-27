import { useEffect, useRef, useState } from 'react';

import { MaiaShowcase } from '@/components/showcases/maia';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogPanel, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useView } from '@/hooks/use-view';
import { COMPANY } from '@/lib/company';
import { useChart } from './chart-state';

/** The point, inside its button, px */
const POINT = { x: 14, y: 42 };
/** From the point across to the rule, and so to the card's near edge */
const LEAD = 26;
/** Between the card and the edges of the stage */
const GAP = 10;
const WIDEST = 400;
const NARROWEST = 284;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Beside the point where there is room, over it where there is not. It grows out of the point. */
function unfold(card: HTMLElement, point: Element) {
  const stage = card.offsetParent!.getBoundingClientRect();
  const dot = point.getBoundingClientRect();
  const x = dot.x + dot.width / 2 - stage.x;
  const y = dot.y + dot.height / 2 - stage.y;
  const beside = stage.width - GAP - (x + LEAD);
  const roomy = beside >= NARROWEST;
  const width = Math.min(WIDEST, roomy ? beside : stage.width - 2 * GAP);
  card.style.width = `${width}px`;
  card.style.maxHeight = `${stage.height - 2 * GAP}px`;
  const left = roomy ? x + LEAD : clamp(x - width / 2, GAP, stage.width - GAP - width);
  const top = clamp(y - card.offsetHeight * 0.4, GAP, stage.height - GAP - card.offsetHeight);
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  card.style.transformOrigin = `${x - left}px ${y - top}px`;
}

/**
 * The company, at the office in the Mission: a point, a line, and a name on a short rule.
 * Pressing it opens the full card out of the point, the way projects open on the web.
 */
export function Company() {
  const { layout, setFocus } = useChart();
  const { view } = useView();
  const [open, setOpen] = useState(false);
  const point = useRef<SVGCircleElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [stage, setStage] = useState<HTMLElement | null>(null);

  // Its own swells stay lit while it is open
  useEffect(() => {
    if (!open) return;
    setFocus(COMPANY);
    return () => setFocus(undefined);
  }, [open, setFocus]);

  useEffect(() => {
    if (view === 'web') setOpen(false);
  }, [view]);

  if (!layout) return null;
  return (
    <Dialog modal={false} open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          ref={(el) => {
            button.current = el;
            setStage(el?.closest<HTMLElement>('[data-phase]') ?? null);
          }}
          type="button"
          data-slot="company"
          onPointerEnter={() => setFocus(COMPANY)}
          onPointerLeave={() => !open && setFocus(undefined)}
          style={{ left: layout.office.x - POINT.x, top: layout.office.y - POINT.y }}
          className="group/company pointer-events-auto absolute h-14 w-32 cursor-pointer rounded-lg font-mono outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-cyan"
        >
          <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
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
            style={{ left: POINT.x + LEAD - 2, bottom: 56 - POINT.y + LEAD }}
            className="absolute text-[0.7rem] whitespace-nowrap text-fg-secondary transition-[color,opacity] group-hover/company:text-foreground group-data-[state=open]/company:opacity-0 halo-shore"
          >
            My Company
          </span>
        </button>
      </DialogTrigger>
      {stage && (
        <DialogPanel
          container={stage}
          ref={(el: HTMLDivElement | null) => {
            if (!el || !point.current) return;
            const place = () => point.current && unfold(el, point.current);
            place();
            window.addEventListener('resize', place);
            return () => window.removeEventListener('resize', place);
          }}
          className="z-20 flex flex-col *:mb-0"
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
