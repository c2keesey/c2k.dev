/**
 * What the page opens under: the whole map in glyphs, the sea in the colors of the swell and the
 * land in gray, so the coast is there from the first paint. Each part of it decodes into what is
 * really there once that has loaded, the way all type on the site does (lib/scramble.ts).
 *
 * The page runs `coverMap` itself, before it is first painted, so it is written into the HTML and
 * can use nothing from outside. The map tells it what has loaded through `window.cover`.
 */
export interface Cover {
  /** The hills, the lakes and the names of places are on the page */
  land: () => void;
  /**
   * The commits are on their way in. `time` is when they get to a place on the map, and `front`
   * how far they have come, both as shares of their trip.
   */
  sea: (time: (x: number, y: number) => number, front: () => number) => void;
  /** Take all of it away at once */
  end: () => void;
}

declare global {
  interface Window {
    cover?: Cover;
  }
}

export function coverMap() {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-slot=cover]')!;
  const port = canvas.closest<HTMLElement>('[data-layer=water]')!;
  const sheet = port.firstElementChild as HTMLElement;
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GLYPHS = '0123456789abcdefABCDEF~!@#$%^&*()+=_';
  /** Size of a cell, px, and how often glyphs change, ms */
  const [WIDE, TALL, PACE] = [8, 14, 55];
  /** How long the land takes to decode, ms */
  const LAND = 1000;
  /** How far ahead of the swells the sea starts to turn, and how far behind them it has, as shares of their trip */
  const [AHEAD, BEHIND] = [0.16, 0.08];
  /** Should the scripts never come, the coast is there anyway, ms */
  const GIVE_UP = 15_000;
  const any = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

  // ── Type that is waiting for its own part ──
  // It is in glyphs as well, and now and then one of them lights up
  const IDLE = ':is(.scramble-idle, .scramble-stand[data-idle]):not([data-layer=web] *)';
  const lit: { el: HTMLElement; until: number }[] = [];
  const turn = (el: HTMLElement) => {
    if (el.dataset.idle) el.dataset.idle = any();
    else el.textContent = any();
  };
  const murmur = (now: number) => {
    for (let i = lit.length - 1; i >= 0; i--) {
      if (now < lit[i].until) continue;
      delete lit[i].el.dataset.lit;
      lit.splice(i, 1);
    }
    const idle = document.querySelectorAll<HTMLElement>(IDLE);
    const some = () => idle[Math.floor(Math.random() * idle.length)];
    for (let n = idle.length * 0.05; n > Math.random(); n--) turn(some());
    for (let n = idle.length * 0.012; n > Math.random(); n--) {
      const el = some();
      el.dataset.lit = '';
      lit.push({ el, until: now + 90 + Math.random() * 260 });
    }
    return idle.length;
  };

  // ── The grid ──
  const [w, h] = [port.clientWidth, port.clientHeight];
  const [left, top] = [port.scrollLeft, port.scrollTop];
  const dpr = Math.min(2, devicePixelRatio || 1);
  const ctx = canvas.getContext('2d')!;
  const cols = Math.ceil(w / WIDE);
  const rows = Math.ceil(h / TALL);
  const size = cols * rows;
  // A link to the projects opens on them, and has nothing to do with the map
  if (root.dataset.view === 'web' || !w) return;

  /** Cells by what they are waiting for */
  const isLand = new Uint8Array(size);
  /** Behind type of the page's own */
  const isQuiet = new Uint8Array(size);
  const isGone = new Uint8Array(size);
  /** When each goes: ms on the land, a share of the trip at sea */
  const leaves = new Float32Array(size).fill(Infinity);
  /** When a glyph that has lit up goes out again */
  const until = new Float64Array(size);
  /** Each changes at its own moment, or thousands would be drawn in one frame and none in the next, ms */
  const beat = Float32Array.from({ length: size }, () => Math.random() * PACE);
  let remaining = size;

  let inks: { back: string; idle: string; lit: string }[][] = [];
  const mixInks = () => {
    const style = getComputedStyle(root);
    const token = (name: string) => {
      ctx.fillStyle = style.getPropertyValue(`--${name}`).trim();
      const hex = parseInt(String(ctx.fillStyle).slice(1), 16);
      return [hex >> 16, (hex >> 8) & 255, hex & 255];
    };
    const css = (c: number[], alpha = 1) => `rgba(${c.map(Math.round).join()},${alpha})`;
    const between = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
    const light = root.dataset.theme === 'warm';
    const [far, mid, near] = ['far', 'mid', 'near'].map((name) => token(`swell-${name}`));
    const blend = (share: number) => (share < 0.6 ? between(far, mid, share / 0.6) : between(mid, near, (share - 0.6) / 0.4));
    const [sea, land, text] = ['background', 'chart-land', 'text'].map(token);
    inks = Array.from({ length: rows }, (_, r) => {
      const at = blend((r + 0.5) / rows);
      return [
        { back: css(sea), idle: css(at, light ? 0.5 : 0.4), lit: css(at) },
        { back: css(land), idle: css(text, light ? 0.3 : 0.17), lit: css(mid) },
      ];
    });
  };

  const draw = (i: number, ink: 'idle' | 'lit' | null) => {
    const [c, r] = [i % cols, Math.floor(i / cols)];
    const [x0, y0] = [Math.round(c * WIDE * dpr), Math.round(r * TALL * dpr)];
    const [x1, y1] = [Math.round((c + 1) * WIDE * dpr), Math.round((r + 1) * TALL * dpr)];
    if (!ink) return ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    const inked = inks[r][isLand[i]];
    ctx.fillStyle = inked.back;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (isQuiet[i]) return;
    ctx.fillStyle = inked[ink];
    ctx.fillText(any(), (x0 + x1) / 2, (y0 + y1) / 2);
  };

  root.dataset.covered = '';
  const idle = document.querySelectorAll<HTMLElement>(IDLE);
  canvas.style.cssText = `display:block;left:${left}px;top:${top}px;width:${w}px;height:${h}px`;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  mixInks();

  // The coast is in the page already: draw it as small as the grid, and see what is land
  const small = document.createElement('canvas');
  [small.width, small.height] = [cols, rows];
  const pen = small.getContext('2d', { willReadFrequently: true })!;
  const coast = document.getElementById('coast') as unknown as SVGPathElement;
  const [west, south] = ['--west', '--south'].map((side) => Number(sheet.style.getPropertyValue(side)));
  const east = Number(sheet.style.getPropertyValue('--east'));
  const scale = sheet.offsetHeight / ((east - west) * 100);
  // Ground to grid: east is down the page and north is across it
  pen.setTransform(0, scale / TALL, scale / WIDE, 0, (-south * 100 * scale - left) / WIDE, (-west * 100 * scale - top) / TALL);
  pen.fill(new Path2D(coast.getAttribute('d')!), 'evenodd');
  const pixels = pen.getImageData(0, 0, cols, rows).data;
  for (let i = 0; i < size; i++) isLand[i] = pixels[i * 4 + 3] > 127 ? 1 : 0;

  const corner = port.getBoundingClientRect();
  /** Whether what holds some type can be seen. The legend of a small window is folded away. */
  const seen = new Map<Element, boolean>();
  for (const el of idle) {
    const holder = el.parentElement!;
    if (!seen.has(holder)) seen.set(holder, getComputedStyle(holder).visibility !== 'hidden');
    if (!seen.get(holder)) continue;
    const box = el.getBoundingClientRect();
    const [x0, x1] = [box.x - corner.x - 2, box.right - corner.x + 2];
    const [y0, y1] = [box.y - corner.y + 1, box.bottom - corner.y - 1];
    for (let r = Math.max(0, Math.floor(y0 / TALL)); r < rows && r * TALL < y1; r++)
      for (let c = Math.max(0, Math.floor(x0 / WIDE)); c < cols && c * WIDE < x1; c++) isQuiet[r * cols + c] = 1;
  }
  idle.forEach(turn);

  ctx.font = `${11 * dpr}px Menlo, Consolas, 'DejaVu Sans Mono', monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < size; i++) draw(i, 'idle');

  // ── Turning over ──
  let landed = 0;
  let front: (() => number) | null = null;
  const end = () => {
    remaining = 0;
    canvas.style.display = 'none';
    canvas.width = canvas.height = 0;
  };
  const began = performance.now();
  let before = began;
  let murmured = 0;
  let waiting = 0;
  const step = (now: number) => {
    const come = front?.() ?? -Infinity;
    for (let i = 0; i < size && remaining; i++) {
      if (isGone[i]) continue;
      const since = isLand[i] ? (landed ? now - landed : -Infinity) : come;
      if (since >= leaves[i] || since === Infinity) {
        isGone[i] = 1;
        remaining--;
        draw(i, null);
      } else if (Math.floor((now + beat[i]) / PACE) === Math.floor((before + beat[i]) / PACE)) continue;
      else if (since > leaves[i] - (isLand[i] ? 420 : AHEAD)) draw(i, 'lit');
      else if (still) continue;
      else if (until[i] ? now > until[i] : Math.random() < 0.035) {
        until[i] = 0;
        draw(i, 'idle');
      } else if (!until[i] && Math.random() < 0.006) {
        until[i] = now + 90 + Math.random() * 260;
        draw(i, 'lit');
      }
    }
    before = now;
    if (still) waiting = remaining;
    else if (now - murmured >= PACE) {
      murmured = now;
      waiting = murmur(now);
    }
    const late = now - began > GIVE_UP;
    if (!remaining || late) end();
    if (late || (!remaining && !waiting)) delete root.dataset.covered;
    else requestAnimationFrame(step);
  };

  const theme = new MutationObserver(() => {
    if (!remaining) return theme.disconnect();
    mixInks();
    for (let i = 0; i < size; i++) if (!isGone[i]) draw(i, 'idle');
  });
  theme.observe(root, { attributeFilter: ['data-theme'] });
  addEventListener('resize', () => remaining && end(), { once: true });

  window.cover = {
    land() {
      if (landed) return;
      landed = performance.now();
      // From left to right, near enough, like a line of type
      for (let i = 0; i < size; i++)
        if (isLand[i]) leaves[i] = still ? 0 : LAND * (0.3 + 0.3 * ((i % cols) / cols) + 0.4 * Math.random());
    },
    sea(time, come) {
      if (!remaining) return;
      for (let i = 0; i < size; i++) {
        if (isLand[i]) continue;
        const t = time(left + ((i % cols) + 0.5) * WIDE, top + (Math.floor(i / cols) + 0.5) * TALL);
        // They take their time about the Bay, and it does not wait for them
        leaves[i] = (t < 1 ? Math.max(0, t) : 1 + 0.12 * Math.min(1, t - 1)) + BEHIND * Math.random();
      }
      front = come;
    },
    end,
  };
  requestAnimationFrame(step);
}
