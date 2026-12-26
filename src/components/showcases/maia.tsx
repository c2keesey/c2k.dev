import { useRef } from 'react';

import { useCanvas, type CanvasView } from '@/hooks/use-canvas';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

const QUERIES = [
  'show solar potential in Denver...',
  'find parcels > 2 acres near I-70...',
  'map building footprints downtown...',
  'analyze rooftop area for panels...',
];

const POINT_COLORS = ['6, 182, 212', '132, 204, 22', '6, 182, 212'];

interface MapPoint {
  x: number;
  y: number;
  r: number;
  born: number;
  color: string;
  lifespan: number;
}

/** Points surface on a survey grid while a query types itself underneath. */
function mapAnimation(view: CanvasView, typeQuery: (text: string) => void) {
  const { ctx } = view;
  const points: MapPoint[] = [];
  let lastSpawn = 0;
  let frame = 0;

  let query = 0;
  let chars = 0;
  let typing = true;
  let pause = 0;

  function tickQuery() {
    if (pause > 0) {
      pause--;
      return;
    }
    if (typing) {
      chars++;
      if (chars >= QUERIES[query].length) {
        typing = false;
        pause = 40;
      }
    } else {
      chars--;
      if (chars <= 0) {
        typing = true;
        query = (query + 1) % QUERIES.length;
      }
    }
    typeQuery('> ' + QUERIES[query].slice(0, chars));
  }

  return (time: number) => {
    const { w, h } = view;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(6, 182, 212, 0.08)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x < w; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 20) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (time - lastSpawn > 300) {
      points.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 2 + Math.random() * 4,
        born: time,
        color: POINT_COLORS[Math.floor(Math.random() * POINT_COLORS.length)],
        lifespan: 5000 + Math.random() * 4000,
      });
      if (points.length > 30) points.shift();
      lastSpawn = time;
    }

    for (let i = points.length - 1; i >= 0; i--) {
      const p = points[i];
      const age = time - p.born;
      if (age > p.lifespan) {
        points.splice(i, 1);
        continue;
      }

      const fadeIn = Math.min(age / 800, 1);
      const fadeOut = age > p.lifespan - 1500 ? (p.lifespan - age) / 1500 : 1;
      const alpha = fadeIn * fadeOut;
      const breathe = 1 + Math.sin(((age % 2000) / 2000) * Math.PI * 2) * 0.3;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 3 * breathe, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.color}, ${alpha * 0.12})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.color}, ${alpha * 0.8})`;
      ctx.fill();
    }

    frame++;
    if (frame % 3 === 0) tickQuery();
  };
}

export function MaiaShowcase() {
  const query = useRef<HTMLDivElement>(null);
  const canvas = useCanvas((view) =>
    mapAnimation(view, (text) => {
      query.current!.textContent = text;
    }),
  );

  return (
    <ShowcaseShell
      tint="6, 182, 212"
      cardClassName="border-[rgba(6,182,212,0.2)] bg-[rgba(3,42,47,0.65)] text-white warm:border-[rgba(8,145,178,0.2)] warm:bg-[rgba(8,145,178,0.08)] warm:text-foreground"
    >
      <ShowcaseHeader
        name={
          <img src="/MAIA-logo-white.svg" alt="MAIA" className="h-[22px] w-auto warm:brightness-20" />
        }
        badge="Founder"
        badgeClassName="bg-[rgba(6,182,212,0.2)] text-[rgba(6,182,212,0.85)] warm:bg-[rgba(8,145,178,0.12)] warm:text-[rgba(8,145,178,0.9)]"
      />
      <ShowcaseTagline className="warm:text-foreground">AI geospatial platform</ShowcaseTagline>
      <ShowcaseText>
        The interface between a question and a map. You ask in plain English; agents go find the
        parcels and draw them. Site selection, solar analysis, location intelligence.
      </ShowcaseText>

      <div className="mb-3 overflow-hidden rounded-lg border border-[rgba(6,182,212,0.15)] bg-overlay warm:border-[rgba(8,145,178,0.12)] warm:bg-[rgba(8,145,178,0.06)]">
        <canvas ref={canvas} className="block h-[100px] w-full" />
        <div
          ref={query}
          className="min-h-6 border-t border-[rgba(6,182,212,0.12)] px-[0.6rem] py-[0.4rem] font-mono text-[0.7rem] text-[rgba(6,182,212,0.6)]"
        />
      </div>

      <TechStack
        items={['React', 'FastAPI', 'Python', 'Postgres', 'DuckDB', 'Pydantic AI', 'GCP']}
        className="warm:*:bg-[rgba(8,145,178,0.06)]"
      />

      <ShowcaseFooter className="flex-nowrap items-stretch justify-end gap-0">
        <ShowcaseLink
          href="https://maia-analytics.com"
          className="text-cyan hover:text-cyan-hover warm:text-[rgba(8,145,178,0.7)] warm:hover:text-[rgba(8,145,178,1)]"
        >
          maia-analytics.com ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
