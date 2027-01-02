import { useEffect, useRef, useState } from 'react';

import { useChart } from '@/components/chart/chart-state';
import { QUOTES } from '@/data/quotes';
import { idleMarkup, scramble } from '@/lib/scramble';

/** Long enough to read the short ones twice, and more for the long ones, ms */
const stay = (text: string) => Math.max(12_000, text.length * 75);

/** Type size in kilometers at which a quote fills its ground. Only a long one gets there. */
const sizeOf = (text: string) => Math.sqrt(42 / text.length).toFixed(3);

/** Long ones are set closer as well, or they would run out to sea in a small window */
const LONG = 180;

export function RotatingQuote() {
  const [index, setIndex] = useState(0);
  const { text, author } = QUOTES[index];

  useEffect(() => {
    const timer = setTimeout(() => setIndex((index + 1) % QUOTES.length), stay(text));
    return () => clearTimeout(timer);
  }, [index, text]);

  return (
    <figure className="flex h-full flex-col justify-center font-mono wrap-anywhere text-fg-quaternary opacity-80 warm:opacity-100">
      <blockquote
        style={{ fontSize: `clamp(0.59rem, calc(var(--km) * ${sizeOf(text)}), 0.75rem)` }}
        className={text.length > LONG ? 'leading-[1.35] tracking-[-0.06em]' : 'leading-[1.6]'}
      >
        <Decoded key={index} text={`// ${text}`} />
      </blockquote>
      <figcaption className="mt-[0.35rem] text-[0.65rem] leading-[1.6] text-fg-faint">
        <Decoded key={index} text={`// — ${author}`} />
      </figcaption>
    </figure>
  );
}

function Decoded({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { revealed } = useChart();
  useEffect(() => (revealed ? scramble(ref.current!, text, { duration: 1200 }) : undefined), [revealed, text]);
  return <span ref={ref} dangerouslySetInnerHTML={{ __html: idleMarkup(text) }} />;
}
