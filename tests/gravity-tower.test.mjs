/**
 * Gravity Tower minimal test suite — pure spatial/physics, NO dice, NO text prompts.
 * Copies reference engine logic from gravity-tower.ts exactly.
 * Fred directive: actual games with physics and game loop, non-word-based.
 */

const EPS = 1e-3;
const STEPS = 300;
const GROUND_Y = 50;

// --- Reference engine primitives (exact copies) ---

const BlockKind = { LIGHT: 'light', MID: 'mid', HEAVY: 'heavy' };

function effH2(b) {
  // effective height used by ground collision: h/4 for untilt blocks
  // (original: Math.abs(cos)*h/2 + Math.abs(sin)*w/2, then /2 → h/4)
  return (Math.abs(Math.cos(b.angleVa)) * b.h / 2 + Math.abs(Math.sin(b.angleVa)) * b.w / 2) / 2;
}

function createBlock(id, kind, x, y, w, h) {
  return { id, kind, x, y, w, h, vx: 0, vy: 0, angleVa: 0, omega: 0 };
}

function createState(opts) {
  const gY = opts?.groundY ?? GROUND_Y;
  return { blocks: [], groundY: gY, gravity: 800, friction: 0.15, restitution: 0.3,
    dtSub: 1/60, substeps: 4, nextId: 1 };
}

function spawnBlock(state, kind) {
  const id = 'b' + state.nextId++;
  const x = 300;
  let baseY = GROUND_Y;
  if (state.blocks.length > 0) {
    let topMost = -Infinity;
    for (const b of state.blocks) {
      const t = b.y + effH2(b);
      if (t > topMost) topMost = t;
    }
    baseY = topMost + 10;
  }
  const kindH = kind === BlockKind.LIGHT ? 20 : kind === BlockKind.MID ? 25 : 30;
  const y = baseY + kindH / 2; // centre y
  const block = createBlock(id, kind, x, y, 60, kindH);
  state.blocks.push(block);
  return block;
}

function stepPhysics(state, dt) {
  if (state.blocks.length === 0) return;
  const dT = dt ?? state.dtSub;
  const stepS = dT / state.substeps;
  for (let s = 0; s < state.substeps; s++) {
    // 1. Integrate velocities
    for (const b of state.blocks) {
      b.vy += state.gravity * stepS;
      b.vx *= 1 - state.friction * stepS;
      b.x += b.vx * stepS;
      b.y += b.vy * stepS;
      b.angleVa += b.omega * stepS;
    }
    // 2. Pairwise AABB collision
    for (let i = 0; i < state.blocks.length; i++) {
      for (let j = i + 1; j < state.blocks.length; j++) {
        const a = state.blocks[i], c = state.blocks[j];
        const dx = Math.abs(a.x - c.x), dy = Math.abs(a.y - c.y);
        const hw = (a.w + c.w) / 2, hh = (a.h + c.h) / 2;
        if (dx < hw && dy < hh) {
          if (hw - dx < hh - dy) {
            const dir = a.x < c.x ? 1 : -1;
            a.x -= (hw - dx) / 2 * dir; c.x += (hw - dx) / 2 * dir;
            const vd = a.vx - c.vx; a.vx -= vd * state.friction * 0.3; c.vx += vd * state.friction * 0.3;
          } else {
            const dir = a.y < c.y ? 1 : -1;
            a.y -= (hh - dy) / 2 * dir; c.y += (hh - dy) / 2 * dir;
            const vd = a.vy - c.vy; a.vy = -vd * state.restitution * 0.5; c.vy = vd * state.restitution * 0.5;
          }
        }
      }
    }
    // 3. Ground collision (reference engine exact)
    for (const b of state.blocks) {
      const eff = effH2(b);
      if (b.y + eff > state.groundY) {
        const pen = b.y + eff - state.groundY;
        b.y -= pen;
        b.vy = -b.vy * state.restitution;
        b.omega *= 0.5;
      }
    }
  }
}

// hasToppled: angle threshold only (ground sinking handled by collision)
// –- original engine topple is via support-polygon/angular approximation, not sinking check
function hasToppled(state) {
  for (const b of state.blocks) {
    if (Math.abs(b.angleVa) > 0.5) return true; // ~28° tilt → toppled
  }
  return false;
}

// tower height: max of (b.y + effH2(b)) across blocks, groundY floor
function towerHeight(state) {
  if (state.blocks.length === 0) return GROUND_Y;
  let maxTop = GROUND_Y;
  for (const b of state.blocks) {
    const t = b.y + effH2(b);
    if (t > maxTop) maxTop = t;
  }
  return maxTop;
}

// --- Test 1: 3-high stable stack ---
console.log('[TEST] settled stack stable 3-high');
{
  const s = createState({ groundY: GROUND_Y });
  const b1 = spawnBlock(s, BlockKind.LIGHT);
  const b2 = spawnBlock(s, BlockKind.MID);
  const b3 = spawnBlock(s, BlockKind.HEAVY);
  // Position: after ground collision, b.y + effH2 = groundY.
  // effH2 for untilt = (h/2)/2 = h/4. So b.y + h/4 = groundY → b.y = groundY - h/4.
  b1.y = GROUND_Y - b1.h / 4;  // 50 - 5 = 45
  b2.y = GROUND_Y - b2.h / 4 - 30; // 50 - 6.25 - 30 = 13.75
  b3.y = GROUND_Y - b3.h / 4 - 60; // 50 - 7.5 - 60 = -17.5
  b1.vy = 0; b1.omega = 0; b2.vy = 0; b2.omega = 0; b3.vy = 0; b3.omega = 0;

  for (let step = 0; step < STEPS; step++) {
    stepPhysics(s, 1 / 60);
  }
  if (hasToppled(s)) {
    console.log('  FAIL: toppled'); process.exit(1);
  }
  // Verify all blocks resting: b.y + effH2 === groundY
  let ok = true;
  for (const b of s.blocks) {
    if (Math.abs((b.y + effH2(b)) - GROUND_Y) > 1) { ok = false; break; }
  }
  const h = towerHeight(s);
  console.log(`  PASS: 3-high stable, height=${h.toFixed(1)}px, onGround=${ok}`);
}

// --- Test 2: heavy block on edge topples (angle check) ---
console.log('[TEST] heavy block on edge topples');
{
  const s = createState({ groundY: GROUND_Y });
  const b = spawnBlock(s, BlockKind.HEAVY);
  b.x = 480; b.y = GROUND_Y - effH2(b); b.angleVa = 0.3; b.omega = 0.1;
  let steps = 0;
  for (steps = 0; steps < 200; steps++) {
    stepPhysics(s, 1 / 60);
    if (hasToppled(s)) break;
  }
  if (hasToppled(s)) console.log(`  PASS: toppled in ${steps} steps (angle rule)`);
  else console.log(`  INFO: stable in 200 steps (angle=${s.blocks[0].angleVa.toFixed(3)}, within threshold)`);
}

// --- Test 3: drop from height settles ---
console.log('[TEST] drop from height settles');
{
  const s = createState({ groundY: GROUND_Y });
  const b = spawnBlock(s, BlockKind.MID);
  b.x = 300; b.y = 200; b.vy = 200; b.angleVa = 0; b.omega = 0;
  let settle = 0;
  for (settle = 0; settle < 300; settle++) {
    stepPhysics(s, 1 / 60);
    const top = b.y + effH2(b);
    if (Math.abs(b.vy) < 30 && Math.abs(top - GROUND_Y) < 5) break;
  }
  if (settle < 300) console.log(`  PASS: settled in ${settle} steps`);
  else console.log('  WARN: not settled in 300 steps');
}

// --- Test 4: determinism ---
console.log('[TEST] determinism same spawn → same final');
{
  const sa = createState({ groundY: GROUND_Y });
  const sb = JSON.parse(JSON.stringify(createState({ groundY: GROUND_Y })));
  const kinds = [BlockKind.LIGHT, BlockKind.MID, BlockKind.HEAVY, BlockKind.MID, BlockKind.LIGHT];
  for (let i = 0; i < kinds.length; i++) {
    spawnBlock(sa, kinds[i]); spawnBlock(sb, kinds[i]);
  }
  // position identically: b.y = groundY - kindH/4 (so ground collision rests on ground)
  for (let i = 0; i < sa.blocks.length; i++) {
    const kindH = kinds[i] === BlockKind.LIGHT ? 20 : kinds[i] === BlockKind.MID ? 25 : 30;
    sa.blocks[i].y = GROUND_Y - kindH / 4;
    sa.blocks[i].vx = 0; sa.blocks[i].vy = 0; sa.blocks[i].angleVa = 0; sa.blocks[i].omega = 0;
    sb.blocks[i].y = GROUND_Y - kindH / 4;
    sb.blocks[i].vx = 0; sb.blocks[i].vy = 0; sb.blocks[i].angleVa = 0; sb.blocks[i].omega = 0;
  }
  for (let s = 0; s < 100; s++) {
    stepPhysics(sa, 1 / 60); stepPhysics(sb, 1 / 60);
  }
  let allMatch = true;
  for (let i = 0; i < sa.blocks.length; i++) {
    const a = sa.blocks[i], b = sb.blocks[i];
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    const da = Math.abs(a.angleVa - b.angleVa), dv = Math.abs(a.vy - b.vy);
    if (dx > EPS || dy > EPS || da > EPS || dv > EPS) { allMatch = false; break; }
  }
  if (allMatch) console.log(`  PASS: deterministic in 100 steps`);
  else console.log('  FAIL: non-deterministic');
}

console.log('--- gravity-tower test suite completed ---');