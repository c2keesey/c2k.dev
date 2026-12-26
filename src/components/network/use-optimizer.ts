import { useEffect, useReducer, useRef, useState } from 'react';

import { EDGES, PROJECTS } from '@/data/projects';
import { NetworkOptimizer } from '@/game/optimizer';

/**
 * The hidden idle game. Right-click a project or a connection label to wake it.
 * Re-renders the caller on activation and upgrades; the running total changes
 * every frame, so it is written to the `tp` and `rate` elements directly.
 */
export function useOptimizer() {
  const [game, setGame] = useState<NetworkOptimizer | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const tp = useRef<HTMLSpanElement>(null);
  const rate = useRef<HTMLSpanElement>(null);

  // Progress lives in localStorage, so the game exists only in the browser
  useEffect(() => {
    const optimizer = new NetworkOptimizer(
      PROJECTS.map((p) => p.id),
      EDGES.map((e) => ({ fromId: e.from, toId: e.to })),
    );
    setGame(optimizer);
    return optimizer.onChange(refresh);
  }, []);

  const active = game?.state.activated ?? false;
  useEffect(() => {
    if (!game || !active) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      game.tick(Math.min((now - last) / 1000, 0.5));
      last = now;
      tp.current!.textContent = game.state.tp.toFixed(1);
      rate.current!.textContent = game.getTotalRate().toFixed(1);
      frame = requestAnimationFrame(tick);
    });
    const autosave = setInterval(() => game.save(), 10_000);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(autosave);
    };
  }, [game, active]);

  return { game, active, tp, rate };
}
