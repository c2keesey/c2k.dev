import { useRef } from 'react';

import { SHOWCASES } from '@/components/showcases';
import { FEATURED } from '@/components/showcases/featured';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { Project } from '@/data/projects';

const ZOOM = 1.1;

/**
 * Start centered, then hold that top edge so the card grows downward, never
 * re-centers. `--top` also caps the height, so a card that grows stops short of
 * the window's bottom edge and scrolls from there.
 */
function pinTop(el: HTMLDivElement | null) {
  if (!el) return;
  const pin = () => {
    el.style.removeProperty('--top');
    const room = window.innerHeight - el.offsetHeight * ZOOM;
    el.style.setProperty('--top', `${Math.max(0, room / 2 / ZOOM)}px`);
  };
  pin();
  window.addEventListener('resize', pin);
  return () => window.removeEventListener('resize', pin);
}

/** Full showcase for one project, over the blurred map. */
export function FocusDialog({
  project,
  onClose,
  onClosed,
}: {
  project: Project | null;
  onClose: () => void;
  /** After the fade out */
  onClosed: () => void;
}) {
  // Keep the last showcase on screen while the dialog fades out
  const last = useRef(project);
  if (project) last.current = project;
  const scroller = useRef<HTMLDivElement>(null);
  const shown = last.current;
  const Showcase = shown && SHOWCASES[shown.id];

  return (
    <Dialog open={project !== null} onOpenChange={(open) => !open && onClose()}>
      {shown && Showcase && (
        <DialogContent
          ref={pinTop}
          onOpenAutoFocus={(e) => {
            // The scroll area, so arrow keys and Page Down work straight away
            e.preventDefault();
            scroller.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            onClosed();
          }}
          data-featured={FEATURED.has(shown.id)}
          className="z-1 mt-(--top) flex max-h-[min(85vh,calc(100vh/1.1-var(--top,0px)-2.95vh))] w-[92%] max-w-[640px] flex-col data-[featured=true]:max-w-[720px] [zoom:1.1]"
        >
          <DialogTitle className="sr-only">{shown.name}</DialogTitle>
          {/* Beside the card and outside its scroll area, so it is never clipped or scrolled away */}
          <DialogClose asChild>
            <Button
              variant="outline"
              size="none"
              aria-label={`Close ${shown.name}`}
              title="Close (Esc)"
              className="absolute top-0 left-full ml-3 grid size-8 place-items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <svg
                className="block size-3.5"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              >
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </Button>
          </DialogClose>
          <div
            ref={scroller}
            data-slot="dialog-scroll"
            tabIndex={-1}
            className="min-h-0 overflow-y-auto outline-none [scrollbar-color:var(--text-ghost)_transparent] [scrollbar-width:thin]"
          >
            <Showcase />
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}
