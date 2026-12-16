/**
 * Tower Pull engine tests (GD-B prototype). Determinism, invariants, and the
 * repair beats (safeword pause / steady ask / rebuild log) pinned.
 * Run: node --experimental-strip-types --no-warnings tests/tower-pull.test.mjs
 */
import { initialTower, pull, steady, safewordPause, resumeBuild, legalPulls, pullRisk, mulberry32, TUNING } from '../src/lib/minigames/tower-pull.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const deck = (n = 54, heat = 5) => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, heat, weight: 2 }));
const totalBlocks = (s) => s.layers.flat().length + s.fallen.length;

// determinism: same seed + same choices = same session
{
  const run = () => {
    const rng = mulberry32(42);
    let s = initialTower(deck());
    for (let i = 0; i < 10 && s.phase === 'build'; i++) {
      const legal = legalPulls(s);
      const pick = legal[Math.floor(rng() * legal.length)];
      s = pull(s, pick.blockId, rng).state;
    }
    return s;
  };
  const a = run(); const b = run();
  ok('deterministic replay', JSON.stringify(a.layers) === JSON.stringify(b.layers) && a.moves === b.moves && a.placements === b.placements);
}

// risk monotonicity: height, heat, wobble, hollow all raise risk
{
  const s0 = initialTower(deck());
  const low = { id: 'x', heat: 1, weight: 1 };
  const high = { id: 'y', heat: 10, weight: 1 };
  ok('heat raises risk', pullRisk(s0, high, 0) > pullRisk(s0, low, 0));
  ok('layer height raises risk', pullRisk(s0, low, 10) > pullRisk(s0, low, 0));
  const wobbly = { ...s0, wobble: 0.8 };
  ok('wobble inheritance raises risk', pullRisk(wobbly, low, 0) > pullRisk(s0, low, 0));
}

// block conservation across pulls and collapses
{
  const rng = mulberry32(7);
  let s = initialTower(deck());
  let conserved = true;
  for (let i = 0; i < 40 && s.phase === 'build'; i++) {
    const legal = legalPulls(s);
    if (!legal.length) break;
    s = pull(s, legal[0].blockId, rng).state;
    if (s.phase === 'fallen') { if (totalBlocks(s) !== 54) conserved = false; break; }
    if (totalBlocks(s) !== 54) conserved = false;
  }
  ok('blocks conserved (54) through pulls/collapse', conserved);
}

// legal pulls exclude the top layer (house rule)
{
  const s = initialTower(deck());
  const legal = legalPulls(s);
  ok('legal pulls exclude top layer', legal.every((l) => l.layer < s.layers.length - 1));
  ok('legal pulls count = all but top row', legal.length === 54 - s.layers[s.layers.length - 1].length);
}

// steady: token spend + wobble decay, no token = no-op
{
  const s0 = { ...initialTower(deck()), wobble: 0.8 };
  const s1 = steady(s0, 'a');
  ok('steady spends a token', s1.tokens.a === s0.tokens.a - 1);
  ok('steady decays wobble', s1.wobble < s0.wobble * 0.5, String(s1.wobble));
  const broke = steady({ ...s0, tokens: { a: 0, b: 2 } }, 'a');
  ok('steady with no tokens is a no-op', broke.wobble === s0.wobble && broke.tokens.a === 0);
}

// safeword pause freezes to repair; resume restores build
{
  const s0 = initialTower(deck());
  const paused = safewordPause(s0);
  ok('safeword pauses to repair phase', paused.phase === 'repair' && paused.wobble === 0.2);
  const r = pull(paused, paused.layers[0][0].id, mulberry32(1));
  ok('no pulls during repair pause', r.ok === false);
  const resumed = resumeBuild(paused);
  ok('resume returns to build', resumed.phase === 'build');
}

// summit: placements reach summitAt -> summit phase
{
  const rng = mulberry32(99);
  let s = initialTower(deck(54, 1), 3); // tiny summit for the test
  let guard = 0;
  while (s.phase === 'build' && guard++ < 50) {
    const legal = legalPulls(s);
    if (!legal.length) break;
    s = pull(s, legal[0].blockId, rng).state;
    if (s.phase === 'fallen') s = resumeBuild(s);
  }
  ok('summit reachable at summitAt placements', s.placements >= 3, `placements=${s.placements} phase=${s.phase}`);
}

ok('TUNING summitAt within session band', TUNING.summitAt >= 16 && TUNING.summitAt <= 32, String(TUNING.summitAt));

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
