import { useEffect, useRef, useState } from 'react';

import { QUOTES } from '@/data/quotes';
import { scramble } from '@/lib/scramble';

/** Long enough to read the short ones twice, and more for the long ones, ms */
const stay = (text: string) => Math.max(12_000, text.length * 75);

/** Type size in kilometers. A longer quote is set smaller, so each covers the same ground. */
const sizeOf = (text: string) => Math.min(0.64, Math.sqrt(44 / text.length));

/** A quote at a time, lettered on the map like the name of a place */
export function RotatingQuote() {
  const [index, setIndex] = useState(0);
  const { text, author } = QUOTES[index];

  useEffect(() => {
    const timer = setTimeout(() => setIndex((index + 1) % QUOTES.length), stay(text));
    return () => clearTimeout(timer);
  }, [index, text]);

  return (
    <figure className="flex h-full flex-col items-center justify-center text-center font-map text-fg-secondary">
      <blockquote
        style={{ fontSize: `clamp(0.6875rem, calc(var(--km) * ${sizeOf(text).toFixed(3)}), 1.75rem)` }}
        className="leading-[1.28] text-balance italic"
      >
        <Decoded key={index} text={`“${text}”`} />
      </blockquote>
      <figcaption className="mt-[0.5em] text-[0.8125rem] whitespace-nowrap text-fg-tertiary">
        <Decoded key={index} text={author} />
      </figcaption>
    </figure>
  );
}

function Decoded({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => scramble(ref.current!, text, { duration: 1200, steady: true }), [text]);
  return <span ref={ref}>{text}</span>;
}
