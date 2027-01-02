import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toInk } from '@/lib/network';
import { cn } from '@/lib/utils';

// The parts every project showcase shares. docs/design-system.md says how they go together. Set `tint` ("r, g, b") on the shell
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
          '--tint-lit': tint,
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
            'font-mono text-name font-bold text-[rgba(var(--tint),calc(0.9*var(--press)))]',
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
      className={cn('mb-[0.35rem] text-title font-semibold text-fg-secondary', className)}
      {...props}
    />
  );
}

export function ShowcaseText({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      className={cn('mb-3 text-body text-fg-tertiary', className)}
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

/** The bold line, with the demo's controls at the end of it. */
export function ShowcaseTitle({ controls, children }: { controls?: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-1 flex min-h-[30px] items-center justify-between gap-4">
      <ShowcaseTagline className="mb-0">{children}</ShowcaseTagline>
      {controls && <div className="flex shrink-0 gap-2">{controls}</div>}
    </div>
  );
}

/**
 * What the demo is doing right now, in a sentence. It keeps room for two lines on a phone, so
 * nothing under it moves when the sentence changes.
 */
export function ShowcaseCaption({ className, ...props }: React.ComponentProps<'p'>) {
  return <ShowcaseText className={cn('min-h-[1.5em] max-md:min-h-[3em]', className)} {...props} />;
}

/** Something that makes its own light, such as LEDs or a terminal. It is dark in either theme. */
export function ShowcaseScreen({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-lit
      className={cn(
        'overflow-hidden rounded-lg border border-[rgba(var(--tint),0.16)] bg-[#0b0b0f] text-foreground warm:[--tint:var(--tint-lit)]',
        className,
      )}
      {...props}
    />
  );
}

/** A heading for a second part of a card. */
export function ShowcaseLabel({ className, ...props }: React.ComponentProps<'h3'>) {
  return <h3 className={cn('mb-2 text-body font-semibold text-fg-secondary', className)} {...props} />;
}

/** Pick one of a few. A piece of glass slides to the one that is picked. */
export function GlassTabs<T extends string>({
  label,
  options,
  value,
  onPick,
  className,
}: {
  label: string;
  options: readonly { id: T; name: string; title?: string }[];
  value: T;
  onPick: (id: T) => void;
  className?: string;
}) {
  const tray = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<CSSProperties>();
  const picked = options.findIndex(({ id }) => id === value);

  useLayoutEffect(() => {
    const el = tray.current!;
    const place = () => {
      const button = el.querySelectorAll('button')[picked];
      if (!button) return;
      setPill({ width: button.offsetWidth, translate: `${button.offsetLeft}px` });
      // Only the tray scrolls, never the card around it
      el.scrollTo({ left: button.offsetLeft - (el.clientWidth - button.offsetWidth) / 2, behavior: 'smooth' });
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(el);
    return () => resized.disconnect();
  }, [picked]);

  return (
    <div
      ref={tray}
      role="group"
      aria-label={label}
      className={cn(
        'relative flex overflow-x-auto rounded-lg border border-[rgba(var(--tint),calc(0.12*var(--press)))] bg-[rgba(var(--tint),0.04)] p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {pill && (
        <span
          aria-hidden="true"
          data-state="on"
          style={pill}
          className="glass absolute inset-y-[3px] left-0 rounded-md [transition:translate_0.35s_var(--ease-snap),width_0.35s_var(--ease-snap)]! motion-reduce:transition-none!"
        />
      )}
      {options.map(({ id, name, title }) => (
        <button
          key={id}
          type="button"
          title={title}
          aria-pressed={id === value}
          onClick={() => onPick(id)}
          className="relative flex-[1_0_auto] cursor-pointer rounded-md px-2.5 py-[0.4rem] font-mono text-label leading-none whitespace-nowrap text-fg-tertiary transition-colors hover:text-fg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[rgb(var(--tint))] aria-pressed:text-fg-secondary"
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** How every card ends: when it was made and with what, then where to go next. */
export function ShowcaseFacts({
  made,
  tech,
  links = [],
  note,
  className,
}: {
  /** A year, or what there is to say about when */
  made?: string;
  tech: string[];
  /** At most two, the best one last */
  links?: { href: string; name: string }[];
  /** What is real and what is recorded, if a visitor could take it for live */
  note?: string;
  className?: string;
}) {
  return (
    <div
      data-slot="showcase-facts"
      className={cn(
        'mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[rgba(var(--tint),calc(0.1*var(--press)))] pt-4',
        className,
      )}
    >
      <ul className="flex min-w-0 flex-1 basis-[200px] flex-wrap gap-x-3 gap-y-1 font-mono text-label text-fg-tertiary">
        {made && <li className="text-[color-mix(in_srgb,rgb(var(--tint))_72%,var(--text))]">{made}</li>}
        {tech.map((name) => (
          <li key={name}>{name}</li>
        ))}
        {note && <li className="w-full font-sans text-data">{note}</li>}
      </ul>
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map(({ href, name }) => (
            <Button key={href} asChild variant="glass" size="card">
              <a href={href} target="_blank" rel="noopener">
                {name} <span aria-hidden="true">↗</span>
              </a>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
