import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { ROUTES, type Route } from '@/components/system';
import { PROJECTS, ROUTE_ORDER } from '@/data/projects';

/** The route legend: one chip per metro line, pressing one focuses it. Shared by the map and the swells. */
export function Legend({ routeFocus, onRouteFocus }: { routeFocus: Route | null; onRouteFocus: (r: Route | null) => void }) {
  const projects = PROJECTS.filter((p) => p.kind === 'project').length;
  return (
    <nav aria-label="Routes" className="absolute bottom-4 left-6 z-30 flex flex-col gap-2">
      <ul className="flex flex-wrap items-center gap-1">
        {ROUTE_ORDER.map((route) => {
          const r = ROUTES[route];
          const n = PROJECTS.filter((p) => p.route === route).length;
          const on = routeFocus === route;
          return (
            <li key={route}>
              <Button
                variant="chrome"
                aria-pressed={on}
                data-state={on ? 'on' : 'off'}
                onClick={() => onRouteFocus(on ? null : route)}
                className="gap-1.5"
              >
                <span className="h-0.5 w-3.5 rounded-full" style={{ background: r.stroke }} aria-hidden />
                <span className={on ? r.text : undefined}>{r.name}</span>
                <span className="text-faint-foreground tabular">{n}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="chrome flex items-center gap-3 pl-2">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-3 rounded-[2px] border border-border-strong" aria-hidden /> projects {projects}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2 rotate-45 rounded-[1px] border border-border-strong" aria-hidden /> small builds {PROJECTS.length - projects}
        </span>
        <span className="text-faint-foreground/80">
          <Kbd>esc</Kbd> clears
        </span>
      </p>
    </nav>
  );
}

