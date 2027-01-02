import { useSyncExternalStore } from 'react';

/** Type a site will not wait for any longer than this, ms */
const PATIENCE = 3000;

const loaded = new Set<string>();
const waiting = new Map<string, Set<() => void>>();

function wait(family: string) {
  const began = performance.now();
  const look = async () => {
    // Nothing comes back until the styles that name it are in
    const faces = await document.fonts.load(`500 1em "${family}"`).catch(() => []);
    if (!faces.length && performance.now() - began < PATIENCE) return void setTimeout(look, 60);
    loaded.add(family);
    waiting.get(family)!.forEach((tell) => tell());
  };
  look();
}

/** Whether a typeface is in, for text that should not decode into the wrong one */
export function useType(family: string): boolean {
  return useSyncExternalStore(
    (tell) => {
      if (loaded.has(family)) return () => {};
      if (!waiting.has(family)) {
        waiting.set(family, new Set());
        wait(family);
      }
      const all = waiting.get(family)!;
      all.add(tell);
      return () => void all.delete(tell);
    },
    () => loaded.has(family),
    () => false,
  );
}
