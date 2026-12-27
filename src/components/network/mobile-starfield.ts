import { isWarmTheme } from '@/lib/theme';

interface Star {
  x: number;
  y: number;
  size: number;
  alpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
}

/** One star per this many square pixels */
const AREA_PER_STAR = 12_000;

/** Faint twinkling stars behind the card stack. */
export function createStarField(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let w = 0;
  let h = 0;
  let stars: Star[] = [];
  let frame = 0;

  function scatter() {
    stars = Array.from({ length: Math.floor((w * h) / AREA_PER_STAR) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      size: 0.4 + Math.random() * 1.2,
      alpha: 0.01 + Math.random() * 0.025,
      twinkleSpeed: 2.5 + Math.random() * 4,
      twinklePhase: Math.random() * Math.PI * 2,
    }));
  }

  function draw(now: number) {
    ctx.clearRect(0, 0, w, h);
    const rgb = isWarmTheme() ? '34, 112, 156' : '180, 180, 210';
    for (const s of stars) {
      const twinkle = 0.5 + 0.5 * Math.sin((now / 1000) * s.twinkleSpeed + s.twinklePhase);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb}, ${s.alpha * twinkle})`;
      ctx.fill();
    }
  }

  function loop(now: number) {
    draw(now);
    frame = requestAnimationFrame(loop);
  }
  frame = requestAnimationFrame(loop);

  return {
    /** Fit the stack. Cards opening keep the same sky; a new width gets a new one. */
    resize(width: number, height: number) {
      const rescatter = width !== w;
      if (!rescatter && Math.abs(height - h) <= 10) return;
      w = width;
      h = height;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (rescatter) scatter();
      // Resizing clears the canvas, so redraw before this frame paints
      draw(performance.now());
    },
    stop() {
      cancelAnimationFrame(frame);
    },
  };
}
