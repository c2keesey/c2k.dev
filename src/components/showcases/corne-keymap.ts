// From config/base.keymap in github.com/c2keesey/zmk-config-corne-2, the newest of my ZMK configs.
// Six layers, and the combos that overlay the base one. Its Greek and mouse layers are left out.

export type LayerId = 'base' | 'nav' | 'fn' | 'num' | 'sym' | 'sys';

export interface Key {
  label: string;
  /** What holding the key does */
  sub?: string;
  /** Homerow mod, navigation, system key, or the key held to reach this layer */
  mod?: 'hrm' | 'nav' | 'mod' | 'active';
  detail?: string;
}

/** Two keys pressed together: columns `c1` and `c2` of `row` on one half. */
export interface Combo {
  side: 'L' | 'R';
  row: number;
  c1: number;
  c2: number;
  output: string;
  detail: string;
}

export const LAYERS: Record<LayerId, { left: Key[][]; right: Key[][] }> = {
  base: {
    left: [
      [{ label: 'Q' }, { label: 'W' }, { label: 'E' }, { label: 'R' }, { label: 'T' }],
      [{ label: 'A', sub: 'ctrl', mod: 'hrm', detail: 'Hold for Ctrl (280 ms)' }, { label: 'S', sub: 'alt', mod: 'hrm', detail: 'Hold for Alt' }, { label: 'D', sub: 'gui', mod: 'hrm', detail: 'Hold for Cmd' }, { label: 'F', sub: 'sft', mod: 'hrm', detail: 'Hold for Shift' }, { label: 'G' }],
      [{ label: 'Z' }, { label: 'X' }, { label: 'C' }, { label: 'V' }, { label: 'B' }],
    ],
    right: [
      [{ label: 'Y' }, { label: 'U' }, { label: 'I' }, { label: 'O' }, { label: 'P' }],
      [{ label: 'H' }, { label: 'J', sub: 'sft', mod: 'hrm', detail: 'Hold for Shift' }, { label: 'K', sub: 'gui', mod: 'hrm', detail: 'Hold for Cmd' }, { label: 'L', sub: 'alt', mod: 'hrm', detail: 'Hold for Alt' }, { label: "'", sub: 'ctrl', mod: 'hrm', detail: 'Hold for Ctrl' }],
      [{ label: 'N' }, { label: 'M' }, { label: ',', detail: 'Tap , · Shift: ; · Ctrl+Shift: <' }, { label: '.', detail: 'Tap . · Shift: : · Ctrl+Shift: >' }, { label: '/' }],
    ],
  },
  nav: {
    left: [
      [{ label: '' }, { label: '' }, { label: '⇧Tab' }, { label: 'win↔', mod: 'nav', detail: 'Switch windows with Alt+Tab' }, { label: '' }],
      [{ label: '⌘[', sub: 'ctrl', mod: 'hrm', detail: 'Back · Hold for Ctrl' }, { label: '⌘]', sub: 'alt', mod: 'hrm', detail: 'Forward · Hold for Alt' }, { label: 'F5', sub: 'gui', mod: 'hrm', detail: 'Hold for Cmd' }, { label: 'F6', sub: 'sft', mod: 'hrm', detail: 'Hold for Shift' }, { label: '⌘D' }],
      [{ label: 'F16' }, { label: 'F4' }, { label: '←' }, { label: 'tab↔', mod: 'nav', detail: 'Switch tabs' }, { label: '' }],
    ],
    right: [
      [{ label: '' }, { label: '' }, { label: 'del', detail: 'Tap to delete a character or hold to delete the next word' }, { label: 'cancel' }, { label: '' }],
      [{ label: '' }, { label: '←', mod: 'nav' }, { label: '↓', mod: 'nav', detail: 'Alt+tap: 5x down' }, { label: '↑', mod: 'nav', detail: 'Alt+tap: 5x up' }, { label: '→', mod: 'nav' }],
      [{ label: '' }, { label: 'tab' }, { label: 'pgdn' }, { label: 'pgup' }, { label: '' }],
    ],
  },
  fn: {
    left: [
      [{ label: 'F12' }, { label: 'F7' }, { label: 'F8' }, { label: 'F9' }, { label: '' }],
      [{ label: 'F11', sub: 'ctrl', mod: 'hrm' }, { label: 'F4', sub: 'alt', mod: 'hrm' }, { label: 'F5', sub: 'gui', mod: 'hrm' }, { label: 'F6', sub: 'sft', mod: 'hrm' }, { label: '' }],
      [{ label: 'F10' }, { label: 'F1' }, { label: 'F2' }, { label: 'F3' }, { label: '' }],
    ],
    right: [
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '⏮', mod: 'nav' }, { label: '🔉', detail: 'Volume down' }, { label: '🔊' }, { label: '⏭', mod: 'nav' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
    ],
  },
  num: {
    left: [
      [{ label: '' }, { label: '7' }, { label: '8' }, { label: '9' }, { label: '' }],
      [{ label: '0', sub: 'ctrl', mod: 'hrm' }, { label: '4', sub: 'alt', mod: 'hrm' }, { label: '5', sub: 'gui', mod: 'hrm' }, { label: '6', sub: 'sft', mod: 'hrm' }, { label: '' }],
      [{ label: '' }, { label: '1' }, { label: '2' }, { label: '3' }, { label: '' }],
    ],
    right: [
      [{ label: 'M1', detail: 'Hyper+2 macro' }, { label: 'M2', detail: 'Hyper+3 macro' }, { label: 'M3', detail: 'Hyper+4 macro' }, { label: 'M4', detail: 'Hyper+5 macro' }, { label: 'M5', detail: 'Hyper+6 macro' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
    ],
  },
  sym: {
    left: [
      [{ label: '⌘Q', detail: 'Quit app' }, { label: 'M1', detail: 'Hyper+2 macro' }, { label: 'M2', detail: 'Hyper+3 macro' }, { label: 'M3', detail: 'Hyper+4 macro' }, { label: 'M4', detail: 'Hyper+5 macro' }],
      [{ label: 'F2', sub: 'ctrl', mod: 'hrm', detail: 'Rename · Hold for Ctrl' }, { label: '⌘W', sub: 'alt', mod: 'hrm', detail: 'Close tab · Hold for Alt' }, { label: '⌘T', sub: 'gui', mod: 'hrm', detail: 'New tab · Hold for Cmd' }, { label: '⌘R', sub: 'sft', mod: 'hrm', detail: 'Reload · Hold for Shift' }, { label: '⌘⇧T', detail: 'Reopen closed tab' }],
      [{ label: '⌘F', detail: 'Find' }, { label: '⌘S', detail: 'Save' }, { label: '⌘Z', detail: 'Undo' }, { label: '⌘⇧Z', detail: 'Redo' }, { label: 'F3' }],
    ],
    right: [
      [{ label: '`' }, { label: '&' }, { label: '|' }, { label: '~' }, { label: '\\' }],
      [{ label: '' }, { label: '#', sub: 'sft', mod: 'hrm' }, { label: '@', sub: 'gui', mod: 'hrm' }, { label: '+', sub: 'alt', mod: 'hrm' }, { label: '*', sub: 'ctrl', mod: 'hrm' }],
      [{ label: '' }, { label: '^' }, { label: '%' }, { label: '$' }, { label: '!' }],
    ],
  },
  sys: {
    left: [
      [{ label: 'BT0', mod: 'mod', detail: 'Bluetooth profile 0' }, { label: 'BT1', mod: 'mod', detail: 'Bluetooth profile 1' }, { label: 'BT2', mod: 'mod', detail: 'Bluetooth profile 2' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
    ],
    right: [
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
    ],
  },
};

/** The outer column of each half, top to bottom */
export const OUTER: Partial<Record<LayerId, { left: Key[]; right: Key[] }>> = {
  base: {
    left: [
      { label: 'sleep', detail: 'Locks my Mac (Ctrl+Cmd+Q)' },
      { label: '⇧ret', detail: 'Shift+Return' },
      { label: 'whsp', detail: 'Starts Whisper so I can dictate (Ctrl+Opt+1)' },
    ],
    right: [
      { label: 'mute', detail: 'Mute (Cmd+D)' },
      { label: 'nav', detail: 'Turns the NAV layer on or off' },
      { label: 'save', detail: 'Saves the song that’s playing (Cmd+Shift+Opt+R)' },
    ],
  },
  sys: {
    left: [
      { label: 'BT→', mod: 'mod', detail: 'Next Bluetooth profile' },
      { label: 'CLR', mod: 'mod', detail: 'Clear Bluetooth pairing' },
      { label: '' },
    ],
    right: [
      { label: 'boot', mod: 'mod', detail: 'Bootloader mode' },
      { label: 'reset', mod: 'mod', detail: 'System reset' },
      { label: '' },
    ],
  },
};

export const THUMBS: Record<LayerId, { left: Key[]; right: Key[] }> = {
  base: {
    left: [{ label: 'esc', sub: 'fn', detail: 'Tap for Esc · Hold for FN layer' }, { label: 'spc', sub: 'nav', detail: 'Tap for Space · Hold for arrows · Shift to end a sentence' }, { label: 'tab', sub: 'sym', detail: 'Tap for Tab · Hold for SYM layer' }],
    right: [{ label: 'ret', sub: 'sys', detail: 'Tap for Return · Hold for SYS layer' }, { label: 'bspc', sub: 'num', detail: 'Tap for Backspace · Hold for numbers · Shift for Delete' }, { label: '⇧', detail: 'Tap to capitalize a letter or double-tap for the whole word' }],
  },
  nav: { left: [{ label: '' }, { label: '▓', mod: 'active' }, { label: '' }], right: [{ label: 'ret' }, { label: 'bspc', detail: 'Tap for Backspace or hold to delete the previous word' }, { label: '' }] },
  fn: { left: [{ label: '▓', mod: 'active' }, { label: '' }, { label: '' }], right: [{ label: '⏹', detail: 'Mute' }, { label: '⏯', detail: 'Play/pause' }, { label: '' }] },
  num: { left: [{ label: '_', detail: 'Underscore' }, { label: 'spc' }, { label: '' }], right: [{ label: '' }, { label: '▓', mod: 'active' }, { label: '' }] },
  sym: { left: [{ label: '' }, { label: '' }, { label: '▓', mod: 'active' }], right: [{ label: 'ret' }, { label: 'bspc' }, { label: '' }] },
  sys: { left: [{ label: '' }, { label: '' }, { label: '' }], right: [{ label: '▓', mod: 'active' }, { label: '' }, { label: '' }] },
};

export const COMBOS: Combo[] = [
  { side: 'L', row: 0, c1: 0, c2: 1, output: ':', detail: 'Q + W → colon' },
  { side: 'L', row: 0, c1: 1, c2: 2, output: '=', detail: 'W + E → equals' },
  { side: 'L', row: 1, c1: 1, c2: 2, output: 'bspc', detail: 'S + D → backspace · Hold for Alt+Gui' },
  { side: 'L', row: 1, c1: 2, c2: 3, output: 'ret', detail: 'D + F → return · Hold for Shift+Gui' },
  { side: 'L', row: 2, c1: 1, c2: 2, output: 'copy', detail: 'X + C → copy · 2x: all + copy' },
  { side: 'L', row: 2, c1: 2, c2: 3, output: 'paste', detail: 'C + V → paste · 2x: all + paste' },
  { side: 'L', row: 2, c1: 1, c2: 3, output: 'cut', detail: 'X + V → cut (skips C)' },
  { side: 'L', row: 1, c1: 1, c2: 3, output: '⌘A', detail: 'F + S → select all (skips D)' },
  { side: 'R', row: 0, c1: 1, c2: 2, output: '_', detail: 'U + I → underscore' },
  { side: 'R', row: 0, c1: 2, c2: 3, output: '-', detail: 'I + O → minus' },
  { side: 'R', row: 1, c1: 1, c2: 2, output: '(', detail: 'J + K → ( · Shift: <' },
  { side: 'R', row: 1, c1: 2, c2: 3, output: ')', detail: 'K + L → )' },
  { side: 'R', row: 2, c1: 1, c2: 2, output: '[', detail: 'M + , → [ · NAV: {' },
  { side: 'R', row: 2, c1: 2, c2: 3, output: ']', detail: ', + . → ] · NAV: }' },
];
