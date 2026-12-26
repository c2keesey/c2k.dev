import * as React from 'react';
import { Progress as ProgressPrimitive } from 'radix-ui';

import { cn } from '@/lib/utils';

/** Thin glowing meter. `tint` is an "r, g, b" string. */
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
        className="h-full rounded-[1.5px] bg-[rgba(var(--bar-color),0.6)] shadow-[0_0_6px_rgba(var(--bar-color),0.3)] transition-[width] duration-600 ease-snap"
        style={{ width: `${value ?? 0}%`, '--bar-color': tint } as React.CSSProperties}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
