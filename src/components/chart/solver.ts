import depthUrl from '@/data/chart/depth.bin?url';
import type { Field } from './field';
import SolverWorker from './solver.worker?worker&inline';
import type { Frame } from './frame';

export interface Question {
  frame: Frame;
  /** What the buoy says: where the swell comes from, degrees, and the seconds between waves */
  from: number;
  period: number;
}

/** The depths go along with the first question, still zipped */
export type Letter = Question & { id: number; depths?: ArrayBuffer };
export type Answer = { id: number; field: Field };

let worker: Worker | null = null;
let last: { key: string; field: Promise<Field> } | null = null;
let ids = 0;

/**
 * Solves the field on a thread of its own. It takes a tenth of a second on a fast computer,
 * and the page would stand still for all of it. The same question twice gets the same answer.
 */
export function solve(question: Question): Promise<Field> {
  const { frame, from, period } = question;
  const key = [frame.w, frame.h, from, period].join();
  if (last?.key === key) return last.field;
  const field = ask(question);
  last = { key, field };
  // Asked again, it gets another try
  field.catch(() => last?.field === field && (last = null));
  return field;
}

async function ask(question: Question): Promise<Field> {
  const id = ids++;
  let depths: ArrayBuffer | undefined;
  if (!worker) {
    const res = await fetch(depthUrl);
    if (!res.ok) throw new Error(`depths ${res.status}`);
    depths = await res.arrayBuffer();
  }
  const first = !worker;
  const w = (worker ??= new SolverWorker());
  return new Promise((resolve, reject) => {
    const hear = ({ data }: MessageEvent<Answer>) => {
      if (data.id !== id) return;
      done();
      resolve(data.field);
    };
    const fail = (e: ErrorEvent) => {
      done();
      reject(new Error(e.message));
    };
    const done = () => {
      w.removeEventListener('message', hear);
      w.removeEventListener('error', fail);
    };
    w.addEventListener('message', hear);
    w.addEventListener('error', fail);
    w.postMessage({ ...question, id, depths: first ? depths : undefined } satisfies Letter, first ? [depths!] : []);
  });
}
