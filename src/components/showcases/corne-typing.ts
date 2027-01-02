import { COMBOS, LAYERS, OUTER, THUMBS, type Combo } from './corne-keymap';
import { StepLoop } from './step-loop';

// What my hands do, a moment at a time. Every move is looked up in the keymap, so the demo can
// only press keys that are there.

/** A key's place, such as "L10" for the left half's second row and first column, "LO2" for an outer key, or "RT1" for a thumb */
export type Spot = string;

export const spot = (side: 'L' | 'R', row: number, column: number): Spot => `${side}${row}${column}`;
export const outerSpot = (side: 'L' | 'R', row: number): Spot => `${side}O${row}`;
export const thumbSpot = (side: 'L' | 'R', i: number): Spot => `${side}T${i}`;
export const comboSpots = ({ side, row, c1, c2 }: Combo) => [spot(side, row, c1), spot(side, row, c2)];

export interface Moment {
  seconds: number;
  /** Keys going down for a tap, and keys kept down */
  down: Spot[];
  held: Spot[];
  combo?: Combo;
  text: string;
  caption: string;
}

const SIDES = [
  ['L', 'left'],
  ['R', 'right'],
] as const;

/** The key that types a letter or a space */
function keyFor(char: string): Spot {
  const label = char === ' ' ? 'spc' : char.toUpperCase();
  for (const [side, half] of SIDES) {
    const rows = LAYERS.base[half];
    for (let row = 0; row < rows.length; row++) {
      const column = rows[row].findIndex((key) => key.label === label);
      if (column >= 0) return spot(side, row, column);
    }
    const thumb = THUMBS.base[half].findIndex((key) => key.label === label);
    if (thumb >= 0) return thumbSpot(side, thumb);
  }
  throw new Error(`No key types ${label}`);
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

function script(): Moment[] {
  const moments: Moment[] = [];
  let text = '';
  let held: Spot[] = [];
  let caption = '';

  const pass = (seconds: number, down: Spot[] = [], combo?: Combo) =>
    moments.push({ seconds, down, held, combo, text, caption });
  const type = (letters: string) => {
    for (const char of letters) {
      text += char;
      pass(0.055, [keyFor(char)]);
      // Hands are never quite even
      pass(0.035 + ((moments.length * 7) % 5) * 0.01);
    }
  };
  const shifted = (char: string) => {
    const key = keyFor(char);
    held = [shiftFor(key)];
    pass(0.4);
    text += char;
    pass(0.12, [key]);
    pass(0.2);
    held = [];
    pass(0.08);
  };
  const together = (output: string) => {
    const combo = comboFor(output);
    pass(0.3);
    text += output;
    pass(0.5, comboSpots(combo), combo);
    pass(0.3);
  };

  caption = 'I hold F for Shift to get a capital I.';
  pass(0.8);
  type('but ');
  shifted('I');
  type(' mostly ');
  caption = 'The letters are in the usual places.';
  type('dictate these days ');
  caption = 'Q and W for the eyes, J and K for the frown.';
  together(':');
  together('(');
  pass(1.4);
  caption = 'This outer key starts Whisper, so I can talk instead.';
  pass(0.5);
  pass(1.2, [outerSpot('L', OUTER.base!.left.findIndex((key) => key.label === 'whsp'))]);
  pass(1.8);
  return moments;
}

const MOMENTS = script();

/** `still` stops it once everything is typed, for anyone who would rather it didn't move. */
export function createTyping(still: boolean) {
  const loop = new StepLoop(MOMENTS);
  if (still) {
    while (loop.step !== MOMENTS[MOMENTS.length - 1]) loop.tick(loop.step.seconds);
    loop.togglePause();
  }
  return loop;
}
