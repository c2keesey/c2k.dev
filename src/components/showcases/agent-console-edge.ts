import { toInk } from '@/lib/network';
import { FLARE, PHONE, STAGES, type Tower } from './agent-console-flights';
import { onPaper, type Edge, type EdgeArt } from './featured-edge';

// The card's edge is a second, wider orbit. Each request's light goes around it at the same angle
// as its moon goes around the planet, and where it comes down beside the phone the edge flares.

/** The light behind a request, px */
const TAIL = 260;

const ease = (t: number) => 1 - (1 - Math.min(1, t)) ** 3;

export function outerOrbit(edge: Edge, shell: Element, tower: Tower): EdgeArt {
  let tint = '';
  const color = (rgb: string, paper: boolean) => (paper ? toInk(rgb) : rgb);
  let stations: number[] = [];
  let phone = 0;

  return {
    place() {
      stations = STAGES.map(({ angle }) => edge.toward(angle));
      phone = edge.toward(PHONE);
    },
    draw(seconds, fresh) {
      const was = tower.version;
      tower.tick(seconds);
      if (!fresh && was === tower.version) return;
      if (fresh) tint = getComputedStyle(shell).getPropertyValue('--tint').trim();

      const paper = onPaper();
      const { ctx } = edge;
      ctx.clearRect(0, 0, edge.w, edge.h);
      const size = Math.min(1, edge.length / 2400);

      edge.stroke(0, edge.length, () => [`rgba(${tint}, ${paper ? 0.42 : 0.26})`, 1]);

      const moons = tower.flights.flatMap((flight) => {
        const { angle, opacity } = tower.place(flight);
        return opacity > 0
          ? [{ s: edge.toward(angle), rgb: color(flight.request.color, paper), opacity, stage: flight.stage }]
          : [];
      });

      // A station for each stage, lit while a request is in it
      stations.forEach((s, stage) => {
        const { x, y } = edge.at(s);
        const here = moons.find((moon) => moon.stage === stage);
        ctx.beginPath();
        ctx.arc(x, y, here ? 3.5 : 2.5, 0, Math.PI * 2);
        ctx.fillStyle = here ? `rgb(${here.rgb})` : `rgba(${tint}, ${paper ? 0.7 : 0.5})`;
        ctx.fill();
      });

      for (const { s, rgb, opacity } of moons) {
        const tail = TAIL * size;
        if (!paper) edge.glow(s, rgb, 90 * size, 0.34 * opacity);
        edge.stroke(s - tail, s, (at) => {
          const near = Math.max(0, 1 - (s - at) / tail);
          return [`rgba(${rgb}, ${(near * near * opacity).toFixed(3)})`, 1 + near * 2.2];
        });
        const { x, y } = edge.at(s);
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fillStyle = paper ? `rgba(${rgb}, ${opacity})` : `rgba(255, 255, 255, ${opacity})`;
        ctx.fill();
      }

      // It runs out both ways from where the request came down
      for (const { age, color: raw } of tower.flares) {
        const rgb = color(raw, paper);
        const t = age / FLARE;
        const reach = (60 + 620 * ease(t * 1.15)) * size;
        const left = (1 - t) ** 1.5;
        edge.glow(phone, rgb, (120 + 120 * ease(t)) * size, left * (paper ? 0.1 : 0.5));
        edge.stroke(phone - reach, phone + reach, (at) => {
          const near = Math.abs(at - phone) / reach;
          // Brightest at its two fronts once it is under way
          const front = Math.exp(-(((near - 0.86) / 0.13) ** 2)) * Math.min(1, t * 5);
          const alpha = left * Math.max((1 - near) * (1 - t), front * 0.9);
          return [`rgba(${rgb}, ${alpha.toFixed(3)})`, 1.5 + 2.5 * alpha];
        });
      }
    },
  };
}
