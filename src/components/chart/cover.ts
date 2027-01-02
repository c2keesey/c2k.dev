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
  const IDLE = '–';
  /** Size of a cell, px, and how often glyphs change, ms */
  const [WIDE, TALL, PACE] = [9, 16, 55];
  /** How long the land takes to decode, ms */
  const LAND = 1100;
  /** How far ahead of the swells the sea starts to turn, and how far behind them it has, as shares of their trip */
  const [AHEAD, BEHIND] = [0.14, 0.08];
  /** Should the scripts never come, the coast is there anyway, ms */
  const GIVE_UP = 15_000;

  // ── Type everywhere else that is waiting for its own part keeps turning over as well ──
  const turned: { el: HTMLElement; until: number }[] = [];
  const murmur = (now: number) => {
    for (let i = turned.length - 1; i >= 0; i--) {
      const { el, until } = turned[i];
      if (now < until) continue;
      if (el.dataset.glyph) {
        delete el.dataset.glyph;
        el.dataset.idle = IDLE;
      } else {
        el.className = 'scramble-idle';
        el.textContent = IDLE;
      }
      turned.splice(i, 1);
    }
    const idle = document.querySelectorAll<HTMLElement>('.scramble-idle, .scramble-stand[data-idle]');
    for (let n = idle.length * 0.035; n > Math.random(); n--) {
      const el = idle[Math.floor(Math.random() * idle.length)];
      const glyph = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      if (el.dataset.idle) {
        delete el.dataset.idle;
        el.dataset.glyph = glyph;
      } else if (el.className === 'scramble-idle') {
        el.className = 'scramble-glyph';
        el.textContent = glyph;
      } else continue;
      turned.push({ el, until: now + 90 + Math.random() * 200 });
    }
    return idle.length + turned.length;
  };

  // ── The grid ──
  const [w, h] = [port.clientWidth, port.clientHeight];
  const [left, top] = [port.scrollLeft, port.scrollTop];
  const dpr = Math.min(2, devicePixelRatio || 1);
  const ctx = canvas.getContext('2d')!;
  const cols = Math.ceil(w / WIDE);
  const rows = Math.ceil(h / TALL);
  const size = cols * rows;
  const covered = root.dataset.view !== 'web' && w > 0;

  /** Cells by what they are waiting for */
  const isLand = new Uint8Array(size);
  /** Behind something that has type of its own */
  const isQuiet = new Uint8Array(size);
  /** 0 gone, 1 waiting, 2 turning */
  const state = new Uint8Array(size).fill(1);
  /** When each goes: ms on the land, a share of the trip at sea */
  const leaves = new Float32Array(size).fill(Infinity);
  /** When a glyph goes back to being a dash */
  const until = new Float64Array(size);
  let remaining = covered ? size : 0;

  let inks: { back: string; idle: string; glyph: string }[][] = [];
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
        { back: css(sea), idle: css(at, light ? 0.5 : 0.42), glyph: css(at) },
        { back: css(land), idle: css(text, light ? 0.26 : 0.15), glyph: css(mid) },
      ];
    });
  };

  const draw = (i: number, glyph: string) => {
    const [c, r] = [i % cols, Math.floor(i / cols)];
    const [x0, y0] = [Math.round(c * WIDE * dpr), Math.round(r * TALL * dpr)];
    const [x1, y1] = [Math.round((c + 1) * WIDE * dpr), Math.round((r + 1) * TALL * dpr)];
    const ink = inks[r][isLand[i]];
    if (!glyph) return ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = ink.back;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (isQuiet[i]) return;
    ctx.fillStyle = glyph === IDLE ? ink.idle : ink.glyph;
    ctx.fillText(glyph, (x0 + x1) / 2, (y0 + y1) / 2);
  };
  const spin = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

  if (covered) {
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
    for (const el of port.querySelectorAll('[data-chart-block] > *, [data-chart-print], [data-landmark], [data-slot=web-mark]')) {
      const box = el.getBoundingClientRect();
      if (!box.width) continue;
      const from = [Math.floor((box.x - corner.x - 4) / WIDE), Math.floor((box.y - corner.y - 3) / TALL)];
      const to = [Math.floor((box.right - corner.x + 4) / WIDE), Math.floor((box.bottom - corner.y + 3) / TALL)];
      for (let r = Math.max(0, from[1]); r <= Math.min(rows - 1, to[1]); r++)
        for (let c = Math.max(0, from[0]); c <= Math.min(cols - 1, to[0]); c++) isQuiet[r * cols + c] = 1;
    }

    ctx.font = `${11 * dpr}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < size; i++) draw(i, IDLE);
  }

  // ── Turning over ──
  let landed = 0;
  let front: (() => number) | null = null;
  const clear = (i: number) => {
    if (state[i]) remaining--;
    state[i] = 0;
    draw(i, '');
  };
  const end = () => {
    remaining = 0;
    canvas.style.display = 'none';
    canvas.width = canvas.height = 0;
  };
  const began = performance.now();
  let drawn = 0;
  const step = (now: number) => {
    const waiting = still ? 0 : now - drawn > PACE ? murmur(now) : 1;
    if (now - drawn > PACE && remaining) {
      drawn = now;
      const come = front?.() ?? -Infinity;
      for (let i = 0; i < size; i++) {
        if (!state[i]) continue;
        const since = isLand[i] ? (landed ? now - landed : -Infinity) : come;
        const ahead = isLand[i] ? 380 : AHEAD;
        if (since >= leaves[i] || since === Infinity) clear(i);
        else if (since > leaves[i] - ahead) {
          state[i] = 2;
          draw(i, spin());
        } else if (until[i] && now > until[i]) {
          until[i] = 0;
          draw(i, IDLE);
        } else if (!still && !until[i] && Math.random() < 0.012) {
          until[i] = now + 90 + Math.random() * 260;
          draw(i, spin());
        }
      }
      if (!remaining || now - began > GIVE_UP) end();
    } else if (now - drawn > PACE) drawn = now;
    if (remaining || (waiting && now - began < GIVE_UP)) requestAnimationFrame(step);
  };

  const theme = new MutationObserver(() => {
    if (!remaining) return theme.disconnect();
    mixInks();
    for (let i = 0; i < size; i++) if (state[i]) draw(i, IDLE);
  });
  theme.observe(root, { attributeFilter: ['data-theme'] });
  addEventListener('resize', () => remaining && end(), { once: true });

  window.cover = {
    land() {
      if (landed) return;
      landed = performance.now();
      // From left to right, near enough, like a line of type
      for (let i = 0; i < size; i++)
        if (isLand[i]) leaves[i] = still ? 0 : LAND * (0.25 + 0.3 * ((i % cols) / cols) + 0.45 * Math.random());
    },
    sea(time, come) {
      if (!remaining) return;
      for (let i = 0; i < size; i++) {
        if (isLand[i]) continue;
        const t = time(left + ((i % cols) + 0.5) * WIDE, top + (Math.floor(i / cols) + 0.5) * TALL);
        leaves[i] = Math.max(0, t) + BEHIND * Math.random();
      }
      front = come;
    },
    end,
  };
  requestAnimationFrame(step);
}
