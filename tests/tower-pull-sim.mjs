/**
 * Monte-Carlo tuning sim for tower-pull (GD-B prototype falsifier).
 * Run: node --experimental-strip-types --no-warnings tests/tower-pull-sim.mjs
 * Prints collapse-turn distribution + summit rate per policy; exits 1 if the
 * tuned bands miss: early-collapse(<move8) <15%, median end 12–24 moves,
 * mixed-policy summit 25–65%.
 */
import { initialTower, pull, steady, legalPulls, mulberry32 } from '../src/lib/minigames/tower-pull.ts';

function deck(seed, n = 54) {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => ({
    id: `b${i}`,
    heat: 1 + Math.floor(rng() * 10),
    weight: 1 + Math.floor(rng() * 3),
  }));
}

function play(policy, seed) {
  const rng = mulberry32(seed);
  let s = initialTower(deck(seed + 777)); // summitAt = TUNING.summitAt (24)
  const blocks = new Map(s.layers.flat().map((b) => [b.id, b]));
  let moves = 0;
  while (s.phase === 'build' && moves < 120) {
    const legal = legalPulls(s);
    if (!legal.length) break;
    let pick = legal[Math.floor(rng() * legal.length)];
    if (policy === 'rusher') pick = legal.reduce((a, b) => (blocks.get(b.blockId).heat > blocks.get(a.blockId).heat ? b : a));
    if (policy === 'farmer') pick = legal.reduce((a, b) => (blocks.get(b.blockId).heat < blocks.get(a.blockId).heat ? b : a));
    // occasional steady ask when wobble is high (both players do this)
    if (s.wobble > 0.55 && (s.tokens.a > 0 || s.tokens.b > 0)) {
      s = steady(s, s.tokens[s.turn] > 0 ? s.turn : s.turn === 'a' ? 'b' : 'a');
    }
    const tremble = policy === 'rusher' ? 0.85 : policy === 'farmer' ? 0.25 : rng();
    const r = pull(s, pick.blockId, rng, tremble);
    s = r.state;
    moves++;
    if (r.ok === 'collapsed') return { moves, end: 'collapsed' };
  }
  return { moves, end: s.phase === 'summit' ? 'summit' : 'stalled' };
}

const policies = ['random', 'rusher', 'farmer'];
let allOk = true;
for (const policy of policies) {
  const N = 2000;
  const results = Array.from({ length: N }, (_, i) => play(policy, 1000 + i));
  const ends = results.map((r) => r.moves).sort((a, b) => a - b);
  const median = ends[Math.floor(N / 2)];
  const p25 = ends[Math.floor(N * 0.25)];
  const p75 = ends[Math.floor(N * 0.75)];
  const early = results.filter((r) => r.end === 'collapsed' && r.moves < 8).length / N;
  const summit = results.filter((r) => r.end === 'summit').length / N;
  const collapsed = results.filter((r) => r.end === 'collapsed').length / N;
  console.log(`${policy.padEnd(7)} median=${median} p25=${p25} p75=${p75} early(<8)=${(early * 100).toFixed(1)}% summit=${(summit * 100).toFixed(1)}% collapsed=${(collapsed * 100).toFixed(1)}%`);
  if (policy === 'random') {
    if (early > 0.15) { console.log('  BAND MISS: early collapse >15%'); allOk = false; }
    if (median < 12 || median > 24) { console.log('  BAND MISS: median outside 12-24'); allOk = false; }
    if (summit < 0.25 || summit > 0.65) { console.log('  BAND MISS: summit outside 25-65%'); allOk = false; }
  }
}
console.log(allOk ? 'SIM BANDS OK (random policy)' : 'SIM BANDS MISSED — retune TUNING');
process.exit(allOk ? 0 : 1);
