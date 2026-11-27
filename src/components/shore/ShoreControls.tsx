import * as React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BASE } from '@/lib/site';

/**
 * The one control the walk needs: which way the water is. On the beach it points
 * offshore; out at sea it points back to shore. The address bar follows along, so
 * /projects is simply "already at sea" and either URL can be shared.
 */
export default function ShoreControls() {
  const [atSea, setAtSea] = React.useState(false);

  React.useEffect(() => {
    const sea = document.getElementById('sea');
    if (!sea) return;
    let last: boolean | null = null;
    const check = () => {
      const now = sea.getBoundingClientRect().top < window.innerHeight * 0.5;
      if (now === last) return;
      last = now;
      setAtSea(now);
      const path = now ? `${BASE}/projects` : `${BASE}/`;
      if (location.pathname.replace(/\/$/, '') !== path.replace(/\/$/, '')) {
        history.replaceState(history.state, '', now ? path + location.hash : path);
      }
      document.title = now ? 'Projects · c2k' : 'c2k';
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, []);

  const go = () => {
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (atSea) window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    else document.getElementById('sea')?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  };

  return (
    <Button variant="chrome" onClick={go} aria-label={atSea ? 'Back to shore (home)' : 'Head offshore to the project network'}>
      {atSea ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
      {atSea ? 'shore' : 'offshore'}
    </Button>
  );
}
