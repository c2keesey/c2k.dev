import { useEffect, useState } from 'react';

import { SHOWCASES } from '.';

/** Temporary: one showcase on its own, sized like the focus dialog (or `?w=` px wide). */
export function ShowcasePreview() {
  const [q, setQ] = useState<URLSearchParams>();
  useEffect(() => setQ(new URLSearchParams(location.search)), []);
  const Showcase = SHOWCASES[q?.get('id') ?? ''];
  if (!q || !Showcase) return null;
  const w = q.get('w');
  return (
    <div
      id="preview"
      className={w ? 'mx-auto' : 'mx-auto max-h-[85vh] w-[92%] max-w-[640px] overflow-y-auto [zoom:1.1] [scrollbar-color:var(--text-ghost)_transparent] [scrollbar-width:thin]'}
      style={w ? { width: `${w}px` } : undefined}
    >
      <Showcase />
    </div>
  );
}
