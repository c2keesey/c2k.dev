import { useEffect, type RefObject } from 'react';

import { BOUNDS } from './frame';

/** Pixels the pointer has to move before a press counts as a drag */
const SLACK = 4;
/** Seconds the map takes to lose about two thirds of its speed after it is let go */
const GLIDE = 0.28;

/** What a press belongs to, rather than to the map under it */
const OWN = 'a, button, input, [role=dialog]';

/**
 * As the map opens: how far the name is from the left, px, and how far past the beach it shows,
 * km. Up to 1072px the map is as small as it gets, and the quote needs the room on the right.
 */
const INSET = { narrow: 10, wide: 30 };
const ASHORE = { narrow: 12.6, wide: 11.2 };

/**
 * Moves the map about. Fingers and trackpads scroll it already; this adds dragging with a
 * mouse, picks where it opens, and holds its middle still when the window changes size.
 */
export function usePan(map: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const sheet = map.current!;
    const port = sheet.closest<HTMLElement>('[data-layer=water]')!;
    const stop = new AbortController();
    const listen = <K extends keyof HTMLElementEventMap>(
      on: HTMLElement | Window, type: K, handler: (e: HTMLElementEventMap[K]) => void,
    ) => on.addEventListener(type, handler as EventListener, { signal: stop.signal });

    // ── Where it is ──
    const km = sheet.offsetHeight / (BOUNDS.east - BOUNDS.west);
    const name = sheet.querySelector<HTMLElement>('[data-chart-part=name]')!;
    const wide = port.clientWidth;
    port.scrollLeft = name.offsetLeft - (wide < 1072 ? INSET.narrow : INSET.wide);
    port.scrollTop = ((wide < 768 ? ASHORE.narrow : ASHORE.wide) - BOUNDS.west) * km - port.clientHeight;

    /** The middle of the view, as shares of the map */
    let middle = [0.5, 0.5];
    let width = sheet.offsetWidth;
    const note = () => {
      if (sheet.offsetWidth !== width) return; // resized, and about to be put right
      middle = [
        (port.scrollLeft + port.clientWidth / 2) / sheet.offsetWidth,
        (port.scrollTop + port.clientHeight / 2) / sheet.offsetHeight,
      ];
    };
    note();
    listen(port, 'scroll', note);
    const observer = new ResizeObserver(() => {
      if (!port.clientWidth) return;
      width = sheet.offsetWidth;
      port.scrollLeft = middle[0] * sheet.offsetWidth - port.clientWidth / 2;
      port.scrollTop = middle[1] * sheet.offsetHeight - port.clientHeight / 2;
    });
    observer.observe(port);
    observer.observe(sheet);

    // ── Dragging ──
    let from: { x: number; y: number; left: number; top: number } | null = null;
    let moving = false;
    let speed = [0, 0];
    let last = { x: 0, y: 0, at: 0 };
    let raf = 0;
    const glide = (before: number) => {
      raf = requestAnimationFrame((now) => {
        const dt = Math.min(0.05, (now - before) / 1000);
        port.scrollBy(-speed[0] * dt, -speed[1] * dt);
        speed = speed.map((v) => v * Math.exp(-dt / GLIDE));
        if (Math.hypot(...speed) > 12) glide(now);
      });
    };
    listen(port, 'pointerdown', (e) => {
      cancelAnimationFrame(raf);
      if (e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest(OWN)) return;
      from = { x: e.clientX, y: e.clientY, left: port.scrollLeft, top: port.scrollTop };
      last = { x: e.clientX, y: e.clientY, at: performance.now() };
      speed = [0, 0];
    });
    listen(window, 'pointermove', (e) => {
      if (!from) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      if (!moving && Math.hypot(dx, dy) < SLACK) return;
      moving = true;
      port.dataset.dragging = 'true';
      port.scrollLeft = from.left - dx;
      port.scrollTop = from.top - dy;
      const now = performance.now();
      const dt = Math.max(1, now - last.at) / 1000;
      const mix = Math.min(1, dt / 0.05);
      speed = [
        speed[0] + ((e.clientX - last.x) / dt - speed[0]) * mix,
        speed[1] + ((e.clientY - last.y) / dt - speed[1]) * mix,
      ];
      last = { x: e.clientX, y: e.clientY, at: now };
    });
    const release = () => {
      if (moving && performance.now() - last.at < 80) glide(performance.now());
      from = null;
      moving = false;
      delete port.dataset.dragging;
    };
    listen(window, 'pointerup', release);
    listen(window, 'pointercancel', release);

    return () => {
      stop.abort();
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [map]);
}
