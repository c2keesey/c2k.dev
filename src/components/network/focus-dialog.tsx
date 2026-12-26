import { useRef } from 'react';

import { SHOWCASES } from '@/components/showcases';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { Project } from '@/data/projects';

const ZOOM = 1.1;

/** Start centered, then hold that top edge so the card grows downward, never re-centers. */
function pinTop(el: HTMLDivElement | null) {
  if (!el) return;
  const room = window.innerHeight - el.offsetHeight * ZOOM;
  el.style.marginTop = `${Math.max(0, room / 2 / ZOOM)}px`;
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
  const shown = last.current;
  const Showcase = shown && SHOWCASES[shown.id];

  return (
    <Dialog open={project !== null} onOpenChange={(open) => !open && onClose()}>
      {shown && Showcase && (
        <DialogContent
          ref={pinTop}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            onClosed();
          }}
          className="z-1 max-h-[85vh] w-[92%] max-w-[640px] overflow-y-auto [scrollbar-color:var(--text-ghost)_transparent] [scrollbar-width:thin] [zoom:1.1]"
        >
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="none"
              aria-label="Close"
              className="absolute -top-8 right-0 z-10 px-2 py-1 text-[1rem] text-fg-quaternary transition-colors duration-150 hover:text-fg-secondary"
            >
              ✕
            </Button>
          </DialogClose>
          <DialogTitle className="sr-only">{shown.name}</DialogTitle>
          <Showcase />
        </DialogContent>
      )}
    </Dialog>
  );
}
