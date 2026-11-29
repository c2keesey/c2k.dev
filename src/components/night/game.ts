import * as React from 'react';
import { NetworkOptimizer } from '@/game/optimizer';
import { EDGES, PROJECTS } from '@/data/projects';
import { night } from './engine';

/**
 * The hidden Network Optimizer, unchanged underneath (same class, same localStorage key,
 * so a save from the old map carries over). Right-click a star or a lit line's label.
 * Upgraded stars burn brighter; upgraded lines carry more light, faster.
 */
export type Popup = { kind: 'node'; id: string; x: number; y: number } | { kind: 'edge'; index: number; x: number; y: number };

export function useOptimizer() {
  const ref = React.useRef<NetworkOptimizer | null>(null);
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const [popup, setPopup] = React.useState<Popup | null>(null);

  React.useEffect(() => {
    const opt = new NetworkOptimizer(
      PROJECTS.map((p) => p.id),
      EDGES.map((e) => ({ fromId: e.from, toId: e.to })),
    );
    ref.current = opt;
    const sync = () => {
      night.levels = Object.fromEntries(Object.entries(opt.state.nodes ?? {}).map(([k, v]) => [k, v.level]));
      force();
    };
    sync();
    const off = opt.onChange(sync);
    let last = performance.now();
    let raf = 0;
    let acc = 0;
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.5);
      last = now;
      if (opt.state.activated) {
        opt.tick(dt);
        acc += dt;
        if (acc > 0.25) {
          acc = 0;
          force();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const save = window.setInterval(() => opt.state.activated && opt.save(), 10_000);
    return () => {
      off();
      cancelAnimationFrame(raf);
      clearInterval(save);
    };
  }, []);

  const opt = ref.current;
  return {
    opt,
    popup,
    setPopup,
    activated: !!opt?.state.activated,
    tp: opt?.state.tp ?? 0,
    totalRate: opt?.getTotalRate() ?? 0,
    edgeLevel: (i: number) => opt?.state.edges[i]?.level ?? 0,
    rate: (id: string) => opt?.getNodeRate(id) ?? 0,
    flow: (i: number) => opt?.getEdgeFlowMultiplier(i) ?? 1,
    density: (i: number) => opt?.getEdgeDensityMultiplier(i) ?? 1,
    open(p: Popup) {
      if (!opt) return;
      if (!opt.state.activated) opt.activate();
      setPopup({ ...p, x: Math.min(p.x, window.innerWidth - 236), y: Math.min(p.y, window.innerHeight - 150) });
    },
  };
}

export type Game = ReturnType<typeof useOptimizer>;
