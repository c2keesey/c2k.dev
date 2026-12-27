import type { CSSProperties, ReactNode } from 'react';

import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { useChart } from '@/components/chart/chart-state';
import { useSiteData } from '@/hooks/use-site-data';
import { COMPANY } from '@/lib/company';
import { timeAgo } from '@/lib/time';
import { cn } from '@/lib/utils';

const ROW =
  'group/row flex animate-[building-fade-in_0.4s_ease-out_both] items-center gap-3 px-5 py-2 transition-[background] duration-150';
const DOT = 'size-[5px] shrink-0 rounded-full';

function RowInfo({ name, detail, quiet }: { name: ReactNode; detail: string; quiet?: boolean }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-[0.1rem]">
      <span
        className={cn(
          'font-mono text-[0.8rem] font-medium',
          quiet ? 'text-fg-tertiary' : 'text-purple',
        )}
      >
        {name}
      </span>
      {detail && (
        <span
          className={cn(
            'truncate font-mono text-[0.68rem] text-fg-faint',
            quiet && 'tracking-[0.02em]',
          )}
        >
          {detail}
        </span>
      )}
    </span>
  );
}

const TIME =
  'shrink-0 font-mono text-[0.65rem] whitespace-nowrap text-fg-faint group-hover/row:text-fg-tertiary';

const stagger = (i: number): CSSProperties => ({ animationDelay: `${i * 120}ms` });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Repos pushed this week, live from GitHub. Company work shows as MAIA and private work as
 * counts, never names.
 * Pointing at a row lights its swells on the chart.
 */
export function BuildingCard() {
  const { activity } = useSiteData();
  const { setFocus } = useChart();
  const repos = activity?.repos ?? [];
  const company = activity?.company ?? { pushes: 0, pushedAt: '' };
  const hidden = activity?.private ?? { repos: 0, pushes: 0 };

  const loaded = activity !== undefined;
  if (loaded && repos.length === 0 && company.pushes === 0 && hidden.repos === 0) return null;

  return (
    <Card className="relative overflow-hidden bg-glass-heavy border-l-2 border-l-purple before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-[linear-gradient(90deg,var(--purple),transparent_60%)] before:opacity-50">
      <CardHeader>
        <span className="size-1.5 shrink-0 animate-[building-glow_2s_ease-in-out_infinite] rounded-full bg-purple shadow-[0_0_6px_var(--purple),0_0_12px_var(--purple-glow)]" />
        <CardTitle>currently building</CardTitle>
      </CardHeader>
      <div className="flex flex-col py-2">
        {repos.map((repo, i) => (
          <a
            key={repo.url}
            href={repo.url}
            target="_blank"
            rel="noopener"
            className={cn(ROW, 'hover:bg-purple-bg-subtle')}
            style={stagger(i)}
            onPointerEnter={() => setFocus(repo.name)}
            onPointerLeave={() => setFocus(undefined)}
            onFocus={() => setFocus(repo.name)}
            onBlur={() => setFocus(undefined)}
          >
            <span
              className={cn(
                DOT,
                'bg-purple opacity-60 group-hover/row:opacity-100 group-hover/row:shadow-[0_0_6px_var(--purple-dim)]',
              )}
            />
            <RowInfo name={repo.name} detail={repo.lastCommit || repo.description} />
            <span className={TIME}>{repo.pushedAt ? timeAgo(repo.pushedAt) : ''}</span>
          </a>
        ))}
        {company.pushes > 0 && (
          <div
            className={cn(ROW, 'cursor-default')}
            style={stagger(repos.length)}
            onPointerEnter={() => setFocus(COMPANY)}
            onPointerLeave={() => setFocus(undefined)}
          >
            <span
              className={cn(
                DOT,
                'bg-purple opacity-60 group-hover/row:opacity-100 group-hover/row:shadow-[0_0_6px_var(--purple-dim)]',
              )}
            />
            <RowInfo
              name={COMPANY}
              detail={`${plural(company.pushes, 'push', 'pushes')} this week`}
            />
            <span className={TIME}>{timeAgo(company.pushedAt)}</span>
          </div>
        )}
        {hidden.repos > 0 && (
          <div
            className={cn(ROW, 'cursor-default')}
            style={stagger(repos.length + 1)}
            onPointerEnter={() => setFocus(null)}
            onPointerLeave={() => setFocus(undefined)}
          >
            <span
              className={cn(
                DOT,
                'bg-orange opacity-50 group-hover/row:opacity-100 group-hover/row:shadow-[0_0_6px_var(--purple-dim)]',
              )}
            />
            <RowInfo
              quiet
              name={`${repos.length + company.pushes > 0 ? '+ ' : ''}${plural(hidden.repos, 'private repo', 'private repos')}`}
              detail={`${plural(hidden.pushes, 'push', 'pushes')} this week · names redacted`}
            />
            <span className={TIME} />
          </div>
        )}
      </div>
    </Card>
  );
}
