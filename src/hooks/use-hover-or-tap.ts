import { useRef, useState, type PointerEvent } from 'react';

/**
 * One item out of a list lit at a time: by hover with a mouse, by tap on touch.
 * `last` stays on the most recent item so its text can fade out with it.
 */
export function useHoverOrTap() {
  const [active, setActive] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  // Touch browsers fire mouse events after a tap; those must not count as hover
  const touch = useRef(false);

  const light = (i: number | null) => {
    setActive(i);
    if (i !== null) setLast(i);
  };

  const bind = (i: number) => ({
    'data-active': active === i,
    onPointerDown: (e: PointerEvent) => {
      touch.current = e.pointerType === 'touch';
    },
    onMouseEnter: () => {
      if (!touch.current) light(i);
    },
    onMouseLeave: () => {
      if (!touch.current) light(null);
    },
    onClick: () => light(active === i ? null : i),
  });

  return { active, last, bind };
}
