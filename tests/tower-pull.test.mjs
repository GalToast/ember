/**
 * Tower Pull engine tests (GD-B prototype). Determinism, invariants, and the
 * repair beats (safeword pause / steady ask / rebuild log) pinned.
 * Run: node --experimental-strip-types --no-warnings tests/tower-pull.test.mjs
 */
import { initialTower, pull, scrapeAbort, admit, steady, coolBlock, safewordPause, resumeBuild, legalPulls, pullRisk, effectiveRisk, riskTuning, mulberry32, blockValue, chargeFor, TUNING, TUNING_VERSIONS, TUNING_CURRENT_VERSION, COLLAPSE_LOSS, MAX_MOVES } from '../src/lib/minigames/tower-pull.ts';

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

// tremble (v3 hold wager): the tremble multiplier runs 0.1x (steady) .. 6.1x (shaking apart), clamped
{
  const s0 = initialTower(deck());
  const b = s0.layers[0][0];
  const base = pullRisk(s0, b, 0);
  ok('steady hands cut risk to 0.1x', Math.abs(effectiveRisk(s0, b, 0, 0) - base * 0.1) < 1e-9, `${effectiveRisk(s0, b, 0, 0)} vs ${base * 0.1}`);
  ok('shaking apart raises risk to 6.1x', Math.abs(effectiveRisk(s0, b, 0, 1) - Math.min(0.95, base * 6.1)) < 1e-9);
  ok('tremble is monotone', effectiveRisk(s0, b, 0, 0) < effectiveRisk(s0, b, 0, 0.5) && effectiveRisk(s0, b, 0, 0.5) < effectiveRisk(s0, b, 0, 1));
  ok('tremble clamps to [0,1]', effectiveRisk(s0, b, 0, 7) === effectiveRisk(s0, b, 0, 1) && effectiveRisk(s0, b, 0, -3) === effectiveRisk(s0, b, 0, 0));
  // older tuning versions keep the old multiplier (v1/v2 replay integrity)
  const v1 = { ...s0, constsV: 1 };
  ok('v1 keeps the old neutral-0.5 multiplier', Math.abs(effectiveRisk(v1, b, 0, 0.5) - pullRisk(v1, b, 0)) < 1e-9);
  // default pull (no tremble arg) == tremble 0.5 pull, same rng
  const r1 = pull(s0, b.id, mulberry32(5));
  const r2 = pull(s0, b.id, mulberry32(5), 0.5);
  ok('default tremble argument is 0.5', JSON.stringify(r1.state) === JSON.stringify(r2.state));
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

// consts versioning: v3 is the current points/hold-wager tuning, v1/v2 preserved, unknown -> current
{
  const b = { id: 'x', heat: 5, weight: 1 };
  const cur = { ...initialTower(deck()), placements: 12 };
  const v1 = { ...initialTower(deck(), undefined, 1), placements: 12 };
  const v2 = { ...initialTower(deck(), undefined, 2), placements: 12 };
  ok('current TUNING version is 3', TUNING_CURRENT_VERSION === 3 && cur.constsV === 3);
  ok('v1/v2 keep their old summitAt (24 / 20)', v1.summitAt === 24 && v2.summitAt === 20, `${v1.summitAt}/${v2.summitAt}`);
  ok('current summitAt defaults to 60 points', cur.summitAt === 60 && cur.maxMoves === MAX_MOVES, `${cur.summitAt}/${cur.maxMoves}`);
  ok('v1 keeps the old risk heightGrowth (v2 higher)', pullRisk(v2, b, 3) > pullRisk(v1, b, 3));
  ok('unknown version falls back to current params', riskTuning({ constsV: 99 }) === riskTuning({ constsV: TUNING_CURRENT_VERSION }));
  const pulled = pull(v2, v2.layers[0][0].id, () => 0.999);
  ok('constsV preserved through pull', pulled.state.constsV === 2);
}

// block value: the prize scales with heat and depth
{
  const mk = (heat) => ({ id: 'x', heat, weight: 2 });
  ok('a cool top block is worth 1', blockValue(mk(1), 2, 6) === 1);
  ok('heat 4 adds a point', blockValue(mk(4), 2, 6) === 2);
  ok('heat 7 adds another', blockValue(mk(7), 2, 6) === 3);
  ok('the bottom layer adds a point', blockValue(mk(7), 0, 6) === 4);
  ok('bottom layer on a cool block is worth 2', blockValue(mk(1), 0, 6) === 2);
}

// charge is the hold wager: >=1, monotone, capped at 2.5 by 1500 ms
{
  ok('no hold charges 1', chargeFor(0) === 1 && chargeFor(-50) === 1);
  ok('charge grows with the hold', chargeFor(500) > chargeFor(0) && chargeFor(1000) > chargeFor(500));
  ok('charge caps at 2.5 by 1500 ms', chargeFor(1500) === 2.5 && chargeFor(5000) === 2.5, String(chargeFor(1500)));
}

// pull is a wager: charge multiplies the block's value into points; the summit is points
{
  // non-bottom block at heat 1: value 1; charge 1.5 -> round(1.5) = 2 points
  const deckLow = Array.from({ length: 54 }, (_, i) => ({ id: `b${i}`, heat: 1, weight: 2 }));
  const s0 = initialTower(deckLow);
  const target = legalPulls(s0).find((l) => l.layer === 1);
  ok('there is a non-bottom legal target', Boolean(target));
  const r = pull(s0, target.blockId, () => 0.999, 0, chargeFor(750));
  ok('charge multiplies the block value into points', r.ok === true && r.state.placements === 2, `placements=${r.state.placements}`);
  const r1 = pull(s0, target.blockId, () => 0.999, 0, 1);
  ok('charge 1 banks the bare value', r1.ok === true && r1.state.placements === 1);
  // high-value bottom block (heat 8 -> value 4) at max charge 2.5 -> 10 points
  const deckHot = Array.from({ length: 54 }, (_, i) => ({ id: `b${i}`, heat: i === 0 ? 8 : 1, weight: 2 }));
  const sHot = initialTower(deckHot);
  const rHot = pull(sHot, 'b0', () => 0.999, 0, 2.5);
  ok('a hot bottom block at max charge banks 10 points', rHot.ok === true && rHot.state.placements === 10, `placements=${rHot.state.placements}`);
  // points clamp at the goal; the summit is reached by points, not pull count
  const sNear = { ...initialTower(deckLow, 4), placements: 3 };
  const rNear = pull(sNear, target.blockId, () => 0.999, 0, 1);
  ok('points clamp at summitAt', rNear.state.placements === 4);
  ok('reaching summitAt ends the run at summit', rNear.state.phase === 'summit', rNear.state.phase);
  // gains count from points, so two small pulls need more than 24->60 etc: check a goal-1 deck still reaches summit
  const sTiny = { ...initialTower(deckLow, 2), placements: 1 };
  const rTiny = pull(sTiny, target.blockId, () => 0.999, 0, 1);
  ok('a 1-point pull can be the summit', rTiny.state.placements === 2 && rTiny.state.phase === 'summit');
}

// collapse now bites the banked points, and the run has a pull budget
{
  const deckLow = Array.from({ length: 54 }, (_, i) => ({ id: `b${i}`, heat: 1, weight: 2 }));
  const s0 = { ...initialTower(deckLow), placements: 12 };
  const tgt = legalPulls(s0)[0];
  const col = pull(s0, tgt.blockId, () => 0.0, 0, 1);
  ok('a collapse lands in the fallen phase', col.ok === 'collapsed' && col.state.phase === 'fallen');
  ok('a collapse takes COLLAPSE_LOSS points (floor 0)', col.state.placements === 12 - COLLAPSE_LOSS, `placements=${col.state.placements}`);
  const colLow = pull({ ...s0, placements: 3 }, tgt.blockId, () => 0.0, 0, 1);
  ok('points floor at 0 on a collapse', colLow.state.placements === 0);
  // exhausted: at the pull limit without the summit the run ends (warm loss)
  const sShort = initialTower(deckLow, 60, 3, 2); // 2-pull budget, 60-point goal
  const p1 = pull(sShort, tgt.blockId, () => 0.999, 0, 1);
  ok('one pull inside the budget is still building', p1.state.phase === 'build');
  const tgt2 = legalPulls(p1.state)[0];
  const p2 = pull(p1.state, tgt2.blockId, () => 0.999, 0, 1);
  ok('the last allowed pull ends exhausted when the summit is unmet', p2.state.phase === 'exhausted', `phase=${p2.state.phase} moves=${p2.state.moves}`);
  ok('exhausted is final: resume does not revive it', resumeBuild(p2.state).phase === 'exhausted');
  ok('exhausted is final: steady is a no-op', steady(p2.state, 'a').phase === 'exhausted');
  ok('exhausted is final: another pull is refused', pull(p2.state, tgt2.blockId, () => 0.999).ok === false);
  // a collapse on the final allowed pull is also an exhausting end
  const sLast = initialTower(deckLow, 60, 3, 1);
  const colLast = pull(sLast, tgt.blockId, () => 0.0, 0, 1);
  ok('a collapse on the last pull ends exhausted', colLast.state.phase === 'exhausted', colLast.state.phase);
  // reaching the summit on the last pull still wins
  const sWinLast = { ...initialTower(deckLow, 3, 3, 1), placements: 1 };
  const winLast = pull(sWinLast, tgt.blockId, () => 0.999, 0, 2.5);
  ok('the summit takes precedence over exhaustion on the same pull', winLast.state.phase === 'summit', `phase=${winLast.state.phase} pts=${winLast.state.placements}`);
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

{
  const s0 = initialTower(deck());
  const topId = s0.layers[s0.layers.length - 1][0].id;
  const r = pull(s0, topId, () => 0.999);
  ok('top-layer pull refused (no re-place farm)', r.ok === false && r.reason === 'top-layer', JSON.stringify(r.ok));
  ok('top-layer refusal leaves state untouched', r.state === s0 && s0.placements === 0 && s0.moves === 0);
}
ok('TUNING summitAt matches the current version (60-point goal)', TUNING.summitAt === TUNING_VERSIONS[TUNING_CURRENT_VERSION].summitAt && TUNING.summitAt >= 48 && TUNING.summitAt <= 72, String(TUNING.summitAt));
ok('rollover: sum of current version goal, pull budget and v3 tremble constants', TUNING_VERSIONS[3].trembleBase === 0.1 && TUNING_VERSIONS[3].trembleScale === 6 && MAX_MOVES === 30);

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
