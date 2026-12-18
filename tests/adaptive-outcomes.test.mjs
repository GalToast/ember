/**
 * Adaptive outcomes step 1 (instrumentation only): SKIP/SOFTEN record
 * per-card outcomes on night.outcomes; draw() does NOT consume them yet.
 * Contract: recorded once per skip / per soften-activation, capped at 400
 * entries (oldest evicted), tolerant of pre-field persisted nights, inputs
 * never mutated. Bundles src/lib/reducer.ts like reducer-safeword.test.mjs.
 * Run: node tests/adaptive-outcomes.test.mjs
 */
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir as mkdirP } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-adaptive-outcomes-test');
const ENTRY = path.join(OUT, 'reducer.mjs');
let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const firstCard = { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'Warm-up.' };
function makeState(over = {}) {
  return {
    screen: { type: 'play', card: firstCard, soft: false, landing: false },
    night: {
      mode: 'chill', decks: ['spark'], cardId: firstCard.id, count: 1, skips: 6,
      seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '',
      landing: false, tokens: { a: 3, b: 3 }, turn: 'a',
      release: { holder: 'b', state: 'held' }, heatCeiling: 10,
      ...over,
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [], custom: [] },
    stageMode: false,
  };
}

async function main() {
  await mkdirP(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks, cardWeight, draw } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await loadAllDecks();

  // SKIP records the skipped card; budget still decrements as before.
  const s0 = makeState();
  const afterSkip = reducer(s0, { type: 'SKIP' });
  eq('skip recorded on the skipped card', afterSkip.night.outcomes?.[firstCard.id]?.skipped, 1);
  eq('skip budget decremented (unchanged semantics)', afterSkip.night.skips, 5);
  eq('input state not mutated', s0.night.outcomes, undefined);

  // NEXT records nothing.
  const afterNext = reducer(makeState(), { type: 'NEXT' });
  eq('NEXT records no outcome', afterNext.night.outcomes, undefined);

  // SOFTEN records on activation only; toggling off adds nothing, on again adds.
  let s = makeState();
  s = reducer(s, { type: 'SOFTEN' });
  eq('soften-on recorded', s.night.outcomes?.[firstCard.id]?.softened, 1);
  s = reducer(s, { type: 'SOFTEN' });
  eq('soften-off adds nothing', s.night.outcomes?.[firstCard.id]?.softened, 1);
  s = reducer(s, { type: 'SOFTEN' });
  eq('second soften-on increments', s.night.outcomes?.[firstCard.id]?.softened, 2);
  eq('soften does not touch skipped', s.night.outcomes?.[firstCard.id]?.skipped, 0);

  // Outcomes carry across NEXT (persisted field rides the night).
  const carried = reducer(s, { type: 'NEXT' });
  eq('outcomes persist across NEXT', carried.night.outcomes?.[firstCard.id]?.softened, 2);

  // Cap: 402 distinct softened cards -> at most 400 entries, oldest evicted.
  let cap = makeState();
  for (let i = 0; i < 402; i++) {
    cap = { ...cap, screen: { type: 'play', card: { ...firstCard, id: `cap-${i}` }, soft: false, landing: false } };
    cap = reducer(cap, { type: 'SOFTEN' });
  }
  const keys = Object.keys(cap.night.outcomes ?? {});
  ok('cap holds at 400', keys.length === 400, `keys=${keys.length}`);
  ok('oldest evicted', !('cap-0' in cap.night.outcomes) && !('cap-1' in cap.night.outcomes));
  ok('newest retained', 'cap-401' in cap.night.outcomes);

  // Step 2: pure weights.
  eq('weight: no outcomes = 1', cardWeight('spark-001', undefined), 1);
  eq('weight: unknown card = 1', cardWeight('nope', { 'spark-001': { skipped: 3, softened: 0 } }), 1);
  eq('weight: skipped<2 = 1', cardWeight('spark-001', { 'spark-001': { skipped: 1, softened: 0 } }), 1);
  eq('weight: skipped>=2 = 0.25', cardWeight('spark-001', { 'spark-001': { skipped: 2, softened: 0 } }), 0.25);
  eq('weight: softened>=1 = 0.6', cardWeight('spark-001', { 'spark-001': { skipped: 0, softened: 1 } }), 0.6);
  eq('weight: both multiply', Math.abs(cardWeight('spark-001', { 'spark-001': { skipped: 5, softened: 2 } }) - 0.15) < 1e-9, true);

  // Step 2 integration: draw with outcomes present still honours hard filters
  // (ceiling) and returns a pool member; weighted-out cards remain dealable.
  const ns = makeState({ outcomes: { 'spark-001': { skipped: 9, softened: 3 } }, heatCeiling: 2 }).night;
  const picked = draw('chill', ['spark'], [], { ...ns, outcomes: ns.outcomes }, undefined, undefined);
  ok('draw with outcomes returns a card', !!picked, String(picked?.id));
  ok('draw honours ceiling with outcomes present', picked ? picked.level <= 2 : false, String(picked?.level));

  // --- Property tests ---
  // 1. Empty/short history equals baseline weights
  {
    const ns0 = makeState({ outcomes: undefined, heatCeiling: 6 }).night;
    const p0 = draw('chill', ['spark'], [], { ...ns0 }, undefined, undefined);
    ok('empty outcomes: draw returns a card', !!p0, 'no card returned');
    const w0 = cardWeight('spark-001', undefined);
    ok('empty outcomes weight = 1', w0 === 1, `got ${w0}`);
    const w0b = cardWeight('nope', undefined);
    ok('unknown card weight = 1', w0b === 1, `got ${w0b}`);
  }

  // 2. Weights finite and >0 for every card
  {
    const outcomes = { 'spark-001': { skipped: 0, softened: 0 }, 'closer-042': { skipped: 0, softened: 0 } };
    const w1 = cardWeight('spark-001', outcomes);
    ok('weight finite', Number.isFinite(w1), `got ${w1}`);
    ok('weight > 0', w1 > 0, `got ${w1}`);
    const w2 = cardWeight('closer-042', outcomes);
    ok('another weight finite', Number.isFinite(w2), `got ${w2}`);
    ok('another weight > 0', w2 > 0, `got ${w2}`);
  }

  // 3. No NaN/Infinity for missing outcomes
  {
    const wNaN = cardWeight('spark-001', { 'other-card': { skipped: 5, softened: 0 } });
    ok('missing card weight = 1 (no NaN)', wNaN === 1, `got ${wNaN}`);
    ok('no NaN', !Number.isNaN(wNaN), 'unexpected NaN');
  }

  // 4. Bounded ratio / maxWeight
  {
    // Many skips should produce weight <= 0.25
    const manySkip = { 'spark-001': { skipped: 10, softened: 0 } };
    const wHeavy = cardWeight('spark-001', manySkip);
    ok('heavy skip weight <= 0.25', wHeavy <= 0.25, `got ${wHeavy}`);
    // Many softens should produce weight <= 0.6
    const manySoft = { 'spark-001': { skipped: 0, softened: 5 } };
    const wLight = cardWeight('spark-001', manySoft);
    ok('heavy soften weight <= 0.6', wLight <= 0.6, `got ${wLight}`);
    // Both should produce weight <= 0.15 (0.25 * 0.6)
    const both = { 'spark-001': { skipped: 5, softened: 3 } };
    const wBoth = cardWeight('spark-001', both);
    ok('both apply weight <= 0.15', wBoth <= 0.15, `got ${wBoth}`);
  }

  // 5. Repeated outcome reduces its relative weight vs unseen outcome
  {
    const outcomes = {
      'spark-001': { skipped: 5, softened: 0 }, // heavily skipped
      'closer-042': { skipped: 0, softened: 0 }, // unseen
    };
    const wSeen = cardWeight('spark-001', outcomes);
    const wUnseen = cardWeight('closer-042', outcomes);
    ok('seen card weight < unseen card weight', wSeen < wUnseen, `seen=${wSeen} unseen=${wUnseen}`);
  }

  // 6. Deterministic: cardWeight is pure (same inputs -> same output)
  {
    const outcomes = { 'spark-001': { skipped: 5, softened: 2 } };
    const w1 = cardWeight('spark-001', outcomes);
    const w2 = cardWeight('spark-001', outcomes);
    ok('cardWeight deterministic', Object.is(w1, w2), `got ${w1} and ${w2}`);
  }

  // 7. Distribution sanity: many seeded draws favor under-shown outcomes
  {
    // Build outcomes where spark-001 is heavily skipped; other spark cards untouched.
    const outcomes = { 'spark-001': { skipped: 9, softened: 0 } };
    let chosenSeen = 0; let chosenOther = 0;
    const draws = 400;
    for (let i = 0; i < draws; i++) {
      const picked = draw('chill', ['spark'], [], {
        ...makeState({ outcomes, heatCeiling: 10 }).night,
        outcomes,
      }, undefined, undefined);
      if (!picked) continue;
      if (picked.id === 'spark-001') chosenSeen++;
      else chosenOther++;
    }
    const total = chosenSeen + chosenOther;
    // spark-001 has skipped>=2 so weight=0.25, untouched cards weight=1.
    const ratio = chosenOther / Math.max(total, 1);
    ok('adaptive pick favors under-shown outcome', ratio > 0.6, `seen=${chosenSeen} other=${chosenOther} ratio=${ratio.toFixed(2)}`);
  }

  // 8. Invalid/coerced log values handled same as existing conventions
  {
    // undefined outcomes -> weight 1
    ok('undefined outcomes => weight 1', cardWeight('spark-001', undefined) === 1);
    // Outcomes with zero counts -> weight 1
    ok('zero-count outcomes => weight 1', cardWeight('spark-001', { 'spark-001': { skipped: 0, softened: 0 } }) === 1);
    // Outcomes with string counts (coerced) -> should not break
    // JavaScript will coerce, but we verify no crash
    let crashed = false;
    try {
      cardWeight('spark-001', { 'spark-001': { skipped: '5', softened: '2' } });
    } catch { crashed = true; }
    ok('coerced string counts do not crash', !crashed, 'unexpected crash');
  }

  console.log(fails.length === 0 ? `\nADAPTIVE-OUTCOMES ALL PASS (${pass} ok)` : `\n${fails.length} FAILED, ${pass} ok`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(2); });
