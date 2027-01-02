import { useState, type CSSProperties } from 'react';
import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { SMALL, type SmallProject } from '@/data/projects';
import { inkOf } from '@/lib/network';
import { ShowcaseHeader, ShowcaseShell, ShowcaseTagline } from './kit';

/** Side by side where there is room, so opening a line moves only the ones under it */
const COLUMNS: SmallProject['group'][][] = [
  ['Automations', 'Music'],
  ['For Claude Code', 'Experiments'],
];

/** Every build too small for a card of its own, one line each until it is opened. */
export function SmallShowcase() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ShowcaseShell tint="163, 171, 196">
      <ShowcaseHeader name="Small Projects" badge={`${SMALL.length} projects`} />
      <ShowcaseTagline className="mb-4">I made each of these for one job</ShowcaseTagline>
      <div className="grid items-start gap-x-8 gap-y-5 sm:grid-cols-2">
        {COLUMNS.map((groups) => (
          <div key={groups[0]} className="grid gap-y-5">
            {groups.map((group) => (
              <section key={group}>
                <h3 className="border-b pb-1 text-body font-semibold text-fg-secondary">{group}</h3>
                {SMALL.filter((p) => p.group === group).map((p) => (
                  <Row key={p.id} project={p} open={open === p.id} onOpen={(on) => setOpen(on ? p.id : null)} />
                ))}
              </section>
            ))}
          </div>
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
      <CollapsibleTrigger className="group/row flex w-full cursor-pointer items-center gap-2.5 rounded-xs py-1.5 max-sm:py-2 text-left outline-none focus-visible:outline-1 focus-visible:outline-[rgb(var(--tint))]">
        <span
          aria-hidden="true"
          className="ml-0.5 size-2 shrink-0 rotate-45 border border-[rgb(var(--tint))] transition-[background] group-hover/row:bg-[rgba(var(--tint),0.5)] group-data-[state=open]/row:bg-[rgb(var(--tint))]"
        />
        <span className="shrink-0 font-mono text-body font-medium text-[rgba(var(--tint),calc(0.9*var(--press)))]">
          {p.name}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-data text-fg-tertiary">
          {p.tagline}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 shrink-0 text-fg-faint transition-[rotate,color] group-hover/row:text-fg-tertiary group-data-[state=open]/row:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
        <div className="pb-3 pl-5">
          <p className="mb-2 text-body text-fg-tertiary">{p.description}</p>
          <p className="font-mono text-label leading-[1.5] text-fg-tertiary">{p.tech.join(' · ')}</p>
          {p.link && (
            <Button asChild variant="glass" size="card" className="mt-2.5">
              <a href={p.link} target="_blank" rel="noopener">
                {p.linkText} <span aria-hidden="true">↗</span>
              </a>
            </Button>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
