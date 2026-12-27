import { useState, type CSSProperties, type ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { toInk } from '@/lib/network';
import { cn } from '@/lib/utils';

// The parts every project showcase shares. Set `tint` ("r, g, b") on the shell
// and badges, notes and links inside pick it up through `--tint`. The light theme takes it
// down to an ink that reads on white.

/** Outer block and frosted card. `backdrop` sits behind the content. */
export function ShowcaseShell({
  tint,
  className,
  cardClassName,
  style,
  backdrop,
  children,
  ...props
}: {
  tint: string;
  className?: string;
  cardClassName?: string;
  style?: CSSProperties;
  backdrop?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn('mb-8 warm:[--tint:var(--tint-ink)]!', className)}
      style={
        {
          '--tint': tint,
          '--tint-ink': tint.startsWith('var') ? tint : toInk(tint),
          ...style,
        } as CSSProperties
      }
      {...props}
    >
      <Card
        className={cn(
          'relative overflow-hidden rounded-2xl border-[rgba(var(--tint),calc(0.12*var(--press)))] p-7 text-foreground',
          cardClassName,
        )}
      >
        {backdrop}
        <div className="relative z-1">{children}</div>
      </Card>
    </div>
  );
}

export function ShowcaseHeader({
  name,
  nameClassName,
  badge,
  badgeClassName,
  className,
}: {
  name: ReactNode;
  nameClassName?: string;
  badge: string;
  badgeClassName?: string;
  className?: string;
}) {
  return (
    <div
      data-slot="showcase-header"
      className={cn('mb-3 flex items-center justify-between', className)}
    >
      {typeof name === 'string' ? (
        <span
          className={cn(
            'font-mono text-[1.1rem] font-bold text-[rgba(var(--tint),calc(0.9*var(--press)))]',
            nameClassName,
          )}
        >
          {name}
        </span>
      ) : (
        name
      )}
      <Badge className={badgeClassName}>{badge}</Badge>
    </div>
  );
}

export function ShowcaseTagline({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      className={cn('mb-[0.35rem] text-[1rem] font-semibold text-fg-secondary', className)}
      {...props}
    />
  );
}

export function ShowcaseText({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      className={cn('mb-3 text-[0.8rem] leading-[1.5] text-fg-tertiary', className)}
      {...props}
    />
  );
}

/** Project photo. The frame shows once the file has loaded, so a missing one leaves no trace. */
export function ShowcasePhoto({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div
      className={cn('mb-3 overflow-hidden rounded-lg border', className)}
      style={loaded ? undefined : { display: 'none' }}
    >
      <img
        src={src}
        alt={alt}
        className="block h-auto max-h-[200px] w-full object-cover"
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}

export function TechStack({ items, className }: { items: string[]; className?: string }) {
  return (
    <div className={cn('mb-3 flex flex-wrap gap-[0.35rem]', className)}>
      {items.map((item) => (
        <Badge key={item} variant="tech">
          {item}
        </Badge>
      ))}
    </div>
  );
}

export function ShowcaseFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-wrap items-center justify-between gap-2', className)}
      {...props}
    />
  );
}

export function ShowcaseLink({ className, ...props }: React.ComponentProps<'a'>) {
  return (
    <a
      target="_blank"
      rel="noopener"
      className={cn(
        'font-mono text-[0.75rem] text-[rgba(var(--tint),calc(0.5*var(--press)))] transition-colors hover:text-[rgba(var(--tint),0.9)]',
        className,
      )}
      {...props}
    />
  );
}
