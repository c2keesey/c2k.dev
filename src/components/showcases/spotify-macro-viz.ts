import type { CanvasView } from '@/hooks/use-canvas';

export type AutomationId = 'flow' | 'classify' | 'daily' | 'save' | 'sync';

type Draw = (time: number) => void;

const GREEN = '30, 215, 96';
const WHITE = '255, 255, 255';
const mono = (px: number) => `${px}px "JetBrains Mono", monospace`;

const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${alpha})`;

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function line(
  ctx: CanvasRenderingContext2D,
  [x1, y1, x2, y2]: [number, number, number, number],
  stroke: string,
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  { size = 10, align = 'center', fill }: { size?: number; align?: CanvasTextAlign; fill: string },
) {
  ctx.font = mono(size);
  ctx.textAlign = align;
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Songs drift up from three playlists into the collection that shares their emoji. */
function flow(view: CanvasView): Draw {
  const { ctx } = view;
  let songs: { x: number; y: number; progress: number; speed: number }[] = [];
  let lastSpawn = 0;

  return (time) => {
    const { w, h } = view;
    const parent = { x: w / 2, y: 14, name: '♪ Jazz Collection' };
    const children = [
      { x: w * 0.15, y: h - 14, name: 'Daily Mix ♪' },
      { x: w * 0.5, y: h - 14, name: 'Favorites ♪' },
      { x: w * 0.85, y: h - 14, name: 'Workout ♪' },
    ];

    for (const c of children) line(ctx, [c.x, c.y, parent.x, parent.y], rgba(GREEN, 0.12));

    if (time - lastSpawn > 600) {
      const { x, y } = children[Math.floor(Math.random() * 3)];
      songs.push({ x, y, progress: 0, speed: 0.008 + Math.random() * 0.006 });
      lastSpawn = time;
    }

    songs = songs.filter((s) => {
      s.progress += s.speed;
      if (s.progress >= 1) return false;
      const x = s.x + (parent.x - s.x) * s.progress;
      const y = s.y + (parent.y - s.y) * s.progress;
      const alpha = Math.sin(s.progress * Math.PI);
      dot(ctx, x, y, 2.5, rgba(GREEN, alpha * 0.9));
      dot(ctx, x, y, 6, rgba(GREEN, alpha * 0.15));
      return true;
    });

    label(ctx, parent.name, parent.x, parent.y + 4, { fill: rgba(GREEN, 0.9) });
    for (const c of children) label(ctx, c.name, c.x, c.y - 2, { fill: rgba(WHITE, 0.5) });
  };
}

const GENRES = [
  { name: 'jazz', color: '255, 180, 50' },
  { name: 'electronic', color: '100, 200, 255' },
  { name: 'rock', color: '255, 100, 100' },
  { name: 'ambient', color: '150, 255, 150' },
  { name: 'hip-hop', color: '255, 150, 255' },
];

/** Songs drop from staging into genre buckets. */
function classify(view: CanvasView): Draw {
  const { ctx } = view;
  let songs: { x: number; y: number; targetX: number; color: string; progress: number }[] = [];
  let lastSpawn = 0;

  return (time) => {
    const { w, h } = view;
    const bucket = w / GENRES.length;

    GENRES.forEach(({ name, color }, i) => {
      label(ctx, name, bucket * i + bucket / 2, h - 6, { size: 9, fill: rgba(color, 0.6) });
      line(ctx, [bucket * i + 4, h - 16, bucket * (i + 1) - 4, h - 16], rgba(color, 0.2));
    });

    if (time - lastSpawn > 800) {
      const i = Math.floor(Math.random() * GENRES.length);
      songs.push({
        x: w / 2,
        y: 10,
        targetX: bucket * i + bucket / 2,
        color: GENRES[i].color,
        progress: 0,
      });
      lastSpawn = time;
    }

    label(ctx, 'staging', w / 2, 10, { size: 9, fill: rgba(WHITE, 0.4) });

    songs = songs.filter((s) => {
      s.progress += 0.012;
      if (s.progress >= 1) return false;
      const x = s.x + (s.targetX - s.x) * Math.min(1, s.progress * 2);
      const y = s.y + (h - 24 - s.y) * s.progress;
      dot(ctx, x, y, 3, rgba(s.color, s.progress < 0.9 ? 0.8 : (1 - s.progress) * 8));
      return true;
    });
  };
}

/** Hearts cross from Liked Songs into today's playlist. */
function daily(view: CanvasView): Draw {
  const { ctx } = view;
  let hearts: { x: number; y: number; progress: number }[] = [];
  let lastSpawn = 0;

  return (time) => {
    const { w, h } = view;
    label(ctx, '♡ Liked Songs', 12, h / 2 + 4, { align: 'left', fill: rgba(GREEN, 0.7) });

    ctx.setLineDash([4, 4]);
    line(ctx, [w * 0.38, h / 2, w * 0.58, h / 2], rgba(GREEN, 0.15));
    ctx.setLineDash([]);

    const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    label(ctx, `Daily ${today}`, w - 12, h / 2 + 4, { align: 'right', fill: rgba(WHITE, 0.5) });

    if (time - lastSpawn > 700) {
      hearts.push({ x: w * 0.38, y: h / 2, progress: 0 });
      lastSpawn = time;
    }

    hearts = hearts.filter((s) => {
      s.progress += 0.015;
      if (s.progress >= 1) return false;
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = rgba(GREEN, Math.sin(s.progress * Math.PI) * 0.8);
      ctx.fillText('♡', s.x + (w * 0.58 - s.x) * s.progress, s.y + 4);
      return true;
    });
  };
}

/** The hotkey "fires" every few seconds and the panel flashes green. */
function save(view: CanvasView): Draw {
  const { ctx } = view;
  let pressed = 0;

  return (time) => {
    const { w, h } = view;
    label(ctx, '⌘ + shift + S', w / 2, h / 2 - 12, {
      fill: rgba(WHITE, Math.sin(time / 1000) * 0.15 + 0.5),
    });

    if (time - pressed > 2500) pressed = time;
    const age = time - pressed;
    if (age < 400) {
      const fade = 1 - age / 400;
      ctx.fillStyle = rgba(GREEN, fade * 0.6);
      ctx.fillRect(0, 0, w, h);
      label(ctx, '✓ saved to library', w / 2, h / 2 + 12, { fill: rgba(GREEN, fade) });
    } else {
      label(ctx, '→ save playing track to library', w / 2, h / 2 + 12, { fill: rgba(WHITE, 0.3) });
    }
  };
}

/** Tracks pass both ways between Spotify and the local folder, mostly down. */
function sync(view: CanvasView): Draw {
  const { ctx } = view;
  let tracks: { from: number; to: number; y: number; progress: number }[] = [];
  let lastSpawn = 0;

  return (time) => {
    const { w, h } = view;
    const [left, right] = [w * 0.28, w * 0.72];
    label(ctx, 'Spotify', 12, h / 2 + 4, { align: 'left', fill: rgba(GREEN, 0.7) });
    label(ctx, '~/Music', w - 12, h / 2 + 4, { align: 'right', fill: rgba(WHITE, 0.5) });
    line(ctx, [left, h / 2, right, h / 2], rgba(GREEN, 0.12));

    if (time - lastSpawn > 500) {
      const down = Math.random() < 0.7;
      tracks.push({ from: down ? left : right, to: down ? right : left, y: h / 2, progress: 0 });
      lastSpawn = time;
    }

    tracks = tracks.filter((t) => {
      t.progress += 0.018;
      if (t.progress >= 1) return false;
      const x = t.from + (t.to - t.from) * t.progress;
      dot(ctx, x, t.y, 2, rgba(GREEN, Math.sin(t.progress * Math.PI) * 0.7));
      return true;
    });
  };
}

const SCENES: Record<AutomationId, (view: CanvasView) => Draw> = {
  flow,
  classify,
  daily,
  save,
  sync,
};

/** Draws whichever automation `current` names, starting it fresh on each change. */
export function automationScenes(view: CanvasView, current: () => AutomationId): Draw {
  let id = current();
  let draw = SCENES[id](view);
  return (time) => {
    if (id !== current()) {
      id = current();
      draw = SCENES[id](view);
    }
    view.ctx.clearRect(0, 0, view.w, view.h);
    draw(time);
  };
}
