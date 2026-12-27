// The home page is a stack of lines, one for each hour of the past week, and
// nothing on the page sits on top of one: the lines part around whatever is
// there. This file works out where they go. It draws nothing.
//
// Down the page is age. Every opening splits the stack at one age: newer lines
// pass over it and older ones under it, all the way across, so no line is ever
// caught on both sides. Between two splits the lines share out the clear height,
// bunching up beside an opening and spreading out away from it.

/** Hours until a line breaks */
export const BREAK = 7 * 24;
/** Hours of broken line below that */
export const FOAM = 24;
export const LINES = BREAK + FOAM;

/** A part of the page the lines go around */
export interface Opening {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The age, in lines, that the stack splits at */
  split: number;
  /** 0 shut, 1 fully open */
  open: number;
  /** How far to either side the lines take to close up again */
  reach: number;
}

const COLUMN = 24;
const CELL = 4;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** One column's answer to "which line is at this height" */
interface Knot {
  y: number;
  age: number;
  /** The far side of an opening: lines between here and the last knot are crossing it */
  crossing?: boolean;
}

export class LineLayout {
  readonly columns: number;
  private readonly cells: number;
  /** Lines per cell, before sharing out: one everywhere, plus the bunching */
  private readonly density: Float32Array;
  /** How much of each cell is outside every opening */
  private readonly clear: Float32Array;
  /** Running total of the two, from the top */
  private readonly total: Float32Array;
  /** Height of every line at every column, by age then column */
  private readonly y: Float32Array;
  /** The same without the lens, to tell which line the pointer is on */
  private readonly rest: Float32Array;
  /** The same with only the page's content, which everything else is placed against */
  private readonly base: Float32Array;
  private phase = 0;
  private content: Opening[] = [];
  private small: Opening[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
    readonly top: number,
  ) {
    this.columns = Math.ceil(width / COLUMN) + 3;
    this.cells = Math.ceil(height / CELL);
    this.density = new Float32Array(this.cells);
    this.clear = new Float32Array(this.cells);
    this.total = new Float32Array(this.cells + 1);
    this.y = new Float32Array(this.columns * (LINES + 1));
    this.rest = new Float32Array(this.columns * (LINES + 1));
    this.base = new Float32Array(this.columns * (LINES + 1));
  }

  /** Age and height for an evenly spaced stack: where content splits it */
  evenAge(y: number) {
    return ((y - this.top) / (this.height - this.top)) * LINES;
  }
  private evenY(age: number) {
    return this.top + (age / LINES) * (this.height - this.top);
  }

  /** Lay the lines around everything that holds still. `phase` is how far into this hour it is. */
  settle(content: Opening[], small: Opening[], phase: number) {
    this.phase = phase;
    this.content = content;
    this.small = small;
    for (let c = 0; c < this.columns; c++) this.stack(c, this.base, false, null);
    for (let c = 0; c < this.columns; c++) this.stack(c, this.rest, true, null);
    this.y.set(this.rest);
  }

  /** Part the settled lines once more, around the pointer. */
  focus(lens: Opening) {
    if (lens.open < 0.01) this.y.set(this.rest);
    else for (let c = 0; c < this.columns; c++) this.stack(c, this.y, true, lens);
  }

  private stack(c: number, out: Float32Array, withSmall: boolean, lens: Opening | null) {
    const { cells, density, clear, total, columns } = this;
    const x = (c - 1) * COLUMN;
    density.fill(1);
    clear.fill(1);
    const knots: Knot[] = [{ y: this.top, age: 0 }];

    for (const o of this.content) this.part(o, x, this.evenY(o.split), true, 0, knots);
    if (withSmall) {
      for (const o of this.small) this.part(o, x, this.age(this.base, c, o.split), false, 0, knots);
    }
    // One line's worth of the stack may be inside the lens, crossing as it moves
    if (lens) this.part(lens, x, this.age(this.rest, c, lens.split), false, 1, knots);
    knots.push({ y: this.height, age: LINES });
    knots.sort((a, b) => a.age - b.age || a.y - b.y);

    for (let j = 0; j < cells; j++) total[j + 1] = total[j] + density[j] * clear[j];
    const sum = (y: number) => {
      const p = clamp(y / CELL, 0, cells - 0.001);
      const j = Math.floor(p);
      return total[j] + (total[j + 1] - total[j]) * (p - j);
    };

    let j = 0;
    let line = 0;
    for (let k = 1; k < knots.length; k++) {
      const a = knots[k - 1];
      const b = knots[k];
      const from = sum(a.y);
      const until = sum(b.y);
      for (; line <= LINES && line + this.phase <= b.age; line++) {
        const share = b.age > a.age ? (line + this.phase - a.age) / (b.age - a.age) : 0;
        if (b.crossing) {
          out[line * columns + c] = a.y + (b.y - a.y) * share;
          continue;
        }
        const target = from + (until - from) * share;
        while (j < cells - 1 && total[j + 1] < target) j++;
        const here = total[j + 1] - total[j];
        out[line * columns + c] = (j + (here > 0 ? clamp((target - total[j]) / here, 0, 1) : 0)) * CELL;
      }
    }
    for (; line <= LINES; line++) out[line * columns + c] = this.height + (line + this.phase - LINES) * 8;
  }

  /** Open one column for `o`. Away from it, the split follows `natural`, where it would be anyway. */
  private part(o: Opening, x: number, natural: number, always: boolean, inside: number, knots: Knot[]) {
    const outside = Math.max(o.left - x, x - o.right, 0);
    const near = outside >= o.reach ? 0 : smooth(1 - outside / o.reach);
    const half = ((o.bottom - o.top) / 2) * o.open * near;
    if (half < 0.25) {
      if (always) knots.push({ y: natural, age: o.split });
      return;
    }
    const middle = natural + ((o.top + o.bottom) / 2 - natural) * near * o.open;
    const within = (inside / 2) * Math.min(1, half / 8);
    knots.push({ y: middle - half, age: o.split - within }, { y: middle + half, age: o.split + within, crossing: true });

    const spread = half * 0.7 + 14;
    const from = Math.max(0, Math.floor((middle - half - spread * 4) / CELL));
    const to = Math.min(this.cells - 1, Math.ceil((middle + half + spread * 4) / CELL));
    for (let j = from; j <= to; j++) {
      const beyond = Math.abs((j + 0.5) * CELL - middle) - half;
      this.clear[j] = Math.min(this.clear[j], clamp(beyond / CELL + 0.5, 0, 1));
      if (beyond > 0) this.density[j] += (half / spread) * Math.exp(-beyond / spread);
    }
  }

  private age(table: Float32Array, c: number, age: number) {
    const p = clamp(age - this.phase, 0, LINES - 0.001);
    const line = Math.floor(p);
    const y = table[line * this.columns + c];
    return y + (table[(line + 1) * this.columns + c] - y) * (p - line);
  }

  /** Height of a line anywhere along it, curving smoothly between columns */
  at(line: number, x: number, table = this.y): number {
    const p = clamp(x / COLUMN + 1, 1, this.columns - 2.001);
    const c = Math.floor(p);
    const t = p - c;
    const i = clamp(line, 0, LINES) * this.columns + c;
    const a = table[i - 1];
    const b = table[i];
    const d = table[i + 1];
    const e = table[i + 2];
    return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
  }

  /** Height at a fractional age, ignoring the lens */
  restAt(age: number, x: number): number {
    const p = clamp(age - this.phase, 0, LINES - 0.001);
    const line = Math.floor(p);
    const y = this.at(line, x, this.rest);
    return y + (this.at(line + 1, x, this.rest) - y) * (p - line);
  }

  /** Age at a height, ignoring the lens */
  ageAt(x: number, y: number): number {
    const line = this.nearest(x, y);
    const at = this.at(line, x, this.rest);
    const other = y < at ? Math.max(0, line - 1) : line + 1;
    const span = this.at(Math.min(other, LINES), x, this.rest) - at;
    const part = Math.abs(span) < 0.01 ? 0 : clamp((y - at) / span, 0, 1);
    return line + this.phase + (other - line) * part;
  }

  /** How solid a line is: it fades out for the moments it takes to pass an opening. */
  presence(age: number): number {
    let solid = 1;
    for (const o of [...this.content, ...this.small]) {
      if (o.open > 0.05) solid = Math.min(solid, clamp((Math.abs(age - o.split) - 0.01) / 0.05, 0, 1));
    }
    return solid;
  }

  /** The line nearest a point on the page, ignoring the lens */
  nearest(x: number, y: number): number {
    let lo = 0;
    let hi = LINES;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.at(mid, x, this.rest) < y) lo = mid;
      else hi = mid;
    }
    return y - this.at(lo, x, this.rest) < this.at(hi, x, this.rest) - y ? lo : hi;
  }
}
