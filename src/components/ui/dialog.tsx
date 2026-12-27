import * as React from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';

import { cn } from '@/lib/utils';

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger(props: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogTitle(props: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="dialog-title" {...props} />;
}

/** Blurred backdrop with its content inside it, top-aligned so content can grow downward. */
function DialogContent({
  className,
  overlayClassName,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { overlayClassName?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className={cn(
          'fixed inset-0 z-200 flex items-start justify-center bg-overlay-heavy backdrop-blur-[6px] duration-300 ease-snap data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
          overlayClassName,
        )}
      >
        <DialogPrimitive.Content
          data-slot="dialog-content"
          aria-describedby={undefined}
          className={cn('relative outline-none', className)}
          {...props}
        />
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  );
}

/** Content that opens in place inside `container`, with nothing behind it. For `modal={false}`. */
function DialogPanel({
  className,
  container,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { container: HTMLElement }) {
  return (
    <DialogPrimitive.Portal container={container}>
      <DialogPrimitive.Content
        data-slot="dialog-panel"
        aria-describedby={undefined}
        className={cn(
          'absolute outline-none duration-300 ease-snap data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-5 data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-5 motion-reduce:animate-none!',
          className,
        )}
        {...props}
      />
    </DialogPrimitive.Portal>
  );
}

export { Dialog, DialogTrigger, DialogClose, DialogTitle, DialogContent, DialogPanel };
