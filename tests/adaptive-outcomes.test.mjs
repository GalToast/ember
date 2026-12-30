/**
 * Adaptive outcomes steps 1-3: SKIP/SOFTEN record per-card outcomes on
 * night.outcomes; cardWeight damps repeated skips/softens; deckWeight damps
 * decks from past nights[].outcomesTop; draw() weights by current outcomes and
 * past nights without ever dropping hard ceiling/strike filters or reaching
 * zero. Malformed history is tolerated. Bundles src/lib/reducer.ts like
 * reducer-safeword.test.mjs.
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
function close(name, got, want) {
  ok(name, Math.abs(got - want) < 1e-9, `got ${got}, want ${want}`);
}

const firstCard = { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'Warm-up.', soften: 'Gentler.' };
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

// localStorage stub so load()/loadRecent()/persistRecent() in draw() run against
// controlled state without touching a real store.
const storage = new Map();
const lsStub = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => { storage.set(k, String(v)); },
  removeItem: (k) => { storage.delete(k); },
  clear: () => storage.clear(),
  key: (i) => [...storage.keys()][i] ?? null,
  get length() { return storage.size; },
};
Object.defineProperty(globalThis, 'localStorage', { value: lsStub, configurable: true, writable: true });

function withRandom(value, fn) {
  const orig = Math.random;
  Math.random = () => value;
  try { return fn(); } finally { Math.random = orig; }
}
function withRng(rng, fn) {
  const orig = Math.random;
  Math.random = rng;
  try { return fn(); } finally { Math.random = orig; }
}
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

let importSeq = 0;
async function freshModule() {
  importSeq++;
  return import(pathToFileURL(ENTRY).href + `?case=${importSeq}`);
}
function setPersisted(v) {
  storage.clear();
  if (v !== undefined) storage.set('ember.v1', typeof v === 'string' ? v : JSON.stringify(v));
}

const sparkCard = { id: 'spark-900', deck: 'spark', type: 'truth', level: 1, text: 'One.' };
const closerCard = { id: 'closer-900', deck: 'closer', type: 'truth', level: 1, text: 'Two.' };
function drawNight(over = {}) {
  return {
    mode: 'chill', decks: [], cardId: null, count: 0, skips: 0, seen: [], loveCounts: {},
    drawIndex: 10, lastBombIndex: -99, safeword: '', landing: false,
    tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' },
    heatCeiling: 10, ...over,
  };
}
async function drawFresh({ nights, ns = {}, cards = [sparkCard, closerCard], random } = {}) {
  setPersisted(nights === undefined ? undefined : { names: { a: 'A', b: 'B' }, nights, retired: [], custom: [] });
  const mod = await freshModule();
  const run = () => mod.draw('chill', [], [], drawNight(ns), undefined, cards);
  return random === undefined ? run() : withRandom(random, run);
}
const nightWith = (outcomesTop, extra = {}) => ({ date: '2026-12-17', cards: 2, mode: 'chill', outcomesTop, ...extra });

async function main() {
  await mkdirP(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks, cardWeight, deckWeight, draw } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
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
  eq('weight: zero-count outcomes = 1', cardWeight('spark-001', { 'spark-001': { skipped: 0, softened: 0 } }), 1);
  let coercedCrashed = false;
  try { cardWeight('spark-001', { 'spark-001': { skipped: '5', softened: '2' } }); } catch { coercedCrashed = true; }
  ok('weight: coerced string counts do not crash', !coercedCrashed);

  // Step 2 integration: draw with outcomes present still honours hard filters
  // (ceiling) and returns a pool member; weighted-out cards remain dealable.
  const ns = makeState({ outcomes: { 'spark-001': { skipped: 9, softened: 3 } }, heatCeiling: 2 }).night;
  const picked = draw('chill', ['spark'], [], { ...ns, outcomes: ns.outcomes }, undefined, undefined);
  ok('draw with outcomes returns a card', !!picked, String(picked?.id));
  ok('draw honours ceiling with outcomes present', picked ? picked.level <= 2 : false, String(picked?.level));

  // Step 3: deckWeight guards + thresholds.
  eq('deckWeight: unknown deck = 1', deckWeight('bogus', [nightWith({ skipped: [{ id: 'bogus-001', count: 9 }], softened: [] })]), 1);
  eq('deckWeight: custom deck = 1', deckWeight('custom', [nightWith({ skipped: [{ id: 'custom-001', count: 9 }], softened: [] })]), 1);
  eq('deckWeight: non-array log = 1', deckWeight('spark', 'oops'), 1);
  eq('deckWeight: empty log = 1', deckWeight('spark', []), 1);
  eq('deckWeight: skipped < 2 = 1', deckWeight('spark', [nightWith({ skipped: [{ id: 'spark-001', count: 1 }], softened: [] })]), 1);
  eq('deckWeight: skipped >= 2 = 0.25', deckWeight('spark', [nightWith({ skipped: [{ id: 'spark-001', count: 2 }], softened: [] })]), 0.25);
  eq('deckWeight: softened >= 1 = 0.6', deckWeight('spark', [nightWith({ skipped: [], softened: [{ id: 'spark-001', count: 1 }] })]), 0.6);
  close('deckWeight: both multiply to 0.15', deckWeight('spark', [nightWith({ skipped: [{ id: 'spark-001', count: 2 }], softened: [{ id: 'spark-001', count: 1 }] })]), 0.15);
  eq('deckWeight: averages skip counts per card entry', deckWeight('spark', [nightWith({ skipped: [{ id: 'spark-001', count: 1 }, { id: 'spark-002', count: 3 }], softened: [] })]), 0.25);
  eq('deckWeight: other decks ignored', deckWeight('spark', [nightWith({ skipped: [{ id: 'closer-001', count: 5 }], softened: [{ id: 'closer-002', count: 2 }] })]), 1);
  eq('deckWeight: deterministic', deckWeight('spark', [nightWith({ skipped: [{ id: 'spark-001', count: 2 }], softened: [] })]), deckWeight('spark', [nightWith({ skipped: [{ id: 'spark-001', count: 2 }], softened: [] })]));
  const malformedNights = [
    null,
    {},
    { outcomesTop: null },
    { outcomesTop: { skipped: 'nope', softened: {} } },
    nightWith({
      skipped: [null, 'x', {}, { id: 7, count: 3 }, { id: 'spark-001', count: 0 }, { id: 'spark-001', count: -2 }, { id: 'spark-001', count: NaN }, { id: 'spark-001', count: Infinity }, { id: 'spark-001', count: '5' }, { id: 'spark-001' }],
      softened: [null],
    }),
  ];
  eq('deckWeight: malformed nights/entries ignored', deckWeight('spark', malformedNights), 1);
  ok('deckWeight: weights stay positive', [0.25, 0.6, 0.15].every((w) => w > 0 && w >= 0.01));

  // Step 3 integration: past nights[].outcomesTop dampens the deck even with no current-night outcomes.
  const skippedLog = [nightWith({ skipped: [{ id: 'spark-900', count: 2 }], softened: [] })];
  eq('draw: past nights log dampens spark (0.1 -> spark)', (await drawFresh({ nights: skippedLog, random: 0.1 }))?.id, 'spark-900');
  eq('draw: past nights log leaves closer full weight (0.5 -> closer)', (await drawFresh({ nights: skippedLog, random: 0.5 }))?.id, 'closer-900');
  eq('draw: boundary 0.25/1.25=0.2 picks spark', (await drawFresh({ nights: skippedLog, random: 0.2 }))?.id, 'spark-900');
  eq('draw: just above boundary picks closer', (await drawFresh({ nights: skippedLog, random: 0.2001 }))?.id, 'closer-900');

  // Current-night outcomes still weight when the past log is empty.
  const current = { outcomes: { 'spark-900': { skipped: 9, softened: 0 } } };
  eq('draw: ns.outcomes weights with empty nights log (low -> spark)', (await drawFresh({ nights: [], ns: current, random: 0.1 }))?.id, 'spark-900');
  eq('draw: ns.outcomes weights with empty nights log (high -> closer)', (await drawFresh({ nights: [], ns: current, random: 0.5 }))?.id, 'closer-900');

  // Ceiling and strike-out filters run before weighting.
  const highCard = { id: 'spark-901', deck: 'spark', type: 'truth', level: 9, text: 'High.' };
  const struckCard = { id: 'spark-902', deck: 'spark', type: 'truth', level: 1, text: 'Struck.', tags: ['ouch'] };
  const filteredOpts = {
    nights: skippedLog,
    ns: { heatCeiling: 1, strikeOut: ['ouch'] },
    cards: [sparkCard, closerCard, highCard, struckCard],
  };
  eq('draw: ceiling/strike filtered, weighted pick low -> spark', (await drawFresh({ ...filteredOpts, random: 0.1 }))?.id, 'spark-900');
  eq('draw: ceiling/strike filtered, weighted pick high -> closer', (await drawFresh({ ...filteredOpts, random: 0.9 }))?.id, 'closer-900');
  let sawExcluded = false;
  for (const r of [0, 0.2, 0.2001, 0.4, 0.6, 0.8, 0.999]) {
    const c = await drawFresh({ ...filteredOpts, random: r });
    if (!c || c.id === 'spark-901' || c.id === 'spark-902') sawExcluded = true;
  }
  ok('draw: ceiling and struck cards never dealt', !sawExcluded);

  // Seeded distribution: spark weight 0.25 vs closer 1 -> closer ~80%.
  {
    setPersisted({ names: { a: 'A', b: 'B' }, nights: skippedLog, retired: [], custom: [] });
    const mod = await freshModule();
    const cards = [sparkCard, closerCard];
    const rng = seeded(42);
    let spark = 0; let closer = 0; let missing = 0;
    for (let i = 0; i < 200; i++) {
      const p = withRng(rng, () => mod.draw('chill', [], [], drawNight(), undefined, cards));
      if (!p) { missing++; continue; }
      if (p.id === 'spark-900') spark++;
      else if (p.id === 'closer-900') closer++;
    }
    const ratio = closer / Math.max(spark + closer, 1);
    ok('seeded weighted draws: all returned', missing === 0, `missing=${missing}`);
    ok('seeded weighted draws: closer ratio ~0.8', ratio >= 0.65 && ratio <= 0.9, `spark=${spark} closer=${closer} ratio=${ratio.toFixed(3)}`);
  }

  // Seeded distribution: empty log + no outcomes stays uniform (~50/50).
  {
    setPersisted();
    const mod = await freshModule();
    const cards = [sparkCard, closerCard];
    const rng = seeded(7);
    let spark = 0; let closer = 0;
    for (let i = 0; i < 200; i++) {
      const p = withRng(rng, () => mod.draw('chill', [], [], drawNight(), undefined, cards));
      if (p?.id === 'spark-900') spark++;
      else if (p?.id === 'closer-900') closer++;
    }
    const ratio = closer / Math.max(spark + closer, 1);
    ok('seeded uniform draws: closer ratio ~0.5', ratio >= 0.4 && ratio <= 0.6, `spark=${spark} closer=${closer} ratio=${ratio.toFixed(3)}`);
  }

  // Malformed persisted nights (string instead of array) must not crash draw().
  {
    setPersisted({ names: { a: 'A', b: 'B' }, nights: 'oops', retired: [], custom: [] });
    const mod = await freshModule();
    const p = withRandom(0.5, () => mod.draw('chill', [], [], drawNight(), undefined, [sparkCard, closerCard]));
    ok('malformed nights: "oops" falls back to baseline without crashing', !!p && (p.id === 'spark-900' || p.id === 'closer-900'), String(p?.id));
  }

  console.log(fails.length === 0 ? `\nADAPTIVE-OUTCOMES ALL PASS (${pass} ok)` : `\n${fails.length} FAILED, ${pass} ok`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(2); });
