/**
 * Monte-Carlo tuning sim for Tower Pull (v3: points goal + hold-as-wager + move budget).
 * Run: node --experimental-strip-types --no-warnings tests/tower-pull-sim.mjs
 *
 * Policies (N seeds each):
 *   minhold   the old dominant choice: lowest-heat block, release at the minimum hold (300 ms)
 *   hottest   hottest block, minimum hold (250 ms) — summited 98.4% under v4
 *   midhold   highest-value block, fixed 800 ms hold
 *   maxhold   highest-value block, hold to the charge cap (1500 ms)
 *   riskaware highest-value block, hold short on hot blocks (heat>=7: 300ms, 4-6: 700ms, 1-3: 1500ms)
 *
 * The hold tremble model matches the surface's startHold loop (TowerPull.svelte):
 *   every 50 ms: tremble = clamp(tremble + (0.1 + heat*0.055)*(1+wobble)*0.05 + (rng()-0.42)*0.05, 0, 1)
 * so hot blocks shake apart faster and want shorter holds.
 *
 * Bands asserted:
 *   (a) minhold is strictly worse than riskaware (summit rate and median moves)
 *   (b) maxhold is strictly worse than riskaware (summit rate) and collapses more on hot blocks
 *   (c) riskaware median moves sits in the documented 14-24 move session band
 */
import {
  initialTower,
  pull,
  legalPulls,
  steady,
  resumeBuild,
  mulberry32,
  blockValue,
  chargeFor,
  MAX_MOVES,
  COLLAPSE_LOSS,
  CHARGE_MAX,
} from '../src/lib/minigames/tower-pull.ts';

const N = 300;
const MAX_HOLD_MS = 1500; // chargeFor saturates at CHARGE_MAX here

function deck(seed, n = 54) {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => ({
    id: `b${i}`,
    heat: 1 + Math.floor(rng() * 10),
    weight: 1 + Math.floor(rng() * 3),
  }));
}

/** Tremble reached by holding `heldMs` on a block of `heat` while the tower wobbles `wobble` (surface model). */
function trembleForHold(heat, heldMs, wobble, rng) {
  let tr = 0;
  const rate = (0.1 + heat * 0.055) * (1 + wobble);
  const ticks = Math.floor(heldMs / 50);
  for (let i = 0; i < ticks; i++) {
    tr = Math.min(1, Math.max(0, tr + rate * 0.05 + (rng() - 0.42) * 0.05));
  }
  return tr;
}

function chooseBlock(policy, s, legal, blocks) {
  if (policy === 'hottest') {
    return legal.reduce((a, b) => (blocks.get(b.blockId).heat > blocks.get(a.blockId).heat ? b : a));
  }
  if (policy === 'minhold') {
    // the old dominant choice: lowest heat wins
    return legal.reduce((a, b) => (blocks.get(b.blockId).heat < blocks.get(a.blockId).heat ? b : a));
  }
  // highest value, tie -> lowest heat (the prize, safely)
  return legal.reduce((a, b) => {
    const vb = blockValue(blocks.get(b.blockId), b.layer, s.layers.length);
    const va = blockValue(blocks.get(a.blockId), a.layer, s.layers.length);
    if (vb !== va) return vb > va ? b : a;
    return blocks.get(b.blockId).heat < blocks.get(a.blockId).heat ? b : a;
  });
}

function holdFor(policy, heat) {
  if (policy === 'minhold') return 300;
  if (policy === 'hottest') return 250;
  if (policy === 'maxhold') return MAX_HOLD_MS;
  if (policy === 'midhold') return 800;
  if (heat >= 7) return 300;
  if (heat >= 4) return 700;
  return MAX_HOLD_MS;
}

function play(policy, seed) {
  const rng = mulberry32(seed);
  let s = initialTower(deck(seed + 777));
  const blocks = new Map(s.layers.flat().map((b) => [b.id, b]));
  let collapses = 0;
  let hotCollapses = 0;
  let guard = 0;
  while (s.phase !== 'summit' && s.phase !== 'exhausted' && guard++ < 80) {
    const legal = legalPulls(s);
    if (!legal.length) break;
    const pick = chooseBlock(policy, s, legal, blocks);
    const b = blocks.get(pick.blockId);
    if (s.wobble > 0.55 && (s.tokens.a > 0 || s.tokens.b > 0)) {
      const spender = s.tokens[s.turn] > 0 ? s.turn : s.turn === 'a' ? 'b' : 'a';
      s = steady(s, spender);
    }
    const held = holdFor(policy, b.heat);
    const tremble = trembleForHold(b.heat, held, s.wobble, rng);
    const r = pull(s, pick.blockId, rng, tremble, chargeFor(held));
    if (r.ok === 'collapsed') {
      collapses++;
      if (b.heat >= 4) hotCollapses++;
      s = resumeBuild(r.state);
    } else if (r.ok === true) {
      s = r.state;
    } else {
      break;
    }
  }
  return { moves: s.moves, summit: s.phase === 'summit', exhausted: s.phase === 'exhausted', collapses, hotCollapses };
}

function stats(policy) {
  const rs = Array.from({ length: N }, (_, i) => play(policy, 100000 + i));
  const mv = rs.map((r) => r.moves).sort((a, b) => a - b);
  return {
    policy,
    median: mv[Math.floor(N / 2)],
    p25: mv[Math.floor(N * 0.25)],
    p75: mv[Math.floor(N * 0.75)],
    summitRate: rs.filter((r) => r.summit).length / N,
    exhaustedRate: rs.filter((r) => r.exhausted).length / N,
    collapses: rs.reduce((n, r) => n + r.collapses, 0) / N,
    hotCollapses: rs.reduce((n, r) => n + r.hotCollapses, 0),
  };
}

const policies = ['minhold', 'hottest', 'midhold', 'maxhold', 'riskaware'];
const table = policies.map(stats);

console.log(`Tower Pull sim — N=${N}, goal=${initialTower(deck(1)).summitAt} pts, MAX_MOVES=${MAX_MOVES}, COLLAPSE_LOSS=${COLLAPSE_LOSS}, CHARGE_MAX=${CHARGE_MAX}`);
console.log('policy      median  p25  p75   summit%  exhausted%  collapses/run  hotCollapses');
for (const t of table) {
  console.log(
    `${t.policy.padEnd(11)} ${String(t.median).padStart(6)} ${String(t.p25).padStart(4)} ${String(t.p75).padStart(4)}  ${(t.summitRate * 100).toFixed(1).padStart(6)}%  ${(t.exhaustedRate * 100).toFixed(1).padStart(9)}%  ${t.collapses.toFixed(2).padStart(12)}  ${String(t.hotCollapses).padStart(11)}`,
  );
}

const mn = table.find((t) => t.policy === 'minhold');
const mh = table.find((t) => t.policy === 'midhold');
const mx = table.find((t) => t.policy === 'maxhold');
const ra = table.find((t) => t.policy === 'riskaware');

let allOk = true;
const a = mn.summitRate < ra.summitRate - 0.05 && mn.median >= ra.median;
console.log(`(a) minhold strictly worse than riskaware: ${a ? 'YES' : 'NO'} (minhold summit=${(mn.summitRate * 100).toFixed(1)}% median=${mn.median}; riskaware summit=${(ra.summitRate * 100).toFixed(1)}% median=${ra.median})`);
if (!a) allOk = false;

const b = mx.summitRate < ra.summitRate - 0.05 && ra.hotCollapses < mx.hotCollapses;
console.log(`(b) maxhold strictly worse than riskaware: ${b ? 'YES' : 'NO'} (maxhold summit=${(mx.summitRate * 100).toFixed(1)}% hotCollapses=${mx.hotCollapses}; riskaware summit=${(ra.summitRate * 100).toFixed(1)}% hotCollapses=${ra.hotCollapses})`);
if (!b) allOk = false;

const c = ra.median >= 14 && ra.median <= 24;
console.log(`(c) riskaware median in 14-24 move band: ${c ? 'YES' : 'NO'} (median=${ra.median})`);
if (!c) allOk = false;

const hot = table.find((t) => t.policy === 'hottest');
const d = hot.summitRate < ra.summitRate - 0.05 && hot.summitRate < 0.9;
console.log(`(d) hottest+min-hold is not the dominant line: ${d ? 'YES' : 'NO'} (hottest summit=${(hot.summitRate * 100).toFixed(1)}% median=${hot.median}; riskaware summit=${(ra.summitRate * 100).toFixed(1)}%)`);
if (!d) allOk = false;

console.log(`(info) midhold: summit=${(mh.summitRate * 100).toFixed(1)}% median=${mh.median} collapses=${mh.collapses.toFixed(2)} (heat-aware riskaware collapses=${ra.collapses.toFixed(2)})`);

console.log(allOk ? 'SIM BANDS OK' : 'SIM BANDS MISSED — retune TUNING');
process.exit(allOk ? 0 : 1);
