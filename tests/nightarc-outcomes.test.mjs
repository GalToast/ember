/**
 * NightArc outcomes persistence tests — verifies that per-night outcomes
 * (top-3 skipped / top-3 softened) are carried into NightLog.outcomesTop
 * and rendered as counted sentences in recap surfaces.
 * Run: node tests/nightarc-outcomes.test.mjs
 */

import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-nightarc-test-bundle');
const ENTRY = path.join(OUT, 'game.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

  await g.loadAllDecks();

  // ---- Test computeOutcomesTop ----
  // Empty outcomes -> undefined
  eq('empty outcomes returns undefined', g.computeOutcomesTop({}), undefined);
  eq('undefined outcomes returns undefined', g.computeOutcomesTop(undefined), undefined);

  // Single skipped card
  const o1 = { 'spark-001': { skipped: 3, softened: 0 } };
  const top1 = g.computeOutcomesTop(o1);
  ok('single skipped card in top', top1 && top1.skipped.length === 1 && top1.skipped[0].id === 'spark-001' && top1.skipped[0].count === 3);
  ok('no softened when zero', top1 && top1.softened.length === 0);

  // Single softened card
  const o2 = { 'spark-002': { skipped: 0, softened: 2 } };
  const top2 = g.computeOutcomesTop(o2);
  ok('single softened card in top', top2 && top2.softened.length === 1 && top2.softened[0].id === 'spark-002' && top2.softened[0].count === 2);
  ok('no skipped when zero', top2 && top2.skipped.length === 0);

  // Tie-breaking: count desc, then id asc
  const o3 = {
    'spark-003': { skipped: 2, softened: 0 },
    'spark-001': { skipped: 2, softened: 0 },
    'spark-002': { skipped: 2, softened: 0 },
  };
  const top3 = g.computeOutcomesTop(o3);
  ok('tie-break by id asc', top3 && top3.skipped.map(s => s.id).join() === 'spark-001,spark-002,spark-003');

  // Cap at 3
  const o4 = {
    'spark-001': { skipped: 5, softened: 0 },
    'spark-002': { skipped: 4, softened: 0 },
    'spark-003': { skipped: 3, softened: 0 },
    'spark-004': { skipped: 2, softened: 0 },
    'spark-005': { skipped: 1, softened: 0 },
  };
  const top4 = g.computeOutcomesTop(o4);
  ok('cap at 3 skipped', top4 && top4.skipped.length === 3);
  ok('top 3 are highest counts', top4 && top4.skipped[0].count === 5 && top4.skipped[1].count === 4 && top4.skipped[2].count === 3);

  // Mixed skipped and softened
  const o5 = {
    'spark-001': { skipped: 3, softened: 1 },
    'spark-002': { skipped: 1, softened: 3 },
    'spark-003': { skipped: 2, softened: 2 },
  };
  const top5 = g.computeOutcomesTop(o5);
  ok('both skipped and softened populated', top5 && top5.skipped.length === 3 && top5.softened.length === 3);

  // Zero counts excluded
  const o6 = {
    'spark-001': { skipped: 0, softened: 0 },
    'spark-002': { skipped: 1, softened: 0 },
  };
  const top6 = g.computeOutcomesTop(o6);
  ok('zero counts excluded', top6 && top6.skipped.length === 1 && top6.skipped[0].id === 'spark-002');

  // All zero -> undefined
  const o7 = { 'spark-001': { skipped: 0, softened: 0 } };
  eq('all zero returns undefined', g.computeOutcomesTop(o7), undefined);

  // ---- Test formatOutcomesSentences (from recap.ts) ----
  const { formatOutcomesSentences } = await import(pathToFileURL(path.join(ROOT, 'src/lib/recap.ts')).href);

  const labelOf = (id) => {
    const map = { 'spark-001': 'First Card', 'spark-002': 'Second Card', 'spark-003': 'Third Card' };
    return map[id] ?? null;
  };

  eq('empty outcomesTop -> empty array', formatOutcomesSentences(undefined, labelOf).join(), '');
  eq('no outcomesTop -> empty array', formatOutcomesSentences({ skipped: [], softened: [] }, labelOf).join(), '');

  const ot1 = { skipped: [{ id: 'spark-001', count: 3 }], softened: [] };
  eq('one skipped', formatOutcomesSentences(ot1, labelOf).join(), 'Skipped most often tonight: 3× First Card');

  const ot2 = { skipped: [], softened: [{ id: 'spark-002', count: 2 }] };
  eq('one softened', formatOutcomesSentences(ot2, labelOf).join(), 'Softened most often tonight: 2× Second Card');

  const ot3 = { skipped: [{ id: 'spark-001', count: 3 }], softened: [{ id: 'spark-002', count: 2 }] };
  eq('both skipped and softened', formatOutcomesSentences(ot3, labelOf).join(' | '), 'Skipped most often tonight: 3× First Card | Softened most often tonight: 2× Second Card');

  const ot4 = { skipped: [{ id: 'spark-001', count: 3 }, { id: 'spark-002', count: 2 }], softened: [] };
  eq('multiple skipped', formatOutcomesSentences(ot4, labelOf).join(), 'Skipped most often tonight: 3× First Card, 2× Second Card');

  // Unresolved ids are dropped
  const ot5 = { skipped: [{ id: 'spark-001', count: 3 }, { id: 'unknown-999', count: 2 }], softened: [] };
  eq('unresolved id dropped', formatOutcomesSentences(ot5, labelOf).join(), 'Skipped most often tonight: 3× First Card');

  // ---- Test NightLog persistence with outcomesTop ----
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  // Create a night with outcomes
  const nightWithOutcomes = {
    mode: 'mixup',
    decks: ['spark', 'closer'],
    cardId: 'spark-001',
    count: 5,
    skips: 3,
    seen: ['spark-001', 'spark-002', 'spark-003', 'spark-004', 'spark-005'],
    loveCounts: { touch: 3, words: 2 },
    drawIndex: 5,
    lastBombIndex: -99,
    safeword: 'red',
    landing: false,
    heatCeiling: 6,
    tokens: { a: 2, b: 1 },
    turn: 'b',
    release: { holder: 'a', state: 'held' },
    outcomes: {
      'spark-001': { skipped: 2, softened: 1 },
      'spark-002': { skipped: 1, softened: 0 },
      'spark-003': { skipped: 0, softened: 2 },
    },
  };
  g.saveNight(nightWithOutcomes);

  // Simulate endNight by calling save with the night log including outcomesTop
  const persisted = g.load();
  const finalTokens = { a: 2, b: 1 };
  const finalLoves = { touch: 3, words: 2 };
  const outcomesTop = g.computeOutcomesTop(nightWithOutcomes.outcomes);

  const nights = [...persisted.nights, {
    date: new Date().toISOString().slice(0, 10),
    cards: 5,
    mode: 'mixup',
    loves: finalLoves,
    tokensSpent: { a: 1, b: 2 },
    outcomesTop,
  }];
  g.save({ ...persisted, nights });

  const reloaded = g.load();
  ok('night log has outcomesTop', reloaded.nights.length === 1 && reloaded.nights[0].outcomesTop !== undefined);
  ok('outcomesTop has skipped', reloaded.nights[0].outcomesTop.skipped.length === 2);
  ok('outcomesTop has softened', reloaded.nights[0].outcomesTop.softened.length === 2);
  ok('skipped top is spark-001 (count 2)', reloaded.nights[0].outcomesTop.skipped[0].id === 'spark-001' && reloaded.nights[0].outcomesTop.skipped[0].count === 2);
  ok('softened top is spark-003 (count 2)', reloaded.nights[0].outcomesTop.softened[0].id === 'spark-003' && reloaded.nights[0].outcomesTop.softened[0].count === 2);

  // Back-compat: old night logs without outcomesTop parse fine
  const oldPersisted = { names: { a: 'A', b: 'B' }, nights: [{ date: '2026-01-01', cards: 3, mode: 'chill' }], retired: [] };
  g.save(oldPersisted);
  const reloadedOld = g.load();
  ok('old night log without outcomesTop works', reloadedOld.nights.length === 1 && reloadedOld.nights[0].outcomesTop === undefined);

  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });