import { within, type Rect } from '@/components/chart/frame';
import type { Line } from '@/components/chart/trace';
import { laneOf } from '@/components/network/mobile-connections';
import { EDGES, PROJECTS, SMALL, type Project } from '@/data/projects';
import { COMPANY } from '@/lib/company';
import { CARDS, CARD_EDGES } from '@/lib/mobile-network';
import { inkOf, parseRgb, type Rgb } from '@/lib/network';
import { isWarmTheme } from '@/lib/theme';
import type { Plan, WebEdge, WebNode } from './crossing';
import { DOT } from './web-mark';

/** The map's own breakpoint: below it the web is a stack of cards */
const isMap = () => window.matchMedia('(min-width: 1024px)').matches;

const BY_ID = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));

const colorOf = (p: Project) => parseRgb(isWarmTheme() ? inkOf(p) : p.color);

const share = (p: Project): [number, number] => [p.x / 100, p.y / 100];

/** Names a project's commits arrive under */
function repos(p: Project): string[] {
  if (p.id === 'maia') return [COMPANY];
  if (p.id === 'c2k') return ['c2k.dev'];
  if (p.id === 'dotfiles') return ['dotfiles', ...linked(p)];
  return p.id === 'small' ? SMALL.flatMap(linked) : linked(p);
}

const linked = ({ link }: Pick<Project, 'link'>) =>
  link?.startsWith('https://github.com/') ? [link.split('/').pop()!] : [];

function token(name: string): Rgb {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const hex = parseInt(ctx.fillStyle.slice(1), 16);
  return [hex >> 16, (hex >> 8) & 255, hex & 255];
}

/** Where an element sits in a layer, in stage pixels */
function onStage(layer: HTMLElement, el: HTMLElement): Rect {
  const { x, y, w, h } = within(layer, el);
  return { x: x - layer.scrollLeft, y: y - layer.scrollTop, w, h };
}

/** How far inside the stage home has to be to count as in view, px */
const EDGE = 70;
const slideTo = (at: number, size: number) => Math.max(EDGE, Math.min(size - EDGE, at)) - at;

/** Find where everything is and has to go. `water` and `web` both cover the stage. */
export function drawPlan(
  water: HTMLElement,
  web: HTMLElement,
  trace: (view: Rect) => Line[],
): Plan {
  const { clientWidth: w, clientHeight: h } = water;
  const node = (p: Project, to: [number, number]): WebNode => ({
    id: p.id, at: share(p), to, color: colorOf(p), size: DOT,
  });
  const edge = (from: Project, to: Project, a: [number, number], b: [number, number]): WebEdge => ({
    a: { at: share(from), to: a },
    b: { at: share(to), to: b },
    from: colorOf(from),
    to: colorOf(to),
    repos: [...repos(from), ...repos(to)],
  });
  const onMap = (p: Project): [number, number] => [(p.x / 100) * w, (p.y / 100) * h];

  let nodes: WebNode[];
  let edges: WebEdge[];
  if (isMap()) {
    nodes = PROJECTS.map((p) => node(p, onMap(p)));
    edges = EDGES.map(({ from, to }) =>
      edge(BY_ID[from], BY_ID[to], onMap(BY_ID[from]), onMap(BY_ID[to])),
    );
  } else {
    const cards = [...web.querySelectorAll<HTMLElement>('[data-slot=project-card]')];
    const at = Object.fromEntries(cards.map((el) => [el.dataset.project!, onStage(web, el)]));
    const stack = onStage(web, cards[0].parentElement!);
    nodes = CARDS.map((p) => node(p, [at[p.id].x + 16, at[p.id].y + 21]));
    edges = CARD_EDGES.map(({ from, to }, i) => {
      const x = stack.x + laneOf(i, stack.w);
      const [a, b] = [at[from], at[to]];
      const down = a.y < b.y;
      return edge(BY_ID[from], BY_ID[to], [x, down ? a.y + a.h : a.y], [x, down ? b.y : b.y + b.h]);
    });
  }

  // As it is seen, swollen under the pointer or not
  const stage = water.getBoundingClientRect();
  const box = water.querySelector('[data-slot=web-picture]')!.getBoundingClientRect();
  const mark = { x: box.x - stage.x, y: box.y - stage.y, w: box.width, h: box.height };
  const [dx, dy] = [slideTo(mark.x + mark.w / 2, w), slideTo(mark.y + mark.h / 2, h)];
  // Every line in view, or about to slide into it
  const traced = trace({
    x: water.scrollLeft - Math.max(0, dx),
    y: water.scrollTop - Math.max(0, dy),
    w: w + Math.abs(dx),
    h: h + Math.abs(dy),
  });
  return {
    w,
    h,
    mark,
    slide: [dx, dy],
    nodes,
    edges,
    lines: traced.map((line) => ({
      ...line,
      points: line.points.map((v, i) => v - (i % 2 ? water.scrollTop : water.scrollLeft)),
    })),
    ink: { far: token('--swell-far'), mid: token('--swell-mid'), near: token('--swell-near') },
  };
}
