import type { CSSProperties } from 'react';

import { SMALL } from '@/data/projects';
import { inkOf } from '@/lib/network';

/** One diamond for each project that shares the small card. */
export function SmallMarks() {
  return (
    <span aria-hidden="true" className="flex gap-[7px] px-0.5 py-1">
      {SMALL.map((p) => (
        <span
          key={p.id}
          style={{ '--mark': p.color, '--mark-ink': inkOf(p) } as CSSProperties}
          className="size-[7px] rotate-45 border border-[rgba(var(--mark),0.75)] bg-[rgba(var(--mark),0.15)] warm:[--mark:var(--mark-ink)]!"
        />
      ))}
    </span>
  );
}
