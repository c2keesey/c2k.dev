import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';

import { cn } from '@/lib/utils';

const buttonVariants = cva('', {
  variants: {
    variant: {
      /** Solid purple call to action */
      default: 'bg-primary text-primary-foreground hover:bg-primary/90',
      /** Raised neutral chip: the theme toggle */
      outline:
        'border border-border bg-accent text-muted-foreground transition-[color,background,border-color] hover:border-glass-border hover:bg-glass hover:text-foreground',
      /** Tinted action buttons: approve, reject, submit */
      success:
        'border border-green-border bg-[rgba(34,197,94,0.12)] text-green hover:bg-[rgba(34,197,94,0.22)] hover:shadow-[0_0_16px_var(--green-glow)]',
      destructive:
        'border border-[rgba(239,68,68,0.12)] bg-[rgba(239,68,68,0.08)] text-red hover:bg-[rgba(239,68,68,0.18)] hover:shadow-[0_0_16px_rgba(239,68,68,0.25)]',
      soft: 'border border-glass-border bg-purple-bg text-purple hover:bg-[rgba(168,85,247,0.22)] hover:shadow-[0_0_16px_var(--purple-glow)]',
      /** Clear, flat tinted glass, in the color of the project card it is on */
      glass: 'glass font-mono whitespace-nowrap',
      /** No surface of its own */
      ghost: '',
      /** Quiet text link in mono */
      link: 'font-mono text-fg-quaternary transition-colors hover:text-purple',
    },
    size: {
      default: 'inline-flex items-center justify-center rounded-md px-3 py-1.5',
      sm: 'flex items-center gap-1.5 rounded-md px-[0.6rem] py-[0.3rem] max-md:p-[0.35rem]',
      action:
        'rounded-lg px-4 py-[0.65rem] font-mono text-[0.75rem] tracking-[0.05em] transition-all duration-150 ease-out',
      /** On a card: a button with words, and a square one with only an icon */
      card: 'inline-flex h-[30px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-data leading-none',
      'card-icon': 'grid size-[30px] shrink-0 place-items-center rounded-md',
      none: '',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
