// Every control on the top panel of a Pioneer DDJ-FLX4. Places are pixels in the
// 1800x1200 product photo DJ Trainer uses, so the drawing keeps its proportions.
// What each one does follows the DDJ-FLX4 manual, for rekordbox on a computer.

export type DeckNumber = 1 | 2;

export interface Control {
  id: string;
  part: Part;
  deck?: DeckNumber;
  /** 1 to 8, on the performance pads */
  pad?: number;
  /** Center */
  x: number;
  y: number;
  /** Radius for round controls, or a width and height */
  r?: number;
  w?: number;
  h?: number;
}

export interface PartInfo {
  name: string;
  kind: 'button' | 'knob' | 'slider' | 'pad' | 'jog' | 'switch' | 'meter';
  /** What it does */
  does: string;
  /** How you would use it */
  use?: string;
  /** What it does with SHIFT held */
  shift?: string;
  /** Printed on the button */
  label?: string;
}

export const PARTS = {
  loopIn: {
    name: 'Loop in',
    kind: 'button',
    does: 'Marks where a loop starts.',
    use: 'Press it on the beat, then press OUT where the loop should end. While a loop plays, press it to move the start with the jog wheel.',
  },
  loopOut: {
    name: 'Loop out',
    kind: 'button',
    does: 'Marks where the loop ends and starts looping.',
    use: 'It needs a loop in point first. While a loop plays, press it to move the end with the jog wheel.',
  },
  loop4: {
    name: '4 beat / exit',
    kind: 'button',
    does: 'Loops the next four beats. Press again to leave the loop.',
    use: 'The quick way to stretch an intro or an outro while you line up the other deck.',
    shift: 'Turns the nearest saved loop into an active loop.',
  },
  callBack: {
    name: 'Cue/loop call, back',
    kind: 'button',
    label: '◀',
    does: 'Calls up the previous saved cue or loop. During a loop, it halves the loop.',
    use: 'Start a 4 beat loop and press this a few times: that is a build.',
    shift: 'Deletes the cue or loop you called up.',
  },
  callNext: {
    name: 'Cue/loop call, next',
    kind: 'button',
    label: '▶',
    does: 'Calls up the next saved cue or loop. During a loop, it doubles the loop.',
    shift: 'Saves the current cue or loop.',
  },
  sync: {
    name: 'Beat sync',
    kind: 'button',
    label: 'SYNC',
    does: 'Matches this deck to the other one: same tempo, beats lined up.',
    use: 'Watch the kicks in the two strips land together. Hold it for a second to make this deck the master.',
    shift: 'Changes the tempo slider range: ±6%, ±10%, ±16% or wide.',
  },
  jog: {
    name: 'Jog wheel',
    kind: 'jog',
    does: 'The top scratches the track. The outer edge nudges it faster or slower.',
    use: 'If the beats are almost together, push or drag the edge until they lock.',
    shift: 'Winds through the track quickly.',
  },
  shift: {
    name: 'Shift',
    kind: 'button',
    does: 'Hold it to reach the second job of another control.',
    use: 'Everything that has one is lit up on the board now.',
  },
  cue: {
    name: 'Cue',
    kind: 'button',
    label: 'CUE',
    does: 'While playing, jumps back to the cue point and stops there. While paused, sets the cue point.',
    use: 'Hold it to play from the cue point and let go to snap back. Good for checking the first beat.',
    shift: 'Jumps to the start of the track.',
  },
  play: {
    name: 'Play / pause',
    kind: 'button',
    label: '▶❙❙',
    does: 'Starts and stops the track.',
    use: 'To start by ear, press it on the first beat of a bar on the other deck.',
  },
  hotCue: {
    name: 'Hot cue mode',
    kind: 'button',
    label: 'HOT CUE',
    does: 'Makes the pads jump to points you saved in the track.',
    shift: 'Keyboard mode: play one hot cue at different pitches.',
  },
  padFx: {
    name: 'Pad FX mode',
    kind: 'button',
    label: 'PAD FX',
    does: 'Makes each pad an effect that lasts as long as you hold it.',
    shift: 'Pad FX 2, a second bank of effects.',
  },
  beatJump: {
    name: 'Beat jump mode',
    kind: 'button',
    label: 'JUMP',
    does: 'Makes the pads skip back or forward 1, 2, 4 or 8 beats without losing the rhythm.',
    shift: 'Beat loop mode: each pad is a loop of a set length.',
  },
  sampler: {
    name: 'Sampler mode',
    kind: 'button',
    label: 'SAMPLER',
    does: 'Makes the pads fire samples over the track.',
    shift: 'Key shift mode: each pad changes the key.',
  },
  pad: {
    name: 'Pad',
    kind: 'pad',
    does: '',
    shift: 'Depends on the mode. For hot cues, it clears the one on that pad.',
  },
  tempo: {
    name: 'Tempo slider',
    kind: 'slider',
    does: 'Sets how fast the track plays. Down is faster, up is slower.',
    use: 'Match the BPM first, then use the jog wheel to line up the beats.',
  },
  trim: {
    name: 'Trim',
    kind: 'knob',
    does: "Sets the channel's level before the EQ and the fader.",
    use: 'Tracks are not all equally loud. Turn it until the loudest part lights the meter orange.',
  },
  hi: {
    name: 'EQ high',
    kind: 'knob',
    does: 'Boosts or cuts the top end: hats, cymbals, air.',
    use: 'Bring a new track in with the highs down, then swap them over.',
  },
  mid: {
    name: 'EQ mid',
    kind: 'knob',
    does: 'Boosts or cuts the middle: vocals, synths, most of the melody.',
    use: 'Cut it on one side when two vocals fight.',
  },
  low: {
    name: 'EQ low',
    kind: 'knob',
    does: 'Boosts or cuts the bottom: kick and bass.',
    use: 'Two basslines at once turn to mud. Cut one before you bring in the other.',
  },
  cfx: {
    name: 'Color FX',
    kind: 'knob',
    does: 'One knob filter. Left takes away the highs, right takes away the lows, center does nothing.',
    use: 'Other effects can live on it too, picked in rekordbox.',
  },
  headCue: {
    name: 'Headphone cue',
    kind: 'button',
    label: 'CUE',
    does: 'Sends this channel to your headphones, even with its fader down.',
    use: 'This is how you hear the next track before the room does.',
    shift: 'Tap it in time to set the BPM by hand.',
  },
  fader: {
    name: 'Channel fader',
    kind: 'slider',
    does: 'The volume of this deck in the mix.',
    shift: 'Fader start: raising it starts the track.',
  },
  load: {
    name: 'Load',
    kind: 'button',
    does: 'Puts the selected track on this deck.',
    use: 'Press it twice to copy the track from the other deck, at the same spot.',
    shift: 'On deck 1, shows related tracks. On deck 2, makes the track list bigger.',
  },
  browse: {
    name: 'Browse',
    kind: 'knob',
    does: 'Turn to scroll through your tracks. Press to move between folders and the track list.',
    shift: 'Turn to zoom the waveform. Press to go back.',
  },
  crossfader: {
    name: 'Crossfader',
    kind: 'slider',
    does: 'Fades between the decks. Left is deck 1, right is deck 2, center is both.',
    shift: 'Crossfader start: moving it off the end starts the other deck.',
  },
  meters: {
    name: 'Level meters',
    kind: 'meter',
    does: 'How loud each channel is, before its fader.',
    use: 'Set them with TRIM. Orange at the loudest part is right, red is too much.',
  },
  mic: {
    name: 'Mic level',
    kind: 'knob',
    does: 'The volume of the microphone plugged in at the back.',
    use: 'Keep it all the way down when no mic is in use.',
  },
  smartCfx: {
    name: 'Smart CFX',
    kind: 'button',
    label: 'CFX',
    does: 'Turns the two CFX knobs into preset combinations of effects.',
    shift: 'Picks the preset.',
  },
  headMix: {
    name: 'Headphone mix',
    kind: 'knob',
    does: 'What your headphones play: left is the cued channel, right is the master.',
    use: 'Set it in the middle to hear whether two tracks sit together.',
  },
  headLevel: {
    name: 'Headphone level',
    kind: 'knob',
    does: 'How loud your headphones are. The room hears no change.',
  },
  smartFader: {
    name: 'Smart fader',
    kind: 'button',
    label: 'FADER',
    does: 'Mixes for you as you move a fader: matches BPM, swaps the bass and adds echo.',
    use: 'Turn it on and slide the crossfader all the way across.',
  },
  master: {
    name: 'Master level',
    kind: 'knob',
    does: 'The volume of everything that goes to the speakers.',
  },
  masterCue: {
    name: 'Master cue',
    kind: 'button',
    label: 'CUE',
    does: 'Sends the master to your headphones, so you hear what the room hears.',
  },
  fxChannel: {
    name: 'Beat FX channel',
    kind: 'switch',
    does: 'Picks what the Beat FX apply to: channel 1, channel 2 or both.',
  },
  fxSelect: {
    name: 'Beat FX select',
    kind: 'button',
    label: '▼',
    does: 'Steps through the Beat FX.',
    use: 'rekordbox has many more. This board knows echo, reverb and trans.',
    shift: 'Steps the other way.',
  },
  beatDown: {
    name: 'Beat, shorter',
    kind: 'button',
    label: '◀',
    does: 'Makes the effect follow fewer beats, so an echo repeats sooner.',
    shift: "Auto: takes the tempo from the track's BPM.",
  },
  beatUp: {
    name: 'Beat, longer',
    kind: 'button',
    label: '▶',
    does: 'Makes the effect follow more beats, so an echo waits longer.',
    shift: 'Tap: press it in time to set the tempo yourself.',
  },
  depth: {
    name: 'Level / depth',
    kind: 'knob',
    does: 'How strong the Beat FX are.',
    use: 'Start low and bring it up.',
  },
  fxOn: {
    name: 'Beat FX on / off',
    kind: 'button',
    does: 'Turns the selected effect on. The button flashes until you turn it off.',
    shift: 'Release FX: turns the effect off with one last flourish.',
  },
} satisfies Record<string, PartInfo>;

export type Part = keyof typeof PARTS;

export const partInfo = (part: Part): PartInfo => PARTS[part];

export type PadMode = 'hotCue' | 'padFx' | 'beatJump' | 'sampler';

/** Beats each pad jumps in beat jump mode, as the unit ships */
export const JUMPS = [-1, 1, -2, 2, -4, 4, -8, 8];

/** What one pad does in the mode its deck is in. */
export function padDoes(mode: PadMode, pad: number): string {
  switch (mode) {
    case 'hotCue':
      return `Jumps to hot cue ${'ABCDEFGH'[pad - 1]}. If there isn't one yet, it saves one right there.`;
    case 'padFx':
      return 'Holds an effect on the track until you let go. This one is a roll.';
    case 'beatJump': {
      const beats = JUMPS[pad - 1];
      const count = Math.abs(beats);
      return `Skips ${beats < 0 ? 'back' : 'forward'} ${count} beat${count > 1 ? 's' : ''} and keeps the rhythm.`;
    }
    case 'sampler':
      return `Plays the sample in slot ${pad} over the track.`;
  }
}

type Place = Omit<Control, 'id' | 'deck'>;

/** Deck 1. Deck 2 is the same, this far to the right. */
const DECK_GAP = 1136;
const DECK: Place[] = [
  { part: 'loopIn', x: 113, y: 226, r: 27 },
  { part: 'loopOut', x: 205, y: 226, r: 27 },
  { part: 'loop4', x: 297, y: 226, r: 20 },
  { part: 'callBack', x: 388, y: 226, r: 19 },
  { part: 'callNext', x: 464, y: 226, r: 19 },
  { part: 'sync', x: 551, y: 226, r: 27 },
  { part: 'jog', x: 332, y: 532, r: 250 },
  { part: 'shift', x: 112, y: 784, w: 44, h: 36 },
  { part: 'cue', x: 112, y: 881, r: 45 },
  { part: 'play', x: 112, y: 982, r: 45 },
  { part: 'hotCue', x: 212, y: 838, w: 72, h: 28 },
  { part: 'padFx', x: 292, y: 838, w: 72, h: 28 },
  { part: 'beatJump', x: 372, y: 838, w: 72, h: 28 },
  { part: 'sampler', x: 452, y: 838, w: 72, h: 28 },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((pad) => ({
    part: 'pad' as const,
    pad,
    x: 212 + ((pad - 1) % 4) * 80,
    y: pad > 4 ? 1000 : 920,
    w: 68,
    h: 68,
  })),
  { part: 'tempo', x: 551, y: 891, w: 66, h: 238 },
];

/** Channel 1. Channel 2 is the same, this far to the right. */
const CHANNEL_GAP = 144;
const CHANNEL: Place[] = [
  { part: 'trim', x: 828, y: 267, r: 25 },
  { part: 'hi', x: 828, y: 354, r: 32 },
  { part: 'mid', x: 828, y: 442, r: 32 },
  { part: 'low', x: 828, y: 530, r: 32 },
  { part: 'cfx', x: 828, y: 619, r: 32 },
  { part: 'headCue', x: 828, y: 709, w: 56, h: 26 },
  { part: 'fader', x: 828, y: 853, w: 84, h: 164 },
];

const SHARED: Place[] = [
  { part: 'browse', x: 900, y: 182, r: 32 },
  { part: 'meters', x: 900, y: 442, w: 44, h: 150 },
  { part: 'crossfader', x: 900, y: 1026, w: 172, h: 80 },
  { part: 'mic', x: 694, y: 443, r: 29 },
  { part: 'smartCfx', x: 694, y: 619, r: 24 },
  { part: 'headMix', x: 694, y: 726, r: 29 },
  { part: 'headLevel', x: 694, y: 821, r: 29 },
  { part: 'smartFader', x: 694, y: 924, r: 24 },
  { part: 'master', x: 1105, y: 265, r: 34 },
  { part: 'masterCue', x: 1105, y: 353, w: 56, h: 26 },
  { part: 'fxChannel', x: 1105, y: 530, w: 66, h: 28 },
  { part: 'fxSelect', x: 1105, y: 618, w: 56, h: 28 },
  { part: 'beatDown', x: 1079, y: 709, w: 40, h: 28 },
  { part: 'beatUp', x: 1132, y: 709, w: 40, h: 28 },
  { part: 'depth', x: 1105, y: 820, r: 34 },
  { part: 'fxOn', x: 1105, y: 924, r: 27 },
];

const DECKS: DeckNumber[] = [1, 2];
const twice = (places: Place[], gap: number): Control[] =>
  DECKS.flatMap((deck) =>
    places.map((p) => ({
      ...p,
      id: p.pad ? `pad-${deck}-${p.pad}` : `${p.part}-${deck}`,
      deck,
      x: p.x + (deck - 1) * gap,
    })),
  );

export const CONTROLS: Control[] = [
  ...twice(DECK, DECK_GAP),
  ...twice(CHANNEL, CHANNEL_GAP),
  ...twice([{ part: 'load', x: 783, y: 190, w: 56, h: 28 }], 234),
  ...SHARED.map((p) => ({ ...p, id: p.part })),
];

export const CONTROL_BY_ID = Object.fromEntries(CONTROLS.map((c) => [c.id, c]));

/** The panel's outline in the photo */
export const PANEL = { x: 29, y: 127, w: 1742, h: 964 };

/** How far a point is outside a control, 0 on it. */
function distance(c: Control, x: number, y: number): number {
  const dx = Math.abs(x - c.x);
  const dy = Math.abs(y - c.y);
  if (c.r) return Math.max(0, Math.hypot(dx, dy) - c.r);
  return Math.hypot(Math.max(0, dx - c.w! / 2), Math.max(0, dy - c.h! / 2));
}

/** The control at a point, or the closest one within reach. Most are small on a page. */
export function controlAt(x: number, y: number, reach: number): Control | undefined {
  let best: Control | undefined;
  let bestDistance = reach;
  for (const c of CONTROLS) {
    const d = distance(c, x, y);
    if (d < bestDistance || (d === 0 && !best)) {
      best = c;
      bestDistance = d;
    }
  }
  return best;
}

/** The next control in an arrow key's direction. */
export function controlToward(from: Control, dx: number, dy: number): Control | undefined {
  let best: Control | undefined;
  let bestScore = Infinity;
  for (const c of CONTROLS) {
    const along = (c.x - from.x) * dx + (c.y - from.y) * dy;
    if (along <= 4) continue;
    const across = Math.abs((c.x - from.x) * dy) + Math.abs((c.y - from.y) * dx);
    const score = along + across * 2.5;
    if (score < bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}
