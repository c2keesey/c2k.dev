import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

const LIGHTS = ['#ff5f57', '#febc2e', '#28c840'];

/** Terminal window with traffic lights and a title. A screen, so it is dark in either theme. */
export function Terminal({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Card data-lit className="overflow-hidden warm:rounded-xl! warm:bg-(--bg)!" onClick={onClick}>
      <div className="flex items-center gap-1.5 border-b bg-[rgba(22,22,24,0.8)] px-3.5 py-2.5">
        {LIGHTS.map((color) => (
          <span key={color} className="size-2.5 rounded-full" style={{ background: color }} />
        ))}
        <span className="ml-auto font-mono text-[0.7rem] text-muted-foreground">{title}</span>
      </div>
      {children}
    </Card>
  );
}

/** Purple link chip to a repo */
export function RepoTag(props: React.ComponentProps<'a'>) {
  return (
    <Badge
      asChild
      className="bg-purple-bg text-[0.7rem] tracking-normal text-purple normal-case transition-[background] hover:bg-purple-glow"
    >
      <a target="_blank" rel="noopener" {...props} />
    </Badge>
  );
}
