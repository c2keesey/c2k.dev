import { EFFECTS, flash, LEDS, type Effect, type FluxEffect } from './flux-effects';

// The gauntlet, worn. A finger presses its button and the effect on that button plays, as on the
// real one. It goes through the effects by itself until somebody picks one or presses a finger.

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
export type Finger = (typeof FINGERS)[number];

/** In the order they are shown, each on the finger that has it in the firmware (EffectLibrary.cpp) */
export const TOUR: readonly { id: FluxEffect; finger: Finger }[] = [
  { id: 'blast', finger: 'middle' },
  { id: 'lightning', finger: 'index' },
  { id: 'fire', finger: 'ring' },
  { id: 'firework', finger: 'ring' },
  { id: 'casimir', finger: 'ring' },
  { id: 'twinkle', finger: 'pinky' },
  { id: 'pew', finger: 'pinky' },
];
const fingerOf = (id: FluxEffect) => TOUR.find((stop) => stop.id === id)!.finger;

/** How I would play each: ticks to hold the button, and to wait before the next time */
const TOUCH: Record<FluxEffect, { hold: () => number; rest: () => number }> = {
  // Mostly taps, and now and then a stream of them
  blast: { hold: () => (Math.random() < 0.15 ? between(15, 40) : between(1, 3)), rest: () => between(14, 34) },
  lightning: { hold: () => between(15, 55), rest: () => between(30, 80) },
  fire: { hold: () => between(60, 130), rest: () => between(20, 45) },
  firework: { hold: () => between(30, 90), rest: () => between(25, 60) },
  casimir: { hold: () => between(40, 120), rest: () => between(15, 45) },
  twinkle: { hold: () => 10, rest: () => Infinity },
  pew: { hold: () => between(25, 75), rest: () => between(15, 45) },
};
const between = (low: number, high: number) => low + Math.floor(Math.random() * (high - low));

const TICK = 1 / 60;
/** Seconds on each effect, and on one that a visitor picked */
const STAY = 8;
const STAY_PICKED = 16;
/** Ticks for an effect to leave while the next one comes in */
const LEAVE = 50;
/** Ticks a tap lasts at least, so it can be seen */
const TAP = 5;

interface Layer {
  effect: Effect;
  /** 0 to 1 */
  gain: number;
}

export class Gauntlet {
  /** What the LEDs show, every effect added up as the firmware does */
  readonly leds = new Float32Array(LEDS * 3);
  /** How far down each button is, 0 to 1 */
  readonly pressed: Record<Finger, number> = { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 };

  private layers = new Map<FluxEffect | 'flash', Layer>();
  private effect: FluxEffect = TOUR[0].id;
  private left = STAY;
  private owed = 0;

  /** My own hand: ticks until it presses, or until it lets go */
  private wait = 20;
  private down = false;

  /** The visitor's press, and whether they have let go */
  private touch: { finger: Finger; released: boolean } | null = null;
  private held = 0;

  private paused = false;
  private listeners = new Set<() => void>();
  private snapshot: { effect: FluxEffect; paused: boolean };

  constructor(private still: boolean) {
    this.start(this.effect);
    this.paused = still;
    this.snapshot = { effect: this.effect, paused: this.paused };
    if (still) this.develop();
  }

  get finger(): Finger {
    return fingerOf(this.effect);
  }

  tick(seconds: number) {
    if (this.paused) return;
    for (this.owed += seconds; this.owed >= TICK; this.owed -= TICK) this.step();
    if (this.touch) return;
    this.left -= seconds;
    if (this.left > 0) return;
    const at = TOUR.findIndex((stop) => stop.id === this.effect);
    this.start(TOUR[(at + 1) % TOUR.length].id);
    this.emit();
  }

  pick = (id: FluxEffect) => {
    this.start(id);
    this.left = STAY_PICKED;
    // With motion off it stays a picture, of the one that was picked
    if (this.still && this.paused) this.develop();
    else this.paused = false;
    this.emit();
  };

  /** A finger plays what is on it, which is the effect on screen if it is one of its own */
  press(finger: Finger) {
    if (finger !== 'thumb' && finger !== this.finger) {
      this.start(TOUR.find((stop) => stop.finger === finger)!.id);
    }
    if (finger === 'thumb') this.layers.set('flash', { effect: flash(), gain: 1 });
    this.touch = { finger, released: false };
    this.held = 0;
    this.left = STAY_PICKED;
    this.paused = false;
    this.emit();
  }

  release() {
    if (this.touch) this.touch.released = true;
  }

  togglePause = () => {
    this.paused = !this.paused;
    this.emit();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = { effect: this.effect, paused: this.paused };
    for (const listener of this.listeners) listener();
  }

  private start(id: FluxEffect) {
    this.effect = id;
    this.layers.delete(id);
    this.layers.set(id, { effect: EFFECTS[id](), gain: 1 });
    this.left = STAY;
    this.down = false;
    this.held = 0;
    this.wait = 20;
  }

  /** Run ahead to a moment with plenty lit */
  private develop() {
    for (let n = 0; n < 600; n++) {
      this.step();
      if (n > 90 && this.leds.reduce((a, b) => a + b, 0) > 12000) return;
    }
  }

  private step() {
    if (this.touch) {
      this.held++;
      if (this.touch.released && this.held > TAP) {
        this.touch = null;
        this.held = 0;
        this.down = false;
        this.wait = 150;
      }
    } else {
      if (this.wait-- <= 0) {
        this.down = !this.down;
        this.wait = TOUCH[this.effect][this.down ? 'hold' : 'rest']();
      }
      this.held = this.down ? this.held + 1 : 0;
    }

    const playing = this.touch?.finger ?? this.finger;
    for (const finger of FINGERS) {
      const to = this.held && finger === playing ? 1 : 0;
      this.pressed[finger] += (to - this.pressed[finger]) * 0.35;
    }

    this.leds.fill(0);
    for (const [id, layer] of this.layers) {
      const mine = id === 'flash' ? playing === 'thumb' : id === this.effect && playing !== 'thumb';
      layer.effect.tick(mine ? this.held : 0);
      if (id !== this.effect && id !== 'flash') layer.gain -= 1 / LEAVE;
      if (layer.gain <= 0) {
        this.layers.delete(id);
        continue;
      }
      for (let i = 0; i < this.leds.length; i++) {
        this.leds[i] = Math.min(255, this.leds[i] + layer.effect.leds[i] * layer.gain);
      }
    }
  }
}
