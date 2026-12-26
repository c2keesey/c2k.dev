import type { CanvasView } from '@/hooks/use-canvas';
import { isWarmTheme } from '@/lib/theme';

// The gauntlet's 300 LEDs as a cylinder seen from the side, running the same
// effects as the firmware. Random timers stand in for the finger buttons.

export type FluxEffect =
  | 'blast'
  | 'lightning'
  | 'fire'
  | 'firework'
  | 'casimir'
  | 'twinkle'
  | 'pew';

// Real ring layout: 16 rings, wrist (21) to fingertip (10), 300 in total
const ringSizes = [21, 27, 25, 23, 23, 22, 20, 19, 19, 19, 17, 16, 15, 12, 12, 10];
const numRings = ringSizes.length;
const numLeds = ringSizes.reduce((a, b) => a + b, 0);

/** Index of each ring's first LED */
const ringStart: number[] = [];
ringSizes.reduce((start, size) => {
  ringStart.push(start);
  return start + size;
}, 0);

/** Where each LED sits: `along` runs 0 to 1 from wrist to fingertip, `y` and `z` are on the unit circle. */
const ledPositions = ringSizes.flatMap((size, ring) =>
  Array.from({ length: size }, (_, j) => {
    const angle = (j / size) * Math.PI * 2;
    return { along: ring / (numRings - 1), y: Math.sin(angle), z: Math.cos(angle) };
  }),
);

/** Far side of the arm first */
const paintOrder = ledPositions.map((_, i) => i).sort((a, b) => ledPositions[a].z - ledPositions[b].z);

export function createGauntlet(view: CanvasView) {
  const { ctx } = view;

  let leds: { r: number; g: number; b: number }[] = Array.from({ length: numLeds }, () => ({ r: 0, g: 0, b: 0 }));
  let effect: FluxEffect = 'firework';
  let time = 0;
  let staticFrames = 0; // brief noise burst on effect switch
  const STATIC_DURATION = 8; // frames of noise before new effect

  // Color helpers
  let hueCounter = 0;
  function nextHue() { hueCounter = (hueCounter + 37) % 360; return hueCounter; }

  function hsvToRgb(h: number, s: number, v: number) {
    h = ((h % 360) + 360) % 360;
    s = Math.min(1, Math.max(0, s));
    v = Math.min(1, Math.max(0, v));
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
  }

  function heatColor(heat: number) {
    // Match FastLED HeatColorHSV: three zones mapped from original byte thresholds
    const t = Math.min(1, Math.max(0, heat));
    // Zone 1: 0-0.157 (byte 0-40): black to red
    if (t < 0.157) { const s = t / 0.157; return { r: Math.round(s * 255), g: 0, b: 0 }; }
    // Zone 2: 0.157-0.667 (byte 40-170): red to yellow
    if (t < 0.667) { const s = (t - 0.157) / 0.51; return { r: 255, g: Math.round(s * 255), b: 0 }; }
    // Zone 3: 0.667-1.0 (byte 170-255): yellow to white
    const s = (t - 0.667) / 0.333;
    return { r: 255, g: 255, b: Math.round(s * 255) };
  }

  function setLed(i: number, r: number, g: number, b: number) {
    if (i >= 0 && i < numLeds) {
      leds[i].r = Math.min(255, Math.max(0, r));
      leds[i].g = Math.min(255, Math.max(0, g));
      leds[i].b = Math.min(255, Math.max(0, b));
    }
  }

  function addLed(i: number, r: number, g: number, b: number) {
    if (i >= 0 && i < numLeds) {
      leds[i].r = Math.min(255, leds[i].r + r);
      leds[i].g = Math.min(255, leds[i].g + g);
      leds[i].b = Math.min(255, leds[i].b + b);
    }
  }

  function clear() { for (let i = 0; i < numLeds; i++) leds[i] = { r: 0, g: 0, b: 0 }; }
  function fade(amount: number) {
    for (let i = 0; i < numLeds; i++) {
      leds[i].r = Math.max(0, leds[i].r - amount);
      leds[i].g = Math.max(0, leds[i].g - amount);
      leds[i].b = Math.max(0, leds[i].b - amount);
    }
  }

  // Fill an entire ring with a color
  function fillRing(ring: number, r: number, g: number, b: number) {
    if (ring < 0 || ring >= numRings) return;
    const start = ringStart[ring];
    for (let j = 0; j < ringSizes[ring]; j++) setLed(start + j, r, g, b);
  }

  // === BLAST: ring-by-ring expanding pulse (matching hardware Blast.h) ===
  interface BlastRing { ring: number; hue: number; }
  let blastRings: BlastRing[] = [];
  let blPressed = false;
  let blNextPressTime = 15;
  let blHoldRemaining = 0;
  function tickBlast() {
    clear();
    // Button press simulation — mostly short taps, occasionally a long hold
    if (!blPressed) {
      blNextPressTime--;
      if (blNextPressTime <= 0) {
        blPressed = true;
        // 10% chance of a long press (15-40 frames), otherwise short tap (1-3)
        blHoldRemaining = Math.random() < 0.10
          ? 15 + Math.floor(Math.random() * 25)
          : 1 + Math.floor(Math.random() * 3);
      }
    } else {
      blHoldRemaining--;
      if (blHoldRemaining <= 0) { blPressed = false; blNextPressTime = 5 + Math.floor(Math.random() * 15); }
    }
    if (blPressed) {
      blastRings.push({ ring: 0, hue: nextHue() });
    }
    for (let i = blastRings.length - 1; i >= 0; i--) {
      const b = blastRings[i];
      if (b.ring < numRings) {
        const c = hsvToRgb(b.hue, 1, 1);
        fillRing(b.ring, c.r, c.g, c.b);
        b.ring++;
      } else {
        blastRings.splice(i, 1);
      }
    }
  }

  // === LIGHTNING: jagged bolt grows, flashes, dissipates (matching hardware Lightning.h) ===
  interface Bolt { path: number[]; curRing: number; state: 'grow' | 'flash' | 'fade'; step: number; hue: number; brightness: number; }
  let bolts: Bolt[] = [];
  let ltPressed = false;
  let ltNextPressTime = 30;
  let ltHoldRemaining = 0;
  function tickLightning() {
    clear();
    // Button press simulation — fewer bolts, spaced out
    if (!ltPressed) {
      ltNextPressTime--;
      if (ltNextPressTime <= 0) { ltPressed = true; ltHoldRemaining = 15 + Math.floor(Math.random() * 40); }
    } else {
      ltHoldRemaining--;
      if (ltHoldRemaining <= 0) { ltPressed = false; ltNextPressTime = 30 + Math.floor(Math.random() * 60); }
    }
    // Spawn ~1 bolt per press cycle (every 15-20 frames when held)
    if (ltPressed && time % 18 === 0) {
      const startLed = ringStart[0] + Math.floor(Math.random() * ringSizes[0]);
      bolts.push({ path: [startLed], curRing: 0, state: 'grow', step: 0, hue: nextHue(), brightness: 10 });
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      if (bolt.state === 'grow') {
        bolt.brightness = Math.min(255, bolt.brightness + 10);
        if (bolt.curRing < numRings - 1) {
          const lastPoint = bolt.path[bolt.path.length - 1];
          const jump = ringSizes[bolt.curRing] + Math.floor(Math.random() * 5) - 2;
          const nextPoint = Math.max(0, Math.min(numLeds - 1, lastPoint + jump));
          bolt.path.push(nextPoint);
          bolt.curRing++;
        } else {
          bolt.state = 'flash'; bolt.step = 0;
        }
      } else if (bolt.state === 'flash') {
        bolt.brightness = bolt.step % 2 === 0 ? 50 : 255;
        bolt.step++;
        if (bolt.step >= 8) { bolt.state = 'fade'; bolt.brightness = 255; }
      } else {
        bolt.brightness = Math.max(0, bolt.brightness - 10);
        if (bolt.brightness <= 0) { bolts.splice(i, 1); continue; }
      }
      // Draw bolt path — single LED per point, no neighbor glow (one thin line)
      const c = hsvToRgb(bolt.hue, 0.3, bolt.brightness / 255);
      for (const led of bolt.path) {
        if (led >= 0 && led < numLeds) setLed(led, c.r, c.g, c.b);
      }
    }
  }

  // === FIRE: heat diffusion simulation (matching hardware g_Fire.h) ===
  // Uses 0-255 integer heat like the original byte array
  const heatMap: number[] = new Array(numLeds).fill(0);
  // Button press simulation state — fire expands up when "pressed", shrinks on release
  let firePressed = false;
  let fireNextPressTime = 20;
  let fireHoldRemaining = 0;
  function tickFire() {
    // Simulate button press/hold/release with natural variation
    // Pressed ~70% of the time for "consistently pressed" feel
    if (!firePressed) {
      fireNextPressTime--;
      if (fireNextPressTime <= 0) {
        firePressed = true;
        fireHoldRemaining = 40 + Math.floor(Math.random() * 80); // hold 40-120 frames
      }
    } else {
      fireHoldRemaining--;
      if (fireHoldRemaining <= 0) {
        firePressed = false;
        fireNextPressTime = 15 + Math.floor(Math.random() * 30); // release 15-45 frames
      }
    }

    // Button trigger: inject 10 sparks across bottom ~15 LEDs (matching trigger())
    if (firePressed) {
      for (let i = 0; i < 10; i++) {
        const ring = numRings - 1 - Math.floor(Math.random() * 4);
        const idx = ringStart[ring] + Math.floor(Math.random() * ringSizes[ring]);
        heatMap[idx] = (heatMap[idx] + 160 + Math.floor(Math.random() * 96)) % 256;
      }
    }

    // Sparse cooling (25% chance per LED, cooling=2)
    for (let i = 0; i < numLeds; i++) {
      if (Math.random() < 0.25) {
        heatMap[i] = Math.max(0, heatMap[i] - Math.floor(Math.random() * 3));
      }
    }

    // Directional diffusion: heat drifts from fingertip (high index) toward wrist (low index)
    // Matches original: weighted avg pulling from i+1..i+4 neighbors
    const prev = [...heatMap];
    for (let i = 0; i < numLeds - 4; i++) {
      heatMap[i] = Math.floor(
        (prev[i] * 4 + prev[i + 1] * 5 + prev[i + 2] * 4 + prev[i + 3] * 3 + prev[i + 4] * 2) / 18
      );
    }

    // Passive sparking near fingertip (5 attempts, ~7.8% chance each, sparkHeight=5)
    for (let i = 0; i < 5; i++) {
      if (Math.random() < 20 / 255) {
        const sparkLed = numLeds - 1 - Math.floor(Math.random() * 5);
        heatMap[sparkLed] = (heatMap[sparkLed] + 160 + Math.floor(Math.random() * 96)) % 256;
      }
    }

    // Render heat to LED colors
    for (let i = 0; i < numLeds; i++) {
      leds[i] = heatColor(heatMap[i] / 255);
    }
  }

  // === FIREWORK: particle explosion (matching hardware FireworkShow.h) ===
  interface FwParticle {
    pos: number; vel: number; hue: number; brightness: number; saturation: number;
    explosionStr: number; fadeFactor: number; decel: number;
  }
  let fwParticles: FwParticle[] = [];
  let fwPressed = false;
  let fwNextPressTime = 25;
  let fwHoldRemaining = 0;
  function spawnFirework() {
    const center = 50 + Math.floor(Math.random() * (numLeds - 100));
    const hueStart = Math.random() * 360;
    const hueSpread = 70 + Math.random() * 290; // mapped from byte 50-255
    const roll = Math.random();
    let nParticles: number, explosionStr: number, fadeFactor: number, decel: number;
    if (roll < 0.01) { // 1% big slow burst
      nParticles = 200; explosionStr = 15; fadeFactor = 0.993; decel = 0.05;
    } else if (roll < 0.06) { // 5% medium
      nParticles = 50; explosionStr = 25; fadeFactor = 0.977; decel = 0.01;
    } else { // 94% normal — smaller bursts, faster fade, slower spread
      nParticles = 5 + Math.floor(Math.random() * 8);
      explosionStr = 45 * (0.75 + Math.random() * 0.5);
      fadeFactor = 0.955; decel = 0.008;
    }
    for (let k = 0; k < nParticles; k++) {
      // randomAbsRange(10, 2): speed in [-10,-2] U [2,10]
      const absSpd = 2 + Math.random() * 8;
      const vel = (Math.random() < 0.5 ? -1 : 1) * absSpd;
      fwParticles.push({
        pos: center, vel, hue: hueStart + Math.random() * hueSpread,
        brightness: 255, saturation: 255, explosionStr, fadeFactor, decel,
      });
    }
  }
  function tickFirework() {
    clear();
    // Button press simulation
    if (!fwPressed) {
      fwNextPressTime--;
      if (fwNextPressTime <= 0) { fwPressed = true; fwHoldRemaining = 30 + Math.floor(Math.random() * 60); }
    } else {
      fwHoldRemaining--;
      if (fwHoldRemaining <= 0) { fwPressed = false; fwNextPressTime = 25 + Math.floor(Math.random() * 50); }
    }
    if (fwPressed && time % 8 === 0) spawnFirework();

    for (let i = fwParticles.length - 1; i >= 0; i--) {
      const p = fwParticles[i];
      // Movement: pos += vel / explosionStrength (scaled for 60fps vs 10ms)
      p.pos += (p.vel / p.explosionStr) * 1.67;
      // Linear deceleration toward 0 (matching hardware)
      if (p.vel > 0) p.vel = Math.max(0, p.vel - p.decel * 1.67);
      else p.vel = Math.min(0, p.vel + p.decel * 1.67);
      // Multiplicative fade (scale8 style) — stopped particles fade faster + desaturate
      const stopped = Math.abs(p.vel) < p.decel * 3;
      if (stopped) {
        p.brightness *= (p.fadeFactor - 0.08);
        p.saturation *= p.fadeFactor;
      } else {
        p.brightness *= p.fadeFactor;
      }
      if (p.brightness <= 4 || p.pos < 0 || p.pos >= numLeds) {
        fwParticles.splice(i, 1); continue;
      }
      // Sub-pixel rendering (matching drawPrecise)
      const idx = Math.floor(p.pos);
      const frac = p.pos - idx;
      const v = p.brightness / 255;
      const sat = Math.max(0, Math.min(1, p.saturation / 255));
      const c = hsvToRgb(p.hue, sat, v);
      if (idx >= 0 && idx < numLeds) addLed(idx, c.r * (1 - frac), c.g * (1 - frac), c.b * (1 - frac));
      if (idx + 1 >= 0 && idx + 1 < numLeds) addLed(idx + 1, c.r * frac, c.g * frac, c.b * frac);
    }
  }

  // === CASIMIR: ring segments that paint in then erase (matching hardware Casimir.h) ===
  interface CasimirSeg { ringBase: number; ringSize: number; offset: number; step: number; erasing: boolean; hue: number; }
  let casimirSegs: CasimirSeg[] = [];
  let csPressed = false;
  let csNextPressTime = 10;
  let csHoldRemaining = 0;
  function tickCasimir() {
    // Button press simulation (50ms triggerDelay = ~3 frames)
    if (!csPressed) {
      csNextPressTime--;
      if (csNextPressTime <= 0) { csPressed = true; csHoldRemaining = 40 + Math.floor(Math.random() * 80); }
    } else {
      csHoldRemaining--;
      if (csHoldRemaining <= 0) { csPressed = false; csNextPressTime = 15 + Math.floor(Math.random() * 30); }
    }
    if (csPressed && time % 3 === 0) {
      const pos = Math.floor(Math.random() * (numLeds - 10));
      let ring = 0;
      for (let r = 0; r < numRings; r++) {
        if (pos >= ringStart[r] && pos < ringStart[r] + ringSizes[r]) { ring = r; break; }
      }
      // Random starting offset — wraps around the full ring
      const offset = Math.floor(Math.random() * ringSizes[ring]);
      casimirSegs.push({
        ringBase: ringStart[ring], ringSize: ringSizes[ring], offset,
        step: 0, erasing: false, hue: nextHue()
      });
    }
    for (let i = casimirSegs.length - 1; i >= 0; i--) {
      const seg = casimirSegs[i];
      // Wrap index within the ring using modulo
      const ledIdx = seg.ringBase + (seg.offset + seg.step) % seg.ringSize;
      if (!seg.erasing) {
        if (seg.step < seg.ringSize) {
          const c = hsvToRgb(seg.hue + seg.step * 2, 1, 1);
          setLed(ledIdx, c.r, c.g, c.b);
          seg.step++;
        } else {
          seg.erasing = true; seg.step = 0;
        }
      } else {
        if (seg.step < seg.ringSize) {
          setLed(ledIdx, 0, 0, 0);
          seg.step++;
        } else {
          casimirSegs.splice(i, 1);
        }
      }
    }
  }

  // === TWINKLE: stars that fade in/out with drift (matching hardware Twinkle.h) ===
  interface Star { pos: number; hue: number; sat: number; val: number; fadeSpeed: number; fadingIn: boolean; drift: number; }
  let stars: Star[] = [];
  let twinkleActive = true;
  let twHueOffset1 = 0;
  let twHueOffset2 = 0;
  function tickTwinkle() {
    clear();
    // Rainbow hue rotation (matching hardware's two-offset system)
    twHueOffset1 = (twHueOffset1 + 0.3) % 360; // ~1 per second at 60fps (mapped from byte 1/s)
    twHueOffset2 = (twHueOffset2 + 0.9) % 360; // ~3 per second
    // Spawn new twinkles (every ~20ms = every frame, matching hardware spawnRate)
    if (twinkleActive && stars.length < 60) {
      // Color: warm red/orange (matching hardware normal mode: hue 0 or 20 + variance 0-10)
      // Mix in rainbow mode colors from rotating offsets
      let hue: number;
      if (Math.random() < 0.6) {
        // Blue-skewed colors (60% of spawns)
        hue = 200 + Math.random() * 60; // hue 200-260 (blue/indigo range)
      } else {
        // Rainbow mode colors from rotating offsets (40% of spawns)
        hue = (Math.random() < 0.5 ? twHueOffset1 : twHueOffset2) + Math.random() * 14;
      }
      stars.push({
        pos: Math.random() * numLeds, hue,
        sat: (230 + Math.random() * 25) / 255, // high saturation (230-255)
        val: 0, fadeSpeed: 1 + Math.random() * 6, fadingIn: true,
        drift: (Math.random() - 0.5) * 0.06, // matching hardware: random(-300,300)/10000
      });
    }
    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      s.pos += s.drift;
      if (s.pos < 0 || s.pos >= numLeds) { stars.splice(i, 1); continue; }
      if (s.fadingIn) {
        s.val = Math.min(255, s.val + s.fadeSpeed);
        if (s.val >= 255) s.fadingIn = false;
      } else {
        s.val -= s.fadeSpeed;
        if (s.val <= 0) { stars.splice(i, 1); continue; }
      }
      // Sub-pixel rendering (matching drawPrecise with floor=10)
      const v = s.val / 255;
      if (s.val < 10) continue; // floor=10 threshold
      const c = hsvToRgb(s.hue, s.sat, v);
      const idx = Math.floor(s.pos);
      const frac = s.pos - idx;
      if (idx >= 0 && idx < numLeds) addLed(idx, c.r * (1 - frac), c.g * (1 - frac), c.b * (1 - frac));
      if (idx + 1 >= 0 && idx + 1 < numLeds) addLed(idx + 1, c.r * frac, c.g * frac, c.b * frac);
    }
  }

  // === PEW: projectile shot from fingertip to wrist (matching hardware Pew.h) ===
  interface Beam { pos: number; hue: number; }
  let beams: Beam[] = [];
  let pewPressed = false;
  let pewNextPressTime = 10;
  let pewHoldRemaining = 0;
  function tickPew() {
    clear();
    // Button press simulation (50ms minUpdatePeriod = ~3 frames)
    if (!pewPressed) {
      pewNextPressTime--;
      if (pewNextPressTime <= 0) { pewPressed = true; pewHoldRemaining = 25 + Math.floor(Math.random() * 50); }
    } else {
      pewHoldRemaining--;
      if (pewHoldRemaining <= 0) { pewPressed = false; pewNextPressTime = 15 + Math.floor(Math.random() * 30); }
    }
    if (pewPressed && time % 3 === 0) {
      beams.push({ pos: numLeds - 1, hue: nextHue() });
    }
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i];
      // Speed: 1.0 LED per 50ms tick → ~0.33 LEDs per frame at 60fps (hardware: 0.01 * speed=100)
      // But 50ms minUpdatePeriod means ~3 frames per update → 1 LED per 3 frames
      b.pos -= 1;
      if (b.pos < -4) { beams.splice(i, 1); continue; }
      // 4-LED beam with sub-pixel rendering (matching hardware len=4, drawPrecise)
      const c = hsvToRgb(b.hue, 1, 1);
      const idx = Math.floor(b.pos);
      const frac = b.pos - idx;
      for (let j = 0; j < 4; j++) {
        const ledIdx = idx + j;
        if (ledIdx >= 0 && ledIdx < numLeds) {
          addLed(ledIdx, c.r, c.g, c.b);
        }
      }
      // Sub-pixel edges
      if (idx - 1 >= 0) addLed(idx - 1, c.r * frac, c.g * frac, c.b * frac);
      if (idx + 4 >= 0 && idx + 4 < numLeds) addLed(idx + 4, c.r * (1 - frac), c.g * (1 - frac), c.b * (1 - frac));
    }
  }

  const effects: Record<FluxEffect, () => void> = {
    blast: tickBlast, lightning: tickLightning, fire: tickFire,
    firework: tickFirework, casimir: tickCasimir, twinkle: tickTwinkle, pew: tickPew,
  };

  function resetState() {
    blastRings = []; bolts = []; fwParticles = []; casimirSegs = []; stars = []; beams = [];
    heatMap.fill(0); firePressed = false; fireNextPressTime = 20; fireHoldRemaining = 0;
    fwPressed = false; fwNextPressTime = 25; fwHoldRemaining = 0;
    ltPressed = false; ltNextPressTime = 30; ltHoldRemaining = 0;
    blPressed = false; blNextPressTime = 15; blHoldRemaining = 0;
    csPressed = false; csNextPressTime = 10; csHoldRemaining = 0;
    pewPressed = false; pewNextPressTime = 10; pewHoldRemaining = 0;
    twinkleActive = true; twHueOffset1 = 0; twHueOffset2 = 0;
    clear();
    time = 0;
    staticFrames = STATIC_DURATION;
  }

  function draw() {
    const { w, h } = view;
    ctx.clearRect(0, 0, w, h);

    if (staticFrames > 0) {
      // Brief noise burst: random LED colors, fading out
      const intensity = staticFrames / STATIC_DURATION;
      for (let i = 0; i < numLeds; i++) {
        const lit = Math.random() < 0.6 * intensity;
        const bright = lit ? Math.floor(Math.random() * 180 * intensity) : 0;
        leds[i] = { r: bright, g: bright, b: bright };
      }
      staticFrames--;
    } else {
      effects[effect]();
    }
    time++;

    const unlit = isWarmTheme() ? '0, 0, 0' : '255, 255, 255';
    for (const idx of paintOrder) {
      const { along, y: ringY, z } = ledPositions[idx];
      const x = w * (0.1 + along * 0.8);
      const y = h / 2 + ringY * h * 0.32;
      const { r, g, b } = leds[idx];
      const lit = (r + g + b) / 3 > 5;

      const depth = (z + 1) / 2;
      const depthScale = 0.5 + depth * 0.5;
      const depthAlpha = 0.3 + depth * 0.7;
      const ledR = 2 * depthScale;

      if (lit) {
        const glowR = ledR * (3 + depthScale * 2);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, glowR);
        glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.35 * depthAlpha})`);
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.fillRect(x - glowR, y - glowR, glowR * 2, glowR * 2);
      }

      ctx.beginPath();
      ctx.arc(x, y, ledR, 0, Math.PI * 2);
      ctx.fillStyle = lit
        ? `rgba(${r}, ${g}, ${b}, ${depthAlpha})`
        : `rgba(${unlit}, ${0.04 * depthAlpha})`;
      ctx.fill();
    }
  }

  return {
    draw,
    setEffect(next: FluxEffect) {
      effect = next;
      resetState();
    },
  };
}
