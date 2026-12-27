import { Fragment, useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCanvas } from '@/hooks/use-canvas';
import { cn } from '@/lib/utils';
import { createGauntlet, type FluxEffect } from './flux-engine';
import {
  ShowcaseFooter,
  ShowcaseHeader,
  ShowcaseLink,
  ShowcasePhoto,
  ShowcaseShell,
  ShowcaseTagline,
  ShowcaseText,
  TechStack,
} from './kit';

const EFFECTS: { id: FluxEffect; title: string }[] = [
  { id: 'blast', title: 'Ring-by-ring expanding pulse' },
  { id: 'lightning', title: 'Jagged bolt with flash' },
  { id: 'fire', title: 'Heat simulation' },
  { id: 'firework', title: 'Particle explosion' },
  { id: 'casimir', title: 'Ring segments paint & erase' },
  { id: 'twinkle', title: 'Fading stars' },
  { id: 'pew', title: 'Projectile shot' },
];

const SPECS = [
  ['300', 'LEDs'],
  ['5', 'buttons'],
  ['15+', 'effects'],
  ['ESP32', 'brain'],
];

export function FluxGauntletShowcase() {
  const [effect, setEffect] = useState<FluxEffect>('firework');
  const gauntlet = useRef<ReturnType<typeof createGauntlet>>(undefined);
  const canvas = useCanvas((view) => {
    gauntlet.current = createGauntlet(view);
    return gauntlet.current.draw;
  });

  // Ember on dark, a deeper burnt orange on warm; text runs a little lighter
  return (
    <ShowcaseShell
      tint="var(--ember)"
      className="[--ember-text:255,130,70] [--ember:255,100,50] warm:[--ember-text:176,46,4] warm:[--ember:190,56,10]"
      cardClassName="warm:border-[rgba(var(--tint),0.35)]"
      backdrop={
        <div className="pointer-events-none absolute top-[-50%] left-[-50%] size-[200%] animate-[fg-glow-shift_8s_ease-in-out_infinite_alternate] bg-[radial-gradient(ellipse_at_30%_20%,rgba(255,80,30,0.06)_0%,transparent_50%),radial-gradient(ellipse_at_70%_80%,rgba(140,50,255,0.04)_0%,transparent_50%)]" />
      }
    >
      <ShowcaseHeader
        name="Flux Gauntlet"
        nameClassName="bg-[linear-gradient(135deg,#ff6b35,#c850c0,#6a5aff)] bg-clip-text text-[1.2rem] text-foreground [-webkit-text-fill-color:transparent]"
        badge="wearable"
        badgeClassName="text-[rgba(var(--ember-text),0.9)] warm:bg-[rgba(var(--tint),0.1)] warm:text-[rgba(var(--ember-text),0.85)]"
      />
      <ShowcaseTagline>Wearable LED instrument</ShowcaseTagline>
      <ShowcaseText>
        300 WS2812 LEDs on my forearm, plus a button per finger, a rotary encoder and an OLED. The
        LEDs are addressed as a 3D cylinder rather than a strip, so blasts and fire rings travel
        around the arm. 15+ effects, switchable mid-song.
      </ShowcaseText>

      <ShowcasePhoto
        src="/flux-gauntlet.gif"
        alt="Flux Gauntlet in action"
        className="border-[rgba(var(--tint),0.15)]"
      />

      {/* LEDs only show against the dark */}
      <div data-lit className="mb-3 overflow-hidden rounded-lg border border-[rgba(var(--tint),0.15)] bg-overlay warm:bg-[#150f1c]">
        <canvas ref={canvas} className="block h-[120px] w-full" />
        <div className="flex overflow-x-auto border-t border-[rgba(var(--tint),0.1)] [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {EFFECTS.map(({ id, title }) => (
            <Button
              key={id}
              variant="ghost"
              size="none"
              title={title}
              aria-pressed={id === effect}
              onClick={() => {
                setEffect(id);
                gauntlet.current?.setEffect(id);
              }}
              className={cn(
                'flex-[1_0_auto] border-r border-[rgba(var(--tint),0.1)] px-2 py-[0.4rem] font-mono text-[0.55rem] tracking-[0.05em] whitespace-nowrap uppercase transition-[background,color] duration-150 last:border-r-0',
                id === effect
                  ? 'bg-[rgba(var(--tint),0.12)] text-[rgba(var(--ember-text),0.9)] warm:hover:bg-[rgba(var(--tint),0.08)]'
                  : 'text-fg-quaternary hover:bg-[rgba(var(--tint),0.08)] hover:text-fg-tertiary',
              )}
            >
              {id}
            </Button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex items-center justify-center gap-3 rounded-md border border-[rgba(var(--tint),0.1)] bg-[rgba(var(--tint),0.03)] py-[0.6rem]">
        {SPECS.map(([value, label], i) => (
          <Fragment key={label}>
            {i > 0 && <div className="h-6 w-px bg-[rgba(var(--tint),0.15)]" />}
            <div className="flex flex-col items-center gap-[0.1rem]">
              <span className="font-mono text-[0.9rem] font-bold text-[rgba(var(--ember-text),0.9)]">
                {value}
              </span>
              <span className="font-mono text-[0.55rem] tracking-[0.05em] text-fg-quaternary uppercase">
                {label}
              </span>
            </div>
          </Fragment>
        ))}
      </div>

      <TechStack items={['C++', 'PlatformIO', 'FastLED', 'ESP32', 'U8g2', 'WS2812']} />

      <ShowcaseFooter>
        <Badge variant="note" className="text-[rgba(var(--ember-text),calc(0.5*var(--press)))]">
          hand-written · 2024
        </Badge>
        <ShowcaseLink
          href="https://github.com/c2keesey/Flux-Gauntlet"
          className="text-[rgba(var(--ember-text),calc(0.5*var(--press)))] hover:text-[rgba(var(--ember-text),0.9)] warm:hover:text-[rgba(var(--ember-text),1)]"
        >
          github.com/c2keesey/Flux-Gauntlet ↗
        </ShowcaseLink>
      </ShowcaseFooter>
    </ShowcaseShell>
  );
}
