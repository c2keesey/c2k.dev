import * as React from 'react';

import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'w-full rounded-md border border-input bg-transparent text-foreground placeholder:text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
