import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';

import { cn } from '@/lib/utils';

const badgeVariants = cva('font-mono', {
  variants: {
    variant: {
      /** Uppercase category label; `--tint` ("r, g, b") on an ancestor colors it */
      default:
        'rounded-sm bg-[rgba(var(--tint),0.15)] px-2 py-[0.15rem] text-[0.65rem] tracking-[0.05em] text-[rgba(var(--tint),calc(0.8*var(--press)))] uppercase',
      /** Technology chip */
      tech: 'rounded-xs bg-code px-[0.4rem] py-[0.1rem] text-[0.65rem] text-fg-quaternary',
      /** Outlined footnote, such as "hand-written · 2024" */
      note: 'rounded-sm border border-[rgba(var(--tint),calc(0.15*var(--press)))] bg-[rgba(var(--tint),0.08)] px-2 py-[0.15rem] text-[0.6rem] tracking-[0.03em] text-[rgba(var(--tint),calc(0.5*var(--press)))]',
    },
  },
  defaultVariants: { variant: 'default' },
});

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';
  return (
    <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
