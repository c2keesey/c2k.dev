import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Scramble } from './scramble';
import { getTheme, turnTheme, type Theme } from '@/lib/theme';

export function ThemeToggle() {
  const [theme, setLocal] = useState<Theme>('dark');

  // The inline script in the page head may have applied a saved theme already.
  useEffect(() => setLocal(getTheme()), []);

  const next = theme === 'dark' ? 'warm' : 'dark';
  return (
    <Button
      variant="link"
      size="none"
      className="text-[0.75rem]"
      onClick={() => {
        turnTheme(next);
        setLocal(next);
      }}
    >
      <Scramble text={next === 'warm' ? 'light' : 'dark'} delay={350} />
    </Button>
  );
}
