import {
  TOWERS, ENEMIES, ENEMY_UNLOCK, SPAWN_NODES, CORE_NODE,
  START_ENERGY, MAX_ENERGY, START_LIVES, MAX_LIVES,
  WAVE_CLEAR_BONUS_BASE, WAVE_CLEAR_BONUS_PER_WAVE, EARLY_START_BONUS,
  UPGRADE_COST_L2_MULT, UPGRADE_COST_L3_MULT,
  UPGRADE_DMG_L2, UPGRADE_DMG_L3, UPGRADE_RANGE_L2, UPGRADE_RANGE_L3,
  UPGRADE_CD_L2, UPGRADE_CD_L3,
  ENEMY_HP_SCALE, ENEMY_SPD_SCALE,
  AMBIENT_DELAY, WAVE_PREP_DURATION, SCOUT_SPEED,
  GRAPH_EDGES,
  type TowerDef, type EnemyDef,
} from './constants';

// ── Types ──

type GamePhase = 'AMBIENT' | 'WAVE_PREP' | 'WAVE_ACTIVE' | 'WAVE_CLEAR' | 'GAME_OVER';

interface NodeInfo {
  id: string;
  x: number; y: number; // percentage coords (0-100)
  px: number; py: number; // pixel coords (computed on resize)
  r: number; g: number; b: number;
  el: HTMLElement;
}

interface TowerState {
  active: boolean;
  level: number; // 0=inactive, 1-3
  cooldownTimer: number;
  def: TowerDef;
}

interface Enemy {
  type: string;
  def: EnemyDef;
  hp: number;
  maxHp: number;
  speed: number;
  path: string[];      // node IDs from spawn to core
  pathIdx: number;     // current edge index in path (traveling from path[pathIdx] to path[pathIdx+1])
  t: number;           // progress along current edge (0-1)
  x: number; y: number; // current pixel position
  alive: boolean;
  slowTimer: number;
  dotTimer: number;
  dotDmg: number;
  revealed: boolean;   // stealth enemies: false until revealed
  staggerOffset: number; // visual offset to prevent stacking
}

interface Projectile {
  x: number; y: number;
  tx: number; ty: number;
  speed: number;
  damage: number;
  r: number; g: number; b: number;
  alive: boolean;
  type: string; // matches tower type
  // chain lightning specifics
  chainTargets?: { x: number; y: number }[];
  chainTimer?: number;
  // aoe specifics
  aoeRadius?: number;
  aoeTimer?: number;
  // slow/dot/trap data
  effectDuration?: number;
  effectValue?: number;
}

interface GameParticle {
  x: number; y: number;
  vx: number; vy: number;
  life: number;
  maxLife: number;
  r: number; g: number; b: number;
  size: number;
}

interface HeatSource {
  x: number; y: number;
  radius: number;
  intensity: number;
}

// ── Adjacency & BFS ──

function buildAdjacency(): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const [a, b] of GRAPH_EDGES) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  return adj;
}

function bfs(adj: Map<string, string[]>, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const visited = new Set<string>([from]);
  const queue: string[][] = [[from]];
  while (queue.length > 0) {
    const path = queue.shift()!;
    const node = path[path.length - 1];
    for (const neighbor of adj.get(node) || []) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      const newPath = [...path, neighbor];
      if (neighbor === to) return newPath;
      queue.push(newPath);
    }
  }
  return null;
}

// ── Engine ──

export interface GameEngine {
  update(dt: number, now: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  getHeatSources(): HeatSource[];
  getMeshColorShift(): number; // 0-1, how much to blend mesh toward red
  handleNodeClick(nodeId: string): boolean; // returns true if game consumed the click
  handleNodeHover(nodeId: string | null): void;
  resize(w: number, h: number): void;
  isGameActive(): boolean;
  getPhase(): GamePhase;
}

export function createGameEngine(
  nodes: NodeInfo[],
  hudContainer: HTMLElement,
  dashboardEl: HTMLElement,
): GameEngine {
  const adj = buildAdjacency();
  const nodeMap = new Map<string, NodeInfo>();
  for (const n of nodes) nodeMap.set(n.id, n);

  // Pre-compute BFS paths from each spawn to core
  const spawnPaths = new Map<string, string[]>();
  for (const spawn of SPAWN_NODES) {
    const path = bfs(adj, spawn, CORE_NODE);
    if (path) spawnPaths.set(spawn, path);
  }

  // ── State ──
  let phase: GamePhase = 'AMBIENT';
  let wave = 0;
  let score = 0;
  let lives = START_LIVES;
  let energy = START_ENERGY;
  let ambientTimer = 0;
  let waveTimer = 0;
  let scoutSpawned = false;
  let hasPlayed = localStorage.getItem('c2k_td_hasPlayed') === 'true';
  let canvasW = 1440;
  let canvasH = 900;
  let hoveredTowerId: string | null = null;
  let selectedTowerId: string | null = null;

  const towers = new Map<string, TowerState>();
  for (const n of nodes) {
    const def = TOWERS[n.id];
    if (def) {
      towers.set(n.id, { active: n.id === CORE_NODE, level: n.id === CORE_NODE ? 1 : 0, cooldownTimer: 0, def });
    }
  }

  let enemies: Enemy[] = [];
  let projectiles: Projectile[] = [];
  let particles: GameParticle[] = [];
  let heatSources: HeatSource[] = [];
  let spawnQueue: { def: EnemyDef; spawn: string; delay: number }[] = [];
  let spawnTimer = 0;

  // ── HUD elements ──
  const hudEls = createHUD(hudContainer);
  const towerTooltip = createTowerTooltip(dashboardEl);
  const waveAnnounce = createWaveAnnounce(dashboardEl);
  const defendPrompt = createDefendPrompt(dashboardEl);
  const gameOverCard = createGameOverCard(dashboardEl);

  // Show defend prompt based on hasPlayed
  if (hasPlayed) {
    defendPrompt.el.classList.add('compact');
  }

  // ── Coordinate helpers ──
  function pctToPixel(pctX: number, pctY: number): [number, number] {
    return [pctX / 100 * canvasW, pctY / 100 * canvasH];
  }

  function recomputeNodePixels() {
    for (const n of nodes) {
      [n.px, n.py] = pctToPixel(n.x, n.y);
    }
  }

  function dist(ax: number, ay: number, bx: number, by: number): number {
    const dx = ax - bx, dy = ay - by;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function scaledRange(basePx: number): number {
    return basePx * (canvasW / 1440);
  }

  // ── Enemy management ──

  function scaleHp(base: number): number {
    return base * (1 + (wave - 1) * ENEMY_HP_SCALE);
  }
  function scaleSpeed(base: number): number {
    return base * (1 + (wave - 1) * ENEMY_SPD_SCALE);
  }

  function spawnEnemy(defKey: string, spawnNode: string): Enemy | null {
    const def = ENEMIES[defKey];
    if (!def) return null;
    const path = spawnPaths.get(spawnNode);
    if (!path) return null;
    const startNode = nodeMap.get(spawnNode)!;

    return {
      type: defKey,
      def,
      hp: scaleHp(def.hp),
      maxHp: scaleHp(def.hp),
      speed: scaleSpeed(def.speed),
      path: [...path],
      pathIdx: 0,
      t: 0,
      x: startNode.px,
      y: startNode.py,
      alive: true,
      slowTimer: 0,
      dotTimer: 0,
      dotDmg: 0,
      revealed: defKey !== 'stealth',
      staggerOffset: (Math.random() - 0.5) * 8,
    };
  }

  function spawnScout() {
    const spawnNode = SPAWN_NODES[Math.floor(Math.random() * SPAWN_NODES.length)];
    const e = spawnEnemy('basic', spawnNode);
    if (e) {
      e.speed = SCOUT_SPEED;
      e.hp = 30;
      e.maxHp = 30;
      enemies.push(e);
    }
    scoutSpawned = true;
  }

  // ── Wave system ──

  function startWave() {
    wave++;
    waveTimer = 0;
    spawnQueue = [];

    const isBossWave = wave % 5 === 0;
    if (isBossWave) {
      const spawn = SPAWN_NODES[Math.floor(Math.random() * SPAWN_NODES.length)];
      spawnQueue.push({ def: ENEMIES.boss, spawn, delay: 0 });
      // Escorts
      const escortCount = Math.floor(wave / 3);
      for (let i = 0; i < escortCount; i++) {
        spawnQueue.push({ def: ENEMIES.basic, spawn, delay: 0.3 + i * 0.4 });
      }
    } else {
      const count = 4 + wave * 2;
      const interval = Math.max(0.3, 0.8 - wave * 0.03);

      // Available enemy types for this wave
      const available = Object.entries(ENEMIES).filter(
        ([key]) => key !== 'boss' && ENEMY_UNLOCK[key] <= wave
      );

      for (let i = 0; i < count; i++) {
        const [defKey, def] = available[Math.floor(Math.random() * available.length)];
        const spawn = SPAWN_NODES[Math.floor(Math.random() * SPAWN_NODES.length)];
        spawnQueue.push({ def, spawn, delay: i * interval });
      }
    }

    spawnTimer = 0;
    phase = 'WAVE_ACTIVE';
    showWaveAnnounce(`WAVE ${wave}`);
    updateHUD();
  }

  function startGame() {
    phase = 'WAVE_PREP';
    waveTimer = WAVE_PREP_DURATION - 3; // shorter first prep
    defendPrompt.el.classList.remove('visible');
    localStorage.setItem('c2k_td_hasPlayed', 'true');
    hasPlayed = true;
    updateHUD();
    hudEls.container.classList.add('visible');
  }

  function gameOver() {
    phase = 'GAME_OVER';
    const highScore = parseInt(localStorage.getItem('c2k_td_highScore') || '0');
    const isNew = score > highScore;
    if (isNew) localStorage.setItem('c2k_td_highScore', String(score));
    localStorage.setItem('c2k_td_waveReached', String(wave));

    gameOverCard.waveEl.textContent = String(wave);
    gameOverCard.scoreEl.textContent = String(score);
    gameOverCard.highEl.textContent = String(isNew ? score : highScore);
    gameOverCard.newHighEl.style.display = isNew ? 'block' : 'none';
    gameOverCard.el.classList.add('visible');
    hudEls.container.classList.remove('visible');

    // Shake
    dashboardEl.classList.add('screen-shake');
    setTimeout(() => dashboardEl.classList.remove('screen-shake'), 300);
  }

  function resetToAmbient() {
    phase = 'AMBIENT';
    wave = 0;
    score = 0;
    lives = START_LIVES;
    energy = START_ENERGY;
    enemies = [];
    projectiles = [];
    particles = [];
    spawnQueue = [];
    heatSources = [];
    ambientTimer = 0;
    scoutSpawned = false;
    selectedTowerId = null;

    for (const [id, t] of towers) {
      if (id === CORE_NODE) continue;
      t.active = false;
      t.level = 0;
      t.cooldownTimer = 0;
      const n = nodeMap.get(id);
      if (n) {
        n.el.classList.remove('tower-active', 'tower-level-2', 'tower-level-3', 'tower-targeting', 'tower-selected');
      }
    }

    gameOverCard.el.classList.remove('visible');
    hudEls.container.classList.remove('visible');
    defendPrompt.el.classList.add('visible');
    towerTooltip.el.classList.remove('visible');
  }

  // ── Tower actions ──

  function getUpgradeCost(tower: TowerState): number {
    if (tower.level === 0) return tower.def.cost;
    if (tower.level === 1) return Math.round(tower.def.cost * UPGRADE_COST_L2_MULT);
    if (tower.level === 2) return Math.round(tower.def.cost * UPGRADE_COST_L3_MULT);
    return Infinity;
  }

  function activateOrUpgrade(nodeId: string): boolean {
    if (nodeId === CORE_NODE) return false;
    const tower = towers.get(nodeId);
    if (!tower) return false;

    const cost = getUpgradeCost(tower);
    if (energy < cost || tower.level >= 3) return false;

    energy -= cost;
    if (tower.level === 0) {
      tower.active = true;
      tower.level = 1;
    } else {
      tower.level++;
    }

    // Update CSS
    const node = nodeMap.get(nodeId);
    if (node) {
      node.el.classList.add('tower-active');
      if (tower.level >= 2) node.el.classList.add('tower-level-2');
      if (tower.level >= 3) node.el.classList.add('tower-level-3');
    }

    // Particle burst
    const n = nodeMap.get(nodeId);
    if (n) {
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12;
        const spd = 40 + Math.random() * 30;
        particles.push({
          x: n.px, y: n.py,
          vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
          life: 0.6, maxLife: 0.6,
          r: n.r, g: n.g, b: n.b, size: 2.5,
        });
      }
      heatSources.push({ x: n.px, y: n.py, radius: 120, intensity: 0.7 });
    }

    updateHUD();
    return true;
  }

  // ── Tower targeting & firing ──

  function towerDamage(tower: TowerState): number {
    const base = tower.def.damage;
    if (tower.level === 2) return base * UPGRADE_DMG_L2;
    if (tower.level === 3) return base * UPGRADE_DMG_L3;
    return base;
  }

  function towerRange(tower: TowerState): number {
    const base = scaledRange(tower.def.range);
    if (tower.level === 2) return base * UPGRADE_RANGE_L2;
    if (tower.level === 3) return base * UPGRADE_RANGE_L3;
    return base;
  }

  function towerCooldown(tower: TowerState): number {
    const base = tower.def.cooldown;
    if (tower.level === 2) return base * UPGRADE_CD_L2;
    if (tower.level === 3) return base * UPGRADE_CD_L3;
    return base;
  }

  function findTarget(nx: number, ny: number, range: number, tower: TowerState): Enemy | null {
    let best: Enemy | null = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      if (!e.revealed && tower.def.type !== 'reveal') continue;
      const d = dist(nx, ny, e.x, e.y);
      if (d <= range && d < bestDist) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }

  function fireTower(nodeId: string, tower: TowerState, target: Enemy) {
    const n = nodeMap.get(nodeId)!;
    const dmg = towerDamage(tower);
    const col = { r: n.r, g: n.g, b: n.b };

    tower.cooldownTimer = towerCooldown(tower);

    // Visual flash on tower
    n.el.classList.add('tower-targeting');
    setTimeout(() => n.el.classList.remove('tower-targeting'), 100);

    // Heat source at tower
    heatSources.push({ x: n.px, y: n.py, radius: 80, intensity: 0.4 });

    switch (tower.def.type) {
      case 'rapid':
        projectiles.push({
          x: n.px, y: n.py, tx: target.x, ty: target.y,
          speed: 800, damage: dmg, ...col, alive: true, type: 'rapid',
        });
        break;

      case 'aoe':
        projectiles.push({
          x: n.px, y: n.py, tx: target.x, ty: target.y,
          speed: 500, damage: dmg, ...col, alive: true, type: 'aoe',
          aoeRadius: scaledRange(60 + tower.level * 15), aoeTimer: 0.3,
        });
        break;

      case 'dot': {
        projectiles.push({
          x: n.px, y: n.py, tx: target.x, ty: target.y,
          speed: 600, damage: dmg * 0.3, ...col, alive: true, type: 'dot',
          effectDuration: 2 + tower.level * 0.5, effectValue: dmg * 0.15,
        });
        break;
      }

      case 'chain': {
        // Find chain targets
        const chainCount = 2 + tower.level;
        const chainRange = scaledRange(120);
        const targets: Enemy[] = [target];
        const used = new Set([target]);

        for (let i = 0; i < chainCount - 1; i++) {
          const last = targets[targets.length - 1];
          let closest: Enemy | null = null;
          let closestD = Infinity;
          for (const e of enemies) {
            if (!e.alive || used.has(e) || !e.revealed) continue;
            const d = dist(last.x, last.y, e.x, e.y);
            if (d < chainRange && d < closestD) { closest = e; closestD = d; }
          }
          if (!closest) break;
          targets.push(closest);
          used.add(closest);
        }

        // Apply damage with falloff
        const chainTargetPositions = [{ x: n.px, y: n.py }];
        for (let i = 0; i < targets.length; i++) {
          const e = targets[i];
          const falloff = Math.pow(0.85, i);
          e.hp -= dmg * falloff;
          chainTargetPositions.push({ x: e.x, y: e.y });
          heatSources.push({ x: e.x, y: e.y, radius: 50, intensity: 0.3 });
        }

        projectiles.push({
          x: n.px, y: n.py, tx: target.x, ty: target.y,
          speed: 0, damage: 0, ...col, alive: true, type: 'chain',
          chainTargets: chainTargetPositions, chainTimer: 0.2,
        });
        break;
      }

      case 'slow':
        projectiles.push({
          x: n.px, y: n.py, tx: target.x, ty: target.y,
          speed: 600, damage: dmg, ...col, alive: true, type: 'slow',
          effectDuration: 1.5 + tower.level * 0.5,
        });
        break;

      case 'trap':
        // Place trap at a point on the nearest edge
        projectiles.push({
          x: target.x, y: target.y, tx: target.x, ty: target.y,
          speed: 0, damage: dmg, ...col, alive: true, type: 'trap',
          effectDuration: 1.0 + tower.level * 0.3,
        });
        break;

      case 'burst': {
        // Fire at multiple targets
        const maxTargets = 2 + tower.level;
        const range = towerRange(tower);
        const targeted = new Set<Enemy>();
        for (let i = 0; i < maxTargets; i++) {
          let best: Enemy | null = null;
          let bestD = Infinity;
          for (const e of enemies) {
            if (!e.alive || targeted.has(e) || !e.revealed) continue;
            const d = dist(n.px, n.py, e.x, e.y);
            if (d <= range && d < bestD) { best = e; bestD = d; }
          }
          if (!best) break;
          targeted.add(best);
          projectiles.push({
            x: n.px, y: n.py, tx: best.x, ty: best.y,
            speed: 700, damage: dmg, ...col, alive: true, type: 'burst',
          });
        }
        break;
      }

      case 'reveal': {
        // Reveal all stealth in range + damage nearest
        const range = towerRange(tower);
        for (const e of enemies) {
          if (!e.alive) continue;
          if (dist(n.px, n.py, e.x, e.y) <= range) {
            e.revealed = true;
          }
        }
        projectiles.push({
          x: n.px, y: n.py, tx: n.px, ty: n.py,
          speed: 0, damage: dmg, ...col, alive: true, type: 'reveal',
          aoeRadius: range, aoeTimer: 0.4,
        });
        // Damage nearest
        target.hp -= dmg;
        break;
      }

      case 'buffer': {
        // Buff adjacent towers
        const neighbors = adj.get(nodeId) || [];
        for (const nId of neighbors) {
          const nt = towers.get(nId);
          if (nt && nt.active) {
            nt.cooldownTimer = Math.max(0, nt.cooldownTimer - 0.3 * tower.level);
          }
        }
        // Visual
        particles.push({
          x: n.px, y: n.py, vx: 0, vy: -15,
          life: 0.8, maxLife: 0.8, r: n.r, g: n.g, b: n.b, size: 4,
        });
        break;
      }
    }
  }

  // ── Update ──

  function updateEnemies(dt: number) {
    for (const e of enemies) {
      if (!e.alive) continue;

      // DOT ticks
      if (e.dotTimer > 0) {
        e.dotTimer -= dt;
        e.hp -= e.dotDmg * dt;
        // Fire particles
        if (Math.random() < dt * 5) {
          particles.push({
            x: e.x + (Math.random() - 0.5) * 8,
            y: e.y + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 15,
            life: 0.4, maxLife: 0.4, r: 249, g: 115, b: 22, size: 2,
          });
        }
      }

      // Slow effect
      const speedMult = e.slowTimer > 0 ? 0.4 : 1.0;
      if (e.slowTimer > 0) e.slowTimer -= dt;

      // Movement along path
      if (e.pathIdx >= e.path.length - 1) {
        // Reached core
        e.alive = false;
        lives -= e.def.liveCost;
        // Impact particles
        const core = nodeMap.get(CORE_NODE)!;
        for (let i = 0; i < 8; i++) {
          const angle = (Math.PI * 2 * i) / 8;
          particles.push({
            x: core.px, y: core.py,
            vx: Math.cos(angle) * 60, vy: Math.sin(angle) * 60,
            life: 0.5, maxLife: 0.5, r: 239, g: 68, b: 68, size: 3,
          });
        }
        heatSources.push({ x: core.px, y: core.py, radius: 100, intensity: 0.8 });
        // Screen shake
        dashboardEl.classList.add('screen-shake');
        setTimeout(() => dashboardEl.classList.remove('screen-shake'), 150);
        continue;
      }

      const fromNode = nodeMap.get(e.path[e.pathIdx])!;
      const toNode = nodeMap.get(e.path[e.pathIdx + 1])!;
      e.t += e.speed * speedMult * dt;

      if (e.t >= 1) {
        e.t = 0;
        e.pathIdx++;
        if (e.pathIdx >= e.path.length - 1) {
          // Will be caught next frame
          e.x = nodeMap.get(CORE_NODE)!.px;
          e.y = nodeMap.get(CORE_NODE)!.py;
          continue;
        }
      }

      // Interpolate position
      const fn = nodeMap.get(e.path[e.pathIdx])!;
      const tn = nodeMap.get(e.path[e.pathIdx + 1])!;
      e.x = fn.px + (tn.px - fn.px) * e.t + e.staggerOffset;
      e.y = fn.py + (tn.py - fn.py) * e.t + e.staggerOffset;

      // Death check
      if (e.hp <= 0) {
        e.alive = false;
        energy = Math.min(MAX_ENERGY, energy + e.def.value);
        score += e.def.scoreValue;
        // Death particles
        for (let i = 0; i < 6; i++) {
          const angle = (Math.PI * 2 * i) / 6;
          const spd = 30 + Math.random() * 25;
          particles.push({
            x: e.x, y: e.y,
            vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd,
            life: 0.5, maxLife: 0.5, r: 239, g: 68, b: 68, size: 2,
          });
        }
        heatSources.push({ x: e.x, y: e.y, radius: 60, intensity: 0.5 });
      }
    }

    enemies = enemies.filter(e => e.alive);
  }

  function updateProjectiles(dt: number) {
    for (const p of projectiles) {
      if (!p.alive) continue;

      // Chain lightning — just a timed visual
      if (p.type === 'chain') {
        p.chainTimer! -= dt;
        if (p.chainTimer! <= 0) p.alive = false;
        continue;
      }

      // Reveal scan — expanding ring visual
      if (p.type === 'reveal') {
        p.aoeTimer! -= dt;
        if (p.aoeTimer! <= 0) p.alive = false;
        continue;
      }

      // Trap — sits in place, triggers on proximity
      if (p.type === 'trap') {
        for (const e of enemies) {
          if (!e.alive) continue;
          if (dist(p.x, p.y, e.x, e.y) < 20) {
            e.hp -= p.damage;
            e.slowTimer = Math.max(e.slowTimer, p.effectDuration || 1);
            p.alive = false;
            // Burst particles
            for (let i = 0; i < 6; i++) {
              const angle = (Math.PI * 2 * i) / 6;
              particles.push({
                x: p.x, y: p.y,
                vx: Math.cos(angle) * 50, vy: Math.sin(angle) * 50,
                life: 0.3, maxLife: 0.3, r: p.r, g: p.g, b: p.b, size: 2.5,
              });
            }
            heatSources.push({ x: p.x, y: p.y, radius: 40, intensity: 0.4 });
            break;
          }
        }
        continue;
      }

      // Moving projectiles
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 8) {
        // Hit
        p.alive = false;

        // AoE
        if (p.type === 'aoe' && p.aoeRadius) {
          for (const e of enemies) {
            if (!e.alive) continue;
            if (dist(p.x, p.y, e.x, e.y) <= p.aoeRadius) {
              e.hp -= p.damage;
            }
          }
          // Keep alive briefly for visual
          p.alive = true;
          p.type = 'aoe_blast';
          p.aoeTimer = 0.25;
          continue;
        }

        // Find nearest enemy to impact point
        let hitEnemy: Enemy | null = null;
        let hitD = 30; // max hit radius
        for (const e of enemies) {
          if (!e.alive) continue;
          const ed = dist(p.x, p.y, e.x, e.y);
          if (ed < hitD) { hitEnemy = e; hitD = ed; }
        }

        if (hitEnemy) {
          hitEnemy.hp -= p.damage;

          // Apply effects
          if (p.type === 'slow') {
            hitEnemy.slowTimer = Math.max(hitEnemy.slowTimer, p.effectDuration || 1.5);
          }
          if (p.type === 'dot') {
            hitEnemy.dotTimer = Math.max(hitEnemy.dotTimer, p.effectDuration || 2);
            hitEnemy.dotDmg = p.effectValue || p.damage * 0.15;
          }
        }

        // Impact particle
        particles.push({
          x: p.x, y: p.y, vx: 0, vy: 0,
          life: 0.15, maxLife: 0.15, r: p.r, g: p.g, b: p.b, size: 4,
        });
      } else {
        const moveSpeed = p.speed * dt;
        p.x += (dx / d) * moveSpeed;
        p.y += (dy / d) * moveSpeed;
      }
    }

    // AoE blast decay
    for (const p of projectiles) {
      if (p.type === 'aoe_blast') {
        p.aoeTimer! -= dt;
        if (p.aoeTimer! <= 0) p.alive = false;
      }
    }

    projectiles = projectiles.filter(p => p.alive);
  }

  function updateParticles(dt: number) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
    }
    particles = particles.filter(p => p.life > 0);
  }

  function updateTowers(dt: number) {
    for (const [nodeId, tower] of towers) {
      if (!tower.active || tower.def.type === 'core') continue;

      tower.cooldownTimer = Math.max(0, tower.cooldownTimer - dt);
      if (tower.cooldownTimer > 0) continue;

      const n = nodeMap.get(nodeId)!;
      const range = towerRange(tower);

      // Buffer tower fires without a target
      if (tower.def.type === 'buffer') {
        // Check if any adjacent tower is active
        const neighbors = adj.get(nodeId) || [];
        const hasActiveNeighbor = neighbors.some(nId => towers.get(nId)?.active);
        if (hasActiveNeighbor) {
          fireTower(nodeId, tower, null as any);
        }
        continue;
      }

      const target = findTarget(n.px, n.py, range, tower);
      if (target) {
        fireTower(nodeId, tower, target);
      }
    }
  }

  // ── Spawn processing ──

  function processSpawns(dt: number) {
    if (spawnQueue.length === 0) return;
    spawnTimer += dt;

    while (spawnQueue.length > 0 && spawnTimer >= spawnQueue[0].delay) {
      const item = spawnQueue.shift()!;
      const e = spawnEnemy(item.def.type, item.spawn);
      if (e) enemies.push(e);
    }
  }

  // ── Drawing ──

  function drawEnemies(ctx: CanvasRenderingContext2D) {
    for (const e of enemies) {
      if (!e.alive) continue;

      const alpha = e.revealed ? 1 : 0.15;
      const { x, y, def } = e;

      // Glow
      ctx.beginPath();
      ctx.arc(x, y, def.size * 2, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(239,68,68,${(0.1 * alpha).toFixed(2)})`;
      ctx.fill();

      // Body
      ctx.beginPath();
      if (def.shape === 'hex') {
        for (let i = 0; i < 6; i++) {
          const angle = (Math.PI * 2 * i) / 6 - Math.PI / 6;
          const px = x + Math.cos(angle) * def.size;
          const py = y + Math.sin(angle) * def.size;
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else if (def.shape === 'diamond') {
        ctx.moveTo(x, y - def.size * 1.3);
        ctx.lineTo(x + def.size, y);
        ctx.lineTo(x, y + def.size * 1.3);
        ctx.lineTo(x - def.size, y);
        ctx.closePath();
      } else {
        ctx.arc(x, y, def.size, 0, Math.PI * 2);
      }

      ctx.strokeStyle = `rgba(239,68,68,${(0.7 * alpha).toFixed(2)})`;
      ctx.lineWidth = e.type === 'boss' ? 2.5 : 1.5;
      ctx.stroke();
      ctx.fillStyle = `rgba(239,68,68,${(0.15 * alpha).toFixed(2)})`;
      ctx.fill();

      // Slow indicator
      if (e.slowTimer > 0) {
        ctx.beginPath();
        ctx.arc(x, y, def.size + 3, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(34,197,94,0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // HP bar (only if damaged)
      if (e.hp < e.maxHp) {
        const barW = def.size * 2.5;
        const barH = 2;
        const barX = x - barW / 2;
        const barY = y - def.size - 6;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(barX, barY, barW, barH);
        const fill = Math.max(0, e.hp / e.maxHp);
        const hpR = Math.round(239 * (1 - fill) + 34 * fill);
        const hpG = Math.round(68 * (1 - fill) + 197 * fill);
        ctx.fillStyle = `rgb(${hpR},${hpG},68)`;
        ctx.fillRect(barX, barY, barW * fill, barH);
      }
    }
  }

  function drawProjectiles(ctx: CanvasRenderingContext2D) {
    for (const p of projectiles) {
      if (!p.alive) continue;

      if (p.type === 'chain' && p.chainTargets) {
        // Jagged lightning lines
        ctx.strokeStyle = `rgba(${p.r},${p.g},${p.b},0.7)`;
        ctx.lineWidth = 2;
        for (let i = 0; i < p.chainTargets.length - 1; i++) {
          const a = p.chainTargets[i], b = p.chainTargets[i + 1];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          const segments = 4;
          for (let s = 1; s < segments; s++) {
            const frac = s / segments;
            const mx = a.x + (b.x - a.x) * frac + (Math.random() - 0.5) * 20;
            const my = a.y + (b.y - a.y) * frac + (Math.random() - 0.5) * 20;
            ctx.lineTo(mx, my);
          }
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        // Bright core
        ctx.strokeStyle = `rgba(255,255,255,0.3)`;
        ctx.lineWidth = 1;
        for (let i = 0; i < p.chainTargets.length - 1; i++) {
          const a = p.chainTargets[i], b = p.chainTargets[i + 1];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        continue;
      }

      if (p.type === 'aoe_blast') {
        const progress = 1 - (p.aoeTimer! / 0.25);
        const radius = (p.aoeRadius || 60) * progress;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${p.r},${p.g},${p.b},${(0.5 * (1 - progress)).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${(0.08 * (1 - progress)).toFixed(2)})`;
        ctx.fill();
        continue;
      }

      if (p.type === 'reveal') {
        const progress = 1 - (p.aoeTimer! / 0.4);
        const radius = (p.aoeRadius || 150) * progress;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${p.r},${p.g},${p.b},${(0.3 * (1 - progress)).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }

      if (p.type === 'trap') {
        // Pulsing mine
        const pulse = 0.7 + Math.sin(Date.now() * 0.008) * 0.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},0.4)`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${p.r},${p.g},${p.b},0.6)`;
        ctx.lineWidth = 1;
        ctx.stroke();
        continue;
      }

      // Standard projectile
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},0.8)`;
      ctx.fill();
      // Small glow
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},0.15)`;
      ctx.fill();
    }
  }

  function drawParticlesGame(ctx: CanvasRenderingContext2D) {
    for (const p of particles) {
      const alpha = (p.life / p.maxLife) * 0.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.life / p.maxLife), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha.toFixed(2)})`;
      ctx.fill();
    }
  }

  function drawTowerRanges(ctx: CanvasRenderingContext2D) {
    if (!selectedTowerId) return;
    const tower = towers.get(selectedTowerId);
    if (!tower || !tower.active) return;
    const n = nodeMap.get(selectedTowerId)!;
    const range = towerRange(tower);

    ctx.beginPath();
    ctx.arc(n.px, n.py, range, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${n.r},${n.g},${n.b},0.15)`;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(${n.r},${n.g},${n.b},0.03)`;
    ctx.fill();
  }

  // ── HUD ──

  function updateHUD() {
    hudEls.wave.textContent = wave > 0 ? `WAVE ${wave}` : 'STANDBY';
    hudEls.lives.textContent = `${lives}/${MAX_LIVES}`;
    hudEls.livesBar.style.width = `${(lives / MAX_LIVES) * 100}%`;
    hudEls.livesBar.style.background = lives <= 3
      ? 'rgba(239,68,68,0.8)'
      : lives <= 5
        ? 'rgba(234,179,8,0.7)'
        : 'rgba(34,197,94,0.7)';
    hudEls.energy.textContent = String(Math.floor(energy));
    hudEls.score.textContent = String(score);

    const remaining = enemies.filter(e => e.alive).length + spawnQueue.length;
    hudEls.hostiles.textContent = remaining > 0 ? `${remaining} HOSTILE${remaining !== 1 ? 'S' : ''}` : '';
  }

  function updateTowerTooltip() {
    const id = hoveredTowerId || selectedTowerId;
    if (!id || id === CORE_NODE) {
      towerTooltip.el.classList.remove('visible');
      return;
    }

    const tower = towers.get(id);
    const n = nodeMap.get(id);
    if (!tower || !n) return;

    const cost = getUpgradeCost(tower);
    const canAfford = energy >= cost && tower.level < 3;
    const maxed = tower.level >= 3;

    towerTooltip.name.textContent = n.el.querySelector('.node-name')?.textContent || id;
    towerTooltip.type.textContent = tower.def.desc;
    towerTooltip.level.textContent = tower.level > 0 ? `LVL ${tower.level}` : 'INACTIVE';

    if (maxed) {
      towerTooltip.cost.textContent = 'MAX LEVEL';
      towerTooltip.cost.style.color = 'rgba(168,85,247,0.5)';
    } else {
      const action = tower.level === 0 ? 'ACTIVATE' : 'UPGRADE';
      towerTooltip.cost.textContent = `${action}: ${cost} ENERGY`;
      towerTooltip.cost.style.color = canAfford ? 'rgba(34,197,94,0.8)' : 'rgba(239,68,68,0.6)';
    }

    if (tower.level > 0) {
      const dmg = Math.round(towerDamage(tower));
      const rng = Math.round(towerRange(tower));
      const cd = towerCooldown(tower).toFixed(1);
      towerTooltip.stats.textContent = tower.def.type === 'buffer'
        ? `BUFF: -${(0.3 * tower.level).toFixed(1)}s CD`
        : `DMG ${dmg} | RNG ${rng} | CD ${cd}s`;
      towerTooltip.stats.style.display = 'block';
    } else {
      towerTooltip.stats.style.display = 'none';
    }

    // Position near the node
    const rect = n.el.getBoundingClientRect();
    const dashRect = dashboardEl.getBoundingClientRect();
    towerTooltip.el.style.left = `${rect.left - dashRect.left + rect.width + 8}px`;
    towerTooltip.el.style.top = `${rect.top - dashRect.top}px`;
    towerTooltip.el.classList.add('visible');
  }

  function showWaveAnnounce(text: string) {
    waveAnnounce.text.textContent = text;
    waveAnnounce.el.classList.add('visible');
    setTimeout(() => waveAnnounce.el.classList.remove('visible'), 1500);
  }

  // ── Main update/draw ──

  function update(dt: number, now: number) {
    // Decay heat sources
    heatSources = heatSources.filter(h => { h.intensity -= dt * 2; return h.intensity > 0; });

    switch (phase) {
      case 'AMBIENT': {
        ambientTimer += dt;
        if (!scoutSpawned && ambientTimer >= AMBIENT_DELAY) {
          spawnScout();
          defendPrompt.el.classList.add('visible');
        }
        // Update scout enemies
        if (enemies.length > 0) {
          updateEnemies(dt);
          updateParticles(dt);
        }
        break;
      }

      case 'WAVE_PREP': {
        waveTimer += dt;
        const remaining = WAVE_PREP_DURATION - waveTimer;
        hudEls.hostiles.textContent = `NEXT IN ${Math.ceil(remaining)}s`;
        if (waveTimer >= WAVE_PREP_DURATION) {
          startWave();
        }
        updateParticles(dt);
        break;
      }

      case 'WAVE_ACTIVE': {
        processSpawns(dt);
        updateEnemies(dt);
        updateTowers(dt);
        updateProjectiles(dt);
        updateParticles(dt);
        updateHUD();

        // Check wave clear
        if (spawnQueue.length === 0 && enemies.filter(e => e.alive).length === 0) {
          phase = 'WAVE_CLEAR';
          waveTimer = 0;
          energy = Math.min(MAX_ENERGY, energy + WAVE_CLEAR_BONUS_BASE + wave * WAVE_CLEAR_BONUS_PER_WAVE);
          showWaveAnnounce('WAVE CLEAR');
          updateHUD();
        }

        // Check game over
        if (lives <= 0) {
          lives = 0;
          gameOver();
        }
        break;
      }

      case 'WAVE_CLEAR': {
        waveTimer += dt;
        const remaining = WAVE_PREP_DURATION - waveTimer;
        hudEls.hostiles.textContent = `NEXT IN ${Math.ceil(remaining)}s`;
        updateParticles(dt);
        if (waveTimer >= WAVE_PREP_DURATION) {
          startWave();
        }
        break;
      }

      case 'GAME_OVER': {
        updateParticles(dt);
        break;
      }
    }
  }

  function draw(ctx: CanvasRenderingContext2D) {
    if (phase === 'AMBIENT' && enemies.length === 0) return;

    drawTowerRanges(ctx);
    drawEnemies(ctx);
    drawProjectiles(ctx);
    drawParticlesGame(ctx);
  }

  function handleNodeClick(nodeId: string): boolean {
    // In AMBIENT, first click starts the game
    if (phase === 'AMBIENT') {
      if (nodeId === CORE_NODE) return false;
      startGame();
      // Also activate this tower
      activateOrUpgrade(nodeId);
      return true;
    }

    // During WAVE_CLEAR, allow normal dashboard interaction
    if (phase === 'WAVE_CLEAR') {
      // But also allow tower upgrades if clicking an active tower
      const tower = towers.get(nodeId);
      if (tower && tower.active && tower.level < 3) {
        activateOrUpgrade(nodeId);
        updateTowerTooltip();
        return true;
      }
      return false; // let dashboard handle it
    }

    // During WAVE_ACTIVE, consume all node clicks for game
    if (phase === 'WAVE_ACTIVE' || phase === 'WAVE_PREP') {
      if (nodeId === CORE_NODE) {
        selectedTowerId = selectedTowerId === nodeId ? null : nodeId;
        return true;
      }

      const tower = towers.get(nodeId);
      if (!tower) return false;

      if (!tower.active || tower.level < 3) {
        activateOrUpgrade(nodeId);
      }

      // Select/deselect
      if (selectedTowerId === nodeId) {
        selectedTowerId = null;
        nodeMap.get(nodeId)?.el.classList.remove('tower-selected');
      } else {
        if (selectedTowerId) nodeMap.get(selectedTowerId)?.el.classList.remove('tower-selected');
        selectedTowerId = nodeId;
        nodeMap.get(nodeId)?.el.classList.add('tower-selected');
      }

      updateTowerTooltip();
      return true;
    }

    // GAME_OVER — click resets
    if (phase === 'GAME_OVER') {
      resetToAmbient();
      return true;
    }

    return false;
  }

  function handleNodeHover(nodeId: string | null) {
    hoveredTowerId = nodeId;
    if (phase !== 'AMBIENT' && phase !== 'GAME_OVER') {
      updateTowerTooltip();
    } else {
      towerTooltip.el.classList.remove('visible');
    }
  }

  function resize(w: number, h: number) {
    canvasW = w;
    canvasH = h;
    recomputeNodePixels();
  }

  // ── Init ──
  recomputeNodePixels();

  return {
    update,
    draw,
    getHeatSources: () => heatSources,
    getMeshColorShift: () => Math.max(0, 1 - lives / MAX_LIVES),
    handleNodeClick,
    handleNodeHover,
    resize,
    isGameActive: () => phase !== 'AMBIENT',
    getPhase: () => phase,
  };
}

// ── DOM creation helpers ──

function createHUD(container: HTMLElement) {
  container.innerHTML = `
    <div class="game-hud" id="game-hud">
      <div class="game-hud-row game-hud-top">
        <span class="game-hud-wave" id="ghud-wave">STANDBY</span>
        <span class="game-hud-hostiles" id="ghud-hostiles"></span>
      </div>
      <div class="game-hud-row game-hud-bottom">
        <div class="game-hud-item">
          <span class="game-hud-label">INTEGRITY</span>
          <div class="game-hud-bar"><div class="game-hud-bar-fill" id="ghud-lives-bar"></div></div>
          <span class="game-hud-value" id="ghud-lives">${START_LIVES}/${MAX_LIVES}</span>
        </div>
        <div class="game-hud-item">
          <span class="game-hud-label">ENERGY</span>
          <span class="game-hud-value game-hud-energy" id="ghud-energy">${START_ENERGY}</span>
        </div>
        <div class="game-hud-item">
          <span class="game-hud-label">SCORE</span>
          <span class="game-hud-value game-hud-score" id="ghud-score">0</span>
        </div>
      </div>
    </div>
  `;

  return {
    container: container.querySelector('.game-hud') as HTMLElement,
    wave: container.querySelector('#ghud-wave') as HTMLElement,
    lives: container.querySelector('#ghud-lives') as HTMLElement,
    livesBar: container.querySelector('#ghud-lives-bar') as HTMLElement,
    energy: container.querySelector('#ghud-energy') as HTMLElement,
    score: container.querySelector('#ghud-score') as HTMLElement,
    hostiles: container.querySelector('#ghud-hostiles') as HTMLElement,
  };
}

function createTowerTooltip(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'tower-tooltip';
  el.innerHTML = `
    <div class="tt-name"></div>
    <div class="tt-type"></div>
    <div class="tt-level"></div>
    <div class="tt-stats"></div>
    <div class="tt-cost"></div>
  `;
  parent.appendChild(el);

  return {
    el,
    name: el.querySelector('.tt-name') as HTMLElement,
    type: el.querySelector('.tt-type') as HTMLElement,
    level: el.querySelector('.tt-level') as HTMLElement,
    stats: el.querySelector('.tt-stats') as HTMLElement,
    cost: el.querySelector('.tt-cost') as HTMLElement,
  };
}

function createWaveAnnounce(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'wave-announce';
  el.innerHTML = '<span class="wave-announce-text"></span>';
  parent.appendChild(el);

  return {
    el,
    text: el.querySelector('.wave-announce-text') as HTMLElement,
  };
}

function createDefendPrompt(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'defend-prompt visible';
  el.innerHTML = '<span class="defend-prompt-text">CLICK A NODE TO DEFEND THE NETWORK</span>';
  parent.appendChild(el);

  return { el };
}

function createGameOverCard(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'game-over-card';
  el.innerHTML = `
    <div class="go-title">SYSTEM COMPROMISED</div>
    <div class="go-row"><span class="go-label">WAVES</span><span class="go-value" id="go-wave">0</span></div>
    <div class="go-row"><span class="go-label">SCORE</span><span class="go-value" id="go-score">0</span></div>
    <div class="go-row"><span class="go-label">BEST</span><span class="go-value" id="go-high">0</span></div>
    <div class="go-new-high" id="go-new-high">NEW HIGH SCORE</div>
    <div class="go-hint">CLICK ANY NODE TO RESTART</div>
  `;
  parent.appendChild(el);

  return {
    el,
    waveEl: el.querySelector('#go-wave') as HTMLElement,
    scoreEl: el.querySelector('#go-score') as HTMLElement,
    highEl: el.querySelector('#go-high') as HTMLElement,
    newHighEl: el.querySelector('#go-new-high') as HTMLElement,
  };
}
