import { useEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { LOOKS, type Look } from './rotating-quote';

/**
 * For Chris to choose how the quote reads over the contours. Only there when the address ends in
 * `?quotes`, and it goes once he has chosen, along with the looks he did not.
 */
export function QuotePicker({ quote, look, onLook, onNext }: {
  quote: RefObject<HTMLElement | null>;
  look: Look;
  onLook: (look: Look) => void;
  onNext: () => void;
}) {
  const [asked, setAsked] = useState(false);
  useEffect(() => setAsked(new URLSearchParams(location.search).has('quotes')), []);

  // A phone opens with the quote off to the right
  const show = () => {
    const el = quote.current!;
    const port = el.closest<HTMLElement>('[data-layer=water]')!;
    const [box, view] = [el.getBoundingClientRect(), port.getBoundingClientRect()];
    port.scrollBy({
      left: box.x + box.width / 2 - view.x - view.width / 2,
      top: box.y + box.height / 2 - view.y - view.height / 2,
      behavior: 'smooth',
    });
  };

  if (!asked) return null;
  const button =
    'cursor-pointer rounded-full px-3 py-2 text-fg-tertiary aria-pressed:bg-foreground aria-pressed:text-background focus-visible:outline-1 focus-visible:outline-purple';
  return createPortal(
    <div role="group" aria-label="How the quote looks" className="fixed bottom-14 left-1/2 z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-popover-border bg-popover p-1 font-mono text-[0.72rem] whitespace-nowrap">
      {(Object.keys(LOOKS) as Look[]).map((id) => (
        <button key={id} type="button" aria-pressed={id === look} onClick={() => (onLook(id), show())} className={button}>
          {LOOKS[id].name}
        </button>
      ))}
      <button type="button" onClick={() => (onNext(), show())} className={`${button} border-l border-popover-border`}>
        Next quote
      </button>
    </div>,
    document.body,
  );
}
