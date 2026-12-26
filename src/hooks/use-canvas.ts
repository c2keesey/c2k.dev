import { useEffect, useRef } from 'react';

export interface CanvasView {
  ctx: CanvasRenderingContext2D;
  /** Size in CSS pixels; updated in place when the element resizes */
  w: number;
  h: number;
}

/**
 * Run a canvas animation while the element is mounted. `setup` gets a view
 * scaled for the display's pixel density and returns the function that draws
 * each frame, or `{ draw, cleanup }` if it holds timers or listeners.
 */
export function useCanvas(
  setup: (
    view: CanvasView,
    canvas: HTMLCanvasElement,
  ) => ((time: number) => void) | { draw: (time: number) => void; cleanup: () => void },
) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const view: CanvasView = { ctx: canvas.getContext('2d')!, w: 0, h: 0 };

    const resize = () => {
      const { offsetWidth: w, offsetHeight: h } = canvas;
      if (w === 0 || h === 0 || (w === view.w && h === view.h)) return;
      const dpr = window.devicePixelRatio || 1;
      view.w = w;
      view.h = h;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      view.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const result = setup(view, canvas);
    const { draw, cleanup } =
      typeof result === 'function' ? { draw: result, cleanup: undefined } : result;

    let frame = requestAnimationFrame(function loop(time) {
      draw(time);
      frame = requestAnimationFrame(loop);
    });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      cleanup?.();
    };
    // The animation is fixed for the life of the canvas; it reads live values
    // through refs.
  }, []);

  return ref;
}
