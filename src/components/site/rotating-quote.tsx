import { useCallback, useEffect, useRef, useState } from 'react';
import { Shuffle } from 'lucide-react';

import { QUOTES } from '@/data/quotes';
import { useType } from '@/hooks/use-type';
import { idleMarkup, scramble } from '@/lib/scramble';

/** Long enough to read the short ones twice, and more for the long ones, ms */
const stay = (text: string) => Math.max(12_000, text.length * 75);

/** How long the note under a quote stays once it is tapped, ms */
const TELL = 5000;

/** Type size in kilometers at which a quote fills its ground. Only a long one gets there. */
const sizeOf = (text: string) => Math.sqrt(42 / text.length).toFixed(3);

/** Long ones are set closer as well, or they would run out to sea in a small window */
const LONG = 180;

/** Every quote but this one, in any order */
const others = (index: number) =>
  QUOTES.map((_, i) => ({ i, at: Math.random() })).filter(({ i }) => i !== index).sort((a, b) => a.at - b.at).map(({ i }) => i);

/**
 * A quote that changes by itself, or when it is tapped. All of them come by before one does again.
 * The contours run on behind it at full strength, so it is the type that has to stand out.
 */
export function RotatingQuote() {
  const [index, setIndex] = useState(0);
  const { text, author } = QUOTES[index];
  const coming = useRef<number[]>([]);
  /** Whose quotes they are is for whoever is curious enough to tap one, and only for a moment */
  const [taps, setTaps] = useState(0);
  const [told, setTold] = useState(false);

  const next = useCallback(() => {
    if (!coming.current.length) coming.current = others(index);
    setIndex(coming.current.pop()!);
  }, [index]);

  useEffect(() => {
    const timer = setTimeout(next, stay(text));
    return () => clearTimeout(timer);
  }, [next, text]);

  // Each tap starts the moment over
  useEffect(() => {
    if (!taps) return;
    setTold(true);
    const timer = setTimeout(() => setTold(false), TELL);
    return () => clearTimeout(timer);
  }, [taps]);

  return (
    <div className="group/quote relative flex h-full flex-col justify-center font-mono font-medium wrap-anywhere text-fg-secondary">
      <figure>
        <blockquote
          style={{ fontSize: `clamp(0.59rem, calc(var(--km) * ${sizeOf(text)}), 0.75rem)` }}
          className={text.length > LONG ? 'leading-[1.35] tracking-[-0.06em]' : 'leading-[1.6]'}
        >
          <Decoded key={index} text={`// ${text}`} />
        </blockquote>
        <figcaption className="mt-[0.35rem] text-[0.65rem] leading-[1.6] text-fg-tertiary">
          <Decoded key={index} text={`// — ${author}`} />
        </figcaption>
      </figure>
      {/* Its room is kept, so the quote stays where it is when this comes up */}
      <p
        aria-hidden={!told}
        data-told={told}
        className="mt-2 flex h-[1.4em] items-center gap-1.5 text-[0.6rem] leading-[1.4] font-normal whitespace-nowrap text-fg-tertiary opacity-0 transition-[color,opacity] duration-700 data-[told=true]:opacity-100 [@media(hover:hover)]:group-hover/quote:text-fg-secondary"
      >
        {taps > 0 && (
          <>
            <Decoded text="My hand-picked favorite quotes" />
            <Shuffle aria-hidden="true" className="size-2.5 shrink-0 animate-in duration-700 fade-in-0" />
          </>
        )}
      </p>
      <button
        type="button"
        aria-label="Another quote"
        onClick={() => {
          next();
          setTaps((n) => n + 1);
        }}
        className="absolute -inset-2 cursor-pointer rounded-lg outline-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-1 focus-visible:outline-purple"
      />
    </div>
  );
}

function Decoded({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const typed = useType('JetBrains Mono');
  useEffect(() => (typed ? scramble(ref.current!, text, { duration: 1200 }) : undefined), [typed, text]);
  return <span ref={ref} dangerouslySetInnerHTML={{ __html: idleMarkup(text) }} />;
}
