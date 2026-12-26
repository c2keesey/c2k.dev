import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { getTheme, setTheme, type Theme } from '@/lib/theme';

export function ThemeToggle() {
  const [theme, setLocal] = useState<Theme>('dark');

  // The inline script in the page head may have applied a saved theme already.
  useEffect(() => setLocal(getTheme()), []);

  const toggle = () => {
    const next = getTheme() === 'dark' ? 'warm' : 'dark';
    setTheme(next);
    setLocal(next);
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={toggle}
      aria-label="Toggle theme"
      title="Toggle theme"
      className="[-webkit-tap-highlight-color:transparent]"
    >
      <svg
        className="block size-3.5 shrink-0 warm:hidden"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <path
          d="M13.5 8.5a5.5 5.5 0 0 1-7-7 5.5 5.5 0 1 0 7 7z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <svg
        className="hidden size-3.5 shrink-0 warm:block"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <circle cx="8" cy="8" r="3" />
        <path
          d="M8 2v1M8 13v1M2 8h1M13 8h1M4.2 4.2l.7.7M11.1 11.1l.7.7M11.8 4.2l-.7.7M4.9 11.1l-.7.7"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-mono text-[0.6rem] tracking-[0.06em] uppercase max-md:hidden">
        {theme}
      </span>
    </Button>
  );
}
