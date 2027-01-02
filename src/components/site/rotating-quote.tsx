import { useEffect, useRef, useState } from 'react';

import { QUOTES } from '@/data/quotes';
import { idleMarkup, scramble } from '@/lib/scramble';
import { cn } from '@/lib/utils';
import { QuotePicker } from './quote-picker';

/** Long enough to read the short ones twice, and more for the long ones, ms */
const stay = (text: string) => Math.max(12_000, text.length * 75);

/** Type size in kilometers at which a quote fills its ground. Only a long one gets there. */
const sizeOf = (text: string) => Math.sqrt(42 / text.length).toFixed(3);

/** Long ones are set closer as well, or they would run out to sea in a small window */
const LONG = 180;

/**
 * Ways for it to be read over the contours, which are never faded or blurred around it: `ink` leaves
 * them alone, and the other two lay something with an edge on top of them. `words` and `author` go on
 * the text itself, so a background there follows each line.
 */
export const LOOKS = {
  before: {
    name: 'Now',
    figure: 'text-fg-quaternary opacity-80 warm:opacity-100',
    words: '',
    author: 'text-fg-faint',
  },
  ink: {
    name: 'Ink',
    figure: 'font-medium text-fg-secondary',
    words: '',
    author: 'text-fg-tertiary',
  },
  tape: {
    name: 'Tape',
    figure: 'text-fg-secondary',
    // What the tags on the map are made of
    words: 'box-decoration-clone bg-popover px-1.5 py-[0.13em]',
    author: 'box-decoration-clone bg-popover px-1.5 py-[0.13em] text-fg-tertiary',
  },
  note: {
    name: 'Note',
    figure: 'h-fit! border border-(--chart-coast) bg-(--chart-land) px-3 py-2.5 text-fg-secondary',
    words: '',
    author: 'text-fg-tertiary',
  },
};
export type Look = keyof typeof LOOKS;
const PICK: Look = 'ink';

export function RotatingQuote() {
  const [look, setLook] = useState<Look>(PICK);
  const figure = useRef<HTMLElement>(null);
  const looks = LOOKS[look];
  const [index, setIndex] = useState(0);
  const { text, author } = QUOTES[index];

  useEffect(() => {
    const timer = setTimeout(() => setIndex((index + 1) % QUOTES.length), stay(text));
    return () => clearTimeout(timer);
  }, [index, text]);

  return (
    <figure ref={figure} className={cn('flex h-full flex-col justify-center font-mono wrap-anywhere', looks.figure)}>
      <blockquote
        style={{ fontSize: `clamp(0.59rem, calc(var(--km) * ${sizeOf(text)}), 0.75rem)` }}
        className={text.length > LONG ? 'leading-[1.35] tracking-[-0.06em]' : 'leading-[1.6]'}
      >
        <Decoded key={index} text={`// ${text}`} className={cn(looks.words, text.length > LONG && 'py-0')} />
      </blockquote>
      <figcaption className="mt-[0.35rem] text-[0.65rem] leading-[1.6]">
        <Decoded key={index} text={`// — ${author}`} className={looks.author} />
      </figcaption>
      <QuotePicker quote={figure} look={look} onLook={setLook} onNext={() => setIndex((index + 1) % QUOTES.length)} />
    </figure>
  );
}

function Decoded({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => scramble(ref.current!, text, { duration: 1200 }), [text]);
  return <span ref={ref} className={className} dangerouslySetInnerHTML={{ __html: idleMarkup(text) }} />;
}
