// Tower defense game constants — all balance tuning in one place

export interface TowerDef {
  id: string;
  type: 'aoe' | 'core' | 'buffer' | 'slow' | 'trap' | 'dot' | 'rapid' | 'chain' | 'reveal' | 'burst';
  desc: string;
  range: number;      // pixels at 1440w (scaled proportionally)
  damage: number;
  cooldown: number;   // seconds
  cost: number;       // energy to activate
}

export interface EnemyDef {
  type: string;
  hp: number;
  speed: number;      // edge-fraction per second (0.15 = crosses one edge in ~6.7s)
  size: number;       // canvas draw radius
  value: number;      // energy reward on kill
  scoreValue: number;
  shape: 'hex' | 'diamond' | 'circle' | 'small';
  liveCost: number;   // lives lost if reaches core
}

// Tower definitions keyed by project ID
export const TOWERS: Record<string, TowerDef> = {
  maia:       { id: 'maia',       type: 'aoe',    desc: 'AREA SCANNER',     range: 140, damage: 30, cooldown: 1.5, cost: 50 },
  c2k:        { id: 'c2k',        type: 'core',   desc: 'DEFENSE CORE',     range: 0,   damage: 0,  cooldown: 0,   cost: 0  },
  dotfiles:   { id: 'dotfiles',   type: 'buffer', desc: 'SYNC BUFFER',      range: 0,   damage: 0,  cooldown: 5.0, cost: 40 },
  spotify:    { id: 'spotify',    type: 'slow',   desc: 'TEMPO CONTROL',    range: 120, damage: 8,  cooldown: 0.8, cost: 45 },
  secretgate: { id: 'secretgate', type: 'trap',   desc: 'SECURITY TRAP',    range: 110, damage: 20, cooldown: 2.0, cost: 50 },
  flux:       { id: 'flux',       type: 'dot',    desc: 'FIRE IGNITER',     range: 110, damage: 6,  cooldown: 0.7, cost: 45 },
  corne:      { id: 'corne',      type: 'rapid',  desc: 'RAPID KEYFIRE',    range: 115, damage: 8,  cooldown: 0.2, cost: 40 },
  lightning:  { id: 'lightning',   type: 'chain',  desc: 'CHAIN LIGHTNING',  range: 130, damage: 22, cooldown: 1.2, cost: 55 },
  techdigest: { id: 'techdigest', type: 'reveal', desc: 'INTEL SCANNER',    range: 150, damage: 12, cooldown: 1.6, cost: 45 },
  propeller:  { id: 'propeller',  type: 'burst',  desc: 'CRON BURST',       range: 125, damage: 40, cooldown: 2.5, cost: 50 },
};

export const ENEMIES: Record<string, EnemyDef> = {
  basic:   { type: 'basic',   hp: 50,  speed: 0.14, size: 6,  value: 10, scoreValue: 10,  shape: 'hex',     liveCost: 1 },
  fast:    { type: 'fast',    hp: 25,  speed: 0.28, size: 4.5,value: 12, scoreValue: 15,  shape: 'diamond', liveCost: 1 },
  tank:    { type: 'tank',    hp: 150, speed: 0.08, size: 10, value: 20, scoreValue: 30,  shape: 'diamond', liveCost: 1 },
  swarm:   { type: 'swarm',   hp: 18,  speed: 0.20, size: 3.5,value: 5,  scoreValue: 5,   shape: 'small',   liveCost: 1 },
  stealth: { type: 'stealth', hp: 60,  speed: 0.16, size: 5.5,value: 15, scoreValue: 20,  shape: 'hex',     liveCost: 1 },
  boss:    { type: 'boss',    hp: 600, speed: 0.06, size: 14, value: 100,scoreValue: 100, shape: 'diamond', liveCost: 3 },
};

// Wave unlock thresholds for enemy types
export const ENEMY_UNLOCK: Record<string, number> = {
  basic: 1, fast: 3, tank: 5, swarm: 7, stealth: 10, boss: 5,
};

// Spawn points — leaf-ish nodes on the graph periphery
export const SPAWN_NODES = ['techdigest', 'propeller', 'maia', 'spotify', 'lightning'];
export const CORE_NODE = 'c2k';

// Economy
export const START_ENERGY = 200;
export const MAX_ENERGY = 500;
export const WAVE_CLEAR_BONUS_BASE = 30;
export const WAVE_CLEAR_BONUS_PER_WAVE = 10;
export const EARLY_START_BONUS = 25;

// Lives
export const START_LIVES = 10;
export const MAX_LIVES = 10;

// Upgrade costs and scaling
export const UPGRADE_COST_L2_MULT = 2.4;  // L2 cost = base cost * this
export const UPGRADE_COST_L3_MULT = 5.0;  // L3 cost = base cost * this
export const UPGRADE_DMG_L2 = 1.5;        // damage multiplier at L2
export const UPGRADE_DMG_L3 = 2.2;        // damage multiplier at L3
export const UPGRADE_RANGE_L2 = 1.25;
export const UPGRADE_RANGE_L3 = 1.5;
export const UPGRADE_CD_L2 = 0.85;        // cooldown multiplier (lower = faster)
export const UPGRADE_CD_L3 = 0.7;

// Wave scaling
export const ENEMY_HP_SCALE = 0.2;   // per wave: hp * (1 + wave * this)
export const ENEMY_SPD_SCALE = 0.03; // per wave: speed * (1 + wave * this)

// Timing
export const AMBIENT_DELAY = 3.0;       // seconds before scout appears
export const WAVE_PREP_DURATION = 8.0;  // seconds between waves
export const SCOUT_SPEED = 0.06;        // very slow

// Adjacency for the project graph (needed for BFS pathfinding)
export const GRAPH_EDGES: [string, string][] = [
  ['maia', 'dotfiles'], ['maia', 'c2k'],
  ['c2k', 'dotfiles'], ['c2k', 'corne'],
  ['dotfiles', 'corne'], ['dotfiles', 'secretgate'], ['dotfiles', 'propeller'],
  ['corne', 'flux'], ['corne', 'lightning'], ['corne', 'spotify'],
  ['flux', 'lightning'],
  ['spotify', 'propeller'],
  ['secretgate', 'propeller'],
  ['techdigest', 'secretgate'], ['techdigest', 'dotfiles'],
];
