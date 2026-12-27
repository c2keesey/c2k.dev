import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pause, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useCanvas, type CanvasView } from '@/hooks/use-canvas';
import { scramble, setIdle } from '@/lib/scramble';
import type { StepLoop } from './step-loop';

// Parts for showcases that play by themselves on a StepLoop. Colors come from
// CSS variables on the shell, "r, g, b", so they follow the theme; `--ink` is
// the plain one.

export const stillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useStepLoop<S extends { seconds: number }>(loop: StepLoop<S>) {
  return useSyncExternalStore(loop.subscribe, loop.getSnapshot, loop.getSnapshot);
}

/** Runs the loop's clock and draws each frame with the theme's current colors. */
export function useDemoCanvas<I extends string>(
  loop: { tick: (seconds: number) => void },
  inkNames: readonly I[],
  setup: (view: CanvasView, still: boolean) => (seconds: number, inks: Record<I, string>) => void,
) {
  return useCanvas((view, el) => {
    const readInks = () => {
      const css = getComputedStyle(el);
      return Object.fromEntries(
        inkNames.map((name) => [name, css.getPropertyValue(`--${name}`).trim()]),
      ) as Record<I, string>;
    };
    const draw = setup(view, stillness());
    let inks = readInks();
    const theme = new MutationObserver(() => (inks = readInks()));
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    let last: number | undefined;
    return {
      draw: (time) => {
        // A long gap means the page was in the background
        const seconds = Math.min((time - (last ?? time)) / 1000, 0.1);
        last = time;
        loop.tick(seconds);
        draw(seconds, inks);
      },
      cleanup: () => theme.disconnect(),
    };
  });
}

export function PauseToggle({ paused, onClick }: { paused: boolean; onClick: () => void }) {
  const Icon = paused ? Play : Pause;
  return (
    <Button
      variant="ghost"
      size="none"
      type="button"
      onClick={onClick}
      aria-label={paused ? 'Resume demo' : 'Pause demo'}
      className="grid size-[1.9rem] shrink-0 place-items-center rounded-full border border-[rgba(var(--ink),0.2)] text-fg-tertiary transition-[background,color] hover:bg-[rgba(var(--ink),0.08)] hover:text-fg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--tint))]"
    >
      <Icon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

/** Text that decodes whenever it changes. */
export function Decoded({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // The text is written by the decode, so React leaves the span empty
  useEffect(() => {
    const el = ref.current!;
    if (stillness()) {
      el.textContent = text;
      return;
    }
    setIdle(el, text);
    return scramble(el, text, { duration: 700 });
  }, [text]);
  return <span ref={ref} className={className} />;
}
