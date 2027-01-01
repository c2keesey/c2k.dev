import { solveField } from './field';
import type { Answer, Letter } from './solver';

let depths: Promise<Uint8Array>;

const unzip = async (zipped: ArrayBuffer) => {
  const stream = new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

onmessage = async ({ data }: MessageEvent<Letter>) => {
  if (data.depths) depths = unzip(data.depths);
  const field = solveField(data.frame, await depths, data);
  postMessage({ id: data.id, field } satisfies Answer, { transfer: [field.data.buffer] });
};
