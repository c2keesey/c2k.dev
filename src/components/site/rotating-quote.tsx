import { useEffect, useRef } from 'react';

import { QUOTES } from '@/data/quotes';
import { scramble } from '@/lib/scramble';

const INTERVAL = 12_000;

const textLine = (i: number) => `// ${QUOTES[i].text}`;
const authorLine = (i: number) => `// — ${QUOTES[i].author}`;

export function RotatingQuote() {
  const text = useRef<HTMLSpanElement>(null);
  const author = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let index = 0;
    let stops: (() => void)[] = [];
    const play = () => {
      stops.forEach((stop) => stop());
      stops = [
        scramble(text.current!, textLine(index), { duration: 1200 }),
        scramble(author.current!, authorLine(index), { duration: 1200 }),
      ];
    };
    play();
    const timer = setInterval(() => {
      index = (index + 1) % QUOTES.length;
      play();
    }, INTERVAL);
    return () => {
      clearInterval(timer);
      stops.forEach((stop) => stop());
    };
  }, []);

  return (
    <div className="mt-3 pt-2 opacity-80">
      {/* Invisible copies overlap the live quote, so the longest one reserves its
          wrapped height at every width and nothing shifts on rotation. The live one
          marks where it ends, and the lines around the page close in on it. */}
      <div className="grid items-start font-mono text-[0.75rem] leading-[1.6] wrap-anywhere text-fg-quaternary *:min-w-0 *:[grid-area:1/1]">
        <div data-opening-end>
          <span ref={text}>{textLine(0)}</span>
          <div ref={author} className="mt-[0.35rem] text-[0.65rem] text-fg-faint">
            {authorLine(0)}
          </div>
        </div>
        {QUOTES.map((quote, i) => (
          <div
            key={quote.author}
            aria-hidden="true"
            className="pointer-events-none invisible select-none"
          >
            {textLine(i)}
            <div className="mt-[0.35rem] text-[0.65rem]">{authorLine(i)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
