import * as React from 'react';
import { night, type Frame } from './engine';

/** Run `fn` on every frame, outside React (positions, text that changes every frame). */
export function useFrame(fn: (f: Frame) => void) {
  const ref = React.useRef(fn);
  ref.current = fn;
  React.useEffect(() => {
    const off = night.onFrame((f) => ref.current(f));
    return () => {
      off();
    };
  }, []);
}

/** Re-render on discrete engine changes: mode, selection, hover, data. */
export function useNight() {
  React.useSyncExternalStore(night.subscribe, night.getVersion, night.getVersion);
  return night;
}

/** A value derived from the frame that re-renders only when it changes. */
export function useFrameValue<T>(pick: (f: Frame) => T, initial: T): T {
  const [v, setV] = React.useState<T>(initial);
  const last = React.useRef<T>(initial);
  useFrame((f) => {
    const n = pick(f);
    if (n !== last.current) {
      last.current = n;
      setV(n);
    }
  });
  return v;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** clock time at Ocean Beach */
export function sfClock(t: number) {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
  return s;
}
export function sfDayDiff(t: number, base: number) {
  const day = (x: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(x);
  return day(t) === day(base) ? 0 : t > base ? 1 : -1;
}
export { pad };
