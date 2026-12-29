import * as React from 'react';
import { Progress as ProgressPrimitive } from 'radix-ui';

import { toInk } from '@/lib/network';
import { cn } from '@/lib/utils';

/** Thin meter, glowing on dark. `tint` is an "r, g, b" string. */
function Progress({
  className,
  value,
  tint = '168, 85, 247',
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { tint?: string }) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn('h-[3px] overflow-hidden rounded-[1.5px] bg-code', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full rounded-[1.5px] bg-[rgba(var(--bar-color),0.6)] shadow-[0_0_6px_rgba(var(--bar-color),0.3)] warm:bg-[rgb(var(--bar-ink))] warm:shadow-none transition-[width] duration-600 ease-snap"
        style={{ width: `${value ?? 0}%`, '--bar-color': tint, '--bar-ink': toInk(tint) } as React.CSSProperties}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
