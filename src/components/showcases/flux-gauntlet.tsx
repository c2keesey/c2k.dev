import { useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';

import { PauseToggle, stillness, useDemoCanvas } from './demo-kit';
import { drawArm, fingerAt } from './flux-arm';
import { Gauntlet, TOUR } from './flux-engine';
import type { FluxEffect } from './flux-effects';
import {
  GlassTabs,
  ShowcaseCaption,
  ShowcaseFacts,
  ShowcaseHeader,
  ShowcaseScreen,
  ShowcaseShell,
  ShowcaseTitle,
} from './kit';

const CAPTIONS: Record<FluxEffect, string> = {
  blast: 'I put a button on each finger. My middle one sends a pulse through all 16 rings.',
  lightning: 'My index finger fires lightning. Each bolt picks its way from ring to ring, then flashes.',
  fire: 'Fire spreads from ring to ring for as long as I hold the button down.',
  firework: 'My ring finger sets off fireworks. Each one starts at a random light.',
  casimir: 'Casimir draws its way around a ring, then goes around again and erases it.',
  twinkle: 'My pinky turns on twinkles. They drift a little as they fade in and out.',
  pew: 'Pew shoots a beam that runs all the way around each ring before the next.',
};

const OPTIONS = TOUR.map(({ id }) => ({ id, name: id }));

export function FluxGauntletShowcase() {
  const [gauntlet] = useState(() => new Gauntlet(stillness()));
  const { effect, paused } = useSyncExternalStore(
    gauntlet.subscribe,
    gauntlet.getSnapshot,
    gauntlet.getSnapshot,
  );
  const canvas = useDemoCanvas(gauntlet, [], (view) => drawArm(view, gauntlet));

  return (
    <ShowcaseShell tint="249, 115, 22">
      <ShowcaseHeader name="Flux Gauntlet" badge="hardware" />
      <ShowcaseTitle controls={<PauseToggle paused={paused} onClick={gauntlet.togglePause} />}>
        300 LEDs on my arm
      </ShowcaseTitle>
      <ShowcaseCaption>{CAPTIONS[effect]}</ShowcaseCaption>

      <ShowcaseScreen className="bg-[#08070b]">
        <Arm canvas={canvas} gauntlet={gauntlet} />
      </ShowcaseScreen>

      <GlassTabs
        label="Effects"
        options={OPTIONS}
        value={effect}
        onPick={gauntlet.pick}
        className="mt-3"
      />

      <ShowcaseFacts
        made="2024"
        tech={['C++', 'PlatformIO', 'FastLED', 'ESP32', 'U8g2', 'WS2812']}
        links={[{ href: 'https://github.com/c2keesey/Flux-Gauntlet', name: 'GitHub' }]}
        note="Simulated here. Hold a fingertip to press its button."
      />
    </ShowcaseShell>
  );
}

/** The drawing. Its fingertips can be held down, and the tabs do the same for a keyboard. */
function Arm({
  canvas,
  gauntlet,
}: {
  canvas: React.RefObject<HTMLCanvasElement | null>;
  gauntlet: Gauntlet;
}) {
  const holding = useRef(false);

  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const el = e.currentTarget;
    // The dialog is zoomed, so the box on screen is not the canvas's own size
    const box = el.getBoundingClientRect();
    const zoom = el.offsetWidth / box.width;
    return fingerAt(
      { w: el.offsetWidth, h: el.offsetHeight },
      (e.clientX - box.left) * zoom,
      (e.clientY - box.top) * zoom,
    );
  };
  const letGo = () => {
    holding.current = false;
    gauntlet.release();
  };

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      onPointerDown={(e) => {
        const finger = at(e);
        if (!finger) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        holding.current = true;
        gauntlet.press(finger);
      }}
      onPointerMove={(e) => {
        if (!holding.current) e.currentTarget.style.cursor = at(e) ? 'pointer' : '';
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onContextMenu={(e) => holding.current && e.preventDefault()}
      className="block h-[280px] w-full touch-pan-y select-none max-md:h-[172px] [-webkit-touch-callout:none]"
    />
  );
}
