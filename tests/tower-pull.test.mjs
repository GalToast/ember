/**
 * Tower Pull engine tests (GD-B prototype). Determinism, invariants, and the
 * repair beats (safeword pause / steady ask / rebuild log) pinned.
 * Run: node --experimental-strip-types --no-warnings tests/tower-pull.test.mjs
 */
import { initialTower, pull, scrapeAbort, admit, steady, coolBlock, safewordPause, resumeBuild, legalPulls, pullRisk, effectiveRisk, riskTuning, mulberry32, TUNING } from '../src/lib/minigames/tower-pull.ts';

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

// tremble patch (§9): monotonic, neutral at 0.5, clamped
{
  const s0 = initialTower(deck());
  const b = s0.layers[0][0];
  ok('tremble neutral at 0.5', Math.abs(effectiveRisk(s0, b, 0, 0.5) - pullRisk(s0, b, 0)) < 1e-9);
  ok('steady hands cut risk', effectiveRisk(s0, b, 0, 0) < pullRisk(s0, b, 0));
  ok('shaking apart raises risk', effectiveRisk(s0, b, 0, 1) > pullRisk(s0, b, 0));
  ok('tremble clamps to [0,1]', effectiveRisk(s0, b, 0, 7) === effectiveRisk(s0, b, 0, 1) && effectiveRisk(s0, b, 0, -3) === effectiveRisk(s0, b, 0, 0));
  // default pull (no tremble arg) == neutral tremble pull, same rng
  const r1 = pull(s0, b.id, mulberry32(5));
  const r2 = pull(s0, b.id, mulberry32(5), 0.5);
  ok('default tremble is neutral', JSON.stringify(r1.state) === JSON.stringify(r2.state));
}

// cool: heat down by coolAmount (min 1), token spent, illegal = no-op
{
  const s0 = initialTower(Array.from({ length: 54 }, (_, i) => ({ id: `b${i}`, heat: 9, weight: 2 })));
  const cooled = coolBlock(s0, 'b0', 'a');
  const target = cooled.layers.flat().find((b) => b.id === 'b0');
  ok('cool reduces heat by coolAmount', target && target.heat === 9 - TUNING.coolAmount, String(target?.heat));
  ok('cool spends the spender token', cooled.tokens.a === s0.tokens.a - 1 && cooled.tokens.b === s0.tokens.b);
  ok('cool preserves block count', cooled.layers.flat().length === 54);
  const broke = coolBlock(s0, 'b0', 'a');
  const broke2 = coolBlock({ ...broke, tokens: { a: 0, b: 2 } }, 'b1', 'a');
  ok('cool with no tokens is a no-op', broke2.layers.flat().find((b) => b.id === 'b1')?.heat === 9);
  const floor = coolBlock(initialTower(Array.from({ length: 54 }, (_, i) => ({ id: `b${i}`, heat: 2, weight: 2 }))), 'b0', 'a');
  ok('cool floors heat at 1', floor.layers.flat().find((b) => b.id === 'b0')?.heat === 1);
  const paused = coolBlock(safewordPause(s0), 'b0', 'a');
  ok('cool blocked during repair pause', paused.phase === 'repair' && paused.layers.flat().find((b) => b.id === 'b0')?.heat === 9);
}

// priced abort (§9 verdict #2): build-phase only, capped at 1, no token cost
{
  const s0 = initialTower(deck());
  const s1 = scrapeAbort(s0);
  ok('scrape adds +0.05 wobble in build', Math.abs(s1.wobble - 0.05) < 1e-9);
  ok('scrape is free (no token, no move consumed)', s1.tokens.a === s0.tokens.a && s1.moves === s0.moves && s1.placements === s0.placements);
  ok('scrape caps at 1', scrapeAbort({ ...s0, wobble: 0.99 }).wobble === 1);
  ok('scrape no-op outside build phase', scrapeAbort(safewordPause(s0)).phase === 'repair' && scrapeAbort(safewordPause(s0)).wobble === 0.2);
}

// consts versioning: v2 steeper late risk, v1 default preserved, unknown -> v1
{
  const b = { id: 'x', heat: 5, weight: 1 };
  const v1 = { ...initialTower(deck()), placements: 12 };
  const v2 = { ...initialTower(deck(), undefined, 2), placements: 12 };
  ok('default constsV is current (1)', v1.constsV === 1 && v2.constsV === 2);
  ok('v2 summitAt defaults to 20', v2.summitAt === 20 && v1.summitAt === 24);
  ok('v2 risk > v1 risk at same progress (heightGrowth 1.5)', pullRisk(v2, b, 3) > pullRisk(v1, b, 3));
  ok('unknown version falls back to v1 params', riskTuning({ constsV: 99 }) === riskTuning({ constsV: 1 }));
  const pulled = pull(v2, v2.layers[0][0].id, () => 0.999);
  ok('constsV preserved through pull', pulled.state.constsV === 2);
}

// admit (duo mechanic): ease lands on partner's next pull, consumed once
{
  const s0 = initialTower(deck());
  const admitted = admit(s0, 'a');
  ok('admit sets easedNext to partner', admitted.easedNext === 'b');
  const bPull = pull({ ...admitted, turn: 'b' }, admitted.layers[0][0].id, () => 0.999);
  ok('eased seat pull consumes ease', bPull.state.easedNext === null);
  const aPull = pull(admitted, admitted.layers[0][0].id, () => 0.999);
  ok('uneased seat pull preserves easedNext', aPull.state.easedNext === 'b');
  ok('admit blocked outside build', admit(safewordPause(s0), 'a').easedNext === null);
}

ok('TUNING summitAt within session band', TUNING.summitAt >= 16 && TUNING.summitAt <= 32, String(TUNING.summitAt));

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
