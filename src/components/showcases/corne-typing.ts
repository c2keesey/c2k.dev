import { COMBOS, LAYERS, THUMBS, type Combo, type LayerId } from './corne-keymap';
import { StepLoop } from './step-loop';

// What my hands do, a moment at a time. Every move is looked up in the keymap, so the demo can
// only press keys that are there.

/** A key's place, such as "L10" for the left half's second row and first column, or "RT1" for a thumb */
export type Spot = string;

export const spot = (side: 'L' | 'R', row: number, column: number): Spot => `${side}${row}${column}`;
export const thumbSpot = (side: 'L' | 'R', i: number): Spot => `${side}T${i}`;
export const comboSpots = ({ side, row, c1, c2 }: Combo) => [spot(side, row, c1), spot(side, row, c2)];

export interface Moment {
  seconds: number;
  layer: LayerId;
  /** Keys going down for a tap, and keys kept down */
  down: Spot[];
  held: Spot[];
  combo?: Combo;
  lines: string[];
  cursor: { line: number; column: number };
  caption: string;
}

const SIDES = [
  ['L', 'left'],
  ['R', 'right'],
] as const;

/** Where a legend is on a layer. Some are on both halves, so it can be asked for one. */
function find(layer: LayerId, label: string, only?: 'L' | 'R'): Spot {
  for (const [side, half] of SIDES) {
    if (only && side !== only) continue;
    const rows = LAYERS[layer][half];
    for (let row = 0; row < rows.length; row++) {
      const column = rows[row].findIndex((key) => key.label === label);
      if (column >= 0) return spot(side, row, column);
    }
    const thumb = THUMBS[layer][half].findIndex((key) => key.label === label);
    if (thumb >= 0) return thumbSpot(side, thumb);
  }
  throw new Error(`No ${label} on the ${layer} layer`);
}

/** The thumb key that reaches a layer while it is held */
function reach(layer: LayerId): Spot {
  for (const [side, half] of SIDES) {
    const i = THUMBS.base[half].findIndex((key) => key.sub === layer);
    if (i >= 0) return thumbSpot(side, i);
  }
  throw new Error(`Nothing reaches ${layer}`);
}

/** The home row Shift under the hand that is not typing the letter */
function shiftFor(key: Spot): Spot {
  const [side, half] = key.startsWith('R') ? SIDES[0] : SIDES[1];
  return spot(side, 1, LAYERS.base[half][1].findIndex((k) => k.sub === 'sft'));
}

const comboFor = (output: string) => {
  const combo = COMBOS.find((c) => c.output === output);
  if (!combo) throw new Error(`No combo makes ${output}`);
  return combo;
};

const BASE_KEY: Record<string, string> = { ' ': 'spc', '?': '/' };
const baseKey = (char: string) => find('base', BASE_KEY[char] ?? char.toUpperCase());

function script(): Moment[] {
  const moments: Moment[] = [];
  const lines = ['', '', ''];
  const cursor = { line: 0, column: 0 };
  let layer: LayerId = 'base';
  let held: Spot[] = [];
  let caption = '';

  const pass = (seconds: number, down: Spot[] = [], combo?: Combo) =>
    moments.push({ seconds, layer, down, held, combo, lines: [...lines], cursor: { ...cursor }, caption });
  const insert = (char: string) => {
    const line = lines[cursor.line];
    lines[cursor.line] = line.slice(0, cursor.column) + char + line.slice(cursor.column);
    cursor.column++;
  };
  /** Hands are never quite even */
  const gap = () => 0.035 + ((moments.length * 7) % 5) * 0.01;

  const type = (text: string) => {
    for (const char of text) {
      const key = layer === 'base' ? baseKey(char) : find(layer, char);
      insert(char);
      pass(0.055, [key]);
      pass(gap());
    }
  };
  const shifted = (char: string) => {
    const key = baseKey(char);
    held = [shiftFor(key)];
    pass(0.5);
    insert(char);
    pass(0.12, [key]);
    pass(0.2);
    held = [];
    pass(0.08);
  };
  const hold = (next: LayerId, work: () => void) => {
    held = [reach(next)];
    layer = next;
    pass(0.65);
    work();
    pass(0.25);
    held = [];
    layer = 'base';
    pass(0.15);
  };
  const together = (output: string, effect: () => void) => {
    const combo = comboFor(output);
    pass(0.3);
    effect();
    pass(0.5, comboSpots(combo), combo);
    pass(0.3);
  };
  const nextLine = () => {
    cursor.line++;
    cursor.column = 0;
  };

  caption = 'I hold F for Shift, then press H.';
  pass(0.5);
  shifted('H');
  caption = 'The letters are in the usual places.';
  type('owzit, surf at ');
  caption = 'I hold Backspace with my right thumb. The left half is a number pad until I let go.';
  hold('num', () => type('6'));
  caption = 'Q and W together make a colon.';
  together(':', () => insert(':'));
  caption = 'Then back to the number pad.';
  hold('num', () => type('45'));
  caption = 'F is Shift again, so / makes a question mark.';
  shifted('?');
  caption = 'D and F together are Return.';
  together('ret', nextLine);

  caption = 'It’s the same for commands.';
  type('git log ');
  caption = 'I hold Tab with my left thumb for symbols.';
  hold('sym', () => type('|'));
  caption = 'I tap the same thumb keys for Space, Tab and Backspace.';
  type(' head ');
  caption = 'I and O together make a minus.';
  together('-', () => insert('-'));
  caption = 'Backspace again for a number.';
  hold('num', () => type('5'));
  caption = 'I hold Space with my left thumb and the right hand gets arrows and delete.';
  hold('nav', () => {
    cursor.column--;
    pass(0.16, [find('nav', '←', 'R')]);
    pass(0.5);
    const line = lines[cursor.line];
    lines[cursor.line] = line.slice(0, cursor.column) + line.slice(cursor.column + 1);
    pass(0.16, [find('nav', 'del')]);
    pass(0.3);
  });
  caption = 'So I can change the 5 to a 9.';
  hold('num', () => type('9'));
  caption = 'D and F for Return.';
  together('ret', nextLine);

  caption = 'F is Shift again, for the I.';
  type('but ');
  shifted('I');
  type(' mostly dictate these days ');
  caption = 'Q and W for the eyes, J and K for the frown.';
  together(':', () => insert(':'));
  together('(', () => insert('('));
  pass(3);
  return moments;
}

const MOMENTS = script();

/** `still` stops it on the number pad, for anyone who would rather it didn't move. */
export function createTyping(still: boolean) {
  const loop = new StepLoop(MOMENTS);
  if (still) {
    while (!(loop.step.layer === 'num' && loop.step.down.length)) loop.tick(loop.step.seconds);
    loop.togglePause();
  }
  return loop;
}
