import type { Line } from '@/components/chart/trace';
import { laneOf } from '@/components/network/mobile-connections';
import { EDGES, PROJECTS, type Project } from '@/data/projects';
import { COMPANY } from '@/lib/company';
import { CARDS, CARD_EDGES } from '@/lib/mobile-network';
import { parseRgb, type Rgb } from '@/lib/network';
import type { Plan, WebEdge, WebNode } from './crossing';
import { dotSize } from './web-mark';

/** The map's own breakpoint: below it the web is a stack of cards */
const isMap = () => window.matchMedia('(min-width: 1024px)').matches;

const BY_ID = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));

const share = (p: Project): [number, number] => [p.x / 100, p.y / 100];

/** Names a project's commits arrive under */
function repos(p: Project): string[] {
  if (p.id === 'maia') return [COMPANY];
  if (p.id === 'c2k') return ['c2k.dev'];
  return p.link?.startsWith('https://github.com/') ? [p.link.split('/').pop()!] : [];
}

function token(name: string): Rgb {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const hex = parseInt(ctx.fillStyle.slice(1), 16);
  return [hex >> 16, (hex >> 8) & 255, hex & 255];
}

/** Where an element sits in a layer, in stage pixels. Offsets leave transforms out. */
function within(layer: HTMLElement, el: HTMLElement) {
  let x = -layer.scrollLeft;
  let y = -layer.scrollTop;
  for (let at: HTMLElement | null = el; at && at !== layer; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** Find where everything is and has to go. `water` and `web` both cover the stage. */
export function drawPlan(water: HTMLElement, web: HTMLElement, traced: Line[]): Plan {
  const { clientWidth: w, clientHeight: h } = water;
  const node = (p: Project, to: [number, number]): WebNode => ({
    id: p.id, at: share(p), to, color: parseRgb(p.color), size: dotSize(p.kind === 'satellite'),
  });
  const edge = (from: Project, to: Project, a: [number, number], b: [number, number]): WebEdge => ({
    a: { at: share(from), to: a },
    b: { at: share(to), to: b },
    from: parseRgb(from.color),
    to: parseRgb(to.color),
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
    const at = Object.fromEntries(cards.map((el) => [el.dataset.project!, within(web, el)]));
    const stack = within(web, cards[0].parentElement!);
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
  const mark = water.querySelector('[data-slot=web-picture]')!.getBoundingClientRect();
  return {
    w,
    h,
    mark: { x: mark.x - stage.x, y: mark.y - stage.y, w: mark.width, h: mark.height },
    nodes,
    edges,
    lines: traced.map((line) => ({
      ...line,
      points: line.points.map((v, i) => v - (i % 2 ? water.scrollTop : water.scrollLeft)),
    })),
    ink: { far: token('--purple'), mid: token('--swell-mid'), near: token('--orange') },
  };
}
