// The gauntlet's effects, ported from its firmware (main/src/effects in c2keesey/Flux-Gauntlet).
// Each keeps its own 300 LEDs, as there, and is told once a tick whether its button is down.
// A tick is a sixtieth of a second.

// Real ring layout, 300 LEDs in all. The widest rings are up by the elbow.
export const RING_SIZES = [21, 27, 25, 23, 23, 22, 20, 19, 19, 19, 17, 16, 15, 12, 12, 10];
export const RINGS = RING_SIZES.length;
export const LEDS = RING_SIZES.reduce((a, b) => a + b, 0);

/** Index of each ring's first LED */
export const RING_START = RING_SIZES.map((_, ring) =>
  RING_SIZES.slice(0, ring).reduce((a, b) => a + b, 0),
);

export type FluxEffect =
  | 'blast'
  | 'lightning'
  | 'fire'
  | 'firework'
  | 'casimir'
  | 'twinkle'
  | 'pew';

export interface Effect {
  /** Red, green and blue for each LED, 0 to 255 */
  leds: Float32Array;
  /** `held` counts the ticks the button has been down, from 1, and is 0 while it is up */
  tick: (held: number) => void;
}

type Rgb = [number, number, number];

const int = (n: number) => Math.floor(Math.random() * n);

function hsv(h: number, s: number, v: number): Rgb {
  const hue = (((h % 360) + 360) % 360) / 60;
  const channel = (n: number) => {
    const k = (n + hue) % 6;
    return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [channel(5), channel(3), channel(1)];
}

/** FastLED's HeatColor: black to red, to yellow, to white */
function heatColor(heat: number): Rgb {
  if (heat < 40) return [(heat / 40) * 255, 0, 0];
  if (heat < 170) return [255, ((heat - 40) / 130) * 255, 0];
  return [255, 255, ((heat - 170) / 85) * 255];
}

/** The LEDs, and the ways an effect writes to them */
function strip() {
  const leds = new Float32Array(LEDS * 3);
  return {
    leds,
    clear: () => leds.fill(0),
    set(i: number, color: Rgb) {
      if (i >= 0 && i < LEDS) leds.set(color, i * 3);
    },
    /** Between two LEDs, each gets its share */
    add(pos: number, [r, g, b]: Rgb) {
      const i = Math.floor(pos);
      const rest = pos - i;
      for (const [at, share] of [
        [i, 1 - rest],
        [i + 1, rest],
      ]) {
        if (at < 0 || at >= LEDS) continue;
        leds[at * 3] = Math.min(255, leds[at * 3] + r * share);
        leds[at * 3 + 1] = Math.min(255, leds[at * 3 + 1] + g * share);
        leds[at * 3 + 2] = Math.min(255, leds[at * 3 + 2] + b * share);
      }
    },
  };
}

/** Takes its next color from around the wheel */
function rainbow() {
  let hue = int(360);
  return () => (hue = (hue + 37) % 360);
}

/** Blast.h: a ring of color, moving one ring at a time */
function blast(): Effect {
  const { leds, clear, set } = strip();
  const next = rainbow();
  let pulses: { ring: number; color: Rgb }[] = [];
  return {
    leds,
    tick(held) {
      clear();
      if (held) pulses.push({ ring: 0, color: hsv(next(), 1, 1) });
      for (const { ring, color } of pulses) {
        for (let j = 0; j < RING_SIZES[ring]; j++) set(RING_START[ring] + j, color);
      }
      pulses = pulses.filter((pulse) => ++pulse.ring < RINGS);
    },
  };
}

/** Lightning.h: a bolt steps from ring to ring, flashes, and fades */
function lightning(): Effect {
  const { leds, clear, set } = strip();
  const next = rainbow();
  let bolts: { path: number[]; state: 'grow' | 'flash' | 'fade'; flashes: number; hue: number; v: number }[] = [];
  return {
    leds,
    tick(held) {
      clear();
      if (held % 18 === 1) {
        // The real one starts anywhere around the ring. Here it starts on the side you can see.
        bolts.push({ path: [int(6)], state: 'grow', flashes: 0, hue: next(), v: 10 });
      }
      for (const bolt of bolts) {
        if (bolt.state === 'grow') {
          bolt.v = Math.min(255, bolt.v + 10);
          const ring = bolt.path.length - 1;
          if (ring < RINGS - 1) {
            // One ring on, and up to two LEDs to either side
            const jump = RING_SIZES[ring] + int(5) - 2;
            bolt.path.push(Math.min(LEDS - 1, bolt.path[ring] + jump));
          } else bolt.state = 'flash';
        } else if (bolt.state === 'flash') {
          bolt.v = bolt.flashes++ % 2 === 0 ? 50 : 255;
          if (bolt.flashes >= 8) bolt.state = 'fade';
        } else bolt.v -= 10;
        const color = hsv(bolt.hue, 0.3, Math.max(0, bolt.v) / 255);
        for (const led of bolt.path) set(led, color);
      }
      bolts = bolts.filter((bolt) => bolt.v > 0);
    },
  };
}

/** g_Fire.h: sparks at the first rings, and heat that drifts up the strip and cools */
function fire(): Effect {
  const { leds, set } = strip();
  const heat = new Float32Array(LEDS);
  // It rolls over at 256 like the byte it was, which is what makes it flicker
  const spark = (i: number) => (heat[i] = (heat[i] + 160 + int(95)) % 256);
  return {
    leds,
    tick(held) {
      for (let i = 0; i < LEDS; i++) {
        if (Math.random() < 0.25) heat[i] = Math.max(0, heat[i] - int(3));
      }
      for (let i = LEDS - 1; i >= 4; i--) {
        heat[i] = Math.floor(
          (heat[i] * 4 + heat[i - 1] * 5 + heat[i - 2] * 4 + heat[i - 3] * 3 + heat[i - 4] * 2) / 18,
        );
      }
      if (held) for (let n = 0; n < 10; n++) spark(int(RING_START[4]));
      for (let n = 0; n < 5; n++) if (Math.random() < 20 / 255) spark(int(5));
      for (let i = 0; i < LEDS; i++) set(i, heatColor(heat[i]));
    },
  };
}

/** FireworkShow.h: sparks fly both ways from one LED, slow down and fade */
function firework(): Effect {
  const { leds, clear, add } = strip();
  let sparks: {
    pos: number;
    speed: number;
    hue: number;
    sat: number;
    v: number;
    strength: number;
    fade: number;
    drag: number;
  }[] = [];

  function burst() {
    const center = 50 + int(LEDS - 100);
    const hue = Math.random() * 360;
    const spread = 70 + Math.random() * 290;
    // One in a hundred is a slow one with 200 sparks
    const roll = Math.random();
    const [count, strength, fade, drag] =
      roll < 0.01
        ? [200, 15, 0.993, 0.05]
        : roll < 0.06
          ? [50, 25, 0.977, 0.01]
          : [5 + int(8), 45 * (0.75 + Math.random() * 0.5), 0.955, 0.008];
    for (let n = 0; n < count; n++) {
      const speed = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 8);
      sparks.push({ pos: center, speed, hue: hue + Math.random() * spread, sat: 1, v: 255, strength, fade, drag });
    }
  }

  return {
    leds,
    tick(held) {
      clear();
      if (held % 8 === 1) burst();
      for (const s of sparks) {
        s.pos += (s.speed / s.strength) * 1.67;
        s.speed = Math.sign(s.speed) * Math.max(0, Math.abs(s.speed) - s.drag * 1.67);
        // One that has stopped goes white and out sooner
        const stopped = Math.abs(s.speed) < s.drag * 3;
        s.v *= stopped ? s.fade - 0.08 : s.fade;
        if (stopped) s.sat *= s.fade;
        add(s.pos, hsv(s.hue, s.sat, s.v / 255));
      }
      sparks = sparks.filter((s) => s.v > 4 && s.pos >= 0 && s.pos < LEDS);
    },
  };
}

/** Casimir.h: draws its way around a ring, then follows itself around rubbing it out */
function casimir(): Effect {
  const { leds, set } = strip();
  const next = rainbow();
  let arcs: { ring: number; offset: number; step: number; hue: number }[] = [];
  return {
    leds,
    tick(held) {
      if (held % 3 === 1) {
        const at = int(LEDS - 10);
        const ring = RING_START.findLastIndex((start) => start <= at);
        arcs.push({ ring, offset: int(RING_SIZES[ring]), step: 0, hue: next() });
      }
      for (const arc of arcs) {
        const size = RING_SIZES[arc.ring];
        const led = RING_START[arc.ring] + ((arc.offset + arc.step) % size);
        set(led, arc.step < size ? hsv(arc.hue + arc.step * 2, 1, 1) : [0, 0, 0]);
        arc.step++;
      }
      arcs = arcs.filter((arc) => arc.step < RING_SIZES[arc.ring] * 2);
    },
  };
}

/** Twinkle.h: lights that drift as they come and go. A press turns it on or off. */
function twinkle(): Effect {
  const { leds, clear, add } = strip();
  let on = false;
  let turn = 0;
  let stars: { pos: number; hue: number; sat: number; v: number; speed: number; rising: boolean; drift: number }[] = [];
  return {
    leds,
    tick(held) {
      clear();
      if (held === 1) {
        on = !on;
        if (!on) for (const star of stars) Object.assign(star, { rising: false, speed: star.speed + 2 });
      }
      turn += 0.3;
      if (on && stars.length < 60) {
        // Two hues go around the wheel, one three times as fast, among more blues
        const hue =
          Math.random() < 0.6
            ? 200 + Math.random() * 60
            : turn * (Math.random() < 0.5 ? 1 : 3) + Math.random() * 14;
        stars.push({
          pos: Math.random() * LEDS,
          hue,
          sat: 0.9 + Math.random() * 0.1,
          v: 0,
          speed: 1 + Math.random() * 6,
          rising: true,
          drift: (Math.random() - 0.5) * 0.06,
        });
      }
      for (const star of stars) {
        star.pos += star.drift;
        star.v = Math.min(255, star.v + (star.rising ? star.speed : -star.speed));
        if (star.v === 255) star.rising = false;
        if (star.v >= 10) add(star.pos, hsv(star.hue, star.sat, star.v / 255));
      }
      stars = stars.filter((star) => star.v > 0 && star.pos >= 0 && star.pos < LEDS);
    },
  };
}

/** Pew.h: four LEDs in a row, running the strip from its last LED to its first */
function pew(): Effect {
  const { leds, clear, add } = strip();
  const next = rainbow();
  let beams: { pos: number; color: Rgb }[] = [];
  return {
    leds,
    tick(held) {
      clear();
      if (held % 3 === 1) beams.push({ pos: LEDS - 1, color: hsv(next(), 1, 1) });
      for (const beam of beams) {
        for (let n = 0; n < 4; n++) add(beam.pos + n, beam.color);
        beam.pos--;
      }
      beams = beams.filter((beam) => beam.pos > -4);
    },
  };
}

/** Flash.h: every LED at once, in pastels. It is on my thumb. */
export function flash(): Effect {
  const { leds, set } = strip();
  const lights = Array.from({ length: LEDS }, () => ({ hue: 0, sat: 0, v: 0 }));
  return {
    leds,
    tick(held) {
      lights.forEach((light, i) => {
        if (held === 1) Object.assign(light, { hue: int(360), sat: 0.16 + Math.random() * 0.13, v: 200 });
        light.v = Math.max(0, light.v - 1 - int(9));
        set(i, hsv(light.hue, light.sat, light.v / 255));
      });
    },
  };
}

export const EFFECTS: Record<FluxEffect, () => Effect> = {
  blast,
  lightning,
  fire,
  firework,
  casimir,
  twinkle,
  pew,
};
