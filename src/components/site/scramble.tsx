import { createContext, useContext, useEffect, useRef, type ElementType } from 'react';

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
} & Omit<React.ComponentPropsWithoutRef<T>, 'children' | 'as'>;

/** Text that decodes when its panel opens. */
export function Scramble<T extends ElementType = 'span'>({
  as,
  text,
  delay = 0,
  always = false,
  pace,
  ...props
}: ScrambleProps<T>) {
  const Tag = (as ?? 'span') as ElementType;
  const ref = useRef<HTMLElement>(null);
  const played = useRef(false);
  const { active, visits } = useContext(PanelContext);

  useEffect(() => {
    const el = ref.current!;
    if (!active) {
      if (!played.current) setIdle(el, text);
      return;
    }
    if (played.current && !always) return;
    played.current = true;
    const stop = scramble(el, text, { delay, pace });
    return () => {
      stop();
      el.textContent = text;
    };
  }, [active, visits, text, delay, always, pace]);

  return <Tag {...props} ref={ref} dangerouslySetInnerHTML={{ __html: idleMarkup(text) }} />;
}
