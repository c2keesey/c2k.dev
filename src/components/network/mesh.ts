import type { NetworkOptimizer } from '@/game/optimizer';
import { isWarmTheme } from '@/lib/theme';

export interface MeshEdge {
  fromId: string;
  toId: string;
  /** Endpoints in percent of the map */
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

interface MeshOptions {
  canvas: HTMLCanvasElement;
  /** The map: sizes the canvas and tracks the cursor */
  container: HTMLElement;
  edges: MeshEdge[];
  /** Project colors as [r, g, b], by project id */
  colors: Record<string, [number, number, number]>;
  /** The same, for the light theme */
  inks: Record<string, [number, number, number]>;
  /** Upgraded connections carry faster, denser traffic */
  optimizer: () => NetworkOptimizer | null;
  /** Until the web has landed, ms: no traffic yet, then a ripple runs out from the middle */
  landing: number;
}

/**
 * The map's background: a triangulated mesh that warms up under a moving
 * cursor, faint parallax stars, and packets travelling both ways along every
 * connection. Returns a function that stops it.
 */
export function startMesh({ canvas, container, edges, colors, inks, optimizer, landing }: MeshOptions) {
  const ctx = canvas.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  let mw = 0,
    mh = 0;
  let mouseX = -1000,
    mouseY = -1000;
  let mouseSpeed = 0; // raw pixels per frame
  let smoothSpeed = 0; // what the renderer reads
  const landsAt = performance.now() + landing * 0.8;

  // ── Simplex noise (inlined, public domain) ──
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  const grad3 = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
  const perm = new Uint8Array(512);
  { const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
  function noise2D(xin: number, yin: number): number {
    const s = (xin + yin) * F2; const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2; const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n0 = 0, n1 = 0, n2 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) { t0 *= t0; const g = grad3[perm[ii + perm[jj]] & 7]; n0 = t0 * t0 * (g[0] * x0 + g[1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) { t1 *= t1; const g = grad3[perm[ii + i1 + perm[jj + j1]] & 7]; n1 = t1 * t1 * (g[0] * x1 + g[1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) { t2 *= t2; const g = grad3[perm[ii + 1 + perm[jj + 1]] & 7]; n2 = t2 * t2 * (g[0] * x2 + g[1] * y2); }
    return 70 * (n0 + n1 + n2);
  }

  // ── Depth parallax stars ──
  interface Star { x: number; y: number; size: number; alpha: number; twinkleSpeed: number; twinklePhase: number; }
  let stars: Star[] = [];

  // ── Mesh ──
  interface MeshPt { homeX: number; homeY: number; }
  interface MeshTri { a: number; b: number; c: number; }
  let meshPts: MeshPt[] = [];
  let meshTris: MeshTri[] = [];

  function initMesh() {
    const rect = container.getBoundingClientRect();
    mw = rect.width; mh = rect.height;
    canvas.width = mw * dpr; canvas.height = mh * dpr;
    canvas.style.width = mw + 'px'; canvas.style.height = mh + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Jittered grid — fine triangles
    const cols = 28, rows = 18;
    const cellW = mw / cols, cellH = mh / rows;
    meshPts = [];
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const edge = r === 0 || r === rows || c === 0 || c === cols;
        meshPts.push({
          homeX: c * cellW + (edge ? 0 : (Math.random() - 0.5) * cellW * 0.5),
          homeY: r * cellH + (edge ? 0 : (Math.random() - 0.5) * cellH * 0.5),
        });
      }
    }
    meshTris = [];
    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tl = r * stride + c, tr = tl + 1, bl = tl + stride, br = bl + 1;
        if ((r + c) % 2 === 0) { meshTris.push({ a: tl, b: tr, c: bl }); meshTris.push({ a: tr, b: br, c: bl }); }
        else { meshTris.push({ a: tl, b: tr, c: br }); meshTris.push({ a: tl, b: br, c: bl }); }
      }
    }

    // Generate parallax stars
    stars = [];
    for (let i = 0; i < 60; i++) {
      stars.push({
        x: Math.random() * mw, y: Math.random() * mh,
        size: 0.5 + Math.random() * 1.5,
        alpha: 0.015 + Math.random() * 0.03,
        twinkleSpeed: 3 + Math.random() * 5,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }

    allocateDisplaced();
    computeTriCentroids();
  }

  // ── Displaced vertex cache (pre-allocated, mutated in place) ──
  let displacedX: Float32Array = new Float32Array(0);
  let displacedY: Float32Array = new Float32Array(0);

  function allocateDisplaced() {
    displacedX = new Float32Array(meshPts.length);
    displacedY = new Float32Array(meshPts.length);
  }

  function computeDisplaced(time: number) {
    const timeOff = time * 0.00015;
    const hasCursor = mouseX > -500;
    for (let i = 0; i < meshPts.length; i++) {
      const pt = meshPts[i];
      const hx = pt.homeX * 0.003, hy = pt.homeY * 0.003;
      let x = pt.homeX + noise2D(hx, hy + timeOff) * 4;
      let y = pt.homeY + noise2D(hx + 100, hy + timeOff) * 4;

      if (hasCursor) {
        const dx = x - mouseX, dy = y - mouseY;
        const distSq = dx * dx + dy * dy;
        if (distSq < 40000) { // 200^2
          const dist = Math.sqrt(distSq);
          const pull = (1 - dist / 200); // already guaranteed < 200
          const pullSq = pull * pull * 0.18;
          x -= dx * pullSq;
          y -= dy * pullSq;
        }
      }

      displacedX[i] = x;
      displacedY[i] = y;
    }
  }

  // ── Particles ──
  interface Particle {
    ei: number; t: number; speed: number; size: number;
    reverse: boolean;
    wobblePhase: number; wobbleAmp: number;
    trail: { x: number; y: number }[];
    trailLen: number;
    r: number; g: number; b: number;
    alive: boolean;
    burst: { x: number; y: number; vx: number; vy: number; life: number }[];
  }
  let particles: Particle[] = [];
  // Two spawn timers per edge: one for each direction
  const spawnTimersF: number[] = edges.map(() => landing / 1000 + Math.random() * 2.5);
  const spawnTimersR: number[] = edges.map(() => landing / 1000 + 1 + Math.random() * 2.5);

  // Reusable position output (avoids object allocation per call)
  const _pos = { x: 0, y: 0 };

  // Pre-allocate trail slots as flat arrays per particle
  const TRAIL_LEN = 12;
  const BURST_MAX = 6;

  function spawnParticle(ei: number, reverse: boolean): Particle {
    const e = edges[ei];
    const sourceId = reverse ? e.toId : e.fromId;
    const [r, g, b] = (isWarmTheme() ? inks : colors)[sourceId] ?? [168, 85, 247];
    // Pre-allocate trail with objects to reuse
    const trail: { x: number; y: number }[] = [];
    for (let i = 0; i < TRAIL_LEN; i++) trail.push({ x: 0, y: 0 });
    return {
      ei, t: 0, speed: 0.1 + Math.random() * 0.12, reverse,
      size: 1.5 + Math.random() * 1.5,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: 2 + Math.random() * 4,
      trail, r, g, b, alive: true, burst: [],
      trailLen: 0, // how many trail slots are active
    };
  }

  function computeParticlePos(p: Particle, tOverride: number, time: number) {
    const e = edges[p.ei];
    let ax = (e.ax / 100) * mw, ay = (e.ay / 100) * mh;
    let bx = (e.bx / 100) * mw, by = (e.by / 100) * mh;
    if (p.reverse) { const tx = ax, ty = ay; ax = bx; ay = by; bx = tx; by = ty; }
    let x = ax + (bx - ax) * tOverride;
    let y = ay + (by - ay) * tOverride;
    const dx = bx - ax, dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const noiseWobble = noise2D(x * 0.005, y * 0.005 + time * 0.0002) * p.wobbleAmp;
    const sineWobble = Math.sin(tOverride * Math.PI * 2.5 + p.wobblePhase) * p.wobbleAmp * 0.5;
    const wobble = noiseWobble + sineWobble;
    _pos.x = x + nx * wobble;
    _pos.y = y + ny * wobble;
  }

  function updateParticles(dt: number, time: number) {
    // Count only alive particles toward cap
    let aliveCount = 0;
    for (let i = 0; i < particles.length; i++) if (particles[i].alive) aliveCount++;
    const MAX_ALIVE = 50;

    const opt = optimizer();

    // Spawn forward and reverse particles per edge
    for (let i = 0; i < edges.length; i++) {
      const density = opt?.getEdgeDensityMultiplier(i) ?? 1;
      const baseIntervalF = (1.5 + Math.random() * 2) / density;
      const baseIntervalR = (1.8 + Math.random() * 2.5) / density;

      spawnTimersF[i] -= dt;
      if (spawnTimersF[i] <= 0) {
        if (aliveCount < MAX_ALIVE) { particles.push(spawnParticle(i, false)); aliveCount++; }
        spawnTimersF[i] = baseIntervalF;
      }
      spawnTimersR[i] -= dt;
      if (spawnTimersR[i] <= 0) {
        if (aliveCount < MAX_ALIVE) { particles.push(spawnParticle(i, true)); aliveCount++; }
        spawnTimersR[i] = baseIntervalR;
      }
    }

    for (let pi = 0; pi < particles.length; pi++) {
      const p = particles[pi];
      const flowMult = opt?.getEdgeFlowMultiplier(p.ei) ?? 1;
      p.t += p.speed * flowMult * dt;

      if (p.t >= 1 && p.alive) {
        computeParticlePos(p, 1, time);
        // Arrival burst — reuse burst array slots
        for (let i = 0; i < BURST_MAX; i++) {
          const angle = Math.random() * Math.PI * 2;
          const spd = 18 + Math.random() * 30;
          p.burst.push({ x: _pos.x, y: _pos.y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, life: 1 });
        }
        p.alive = false;
      }

      if (p.alive) {
        computeParticlePos(p, p.t, time);
        // Shift trail in-place (move slots down, write new at 0)
        const len = Math.min(p.trailLen, TRAIL_LEN - 1);
        for (let i = len; i > 0; i--) {
          p.trail[i].x = p.trail[i - 1].x;
          p.trail[i].y = p.trail[i - 1].y;
        }
        p.trail[0].x = _pos.x;
        p.trail[0].y = _pos.y;
        if (p.trailLen < TRAIL_LEN) p.trailLen++;
      }

      // Update burst sparks in-place, remove dead ones with swap-and-pop
      let bi = 0;
      while (bi < p.burst.length) {
        const s = p.burst[bi];
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.vx *= 0.9; s.vy *= 0.9; s.life -= dt * 2.2;
        if (s.life <= 0) {
          // Swap with last and pop
          p.burst[bi] = p.burst[p.burst.length - 1];
          p.burst.pop();
        } else {
          bi++;
        }
      }
    }

    // Remove dead particles with no bursts — swap-and-pop (no new array)
    let wi = 0;
    while (wi < particles.length) {
      const p = particles[wi];
      if (!p.alive && p.burst.length === 0) {
        particles[wi] = particles[particles.length - 1];
        particles.pop();
      } else {
        wi++;
      }
    }
  }

  // ── Render layers ──

  function drawStars(time: number) {
    const cx = mw / 2, cy = mh / 2;
    const offX = (mouseX > -500 ? mouseX - cx : 0) * 0.02;
    const offY = (mouseX > -500 ? mouseY - cy : 0) * 0.02;
    for (const s of stars) {
      const twinkle = 0.6 + 0.4 * Math.sin(time / 1000 * s.twinkleSpeed + s.twinklePhase);
      const a = s.alpha * twinkle;
      ctx.beginPath();
      ctx.arc(s.x + offX, s.y + offY, s.size, 0, Math.PI * 2);
      ctx.fillStyle = isWarmTheme()
        ? `rgba(34, 112, 156, ${a * 3})`
        : `rgba(180, 180, 210, ${a})`;
      ctx.fill();
    }
  }

  // Pre-compute tri centroids (home positions) for fast culling
  let triHomeCX: Float32Array = new Float32Array(0);
  let triHomeCY: Float32Array = new Float32Array(0);
  let triHeat: Float32Array = new Float32Array(0); // per-triangle heat for trail effect

  function computeTriCentroids() {
    triHomeCX = new Float32Array(meshTris.length);
    triHomeCY = new Float32Array(meshTris.length);
    triHeat = new Float32Array(meshTris.length);
    for (let i = 0; i < meshTris.length; i++) {
      const t = meshTris[i];
      triHomeCX[i] = (meshPts[t.a].homeX + meshPts[t.b].homeX + meshPts[t.c].homeX) / 3;
      triHomeCY[i] = (meshPts[t.a].homeY + meshPts[t.b].homeY + meshPts[t.c].homeY) / 3;
    }
  }

  function updateMeshHeat(dt: number) {
    // Smooth the speed signal — snappy rise, immediate cooldown start
    const rampUp = 1 - Math.pow(0.0001, dt);   // ~150ms rise
    const rampDown = 1 - Math.pow(0.005, dt);   // ~200ms fade
    const lerpRate = mouseSpeed > smoothSpeed ? rampUp : rampDown;
    smoothSpeed += (mouseSpeed - smoothSpeed) * lerpRate;
    mouseSpeed = 0; // reset each frame — only mousemove sets it

    // Decay heat — moderate fade
    const decay = Math.pow(0.05, dt); // ~0.35s fade
    for (let i = 0; i < triHeat.length; i++) {
      triHeat[i] *= decay;
      if (triHeat[i] < 0.001) triHeat[i] = 0;
    }

    // The ripple that opened the web, passing under it
    const front = (performance.now() - landsAt) * 1.5;
    if (landing > 0 && front > 0 && front < mw) {
      for (let i = 0; i < meshTris.length; i++) {
        const away = Math.hypot(triHomeCX[i] - mw / 2, triHomeCY[i] - mh / 2) - front;
        if (Math.abs(away) < 46) triHeat[i] = Math.max(triHeat[i], 0.45 * (1 - front / mw));
      }
    }

    // Boost heat near cursor — speed scales radius, intensity, AND max heat
    if (mouseX < -500) return;
    const speedBoost = Math.min(smoothSpeed / 8, 1);
    const radius = 130 + speedBoost * 100;
    const radiusSq = radius * radius;
    const heatMul = 0.2 + speedBoost * 1.3; // still=0.2x, fast=up to 1.5x (superheat)
    for (let i = 0; i < meshTris.length; i++) {
      const hcx = triHomeCX[i] - mouseX, hcy = triHomeCY[i] - mouseY;
      const dSq = hcx * hcx + hcy * hcy;
      if (dSq > radiusSq) continue;
      const proximity = 1 - Math.sqrt(dSq) / radius;
      const target = Math.min(proximity * proximity * heatMul, 1.5);
      if (target > triHeat[i]) triHeat[i] = target;
    }

    // Cap: if too many triangles are hot, aggressively fade the coldest ones
    const MAX_HOT = 120;
    let hotCount = 0;
    for (let i = 0; i < triHeat.length; i++) {
      if (triHeat[i] > 0.003) hotCount++;
    }
    if (hotCount > MAX_HOT) {
      // Extra decay on everything to shrink the trail
      const extraDecay = 0.7;
      for (let i = 0; i < triHeat.length; i++) {
        triHeat[i] *= extraDecay;
      }
    }
  }

  function drawMesh() {
    ctx.lineWidth = 0.5;
    const warm = isWarmTheme();
    // On the light chart it reads as a survey's triangulation, printed in the blue of its
    // depth lines, with shoal water where the cursor has been
    const baseFill = warm ? 0 : 0.02;
    const baseStroke = warm ? 0.085 : 0.035;

    for (let i = 0; i < meshTris.length; i++) {
      const heat = triHeat[i];
      const fillA = baseFill + heat * (warm ? 0.4 : 0.15);
      const strokeA = baseStroke + heat * (warm ? 0.4 : 0.2);

      if (fillA < 0.003 && strokeA < 0.003) continue;

      const tri = meshTris[i];
      const ax = displacedX[tri.a], ay = displacedY[tri.a];
      const bx = displacedX[tri.b], by = displacedY[tri.b];
      const cx = displacedX[tri.c], cy = displacedY[tri.c];

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fillStyle = warm
        ? `rgba(124,195,230,${Math.min(fillA, 0.4).toFixed(4)})`
        : `rgba(168,85,247,${fillA.toFixed(4)})`;
      ctx.fill();
      ctx.strokeStyle = warm
        ? `rgba(34,112,156,${Math.min(strokeA, 0.45).toFixed(4)})`
        : `rgba(168,85,247,${strokeA.toFixed(4)})`;
      ctx.stroke();
    }
  }

  function drawParticles() {
    // Light is brightest in the middle. Ink is just ink.
    const warm = isWarmTheme();
    const lift = (c: number, by: number) => (warm ? c : Math.min(255, c + by));
    for (const p of particles) {
      const { r, g, b } = p;
      // Comet trail
      for (let i = p.trailLen - 1; i >= 0; i--) {
        const pt = p.trail[i];
        const ratio = 1 - i / p.trailLen;
        const sz = p.size * ratio * 0.7;
        if (sz < 0.3) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, sz, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},${(ratio * 0.35).toFixed(2)})`;
        ctx.fill();
      }
      // Head — simple glow circle (no gradient, much cheaper)
      if (p.alive && p.trailLen > 0) {
        const head = p.trail[0];
        // Outer soft glow
        ctx.beginPath();
        ctx.arc(head.x, head.y, p.size * 3, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},0.06)`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(head.x, head.y, p.size * 1.8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},0.15)`;
        ctx.fill();
        // Bright core
        ctx.beginPath();
        ctx.arc(head.x, head.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${lift(r, 90)},${lift(g, 90)},${lift(b, 90)},${warm ? 1 : 0.75})`;
        ctx.fill();
        // White-hot center
        if (!warm) {
          ctx.beginPath();
          ctx.arc(head.x, head.y, p.size * 0.4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fill();
        }
      }
      // Burst sparks
      for (const s of p.burst) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, 0.8 + s.life * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${lift(r, 70)},${lift(g, 70)},${lift(b, 70)},${(s.life * 0.65).toFixed(2)})`;
        ctx.fill();
      }
    }
  }

  // ── Main loop ──
  let lastTime = performance.now();
  let frame = requestAnimationFrame(function render(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    ctx.clearRect(0, 0, mw, mh);
    computeDisplaced(now);
    updateMeshHeat(dt);
    drawStars(now);
    drawMesh();
    updateParticles(dt, now);
    drawParticles();

    frame = requestAnimationFrame(render);
  });

  const onMove = (e: MouseEvent) => {
    const rect = container.getBoundingClientRect();
    const nx = e.clientX - rect.left;
    const ny = e.clientY - rect.top;
    if (mouseX > -500) mouseSpeed = Math.hypot(nx - mouseX, ny - mouseY);
    mouseX = nx;
    mouseY = ny;
  };
  const onLeave = () => {
    mouseX = mouseY = -1000;
    mouseSpeed = smoothSpeed = 0;
  };

  initMesh();
  container.addEventListener('mousemove', onMove);
  container.addEventListener('mouseleave', onLeave);
  window.addEventListener('resize', initMesh);

  return () => {
    cancelAnimationFrame(frame);
    container.removeEventListener('mousemove', onMove);
    container.removeEventListener('mouseleave', onLeave);
    window.removeEventListener('resize', initMesh);
  };
}
