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

  console.log(fails.length === 0 ? `\nADAPTIVE-OUTCOMES ALL PASS (${pass} ok)` : `\n${fails.length} FAILED, ${pass} ok`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(2); });
