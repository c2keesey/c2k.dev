import { useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { SMALL, type SmallProject } from '@/data/projects';
import { inkOf } from '@/lib/network';
import { ShowcaseHeader, ShowcaseLink, ShowcaseShell, ShowcaseTagline } from './kit';

const GROUPS = [...new Set(SMALL.map((p) => p.group))].map((name) => ({
  name,
  projects: SMALL.filter((p) => p.group === name),
}));

/** Every build too small for a card of its own, one line each until it is opened. */
export function SmallShowcase() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ShowcaseShell tint="163, 171, 196">
      <ShowcaseHeader name="Small Projects" badge={`${SMALL.length} projects`} />
      <ShowcaseTagline className="mb-4">I made each of these for one job</ShowcaseTagline>
      <div className="grid items-start gap-x-8 gap-y-5 sm:grid-cols-2">
        {GROUPS.map(({ name, projects }) => (
          <section key={name}>
            <h3 className="border-b pb-1 text-[0.75rem] font-semibold text-fg-secondary">{name}</h3>
            {projects.map((p) => (
              <Row key={p.id} project={p} open={open === p.id} onOpen={(on) => setOpen(on ? p.id : null)} />
            ))}
          </section>
        ))}
      </div>
    </ShowcaseShell>
  );
}

function Row({
  project: p,
  open,
  onOpen,
}: {
  project: SmallProject;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpen}
      style={{ '--tint': p.color, '--tint-ink': inkOf(p) } as CSSProperties}
      className="border-b border-border/60 last:border-b-0 warm:[--tint:var(--tint-ink)]!"
    >
      <CollapsibleTrigger className="group/row flex w-full cursor-pointer items-center gap-2.5 rounded-xs py-2 text-left outline-none focus-visible:outline-1 focus-visible:outline-[rgb(var(--tint))]">
        <span
          aria-hidden="true"
          className="ml-0.5 size-2 shrink-0 rotate-45 border border-[rgb(var(--tint))] transition-[background] group-hover/row:bg-[rgba(var(--tint),0.5)] group-data-[state=open]/row:bg-[rgb(var(--tint))]"
        />
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-[0.75rem] font-medium text-[rgba(var(--tint),calc(0.9*var(--press)))]">
            {p.name}
          </span>
          <span className="block truncate text-[0.7rem] text-fg-tertiary">{p.tagline}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 shrink-0 text-fg-faint transition-[rotate,color] group-hover/row:text-fg-tertiary group-data-[state=open]/row:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
        <div className="pb-3 pl-5">
          <p className="mb-2 text-[0.75rem] leading-[1.5] text-fg-tertiary">{p.description}</p>
          <div className="flex flex-wrap gap-1">
            {p.tech.map((t) => (
              <Badge key={t} variant="tech" className="text-[0.6rem]">
                {t}
              </Badge>
            ))}
          </div>
          {p.link && (
            <ShowcaseLink href={p.link} className="mt-2 inline-block text-[0.7rem] text-[rgba(var(--tint),calc(0.8*var(--press)))]">
              {p.linkText} ↗
            </ShowcaseLink>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
