import * as React from 'react';
import { ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { nextSunEvent } from '@/lib/ocean';
import { nextDark, skyAt } from '@/lib/sky';
import { night } from './engine';
import { sfClock, useNight } from './hooks';

/**
 * The one way on from the hero: where the evening goes, read off the real sun.
 * By day it says when the sun sets and when it's dark enough for the projects to come out;
 * at night, that they're out.
 */
export default function HeroCue() {
  const n = useNight();
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const base = now + n.hourOffset;
  const alt = skyAt(base).sun.alt;
  const set = alt > -0.8 ? nextSunEvent(base, 'set') : null;
  const dark = nextDark(base, -12);
  const reading = alt <= -12 ? 'dark now; the projects are out' : `${set ? `sunset ${sfClock(set)} · ` : ''}dark by ${sfClock(dark)}`;
  const go = () => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: night.reduced ? 'auto' : 'smooth' });
    // keyboard users land in the projects: the next Tab is the first light on the water
    document.getElementById('projects-heading')?.focus({ preventScroll: true });
  };
  return (
    <div className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[18px] border border-border bg-background/85 py-1 pr-4 pl-1 backdrop-blur-md">
      <Button variant="ghost" size="sm" onClick={go} className="gap-2 rounded-full px-3 font-mono text-xs">
        <ArrowDown className="size-3.5" />
        Go to the projects
      </Button>
      <span className="chrome text-muted-foreground">{reading}</span>
    </div>
  );
}
