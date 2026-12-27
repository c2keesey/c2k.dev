import type { CanvasView } from '@/hooks/use-canvas';
import { COLUMNS, DROP, WINDOW, keyHue, SONGS, type Waves } from './selecta-library';
import { levels, placeOf, TAPE, type Mix, type Play } from './selecta-mix';

// Selecta's display: both songs run past one playhead, in time, so their beats
// sit one above the other. Bass burns orange behind, mids are amber over it and
// highs pale in front. Below it, the whole mix on two lanes.

export const INK_NAMES = ['well', 'legend', 'hot', 'signal', 'pale', 'intent'] as const;
type Inks = Record<(typeof INK_NAMES)[number], string>;

const rgba = (rgb: string, alpha: number) => `rgba(${rgb}, ${alpha})`;
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Each band is a step shorter than the one behind it, so all three stay in sight */
const BANDS = [
  { ink: 'hot', reach: 1, alpha: 0.9 },
  { ink: 'signal', reach: 0.72, alpha: 1 },
  { ink: 'pale', reach: 0.42, alpha: 1 },
] as const;

const LAST = WINDOW * COLUMNS - 1;

/** Level of a band at a place in the window, 0 to 1, sliding between columns. */
function level(wave: Uint8Array, band: number, beat: number) {
  const at = beat * COLUMNS - 0.5;
  if (at < 0 || at >= LAST) return 0;
  const i = Math.floor(at);
  const a = wave[i * 3 + band];
  return (a + (wave[i * 3 + 3 + band] - a) * (at - i)) / 255;
}

export function scope(view: CanvasView, mix: Mix, waves: () => Waves[] | null) {
  const { ctx } = view;
  let glow = 0;

  return (seconds: number, inks: Inks) => {
    const { w, h } = view;
    if (w === 0) return;
    const { head } = mix;
    const songs = waves();
    const gap = 2;
    const lane = (h - gap) / 2;
    const middle = Math.round(w / 2);
    const beat = Math.max(26, w / 19);
    const half = middle / beat;

    ctx.globalAlpha = 1;
    ctx.fillStyle = rgba(inks.well, 1);
    ctx.fillRect(0, 0, w, h);

    let hit = 0;
    for (const deck of [0, 1] as const) {
      const top = deck * (lane + gap);
      const play = mix.on(deck);
      const wave = play && songs?.[play.song].close;
      if (!play || !wave) {
        // The flat line of an instrument with no signal
        ctx.fillStyle = rgba(inks.signal, 0.35);
        ctx.fillRect(0, Math.round(top + lane / 2), w, 1);
        continue;
      }
      const place = placeOf(play, head);
      const x = (at: number) => middle + (at - place) * beat;
      const gone = play.end !== undefined && head >= play.end;
      const waiting = head < play.start;
      const { fader, bass } = levels(play, head);
      const bright = waiting ? 0.5 : 0.16 + 0.84 * fader;

      // Bars, and a tick at both edges for the beats between
      for (let b = Math.ceil(place - half); b <= place + half; b++) {
        const bar = mod(b - DROP, 4) === 0;
        ctx.fillStyle = rgba(inks.legend, (bar ? 0.26 : 0.32) * (gone ? 0.4 : 1));
        const at = Math.round(x(b));
        if (bar) ctx.fillRect(at, top, 1, lane);
        else {
          ctx.fillRect(at, top, 1, 5);
          ctx.fillRect(at, top + lane - 5, 1, 5);
        }
      }

      const centre = top + lane / 2;
      const from = Math.max(0, Math.floor((place - half) * COLUMNS));
      const to = Math.min(LAST, Math.ceil((place + half) * COLUMNS));
      BANDS.forEach(({ ink, reach, alpha }, band) => {
        ctx.globalAlpha = bright * alpha * (band === 0 && !waiting ? 0.12 + 0.88 * bass : 1);
        ctx.fillStyle = rgba(inks[ink], 1);
        const tall = (i: number) => (wave[i * 3 + band] / 255) * reach * (lane / 2 - 2);
        ctx.beginPath();
        for (let i = from; i <= to; i++) ctx.lineTo(x((i + 0.5) / COLUMNS), centre - tall(i));
        for (let i = to; i >= from; i--) ctx.lineTo(x((i + 0.5) / COLUMNS), centre + tall(i));
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      if (waiting) {
        // The cue it starts from
        ctx.fillStyle = rgba(inks.intent, 1);
        ctx.fillRect(middle - 2, top, 5, 5);
        ctx.fillRect(middle - 2, top + lane - 5, 5, 5);
      } else if (!gone) hit = Math.max(hit, level(wave, 0, place) ** 2 * Math.min(fader, bass));
    }

    // What has played cools a little
    ctx.fillStyle = rgba(inks.well, 0.3);
    ctx.fillRect(0, 0, middle, h);

    // The screen lights up round the playhead on every kick
    glow = Math.max(hit, glow - seconds * 3.2);
    if (glow > 0.02) {
      const light = ctx.createRadialGradient(middle, h / 2, 0, middle, h / 2, h * 0.95);
      light.addColorStop(0, rgba(inks.hot, 0.3 * glow));
      light.addColorStop(1, rgba(inks.hot, 0));
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = rgba(inks.legend, 1);
    ctx.fillRect(middle - 1, 0, 2, h);
  };
}

/** Everything played so far, one lane for each deck, with the overlaps in sight. */
export function tape(view: CanvasView, mix: Mix, waves: () => Waves[] | null) {
  const { ctx } = view;

  return (_: number, inks: Inks) => {
    const { w, h } = view;
    if (w === 0) return;
    const { head } = mix;
    const songs = waves();
    const lane = (h - 2) / 2;
    const beat = w / TAPE;
    const endOf = (play: Play) => Math.min(play.end ?? Infinity, mix.time);

    ctx.fillStyle = rgba(inks.well, 1);
    ctx.fillRect(0, 0, w, h);

    mix.plays.forEach((play, i) => {
      if (play.leave === undefined) return;
      ctx.fillStyle = mix.replaying === i ? rgba(inks.intent, 0.28) : rgba(inks.legend, 0.08);
      ctx.fillRect(play.leave * beat, 0, (endOf(play) - play.leave) * beat, h);
    });

    for (const play of mix.plays) {
      const wave = songs?.[play.song].close;
      const top = play.deck * (lane + 2);
      const [from, to] = [play.start * beat, endOf(play) * beat];
      ctx.fillStyle = rgba(inks.signal, 0.1);
      ctx.fillRect(from, top, to - from, lane);
      if (wave) {
        const centre = top + lane / 2 + 1;
        BANDS.forEach(({ ink, reach }, band) => {
          ctx.fillStyle = rgba(inks[ink], 0.9);
          for (let px = Math.floor(from); px < to; px++) {
            const at = px / beat;
            const { fader, bass } = levels(play, at);
            // The loudest column under this pixel
            const first = Math.round((play.enter + at - play.start) * COLUMNS);
            let peak = 0;
            for (let c = Math.max(0, first); c < Math.min(LAST, first + COLUMNS / beat); c++) {
              peak = Math.max(peak, wave[c * 3 + band]);
            }
            const tall = (peak / 255) * reach * (lane / 2 - 3) * fader * (band === 0 ? bass : 1);
            ctx.fillRect(px, centre - tall, 1, tall * 2);
          }
        });
      }
      ctx.fillStyle = `oklch(0.74 0.15 ${keyHue(SONGS[play.song].key)})`;
      ctx.fillRect(from, top, to - from, 2);
    }

    ctx.fillStyle = rgba(inks.legend, 0.9);
    ctx.fillRect(Math.min(w - 2, head * beat), 0, 1.5, h);
  };
}
