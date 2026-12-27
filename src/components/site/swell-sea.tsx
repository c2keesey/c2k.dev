import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { DAY, TRAVEL, type Swell, type SwellsResponse } from '@/lib/swells';
import { isWarmTheme } from '@/lib/theme';
import { BREAK, dayY, drawSea, landing, pickSwell, type SeaFrame } from './swell-sea-draw';

const REFRESH = 10 * 60_000;
/** The week rolls in when the page opens */
const ROLL_IN = 3400;
/** Two seconds a day */
const REPLAY = 14_000;
/** Seconds between breaks: the next swell stands up while the last runs up the sand */
const EVERY = 8;

interface Sea {
  /** undefined while loading, null when there is no reading */
  swells: Swell[] | null | undefined;
  /** Set by the sea while it is mounted */
  replay: RefObject<(() => void) | null>;
  /** Shows the day being replayed in place of today's count */
  headline: RefObject<HTMLElement | null>;
}

const SeaContext = createContext<Sea | null>(null);
const useSea = () => useContext(SeaContext)!;

export function SwellSeaProvider({ children }: { children: ReactNode }) {
  const [swells, setSwells] = useState<Sea['swells']>(undefined);
  const replay = useRef<(() => void) | null>(null);
  const headline = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch('/api/swells')
        .then((r) => (r.ok ? (r.json() as Promise<SwellsResponse>) : Promise.reject()))
        .then((body) => live && setSwells(body.swells))
        // Keep the last reading if there was one
        .catch(() => live && setSwells((s) => s ?? null));
    load();
    const timer = setInterval(load, REFRESH);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const value = useMemo(() => ({ swells, replay, headline }), [swells]);
  return <SeaContext.Provider value={value}>{children}</SeaContext.Provider>;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const dayName = (t: number) =>
  new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function describe(s: Swell) {
  return {
    name: s.repo ?? 'private repo',
    detail: `${plural(s.commits, 'commit')} ${dayName(s.at)} · lands ${dayName(s.at + TRAVEL)}`,
  };
}

/** Pointer targets that sit on top of the water */
const COVERED = '[data-slot=card], [data-slot=dialog-content], a, button, p, h1';

/**
 * The home page's background: this week's commits as swell lines, coming in from the
 * horizon. The horizon sits just above the cards; scrolling down tilts the view toward
 * the shore.
 */
export function SwellSea({ horizon: anchor }: { horizon: RefObject<HTMLElement | null> }) {
  const { swells, replay, headline } = useSea();
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const days = useRef<HTMLDivElement>(null);
  const data = useRef<Swell[]>([]);
  /** Redraws when nothing is animating */
  const invalidate = useRef(() => {});

  useEffect(() => {
    data.current = swells ?? [];
    invalidate.current();
  }, [swells]);

  useEffect(() => {
    const el = canvas.current!;
    const section = el.closest('section')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const frame: SeaFrame = {
      ctx: el.getContext('2d')!,
      w: 0,
      h: 0,
      horizon: 0,
      t: 0,
      clock: Date.now(),
      swells: [],
      breakers: [],
      warm: isWarmTheme(),
      picked: null,
      still: reduced.matches,
    };
    /** Horizon at the top of the page and at the bottom of it */
    let rest = 0;
    let tilted = 0;
    /** A run of the clock from a week ago to now */
    let run: { start: number; length: number; sky: boolean } | null = null;
    let rolledIn = false;
    let visible = true;
    let raf = 0;
    let ambient = 0;
    let nextBreak = 0;
    let turn = 0;
    let last = 0;
    const pointer = { x: 0, y: 0, on: false };

    const measure = () => {
      const w = section.clientWidth;
      const h = section.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w !== frame.w || h !== frame.h) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
        el.style.width = `${w}px`;
        el.style.height = `${h}px`;
        frame.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      frame.w = w;
      frame.h = h;
      const cards = anchor.current;
      const top = cards
        ? cards.getBoundingClientRect().top - section.getBoundingClientRect().top + section.scrollTop
        : h * 0.4;
      rest = Math.min(Math.max(top - 14, h * 0.26), h * 0.6);
      tilted = Math.min(rest, h * 0.3);
    };

    const update = (now: number) => {
      const range = section.scrollHeight - section.clientHeight;
      const scrolled = range > 0 ? Math.min(1, Math.max(0, section.scrollTop / range)) : 0;
      frame.still = reduced.matches;
      frame.horizon = rest + (tilted - rest) * scrolled;
      frame.warm = isWarmTheme();
      frame.swells = data.current;
      frame.clock = Date.now();
      if (run) {
        const p = Math.min(1, (now - run.start) / run.length);
        // The roll-in eases to a stop; the replay keeps every day the same length
        const eased = run.sky ? p : 1 - (1 - p) ** 3;
        frame.clock -= TRAVEL * (1 - eased);
        if (p === 1) run = null;
      }
      frame.t = ambient;
      frame.picked = pointer.on && !run ? pickSwell(frame, pointer.x, pointer.y, 12) : null;
    };

    /** Today's swells come ashore in the order they landed, over and over */
    const breakNext = () => {
      const inbound = landing(frame.swells, frame.clock);
      if (frame.still) {
        frame.breakers = inbound.slice(-1).map((swell) => ({ swell, time: 4.6 }));
        return;
      }
      if (run && !run.sky) nextBreak = ambient;
      else if (ambient >= nextBreak) {
        nextBreak = ambient + EVERY;
        // A lone swell is followed by a lull, not by itself
        const swell = inbound[turn++ % Math.max(inbound.length, 2)];
        if (swell) frame.breakers.push({ swell, time: 0 });
      }
    };

    const annotate = () => {
      const marks = days.current!.children;
      for (let i = 0; i < marks.length; i++) {
        (marks[i] as HTMLElement).style.transform = `translateY(${dayY(frame, i + 1)}px)`;
      }
      const tag = label.current!;
      const picked = frame.picked;
      tag.style.opacity = picked ? '1' : '0';
      if (picked) {
        const { name, detail } = describe(picked);
        tag.children[0].textContent = name;
        tag.children[1].textContent = detail;
        const x = Math.min(pointer.x + 14, frame.w - tag.offsetWidth - 12);
        tag.style.transform = `translate(${x}px, ${pointer.y - tag.offsetHeight - 10}px)`;
      }
      const line = headline.current;
      if (line && run?.sky) {
        const made = frame.swells
          .filter((s) => s.at <= frame.clock && frame.clock - s.at < DAY)
          .reduce((n, s) => n + s.commits, 0);
        line.textContent = `${dayName(frame.clock)}: ${plural(made, 'commit')} in 24 hours`;
      } else if (line) {
        line.textContent = line.dataset.now!;
      }
    };

    const paint = (now: number) => {
      update(now);
      if (!frame.w) return;
      breakNext();
      drawSea(frame);
      annotate();
    };

    const loop = (now: number) => {
      // A tab that was hidden picks up where it left off
      const passed = Math.min(0.05, (now - last) / 1000);
      ambient += passed;
      last = now;
      for (const b of frame.breakers) b.time += passed;
      frame.breakers = frame.breakers.filter((b) => b.time < BREAK);
      if (!rolledIn && data.current.length > 0) {
        rolledIn = true;
        run = { start: now, length: ROLL_IN, sky: false };
      }
      paint(now);
      raf = requestAnimationFrame(loop);
    };

    const sync = () => {
      cancelAnimationFrame(raf);
      if (reduced.matches) {
        run = null;
        paint(performance.now());
      } else if (visible && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    invalidate.current = () => {
      if (reduced.matches) paint(performance.now());
    };

    replay.current = () => {
      if (!reduced.matches) run = { start: performance.now(), length: REPLAY, sky: true };
    };

    const onPointer = (e: PointerEvent) => {
      const box = section.getBoundingClientRect();
      pointer.x = e.clientX - box.left;
      pointer.y = e.clientY - box.top;
      pointer.on = !(e.target as Element).closest(COVERED);
      invalidate.current();
    };
    const onLeave = () => {
      pointer.on = false;
      invalidate.current();
    };
    const onScroll = () => {
      if (pointer.on) pointer.on = false;
      invalidate.current();
    };

    measure();
    const resized = new ResizeObserver(() => {
      measure();
      invalidate.current();
    });
    resized.observe(section);
    if (anchor.current?.parentElement) resized.observe(anchor.current.parentElement);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    seen.observe(el);
    const themed = new MutationObserver(() => invalidate.current());
    themed.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    const minute = setInterval(() => invalidate.current(), 60_000);
    section.addEventListener('pointermove', onPointer, { passive: true });
    section.addEventListener('pointerdown', onPointer, { passive: true });
    section.addEventListener('pointerleave', onLeave);
    section.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(minute);
      resized.disconnect();
      seen.disconnect();
      themed.disconnect();
      section.removeEventListener('pointermove', onPointer);
      section.removeEventListener('pointerdown', onPointer);
      section.removeEventListener('pointerleave', onLeave);
      section.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
      replay.current = null;
    };
  }, [anchor, replay, headline]);

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none sticky top-0 h-0">
        <canvas ref={canvas} className="absolute top-0 left-0" />
        <div ref={days} className="font-mono text-[0.6rem] text-fg-tertiary">
          {Array.from({ length: 7 }, (_, i) => (
            <span
              key={i}
              className="absolute top-[-0.6em] right-1 rounded-sm bg-background/75 px-1 py-px leading-none"
            >
              {i + 1}d
            </span>
          ))}
        </div>
      </div>
      {/* Above the cards, which scroll over the water */}
      <div aria-hidden="true" className="pointer-events-none sticky top-0 z-10 h-0">
        <div
          ref={label}
          className="absolute top-0 left-0 flex flex-col gap-0.5 rounded-md border border-glass-border bg-glass-heavy px-3 py-2 font-mono whitespace-nowrap opacity-0 backdrop-blur-[8px] transition-opacity duration-150"
        >
          <span className="text-[0.75rem] text-foreground" />
          <span className="text-[0.65rem] text-fg-tertiary" />
        </div>
      </div>
    </>
  );
}

/** Clear water below the cards, with what the lines are and a way to run the week again */
export function OpenWater() {
  const { swells, replay, headline } = useSea();
  const now = Date.now();
  const atSea = swells?.filter((s) => now - s.at < TRAVEL) ?? [];
  const commits = atSea.reduce((n, s) => n + s.commits, 0);
  const breaking = landing(swells ?? [], now).reduce((n, s) => n + s.commits, 0);

  const summary = `${plural(commits, 'commit')} at sea, ${breaking || 'none'} breaking today`;

  return (
    <div className="flex h-[calc(100dvh-240px)] min-h-[420px] pt-6 [--card:rgba(13,12,16,0.84)] warm:[--card:rgba(247,242,237,0.88)]">
      {atSea.length > 0 && (
        <Card className="h-fit w-full overflow-hidden lg:w-[calc(50%-12px)]">
          <CardHeader>
            <CardTitle>swell</CardTitle>
          </CardHeader>
          <div className="flex flex-col items-start gap-2 px-5 pt-2 pb-4 font-mono">
            <p
              ref={headline as RefObject<HTMLParagraphElement | null>}
              data-now={summary}
              className="text-[0.8rem] text-fg-secondary"
            >
              {summary}
            </p>
            <p className="text-[0.7rem] leading-[1.6] text-fg-tertiary">
              Each line is 1 to 10 commits, thicker with more. It takes 7 days to reach the beach.
            </p>
            <Button
              variant="link"
              size="none"
              className="text-[0.75rem] text-purple hover:opacity-70 motion-reduce:hidden"
              onClick={() => replay.current?.()}
            >
              replay the week
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
