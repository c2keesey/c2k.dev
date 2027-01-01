// The lamp's own firmware (github.com/c2keesey/LightningCloud), line for line where it matters:
// the same four strips, and the same writes to them in the same order. Like the real one, a fork
// has no stop of its own, so a long bolt runs on into the LEDs of the next fork, and the tips a
// short bolt never reaches come on with the flash.

export interface Bolt {
  /** LEDs on the strip, forks included */
  count: number;
  /** The LED each fork leaves from. One past the end of the main line is on an earlier fork. */
  forkAt: number[];
  forkLength: number[];
}

export const BOLTS: Bolt[] = [
  { count: 95, forkAt: [39, 56, 62, 85], forkLength: [13, 8, 4, 3] }, // main
  { count: 27, forkAt: [6, 10], forkLength: [9, 5] }, // aux
  { count: 61, forkAt: [7, 16, 42], forkLength: [5, 16, 12] }, // cross
  { count: 38, forkAt: [9, 16], forkLength: [12, 5] }, // small
];

/** LEDs on a bolt's main line; its forks follow them on the strip, one after another */
export const mainLength = ({ count, forkLength }: Bolt) => count - forkLength.reduce((a, b) => a + b, 0);

/** `setHSV(165, 255, BRIGHTNESS)`: one blue, at a brightness out of 255 */
const BRIGHTNESS = 100;
/** The brightest a flash gets */
export const PEAK = 200;

/**
 * Milliseconds `FastLED.show()` takes. It writes the strips one after another, 221 LEDs at 30µs
 * each and a pause after every strip. In a video of the lamp it comes to 8.
 */
const SHOW = 8;

/**
 * Plays the lamp into `leds`, the brightness each LED of each bolt is showing. Yields the
 * milliseconds until the next change.
 */
export function* lamp(leds: Uint8Array[], random = Math.random): Generator<number, never> {
  while (true) {
    // loop() draws a new random(1000, 3000) on every pass, thousands a second, so one comes up
    // short almost as soon as the first second is over
    yield 1000;
    const pick = Math.floor(random() * BOLTS.length);
    const bolt = BOLTS[pick];
    const strip = leds[pick];
    const main = mainLength(bolt);

    // Draw(). `prev += 50` puts the timer ahead of the clock, where the unsigned subtraction
    // wraps, so after the first LED the bolt runs as fast as the strips can be written
    yield 20;
    leds.forEach((strip) => strip.fill(0));
    for (let at = 0; at < main; at++) {
      strip[at] = BRIGHTNESS;
      let before = 0;
      bolt.forkAt.forEach((from, i) => {
        if (at >= from) strip[main + before + at - from] = BRIGHTNESS;
        before += bolt.forkLength[i];
      });
      yield SHOW;
    }

    // Flash()
    for (const level of [150, BRIGHTNESS, PEAK, BRIGHTNESS]) {
      yield 30;
      strip.fill(level);
      yield SHOW;
    }

    // Fade(), one step down for each show(). Zero is never shown, so the bolt goes on glowing at 1
    // until the next one strikes.
    yield 20;
    for (let dim = BRIGHTNESS; dim > 0; dim--) {
      strip.fill(dim);
      yield SHOW;
    }
  }
}
