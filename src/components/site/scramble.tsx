import { createContext, useContext, useLayoutEffect, useRef, type ElementType } from 'react';

import { useType } from '@/hooks/use-type';
import { idleMarkup, scramble, setIdle } from '@/lib/scramble';

/** Whether the panel around a component is on screen, and how often it has been opened. */
export const PanelContext = createContext<{ active: boolean; visits: number }>({
  active: true,
  visits: 1,
});

type ScrambleProps<T extends ElementType> = {
  as?: T;
  text: string;
  delay?: number;
  /** Decode on every visit to the panel, not just the first */
  always?: boolean;
  pace?: number;
  /** What it says is really in. Until then `text` only holds its place. */
  ready?: boolean;
} & Omit<React.ComponentPropsWithoutRef<T>, 'children' | 'as'>;

/** Text that decodes when its panel opens, or once what it says has loaded. */
export function Scramble<T extends ElementType = 'span'>({
  as,
  text,
  delay = 0,
  always = false,
  pace,
  ready = true,
  ...props
}: ScrambleProps<T>) {
  const Tag = (as ?? 'span') as ElementType;
  const ref = useRef<HTMLElement>(null);
  const played = useRef(false);
  const { active, visits } = useContext(PanelContext);
  const on = useType('JetBrains Mono') && ready && active;

  // Before it is painted, or new text would show as dashes for a moment
  useLayoutEffect(() => {
    const el = ref.current!;
    if (!on) {
      if (!played.current) setIdle(el, text);
      return;
    }
    if (played.current && !always) {
      // It may say something else by now
      el.textContent = text;
      return;
    }
    played.current = true;
    const stop = scramble(el, text, { delay, pace });
    return () => {
      stop();
      el.textContent = text;
    };
  }, [on, visits, text, delay, always, pace]);

  return <Tag {...props} ref={ref} dangerouslySetInnerHTML={{ __html: idleMarkup(text) }} />;
}
