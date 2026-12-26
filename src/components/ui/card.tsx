import * as React from 'react';
import { Slot } from 'radix-ui';

import { cn } from '@/lib/utils';

/** Frosted glass panel: every card on the site starts here. */
function Card({
  className,
  asChild = false,
  ...props
}: React.ComponentProps<'div'> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'div';
  return (
    <Comp
      data-slot="card"
      className={cn(
        'rounded-xl border border-glass-border bg-card shadow-glass backdrop-blur-[8px]',
        className,
      )}
      {...props}
    />
  );
}

/** Row at the top of a card, used by the home page widgets */
function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn('flex items-center gap-2 px-5 pt-3', className)}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="card-title"
      className={cn(
        'font-mono text-[0.65rem] tracking-[0.08em] text-fg-quaternary uppercase',
        className,
      )}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn(className)} {...props} />;
}

export { Card, CardHeader, CardTitle, CardContent };
