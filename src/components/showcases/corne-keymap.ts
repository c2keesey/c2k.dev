// The live ZMK keymap: seven layers minus combos, which overlay the base layer.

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
      [{ label: 'A', sub: 'ctrl', mod: 'hrm', detail: 'Homerow mod: hold for Ctrl (balanced, 280ms)' }, { label: 'S', sub: 'alt', mod: 'hrm', detail: 'Homerow mod: hold for Alt' }, { label: 'D', sub: 'gui', mod: 'hrm', detail: 'Homerow mod: hold for Cmd' }, { label: 'F', sub: 'sft', mod: 'hrm', detail: 'Homerow mod: hold for Shift' }, { label: 'G' }],
      [{ label: 'Z' }, { label: 'X' }, { label: 'C' }, { label: 'V' }, { label: 'B' }],
    ],
    right: [
      [{ label: 'Y' }, { label: 'U' }, { label: 'I' }, { label: 'O' }, { label: 'P' }],
      [{ label: 'H' }, { label: 'J', sub: 'sft', mod: 'hrm', detail: 'Homerow mod: hold for Shift' }, { label: 'K', sub: 'gui', mod: 'hrm', detail: 'Homerow mod: hold for Cmd' }, { label: 'L', sub: 'alt', mod: 'hrm', detail: 'Homerow mod: hold for Alt' }, { label: "'", sub: 'ctrl', mod: 'hrm', detail: 'Homerow mod: hold for Ctrl' }],
      [{ label: 'N' }, { label: 'M' }, { label: ',', detail: 'Tap: , | Shift: ; | Ctrl+Shift: <' }, { label: '.', detail: 'Tap: . | Shift: : | Ctrl+Shift: >' }, { label: '/' }],
    ],
  },
  nav: {
    left: [
      [{ label: '' }, { label: 'WHSP', detail: 'Whisper hotkey (Hyper+1)' }, { label: '⇧Tab' }, { label: 'win↔', mod: 'nav', detail: 'Alt+Tab window swapper (tri-state)' }, { label: '' }],
      [{ label: '⌘[', sub: 'ctrl', mod: 'hrm', detail: 'Back | Hold: Ctrl' }, { label: '⌘]', sub: 'alt', mod: 'hrm', detail: 'Forward | Hold: Alt' }, { label: 'F5', sub: 'gui', mod: 'hrm', detail: 'Hold: Cmd' }, { label: 'F6', sub: 'sft', mod: 'hrm', detail: 'Hold: Shift' }, { label: '⌘D' }],
      [{ label: 'F16' }, { label: 'F4' }, { label: '←' }, { label: 'tab↔', mod: 'nav', detail: 'App tab swapper (tri-state)' }, { label: '' }],
    ],
    right: [
      [{ label: '' }, { label: '' }, { label: 'del', detail: 'Tap: DEL | Long: Ctrl+DEL (delete word forward)' }, { label: 'cancel' }, { label: '' }],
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
      [{ label: '' }, { label: '⏮', mod: 'nav' }, { label: '🔉', detail: 'Volume down | Hold: Ctrl' }, { label: '🔊' }, { label: '⏭', mod: 'nav' }],
      [{ label: 'pin◉', detail: 'Pin app (⌘⌃⇧A)' }, { label: 'pin◫', detail: 'Pin window (⌘⌃⇧Q)' }, { label: 'desk', detail: 'Desktop manager (Alt+`)' }, { label: '' }, { label: '' }],
    ],
  },
  num: {
    left: [
      [{ label: '' }, { label: '7' }, { label: '8' }, { label: '9' }, { label: '' }],
      [{ label: '0', sub: 'ctrl', mod: 'hrm' }, { label: '4', sub: 'alt', mod: 'hrm' }, { label: '5', sub: 'gui', mod: 'hrm' }, { label: '6', sub: 'sft', mod: 'hrm' }, { label: '' }],
      [{ label: '' }, { label: '1' }, { label: '2' }, { label: '3' }, { label: '' }],
    ],
    right: [
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
    ],
  },
  sym: {
    left: [
      [{ label: '⌘Q', detail: 'Quit app' }, { label: 'M1', detail: 'Hyper+2 macro' }, { label: 'M2', detail: 'Hyper+3 macro' }, { label: 'M3', detail: 'Hyper+4 macro' }, { label: 'M4', detail: 'Hyper+5 macro' }],
      [{ label: 'F2', sub: 'ctrl', mod: 'hrm', detail: 'Rename | Hold: Ctrl' }, { label: '⌘W', sub: 'alt', mod: 'hrm', detail: 'Close tab | Hold: Alt' }, { label: '⌘T', sub: 'gui', mod: 'hrm', detail: 'New tab | Hold: Cmd' }, { label: '⌘R', sub: 'sft', mod: 'hrm', detail: 'Reload | Hold: Shift' }, { label: '⌘⇧T', detail: 'Reopen closed tab' }],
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
      [{ label: 'BT0', mod: 'mod', detail: 'Bluetooth profile 0' }, { label: 'BT1', mod: 'mod', detail: 'Bluetooth profile 1' }, { label: 'BT2', mod: 'mod', detail: 'Bluetooth profile 2' }, { label: 'BT3', mod: 'mod', detail: 'Bluetooth profile 3' }, { label: 'CLR', mod: 'mod', detail: 'Clear bluetooth' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: 'boot', mod: 'mod', detail: 'Bootloader mode' }],
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: 'reset', mod: 'mod', detail: 'System reset' }],
    ],
    right: [
      [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: 'boot', mod: 'mod', detail: 'Bootloader mode' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      [{ label: 'reset', mod: 'mod', detail: 'System reset' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
    ],
  },
};

export const THUMBS: Record<LayerId, { left: Key[]; right: Key[] }> = {
  base: {
    left: [{ label: 'esc', sub: 'fn', detail: 'Tap: Esc | Hold: FN layer' }, { label: 'spc', sub: 'nav', detail: 'Tap: Space | Hold: NAV layer | Shift: dot + space + sticky shift' }, { label: 'tab', sub: 'sym', detail: 'Tap: Tab | Hold: SYM layer' }],
    right: [{ label: 'ret', sub: 'sys', detail: 'Tap: Return | Hold: SYS layer' }, { label: 'bspc', sub: 'num', detail: 'Tap: Bspc | Hold: NUM layer | Shift: DEL' }, { label: '⇧', detail: 'Smart shift: tap = sticky shift, double-tap = caps word' }],
  },
  nav: { left: [{ label: '' }, { label: '▓', mod: 'active' }, { label: '' }], right: [{ label: 'ret' }, { label: 'bspc', detail: 'Tap: Bspc | Long: Ctrl+Bspc (delete word)' }, { label: '⇧' }] },
  fn: { left: [{ label: '▓', mod: 'active' }, { label: '' }, { label: '' }], right: [{ label: '⏹', detail: 'Mute' }, { label: '⏯', detail: 'Play/pause' }, { label: '⇧' }] },
  num: { left: [{ label: '_', detail: 'Underscore' }, { label: 'spc' }, { label: '' }], right: [{ label: '' }, { label: '▓', mod: 'active' }, { label: '⇧' }] },
  sym: { left: [{ label: '' }, { label: '' }, { label: '▓', mod: 'active' }], right: [{ label: 'ret' }, { label: 'bspc' }, { label: '⇧' }] },
  sys: { left: [{ label: '' }, { label: '' }, { label: '' }], right: [{ label: '▓', mod: 'active' }, { label: '' }, { label: '' }] },
};

export const COMBOS: Combo[] = [
  { side: 'L', row: 0, c1: 0, c2: 1, output: ':', detail: 'Q + W → colon' },
  { side: 'L', row: 0, c1: 1, c2: 2, output: '=', detail: 'W + E → equals' },
  { side: 'L', row: 1, c1: 1, c2: 2, output: 'bspc', detail: 'S + D → backspace | Hold: Alt+Gui' },
  { side: 'L', row: 1, c1: 2, c2: 3, output: 'ret', detail: 'D + F → return | Hold: Shift+Gui' },
  { side: 'L', row: 2, c1: 1, c2: 2, output: 'copy', detail: 'X + C → copy | 2x: all + copy' },
  { side: 'L', row: 2, c1: 2, c2: 3, output: 'paste', detail: 'C + V → paste | 2x: all + paste' },
  { side: 'L', row: 2, c1: 1, c2: 3, output: 'cut', detail: 'X + V → cut (skips C)' },
  { side: 'L', row: 1, c1: 1, c2: 3, output: '⌘A', detail: 'F + S → select all (skips D)' },
  { side: 'R', row: 0, c1: 1, c2: 2, output: '_', detail: 'U + I → underscore' },
  { side: 'R', row: 0, c1: 2, c2: 3, output: '-', detail: 'I + O → minus' },
  { side: 'R', row: 1, c1: 1, c2: 2, output: '(', detail: 'J + K → ( | Shift: <' },
  { side: 'R', row: 1, c1: 2, c2: 3, output: ')', detail: 'K + L → )' },
  { side: 'R', row: 2, c1: 1, c2: 2, output: '[', detail: 'M + , → [ | NAV: {' },
  { side: 'R', row: 2, c1: 2, c2: 3, output: ']', detail: ', + . → ] | NAV: }' },
];
