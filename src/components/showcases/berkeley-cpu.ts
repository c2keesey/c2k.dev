/*
 * The processor from EECS 151, as a model: what each of its three stages holds, and what is on
 * the wires between its parts, in every clock cycle. It was checked against the design itself,
 * which ran this same program in a Verilog simulator. The course does not want its projects
 * published, so none of the Verilog is here.
 *
 * Memory answers at once. The caches are not modeled.
 */

export type Reg = 'x0' | 'a0' | 'a1' | 't0' | 't1' | 't2' | 't3';

export type Instruction =
  | { op: 'addi'; rd: Reg; rs1: Reg; imm: number }
  | { op: 'lw'; rd: Reg; rs1: Reg; imm: number }
  | { op: 'sw'; rs2: Reg; rs1: Reg; imm: number }
  | { op: 'bge' | 'bne'; rs1: Reg; rs2: Reg; to: number };

/** How many numbers it sorts, and where they are in memory */
export const COUNT = 16;
export const BASE = 1024;

/** Where the program is */
const START = 0x2000;
export const addressOf = (line: number) => START + 4 * line;

const addi = (rd: Reg, rs1: Reg, imm: number): Instruction => ({ op: 'addi', rd, rs1, imm });
const lw = (rd: Reg, imm: number, rs1: Reg): Instruction => ({ op: 'lw', rd, rs1, imm });
const sw = (rs2: Reg, imm: number, rs1: Reg): Instruction => ({ op: 'sw', rs2, rs1, imm });
const branch = (op: 'bge' | 'bne', rs1: Reg, rs2: Reg, to: number): Instruction => ({ op, rs1, rs2, to });

/** An insertion sort. Branches go to a line, counted from 0. */
export const PROGRAM: Instruction[] = [
  addi('a0', 'x0', BASE),
  addi('a1', 'a0', 4 * COUNT),
  addi('t0', 'a0', 4),
  // The next number to put in its place
  lw('t1', 0, 't0'),
  addi('t2', 't0', 0),
  // Move everything larger over by one
  lw('t3', -4, 't2'),
  branch('bge', 't1', 't3', 10),
  sw('t3', 0, 't2'),
  addi('t2', 't2', -4),
  branch('bne', 't2', 'a0', 5),
  sw('t1', 0, 't2'),
  addi('t0', 't0', 4),
  branch('bne', 't0', 'a1', 3),
];

/** As an assembler would have it, but for where branches go */
export function print(i: Instruction): string {
  switch (i.op) {
    case 'addi':
      if (i.rs1 === 'x0') return `li ${i.rd},${i.imm}`;
      if (i.imm === 0) return `mv ${i.rd},${i.rs1}`;
      return `addi ${i.rd},${i.rs1},${i.imm}`;
    case 'lw':
      return `lw ${i.rd},${i.imm}(${i.rs1})`;
    case 'sw':
      return `sw ${i.rs2},${i.imm}(${i.rs1})`;
    default:
      return `${i.op} ${i.rs1},${i.rs2}`;
  }
}

/** An instruction on its way through */
export interface Flight {
  /** Which one it is, counted from the start of the run */
  id: number;
  line: number;
}

/** A register that execute reads */
export interface Read {
  reg: Reg;
  /** Memory has a newer value, so it comes straight from there */
  forwarded: boolean;
}

/** What an instruction writes down as it leaves */
export interface Result {
  rd: Reg;
  value: number;
}

/** One clock cycle */
export interface Cycle {
  count: number;
  /** The line the PC is on, which is past the last one as the program ends */
  pc: number;
  fetch: Flight | null;
  execute: Flight | null;
  memory: Flight | null;
  /** Execute has a branch and takes it, so what is being fetched is thrown away */
  taken: boolean;
  rs1: Read | null;
  rs2: Read | null;
  /** The sum that execute needs: a result, an address in memory, or where a branch goes */
  sum: { a: number; b: number } | null;
  /** Which number is being read or written, as this cycle ends */
  access: { at: number; write: boolean } | null;
  /** What memory writes to a register, as this cycle ends */
  result: Result | null;
  /** The registers and the numbers, as they were when it began */
  regs: Partial<Record<Reg, number>>;
  numbers: number[];
}

/** Runs the program, a clock cycle at a time */
export function* run(start: number[]): Generator<Cycle, void> {
  const numbers = [...start];
  const regs: Cycle['regs'] = {};
  let id = 0;
  let count = 0;
  let pc = 0;
  let execute: Flight | null = null;
  let memory: Flight | null = null;
  let result: Result | null = null;

  while (pc < PROGRAM.length || execute || memory) {
    const fetch: Flight | null = pc < PROGRAM.length ? { id: id++, line: pc } : null;
    const held: Result | null = result;
    const read = (reg: Reg): Read => ({ reg, forwarded: held?.rd === reg });
    const valueOf = ({ reg, forwarded }: Read): number =>
      forwarded ? held!.value : reg === 'x0' ? 0 : (regs[reg] ?? 0);

    let taken = false;
    let rs1: Read | null = null;
    let rs2: Read | null = null;
    let sum: Cycle['sum'] = null;
    let access: Cycle['access'] = null;
    let next: Result | null = null;
    let target = 0;
    if (execute) {
      const i: Instruction = PROGRAM[execute.line];
      rs1 = read(i.rs1);
      const a = valueOf(rs1);
      if ('rs2' in i) rs2 = read(i.rs2);
      if ('to' in i) {
        const b = valueOf(rs2!);
        taken = i.op === 'bge' ? a >= b : a !== b;
        target = i.to;
        if (taken) sum = { a: addressOf(execute.line), b: 4 * (i.to - execute.line) };
      } else {
        sum = { a, b: i.imm };
        if (i.op === 'addi') next = { rd: i.rd, value: a + i.imm };
        else {
          const at = (a + i.imm - BASE) / 4;
          access = { at, write: i.op === 'sw' };
          if (i.op === 'lw') next = { rd: i.rd, value: numbers[at] };
        }
      }
    }

    yield {
      count: ++count,
      pc,
      fetch,
      execute,
      memory,
      taken,
      rs1,
      rs2,
      sum,
      access,
      result: held,
      regs: { ...regs },
      numbers: [...numbers],
    };

    // The clock ticks
    if (access?.write) numbers[access.at] = valueOf(rs2!);
    if (held) regs[held.rd] = held.value;
    memory = execute;
    result = next;
    execute = taken ? null : fetch;
    pc = taken ? target : pc + 1;
  }
}

/** 1 to 16 in any order */
export function shuffled(): number[] {
  const numbers = Array.from({ length: COUNT }, (_, i) => i + 1);
  for (let i = COUNT - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  return numbers;
}
