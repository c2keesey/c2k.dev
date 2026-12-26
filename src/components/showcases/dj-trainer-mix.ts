import type { CanvasView } from '@/hooks/use-canvas';
import { isWarmTheme } from '@/lib/theme';
import {
  CONTROLS,
  JUMPS,
  partInfo,
  type Control,
  type DeckNumber,
  type PadMode,
  type Part,
} from './dj-trainer-controls';

// Two tracks playing through the controller, as sound levels only: nothing here
// makes noise. Right of the playhead is the track as it was recorded. Left of it is
// what came out of the speakers, so a control's effect is the difference between them.

/** Loudness of the lows, mids and highs at one moment */
type Bands = [low: number, mid: number, high: number];

interface Track {
  bpm: number;
  /** Mid loudness for each sixteenth of a two bar phrase */
  riff: number[];
  /** Bass between the kicks */
  bass: number;
}

const TRACKS: Track[] = [
  { bpm: 122, bass: 0.35, riff: [7, 0, 4, 0, 0, 6, 0, 3, 8, 0, 0, 5, 0, 4, 0, 0, 7, 0, 4, 0, 0, 6, 0, 3, 9, 0, 6, 0, 5, 0, 4, 0] },
  { bpm: 125, bass: 0.6, riff: [9, 8, 7, 6, 5, 4, 3, 2, 0, 0, 0, 0, 6, 0, 6, 0, 9, 8, 7, 6, 5, 4, 3, 2, 0, 0, 5, 0, 0, 5, 0, 0] },
  { bpm: 120, bass: 0.2, riff: [0, 0, 8, 0, 0, 0, 8, 0, 0, 0, 8, 0, 0, 5, 8, 0, 0, 0, 8, 0, 0, 0, 8, 0, 5, 0, 8, 0, 6, 7, 8, 9] },
  { bpm: 124, bass: 0.5, riff: [6, 0, 0, 6, 0, 0, 6, 0, 0, 6, 0, 0, 6, 0, 6, 0, 8, 0, 0, 8, 0, 0, 8, 0, 0, 4, 0, 0, 4, 0, 4, 0] },
];

/** Beats between the saved cue points */
const CUE_GAP = 8;

function soundAt(track: Track, beat: number): Bands {
  if (beat < 0) return [0, 0, 0];
  const inBeat = beat % 1;
  const sixteenth = beat * 4;
  const since = (sixteenth % 1) / 4;
  const kick = Math.exp(-inBeat * 6);
  const bass = inBeat > 0.45 ? track.bass * Math.exp(-(inBeat - 0.45) * 2.5) : 0;
  const riff = (track.riff[Math.floor(sixteenth) % 32] / 9) * Math.exp(-since * 5);
  const hat = Math.exp(-((inBeat + 0.5) % 1) * 9);
  const shaker = 0.35 * Math.exp(-since * 14);
  return [Math.max(kick, bass), riff, Math.max(hat, shaker)];
}

type FxName = 'ECHO' | 'REVERB' | 'TRANS';
const FX: FxName[] = ['ECHO', 'REVERB', 'TRANS'];
const FX_CHANNELS = ['1', '2', '1&2'];
/** Percent either way */
const TEMPO_RANGE = 6;

/** One bar of the strip is this long and this wide */
const STEP = 1 / 30;
const BAR = 3;
const TAPE = 400;
/** The playhead, across the strip */
const NOW = 0.6;

interface Deck {
  track: number;
  /** Beats from the start of the track */
  position: number;
  playing: boolean;
  cue: number;
  loopStart: number | null;
  loop: { from: number; to: number } | null;
  mode: PadMode;
  /** Beats per second while a hand is on the jog wheel */
  scratch: number | null;
  /** A pad held in FX mode repeats this */
  roll: { from: number; at: number } | null;
  sample: number;
  jogAngle: number;
  level: number;
  /** What the speakers played, newest last */
  tape: Bands[];
}

/** A control showing what it does. `run` gets 0 to 1. */
interface Demo {
  length: number;
  started?: number;
  run?: (t: number) => void;
  end?: () => void;
  /** With reduced motion, the moment that shows it best */
  still?: number;
}

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Move through `stops` in turn, easing into each. */
function through(stops: number[], t: number): number {
  const legs = stops.length - 1;
  const leg = Math.min(legs - 1, Math.floor(t * legs));
  return stops[leg] + (stops[leg + 1] - stops[leg]) * smooth(t * legs - leg);
}

const RESTING: Partial<Record<Part, number>> = { mic: 0, fader: 0.85, master: 0.7 };
/** Lowest and highest loudness of a knob whose middle is "unchanged" */
const boost = (v: number, most: number) => (v < 0.5 ? (v * 2) ** 1.5 : 1 + (v - 0.5) * 2 * (most - 1));

export interface Mixer {
  /** Do what pressing or turning this control does */
  press: (c: Control) => void;
  /** Turn a knob or slide a fader to a place, 0 to 1 */
  set: (id: string, value: number) => void;
  value: (id: string) => number;
  padMode: (deck: DeckNumber) => PadMode;
  /** Short readout of where a control is now */
  status: (c: Control) => string;
  /** Advance and paint one frame */
  frame: (time: number) => void;
}

export function createMixer(view: CanvasView, board: SVGElement, still: boolean): Mixer {
  const values: Record<string, number> = {};
  for (const c of CONTROLS) {
    const { kind } = partInfo(c.part);
    if (kind === 'knob' || kind === 'slider') values[c.id] = RESTING[c.part] ?? 0.5;
  }

  const newDeck = (track: number, position: number): Deck => ({
    track,
    position,
    playing: true,
    cue: 0,
    loopStart: null,
    loop: null,
    mode: 'hotCue',
    scratch: null,
    roll: null,
    sample: 0,
    jogAngle: 0,
    level: 0,
    tape: Array.from({ length: TAPE }, (): Bands => [0, 0, 0]),
  });
  const decks: Record<DeckNumber, Deck> = { 1: newDeck(0, 24), 2: newDeck(1, 24) };
  const deckNumbers: DeckNumber[] = [1, 2];
  const other = (n: DeckNumber): DeckNumber => (n === 1 ? 2 : 1);

  const on = new Set<string>();
  const toggle = (id: string) => void (on.delete(id) || on.add(id));
  let fxOn = false;
  let fxName = 0;
  let fxChannel = 2;
  let fxBeats = 0.5;
  let nextTrack = 2;
  let steps = 0;

  const bpm = (n: DeckNumber) =>
    TRACKS[decks[n].track].bpm * (1 + ((0.5 - values[`tempo-${n}`]) * 2 * TEMPO_RANGE) / 100);
  const rate = (n: DeckNumber) => bpm(n) / 60;
  /** Down is faster, as on the unit; the slider's value counts up from the bottom */
  const matchTempo = (n: DeckNumber) => {
    const wanted = bpm(other(n)) / TRACKS[decks[n].track].bpm - 1;
    values[`tempo-${n}`] = clamp(0.5 - (wanted * 100) / TEMPO_RANGE / 2);
  };
  /** Beats from this deck's kick to the other's, half a beat either way */
  const kickGap = (n: DeckNumber) => {
    const gap = decks[other(n)].position - decks[n].position;
    return gap - Math.round(gap);
  };
  matchTempo(2);

  // ── Sound ──

  const wrap = (deck: Deck, beat: number) => {
    const { loop } = deck;
    if (!loop || beat < loop.to) return beat;
    return loop.from + ((beat - loop.from) % (loop.to - loop.from));
  };

  function hear(n: DeckNumber): Bands {
    const deck = decks[n];
    const speed = deck.scratch ?? (deck.playing ? rate(n) : 0);
    let [low, mid, high] = soundAt(TRACKS[deck.track], deck.roll ? deck.roll.at : deck.position);
    const moving = clamp(Math.abs(speed) / rate(n));
    const trim = boost(values[`trim-${n}`], 1.6) * moving;
    low *= trim * boost(values[`low-${n}`], 1.4);
    mid *= trim * boost(values[`mid-${n}`], 1.6);
    high *= trim * boost(values[`hi-${n}`], 1.8);

    const filter = (values[`cfx-${n}`] - 0.5) * 2;
    if (filter < 0) {
      high *= clamp(1 + filter * 2.2);
      mid *= clamp(1 + filter * 1.1);
    } else {
      low *= clamp(1 - filter * 2.2);
      mid *= clamp(1 - filter * 1.1);
    }
    mid = Math.max(mid, deck.sample);
    high = Math.max(high, deck.sample * 0.8);
    deck.sample *= 0.86;

    // The meters read here, before the fader
    deck.level = Math.max(deck.level * 0.86, low * 0.8, mid * 0.75, high * 0.6);

    const cross = clamp((n === 1 ? 1 - values.crossfader : values.crossfader) * 2);
    const gain = values[`fader-${n}`] * 1.1 * cross * (values.master / RESTING.master!);
    let out: Bands = [low * gain, mid * gain, high * gain];
    if (on.has('smartFader')) {
      out[0] *= cross ** 3;
      const tail = deck.tape[TAPE - Math.round(0.5 / rate(n) / STEP)];
      out = out.map((v, i) => (i ? Math.max(v, tail[i] * (1 - cross) * 0.85) : v)) as Bands;
    }

    if (fxOn && (fxChannel === 2 || fxChannel === n - 1)) {
      const depth = values.depth;
      const delay = clamp(Math.round(fxBeats / rate(n) / STEP), 1, TAPE - 1);
      if (FX[fxName] === 'ECHO') {
        const past = deck.tape[TAPE - delay];
        out = out.map((v, i) => Math.max(v, past[i] * clamp(depth * 1.2, 0, 0.95))) as Bands;
      } else if (FX[fxName] === 'REVERB') {
        const past = deck.tape[TAPE - 1];
        out = out.map((v, i) => Math.max(v, past[i] * (0.6 + depth * 0.36))) as Bands;
      } else if (steps % delay >= delay / 2) {
        out = out.map((v) => v * (1 - depth)) as Bands;
      }
    }
    return out;
  }

  function step() {
    steps++;
    for (const n of deckNumbers) {
      const deck = decks[n];
      const heard = hear(n);
      deck.tape.push(heard);
      deck.tape.shift();
      const speed = deck.scratch ?? (deck.playing ? rate(n) : 0);
      deck.position = Math.max(0, wrap(deck, deck.position + speed * STEP));
      if (deck.roll) {
        deck.roll.at += rate(n) * STEP;
        if (deck.roll.at >= deck.roll.from + 0.25) deck.roll.at -= 0.25;
      }
      if (deck.scratch !== null) deck.jogAngle += deck.scratch * STEP * 110;
    }
  }

  /** Play the last few seconds again with the controls where they are now. */
  function replay() {
    const count = Math.min(TAPE, 200);
    for (const n of deckNumbers) {
      const deck = decks[n];
      if (deck.playing) {
        deck.position = deck.loop
          ? deck.loop.from
          : Math.max(0, deck.position - rate(n) * STEP * count);
      }
    }
    for (let i = 0; i < count; i++) step();
  }

  // ── Controls ──

  let demo: Demo | null = null;
  const finish = () => {
    demo?.run?.(1);
    demo?.end?.();
    demo = null;
  };
  const start = (next: Demo) => {
    demo = next;
    if (still) {
      demo.run?.(demo.still ?? 1);
      replay();
    }
  };

  /** Turn it all the way each way, then back to where it was. */
  function sweep(id: string, stops: number[], length = 3) {
    const from = values[id];
    start({
      length,
      still: 1 / (stops.length + 1),
      run: (t) => (values[id] = through([from, ...stops, from], t)),
    });
  }

  /** Beat FX controls do nothing while the effect is off, so turn it on for a moment. */
  function withFx(run?: (t: number) => void, length = 4) {
    const was = fxOn;
    fxOn = true;
    start({ length, still: 0.5, run, end: () => (fxOn = was) });
  }

  function pressPad(n: DeckNumber, pad: number) {
    const deck = decks[n];
    if (deck.mode === 'hotCue') {
      // The phase carries over, so the jump lands on the beat
      deck.position = (pad - 1) * CUE_GAP + (deck.playing ? deck.position % 1 : 0);
      deck.loop = null;
      deck.playing = true;
    } else if (deck.mode === 'beatJump') {
      deck.position = Math.max(deck.position % 1, deck.position + JUMPS[pad - 1]);
    } else if (deck.mode === 'padFx') {
      const from = Math.floor(deck.position * 4) / 4;
      deck.roll = { from, at: deck.position };
      start({ length: 1.6, still: 0.5, end: () => (deck.roll = null) });
    } else {
      deck.sample = 1.1;
    }
  }

  function callCue(deck: Deck, direction: 1 | -1) {
    if (deck.loop) {
      const length = clamp((deck.loop.to - deck.loop.from) * 2 ** direction, 0.25, 32);
      deck.loop.to = deck.loop.from + length;
      deck.position = wrap(deck, deck.position);
      return;
    }
    const at = deck.position / CUE_GAP;
    const next = direction > 0 ? Math.floor(at) + 1 : Math.ceil(at - 0.01) - 1;
    deck.cue = Math.max(0, next) * CUE_GAP;
    deck.position = deck.cue;
    deck.playing = false;
  }

  function press(c: Control) {
    finish();
    const n = c.deck!;
    const deck = decks[n];
    switch (c.part) {
      case 'play':
        deck.playing = !deck.playing;
        break;
      case 'cue':
        if (deck.playing) {
          deck.playing = false;
          deck.position = deck.cue;
        } else {
          deck.cue = deck.position;
        }
        break;
      case 'loopIn':
        if (!deck.loop) deck.loopStart = Math.round(deck.position);
        break;
      case 'loopOut':
        if (!deck.loop && deck.loopStart !== null && deck.position > deck.loopStart) {
          const to = Math.max(deck.loopStart + 1, Math.round(deck.position));
          deck.loop = { from: deck.loopStart, to };
        }
        break;
      case 'loop4':
        if (deck.loop) {
          deck.loop = null;
          deck.loopStart = null;
        } else {
          const from = Math.floor(deck.position);
          deck.loop = { from, to: from + 4 };
        }
        break;
      case 'callBack':
        callCue(deck, -1);
        break;
      case 'callNext':
        callCue(deck, 1);
        break;
      case 'sync': {
        // Already together, there is nothing to see: knock it out first
        const sync = () => {
          matchTempo(n);
          deck.position += kickGap(n);
        };
        if (Math.abs(kickGap(n)) > 0.06 || Math.abs(bpm(1) - bpm(2)) > 0.2) sync();
        else {
          deck.position += 0.4;
          start({ length: 1.4, end: sync });
        }
        break;
      }
      case 'jog':
        start({
          length: 1.8,
          still: 0.5,
          run: (t) => (deck.scratch = Math.sin(t * Math.PI * 6) * 5 * Math.sin(t * Math.PI)),
          end: () => (deck.scratch = null),
        });
        break;
      case 'hotCue':
      case 'padFx':
      case 'beatJump':
      case 'sampler':
        deck.mode = c.part;
        break;
      case 'pad':
        pressPad(n, c.pad!);
        break;
      case 'load':
        Object.assign(deck, newDeck(nextTrack, 0), {
          playing: false,
          mode: deck.mode,
          tape: deck.tape,
          jogAngle: deck.jogAngle,
        });
        nextTrack = (nextTrack + 1) % TRACKS.length;
        break;
      case 'headCue':
      case 'masterCue':
      case 'smartCfx':
        toggle(c.id);
        break;
      case 'smartFader':
        toggle(c.id);
        if (on.has(c.id)) sweep('crossfader', [0, 1], 5);
        break;
      case 'fxOn':
        fxOn = !fxOn;
        break;
      case 'fxSelect':
        fxName = (fxName + 1) % FX.length;
        withFx();
        break;
      case 'fxChannel':
        fxChannel = (fxChannel + 1) % 3;
        withFx();
        break;
      case 'beatDown':
        fxBeats = Math.max(0.25, fxBeats / 2);
        withFx();
        break;
      case 'beatUp':
        fxBeats = Math.min(4, fxBeats * 2);
        withFx();
        break;
      case 'depth': {
        const from = values.depth;
        withFx((t) => (values.depth = through([from, 0, 1, from], t)), 5);
        break;
      }
      case 'crossfader':
        sweep(c.id, [0, 1], 4);
        break;
      case 'fader':
      case 'master':
        sweep(c.id, [0], 2.4);
        break;
      case 'shift':
      case 'meters':
        break;
      default:
        sweep(c.id, [0, 1], 3.6);
    }
    if (still && !demo) replay();
  }

  // ── Readout ──

  const percent = (v: number) => `${Math.round(v * 100)}%`;
  const turned = (v: number) => {
    const p = Math.round((v - 0.5) * 200);
    return p === 0 ? 'CENTER' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`;
  };
  const beats = (b: number) =>
    `${b < 1 ? `1/${1 / b}` : b} BEAT${b > 1 ? 'S' : ''}`;

  function status(c: Control): string {
    const deck = decks[c.deck!];
    switch (c.part) {
      case 'play':
      case 'cue':
        return deck.playing ? 'PLAYING' : 'PAUSED';
      case 'loopIn':
      case 'loopOut':
      case 'loop4':
      case 'callBack':
      case 'callNext':
        if (deck.loop) return `LOOP ${beats(deck.loop.to - deck.loop.from)}`;
        return deck.loopStart !== null && c.part !== 'loop4' ? 'IN POINT SET' : 'NO LOOP';
      case 'sync':
      case 'tempo':
        return `${bpm(c.deck!).toFixed(1)} BPM`;
      case 'load':
        return `TRACK ${deck.track + 1} · ${TRACKS[deck.track].bpm} BPM`;
      case 'headCue':
      case 'masterCue':
      case 'smartCfx':
      case 'smartFader':
        return on.has(c.id) ? 'ON' : 'OFF';
      case 'fxOn':
      case 'fxSelect':
      case 'fxChannel':
      case 'beatDown':
      case 'beatUp':
        return `${FX[fxName]} · ${beats(fxBeats)} · CH ${FX_CHANNELS[fxChannel]}`;
      case 'trim':
      case 'hi':
      case 'mid':
      case 'low':
        return turned(values[c.id]);
      case 'cfx': {
        const v = values[c.id];
        return Math.abs(v - 0.5) < 0.02 ? 'OFF' : v < 0.5 ? 'LOW PASS' : 'HIGH PASS';
      }
      case 'pad':
        return `${partInfo(deck.mode).label} MODE`;
      case 'headMix': {
        const v = values.headMix;
        return v < 0.03 ? 'CUE ONLY' : v > 0.97 ? 'MASTER ONLY' : 'CUE + MASTER';
      }
      case 'crossfader': {
        const v = values.crossfader;
        return v < 0.03 ? 'DECK 1 ONLY' : v > 0.97 ? 'DECK 2 ONLY' : 'BOTH DECKS';
      }
      case 'fader':
      case 'master':
      case 'mic':
      case 'headLevel':
      case 'depth':
        return percent(values[c.id]);
      default:
        return '';
    }
  }

  // ── The board ──

  const moving = new Map(
    Array.from(board.querySelectorAll<SVGElement>('[data-moves]'), (el) => [el.dataset.moves!, el]),
  );
  const lamps = Array.from(board.querySelectorAll<SVGElement>('[data-lamp]'));
  const segments = Array.from(board.querySelectorAll<SVGElement>('[data-segment]'));

  function lit(id: string, time: number): boolean {
    const [part, deck] = id.split('-') as [Part, string | undefined];
    const d = deck ? decks[Number(deck) as DeckNumber] : undefined;
    const blink = still || time % 700 < 350;
    switch (part) {
      case 'play':
        return d!.playing || blink;
      case 'cue':
        return !d!.playing;
      case 'loopIn':
        return !!d!.loop || (d!.loopStart !== null && blink);
      case 'loopOut':
        return !!d!.loop;
      case 'loop4':
        return !!d!.loop && blink;
      case 'hotCue':
      case 'padFx':
      case 'beatJump':
      case 'sampler':
        return d!.mode === part;
      case 'sync':
        return Math.abs(bpm(1) - bpm(2)) < 0.05;
      case 'fxOn':
        return fxOn && blink;
      default:
        return on.has(id);
    }
  }

  function paintBoard(time: number) {
    for (const [id, el] of moving) {
      const c = id in values ? values[id] : 0;
      const { axis } = el.dataset;
      if (axis === 'turn') el.setAttribute('transform', `rotate(${(c - 0.5) * 270})`);
      else if (axis === 'jog') {
        const angle = decks[Number(id.slice(-1)) as DeckNumber].jogAngle;
        el.setAttribute('transform', `rotate(${angle.toFixed(1)})`);
      } else if (axis === 'switch') el.setAttribute('transform', `translate(${(fxChannel - 1) * 14})`);
      else {
        const travel = Number(el.dataset.travel);
        const at = (c - 0.5) * travel;
        el.setAttribute('transform', axis === 'x' ? `translate(${at})` : `translate(0 ${-at})`);
      }
    }
    for (const el of lamps) {
      const now = String(lit(el.dataset.lamp!, time));
      if (el.dataset.lit !== now) el.dataset.lit = now;
    }
    for (const el of segments) {
      const { segment, channel } = el.dataset;
      const level = decks[Number(channel) as DeckNumber].level;
      el.dataset.lit = String(level * 5 > Number(segment) + 0.25);
    }
  }

  // ── The strips ──

  function paintStrip(n: DeckNumber, top: number, height: number, slide: number) {
    const { ctx, w } = view;
    const deck = decks[n];
    const track = TRACKS[deck.track];
    const warm = isWarmTheme();
    const colors = warm
      ? ['147, 51, 234', '234, 88, 12', '44, 37, 32']
      : ['168, 85, 247', '249, 115, 22', '255, 244, 235'];
    const now = Math.round(w * NOW);
    const middle = top + height / 2;
    const perBar = rate(n) * STEP;
    const speed = deck.scratch ?? (deck.playing ? rate(n) : 0);

    const bar = (x: number, bands: Bands, alpha: number) => {
      bands.forEach((v, i) => {
        const size = Math.min(height, v * height * [1, 0.7, 0.4][i]);
        if (size < 0.6) return;
        ctx.fillStyle = `rgba(${colors[i]}, ${alpha * [0.75, 0.85, 0.9][i]})`;
        ctx.fillRect(x, middle - size / 2, BAR - 1, size);
      });
    };

    // Ahead: the track, untouched
    ctx.save();
    ctx.beginPath();
    ctx.rect(now, top, w - now, height);
    ctx.clip();
    const ahead = slide * (speed / rate(n));
    const beatAt = (x: number) => deck.position + ((x - now) / BAR + ahead) * perBar;
    if (deck.loop) {
      const xOf = (beat: number) => now + ((beat - deck.position) / perBar - ahead) * BAR;
      ctx.fillStyle = `rgba(${colors[1]}, 0.12)`;
      const from = Math.max(now, xOf(deck.loop.from));
      ctx.fillRect(from, top, xOf(deck.loop.to) - from, height);
    }
    for (let i = 0; now + i * BAR < w + BAR; i++) {
      const beat = wrap(deck, deck.position + i * perBar);
      bar(now + (i - ahead) * BAR, soundAt(track, beat), 0.42);
    }
    // Saved cue points
    ctx.fillStyle = `rgba(${colors[1]}, 0.9)`;
    if (!deck.loop) {
      const first = Math.ceil(deck.position / CUE_GAP) * CUE_GAP;
      for (let cue = first; cue < beatAt(w); cue += CUE_GAP) {
        const x = now + ((cue - deck.position) / perBar - ahead) * BAR;
        ctx.beginPath();
        ctx.moveTo(x - 4, top);
        ctx.lineTo(x + 4, top);
        ctx.lineTo(x, top + 5);
        ctx.fill();
      }
    }
    ctx.restore();

    // Behind: what the room heard
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, now, height);
    ctx.clip();
    for (let i = 1; now - i * BAR > -BAR && i <= TAPE; i++) {
      bar(now - (i + slide) * BAR + BAR, deck.tape[TAPE - i], 1);
    }
    ctx.restore();
  }

  function paintStrips(slide: number) {
    const { ctx, w, h } = view;
    ctx.clearRect(0, 0, w, h);
    const gap = 5;
    const height = (h - gap) / 2;
    paintStrip(1, 0, height, slide);
    paintStrip(2, height + gap, height, slide);
    ctx.fillStyle = 'rgb(236, 72, 153)';
    ctx.fillRect(Math.round(w * NOW) - 1, 0, 1.5, h);
  }

  replay();
  let last = 0;
  let owed = 0;

  return {
    press,
    set: (id, value) => {
      finish();
      values[id] = clamp(value);
      if (still) replay();
    },
    value: (id) => values[id],
    padMode: (n) => decks[n].mode,
    status,
    frame: (time) => {
      const elapsed = last ? Math.min(0.1, (time - last) / 1000) : 0;
      last = time;
      if (!still) {
        if (demo) {
          demo.started ??= time;
          const t = (time - demo.started) / 1000 / demo.length;
          if (t >= 1) finish();
          else demo.run?.(t);
        }
        owed += elapsed;
        while (owed >= STEP) {
          step();
          owed -= STEP;
        }
      }
      paintStrips(owed / STEP);
      paintBoard(time);
    },
  };
}
