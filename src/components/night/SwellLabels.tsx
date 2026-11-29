import * as React from 'react';
import { ROUTES } from '@/components/system';
import { PROJECTS } from '@/data/projects';
import { night } from './engine';
import { useFrame } from './hooks';

/** the biggest, nearest sets of swells are named on the water, as on the beach */
export function SwellLabels() {
  const ref = React.useRef<HTMLDivElement>(null);
  const kids = React.useRef<HTMLSpanElement[]>([]);
  useFrame((f) => {
    const box = ref.current;
    if (!box) return;
    const show = f.tilt < 0.3 && !(f.mobile && f.p > 0.8);
    box.style.opacity = show ? String(1 - f.tilt / 0.3) : '0';
    if (!show) return;
    const TRAVEL = 7 * 86_400_000;
    const ago = (ms: number) =>
      ms < 3_600_000 ? `${Math.max(1, Math.floor(ms / 60_000))}m` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)}h` : `${Math.floor(ms / 86_400_000)}d`;
    const span = f.shore - f.hor;
    const labels: { y: number; text: string; score: number; col: string }[] = [];
    for (const p of night.pushes) {
      const age = f.T - Date.parse(p.at);
      if (age < 0 || age > TRAVEL) continue;
      const prog = age / TRAVEL;
      const y = f.hor + span * prog ** 1.6;
      const d = (y - f.hor) / (f.H - f.hor);
      const c = p.commits;
      const proj = PROJECTS.find((x) => x.repo === p.repo);
      labels.push({
        y,
        score: (c ?? 0.5) * (0.3 + d),
        col: p.private || !proj ? 'var(--muted-foreground)' : ROUTES[proj.route].stroke,
        text: `${p.private ? 'private' : p.repo}${c != null && c > 1 ? ` ×${c}` : ''} ${ago(age)}`,
      });
    }
    labels.sort((a, b) => b.score - a.score);
    const placed: number[] = [];
    let k = 0;
    const max = f.mobile ? 2 : f.p > 0.9 ? 3 : 4;
    for (const l of labels) {
      if (k >= max) break;
      if (l.y - f.hor < 22 || l.y > f.H - 70 || placed.some((y) => Math.abs(y - l.y) < 18)) continue;
      placed.push(l.y);
      let el = kids.current[k];
      if (!el) {
        el = document.createElement('span');
        el.className = 'chrome absolute right-5 whitespace-nowrap';
        box.appendChild(el);
        kids.current[k] = el;
      }
      el.style.display = '';
      el.style.top = `${(l.y - 16).toFixed(0)}px`;
      el.style.color = l.col;
      if (el.textContent !== l.text) el.textContent = l.text;
      k++;
    }
    for (let i = k; i < kids.current.length; i++) kids.current[i].style.display = 'none';
  });
  return <div ref={ref} className="pointer-events-none fixed inset-0 -z-[5]" aria-hidden="true" />;
}

