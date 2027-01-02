import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { addressOf, COUNT, print, PROGRAM, type Cycle, type Read, type Reg } from './berkeley-cpu';

/*
 * The processor, part by part. Time runs down it: what fetch, execute and memory share are the
 * two rows of registers across it, and each instruction falls a row a cycle. A wire is lit when
 * the instruction in its stage uses it. Some never are, since sorting does not need them.
 */

interface Wire {
  /** From where it starts to where it ends, on through any mux */
  d: string;
  /** How far into the cycle a signal gets here, 0 to 1 */
  at: number;
  on: (cycle: Cycle) => boolean;
}

const never = () => false;
const opOf = (flight: Cycle['fetch']) => (flight ? PROGRAM[flight.line].op : undefined);
const isBranch = (flight: Cycle['fetch']) => ['bge', 'bne'].includes(opOf(flight)!);
/** The ALU takes rs1, and not the PC, for everything but a branch */
const adds = (c: Cycle) => c.sum !== null && !c.taken;
const direct = (read: Read | null) => read !== null && !read.forwarded;
const forwarded = (read: Read | null) => read !== null && read.forwarded;

const WIRES: Wire[] = [
  // Fetch: where to read the next instruction
  { d: 'M102 51H105M112 44V8H70V18L58 28V42', at: 0, on: (c) => c.fetch !== null && !c.taken },
  { d: 'M112 262V270H10V8H46V18L58 28V42', at: 0.75, on: (c) => c.taken },
  { d: 'M58 35H125V51H136', at: 0.3, on: (c) => c.fetch !== null && !c.taken },
  { d: 'M58 35H125V51H136', at: 1, on: (c) => c.taken },
  { d: 'M66 60V112', at: 0, on: (c) => isBranch(c.fetch) && !c.taken },
  { d: 'M190 80V92L198 102V112', at: 0, on: (c) => c.fetch !== null && !c.taken },
  { d: 'M217 86H206V92L198 102V112', at: 0.85, on: (c) => c.taken },

  // Execute: what the instruction asks for
  { d: 'M150 128V142', at: 0, on: (c) => c.sum !== null },
  { d: 'M200 128V138', at: 0, on: (c) => c.rs1 !== null },
  { d: 'M258 120H304V140', at: 0, on: (c) => c.execute !== null },
  // Into the ALU
  { d: 'M66 128V214L80 224V236', at: 0.5, on: (c) => c.taken },
  { d: 'M196 185V192H80V236', at: 0.2, on: (c) => adds(c) && direct(c.rs1) },
  { d: 'M330 206H94V214L80 224V236', at: 0.3, on: (c) => adds(c) && forwarded(c.rs1) },
  { d: 'M246 185V199H130V214L144 224V236', at: 0.2, on: never },
  { d: 'M330 206H144V236', at: 0.3, on: never },
  { d: 'M158 158V214L144 224V236', at: 0.2, on: (c) => c.sum !== null },
  // Into the comparison
  { d: 'M196 185V192H202V214L208 224V236', at: 0.2, on: (c) => isBranch(c.execute) && direct(c.rs1) },
  { d: 'M330 206H214V214L208 224V236', at: 0.3, on: (c) => isBranch(c.execute) && forwarded(c.rs1) },
  { d: 'M246 185V199H238V214L244 224V236', at: 0.2, on: (c) => isBranch(c.execute) && direct(c.rs2) },
  { d: 'M330 206H250V214L244 224V236', at: 0.3, on: (c) => isBranch(c.execute) && forwarded(c.rs2) },
  { d: 'M262 244H304V154', at: 0.45, on: (c) => isBranch(c.execute) },
  { d: 'M316 140V97H213M316 97H326V23H76', at: 0.6, on: (c) => c.taken },
  // What a store puts in memory
  { d: 'M246 185V199H280V214L286 224V298', at: 0.2, on: (c) => opOf(c.execute) === 'sw' && direct(c.rs2) },
  { d: 'M330 206H292V214L286 224V298', at: 0.3, on: (c) => opOf(c.execute) === 'sw' && forwarded(c.rs2) },
  // Out of the ALU
  { d: 'M112 262V282', at: 0.6, on: (c) => opOf(c.execute) === 'addi' },
  { d: 'M112 262V270H128V318H140', at: 0.6, on: (c) => c.access !== null },
  { d: 'M66 200H36V282', at: 0, on: never },

  // Memory: what goes back to the registers
  { d: 'M36 298V305M36 319V368H66V376L80 386V396H140', at: 0, on: never },
  { d: 'M80 298V396H140', at: 0, on: (c) => opOf(c.memory) === 'addi' },
  { d: 'M160 362V369H94V376L80 386V396H140', at: 0, on: (c) => opOf(c.memory) === 'lw' },
  { d: 'M200 396H330V161H276', at: 0.15, on: (c) => c.result !== null },
];

/** In one path, so that wires which share a stretch do not add up there */
const ALL = WIRES.map(({ d }) => d).join('');

/** Where wires meet, as against where they only cross */
const JOINTS = [
  [58, 35], [66, 200], [112, 270], [316, 97], [330, 206],
  [196, 192], [246, 199],
  [238, 199], [214, 206], [250, 206], [292, 206], [144, 206],
];

/** Wide side up, with the inputs, and narrow side down */
const MUXES = [
  { x: 58, y: 18, half: 22 },
  { x: 198, y: 92, half: 18 },
  { x: 80, y: 214, half: 22 },
  { x: 144, y: 214, half: 22 },
  { x: 208, y: 214, half: 13 },
  { x: 244, y: 214, half: 13 },
  { x: 286, y: 214, half: 13 },
  { x: 80, y: 376, half: 22 },
];

const REGS: Reg[] = ['a0', 'a1', 't0', 't1', 't2', 't3'];

/** Where an instruction is written, by stage */
const ROWS = [64, 123.5, 293.5];

const hex = (n: number) => `0x${n.toString(16)}`;
const plus = (a: string | number, b: number) => `${a} ${b < 0 ? '−' : '+'} ${Math.abs(b)}`;

/** ms from one end of a cycle's signals to the other, when there is time to watch them */
const SPREAD = 420;

export function Datapath({ cycle, done, smooth }: { cycle: Cycle; done: boolean; smooth: boolean }) {
  const { fetch, execute, memory, taken, sum, access, result, regs } = cycle;
  const compares = !done && isBranch(execute);
  const valueOf = (read: Read) => (read.forwarded ? result!.value : (regs[read.reg] ?? 0));
  const flights = done
    ? []
    : [fetch, execute, memory].flatMap((flight, stage) => (flight ? [{ ...flight, stage }] : []));

  return (
    <svg
      viewBox="0 0 340 408"
      role="img"
      aria-label="The processor's datapath in three stages, fetch, execute and memory, sorting sixteen numbers in its data memory"
      // The card grows out of a point, and letters first measured that small can keep no width
      textRendering="geometricPrecision"
      className="block w-full text-[9px]"
    >
      <path d={ALL} fill="none" shapeRendering="crispEdges" className="stroke-foreground opacity-18" />

      <g className="fill-[#082341] stroke-[rgba(253,181,21,0.4)]">
        {/* Registers between stages are filled in, and the rest are outlines */}
        <g className="fill-[#123a66]">
          <rect x="30" y="42" width="72" height="18" rx="2" />
          <rect x="30" y="112" width="72" height="16" rx="2" />
          <rect x="136" y="112" width="122" height="16" rx="2" />
          <rect x="18" y="282" width="40" height="16" rx="2" />
          <rect x="64" y="282" width="58" height="16" rx="2" />
          <rect x="140" y="282" width="122" height="16" rx="2" />
        </g>
        <rect x="136" y="32" width="180" height="48" rx="3" />
        <rect x="140" y="298" width="176" height="64" rx="3" />
        <rect x="176" y="138" width="100" height="47" rx="3" />
        <rect x="112" y="142" width="52" height="16" rx="3" />
        <rect x="282" y="140" width="42" height="14" rx="3" />
        <rect x="196" y="236" width="66" height="16" rx="3" />
        <rect x="140" y="388" width="60" height="16" rx="3" />
        <path d="M58 236H104L112 243L120 236H166L146 262H78Z" strokeLinejoin="round" />
        <circle cx="112" cy="51" r="7" />
        <circle cx="36" cy="312" r="7" />
        {MUXES.map(({ x, y, half }) => (
          <path key={`${x} ${y}`} d={`M${x - half} ${y}H${x + half}L${x + half - 6} ${y + 10}H${x - half + 6}Z`} />
        ))}
      </g>

      <g fill="none" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-(--gold)">
        {WIRES.map(({ d, at, on }, i) => {
          const lit = !done && on(cycle);
          return smooth ? (
            lit && (
              <path
                key={`${i} ${cycle.count}`}
                d={d}
                pathLength="1"
                strokeDasharray="1 1"
                style={{ transitionDelay: `${120 + at * SPREAD}ms` }}
                className="transition-[stroke-dashoffset] duration-200 ease-linear starting:[stroke-dashoffset:1]"
              />
            )
          ) : (
            <path
              key={i}
              d={d}
              data-on={lit}
              className="opacity-0 transition-opacity duration-150 ease-out data-[on=true]:opacity-100 data-[on=true]:duration-0"
            />
          );
        })}
      </g>
      <g className="fill-[#6d7f93]">
        {JOINTS.map(([x, y]) => (
          <circle key={`${x} ${y}`} cx={x} cy={y} r="1.6" />
        ))}
      </g>

      <g className="fill-fg-tertiary">
        <text x="36" y="54">PC</text>
        <text x="36" y="123">PC</text>
        <text x="38" y="293" textAnchor="middle">PC</text>
        <text x="112" y="54" textAnchor="middle">+4</text>
        <text x="36" y="315" textAnchor="middle">+4</text>
        <text x="144" y="44">Instruction memory</text>
        <text x="220" y="89">nop</text>
        <text x="182" y="148">Registers</text>
        <text x="303" y="150" textAnchor="middle" className="text-[8.4px]">Control</text>
        <text x="148" y="357">Data memory</text>
        <text x="170" y="399" textAnchor="middle">Extend</text>
      </g>
      <g className="fill-foreground">
        <text x="18" y="84">Fetch</text>
        <text x="18" y="174">Execute</text>
        <text x="88" y="340">Memory</text>
      </g>

      <Program line={done ? undefined : fetch?.line} />

      {flights
        .sort((a, b) => a.id - b.id)
        .map(({ id, line, stage }) => (
          <text
            key={id}
            x="146"
            style={{ transform: `translateY(${ROWS[stage]}px)` }}
            className={cn(
              'fill-foreground text-[10px]',
              stage === 1 && 'fill-(--gold)',
              stage === 0 && taken && 'fill-fg-tertiary line-through',
              smooth && 'transition-transform duration-200 ease-snap motion-reduce:transition-none',
            )}
          >
            {print(PROGRAM[line])}
          </text>
        ))}

      {/* What is left of an instruction that was thrown away */}
      <g className="fill-fg-tertiary text-[10px]">
        {!done && !execute && cycle.count > 1 && <text x="146" y={ROWS[1]}>nop</text>}
        {!done && !memory && cycle.count > 2 && <text x="146" y={ROWS[2]}>nop</text>}
      </g>

      <g className="fill-foreground">
        <Value x={54} y={54}>{!done && hex(addressOf(cycle.pc))}</Value>
        <Value x={54} y={123}>{!done && execute && hex(addressOf(execute.line))}</Value>
        <Value x={138} y={153} anchor="middle" dim={!sum}>{!done && sum ? `${sum.b}`.replace('-', '−') : 'Imm'}</Value>
        <Value x={112} y={254} anchor="middle" dim={!sum}>
          {!done && sum ? plus(taken ? hex(sum.a) : sum.a, sum.b) : 'ALU'}
        </Value>
        <Value x={229} y={247} anchor="middle" dim={!compares}>
          {compares
            ? `${valueOf(cycle.rs1!)} ${opOf(execute) === 'bge' ? '≥' : '≠'} ${valueOf(cycle.rs2!)}`
            : 'Compare'}
        </Value>
        <Value x={93} y={293} anchor="middle" dim={opOf(memory) !== 'addi'}>
          {!done && opOf(memory) === 'addi' ? result!.value : 'ALU'}
        </Value>
        <Value x={210} y={391}>{!done && result && `${result.rd} = ${result.value}`}</Value>
        {REGS.map((reg, i) => {
          const read = !done && [cycle.rs1, cycle.rs2].some((r) => r?.reg === reg && !r.forwarded);
          return (
            <text
              key={reg}
              x={i % 2 ? 230 : 182}
              y={160 + 10 * Math.floor(i / 2)}
              data-on={read}
              className="fill-fg-secondary data-[on=true]:fill-(--gold)"
            >
              {reg} {regs[reg]}
            </text>
          );
        })}
      </g>

      {cycle.numbers.map((n, i) => {
        const touched = !done && access?.at === i;
        return (
          <rect
            key={i}
            x={147 + i * 10.25}
            y={348 - n * 2.75}
            width="8.25"
            height={n * 2.75}
            rx="0.5"
            className={cn(
              'fill-(--gold) opacity-45',
              touched && 'opacity-100',
              touched && !access.write && 'fill-foreground',
              done && 'opacity-90 transition-opacity duration-500',
            )}
          />
        );
      })}
    </svg>
  );
}

/** The whole program, a stroke a line, with the line being fetched lit */
function Program({ line }: { line?: number }) {
  return (
    <g>
      {PROGRAM.map((instruction, i) => (
        <rect
          key={i}
          x="262"
          y={37.5 + i * 3}
          width={print(instruction).length * 3.4}
          height="1.5"
          data-on={i === line}
          className="fill-foreground opacity-25 data-[on=true]:fill-(--gold) data-[on=true]:opacity-100"
        />
      ))}
    </g>
  );
}

function Value({
  x,
  y,
  anchor,
  dim,
  children,
}: {
  x: number;
  y: number;
  anchor?: 'middle';
  /** Only the part's name, since it has nothing to do */
  dim?: boolean;
  children: ReactNode;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} className={cn('tabular-nums', dim && 'fill-fg-tertiary')}>
      {children}
    </text>
  );
}
