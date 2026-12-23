/**
 * Cascade carry -> draw() boost tests (10/10 ledger NEXT RUNG).
 *
 * Spine: a boosted tag multiplies a card's weight (soft bias only). It must
 * NEVER exclude a card (strike-out owns exclusion), and with no boost the draw
 * must be bit-identical to today.
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-cboost');
const ENTRY = path.join(OUT, 'game.mjs');

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

const NS = (over = {}) => ({
  mode: 'custom', decks: [], cardId: null, count: 0, skips: 6, seen: [],
  loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '', landing: false,
  heatCeiling: 10, ...over,
});

const card = (id, tags, love = 'words') => ({ id, deck: 'custom', type: 'truth', level: 3, text: id, tags, love });

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);
  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

  const realRandom = Math.random;
  /** Run `n` draws with a fixed rng sequence so two runs are comparable. */
  const run = (pool, boost, n = 200) => {
    let seed = 42;
    Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    if (g.forgetRecent) g.forgetRecent();
    g.seedSeen([]);
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = g.draw('custom', [], [], NS({ drawIndex: i }), undefined, pool, boost === undefined ? undefined : { boost });
      out.push(c?.id ?? null);
    }
    Math.random = realRandom;
    return out;
  };

  const pool = [card('a1', ['money']), card('b1', ['family']), card('c1', ['time']), card('d1', ['mess'])];

  // --- bit-identical when absent / empty --------------------------------
  const noOpt = run(pool, undefined);
  const emptyBoost = run(pool, []);
  ok('absent boost and boost:[] produce identical sequences', JSON.stringify(noOpt) === JSON.stringify(emptyBoost),
    `${noOpt.slice(0, 6)} vs ${emptyBoost.slice(0, 6)}`);

  // --- soft bias: boosted tag deals more, never exclusively -------------
  const boosted = run(pool, ['money']);
  const count = (seq, id) => seq.filter((x) => x === id).length;
  const base = count(noOpt, 'a1');
  const withBoost = count(boosted, 'a1');
  ok(`boosted card deals more often (${withBoost} vs ${base} of 200)`, withBoost > base, `boost=${withBoost} base=${base}`);
  ok('boost never excludes the others', ['b1', 'c1', 'd1'].every((id) => count(boosted, id) > 0),
    JSON.stringify({ b1: count(boosted, 'b1'), c1: count(boosted, 'c1'), d1: count(boosted, 'd1') }));

  // --- no starvation: every pool card shares the boosted tag ------------
  const allBoosted = [card('x1', ['money']), card('x2', ['money'])];
  const both = run(allBoosted, ['money'], 50);
  ok('a fully boosted pool still deals every card', both.includes('x1') && both.includes('x2'), JSON.stringify([count(both, 'x1'), count(both, 'x2')]));

  // --- unknown boost tags are inert -------------------------------------
  const unknown = run(pool, ['no-such-tag']);
  ok('an unknown boost tag leaves the sequence unchanged', JSON.stringify(unknown) === JSON.stringify(noOpt));

  // --- love-language form is honoured too --------------------------------
  const lovePool = [card('l1', [], 'touch'), card('l2', [], 'words')];
  const loveBoost = run(lovePool, ['touch']);
  ok('a boosted love language deals more often', count(loveBoost, 'l1') > count(run(lovePool, undefined), 'l1'));

  // --- record shape: ember:cascade:record keys are "category:choice" -----
  // mergeRecord writes fragment keys, so counts sum across choices before the
  // 2+ promotion bar. A category->count reader (the retired 080a6e5) returns
  // [] on every real record; these asserts pin the real shape.
  const loves = (rec) => g.cascadeBoostLoves(rec).sort().join(',');
  ok('splits sum across choices to promote', loves({ 'money:0': 1, 'money:1': 1 }) === 'gifts',
    loves({ 'money:0': 1, 'money:1': 1 }));
  ok('promoted anchors map to love languages', loves({ 'money:0': 2, 'play:1': 2, 'family:0': 1 }) === 'gifts,touch',
    loves({ 'money:0': 2, 'play:1': 2, 'family:0': 1 }));
  ok('one split is below the bar', loves({ 'play:0': 1 }) === '');
  ok('shared love language dedupes', loves({ 'family:0': 2, 'work:1': 3 }) === 'words',
    loves({ 'family:0': 2, 'work:1': 3 }));
  ok('absent/corrupt/unknown record is inert',
    loves(null) === '' && loves('junk') === '' && loves({ 'bogus:0': 9, 'money:0': 'x' }) === '');

  // --- wiring: START_NIGHT boost leans the first deal through the reducer -
  const REDUCER_ENTRY = path.join(OUT, 'reducer.mjs');
  await build({
    stdin: {
      contents: "export { reducer } from './src/lib/reducer.ts';\n" +
        "export { seedSeen, forgetRecent } from './src/lib/game.svelte.ts';\n",
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: REDUCER_ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  const r = await import(pathToFileURL(REDUCER_ENTRY).href + '?v=' + Date.now());
  const firstDeals = (boost, n = 200) => {
    let seed = 42;
    Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const out = [];
    for (let i = 0; i < n; i++) {
      if (r.forgetRecent) r.forgetRecent();
      r.seedSeen([]);
      const state = {
        screen: { type: 'setup' },
        night: {
          mode: 'custom', decks: [], cardId: null, count: 0, skips: 6, seen: [],
          loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: 'x', landing: false,
          tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'b', state: 'held' },
          gatedCard: null, heatCeiling: 10, seeds: [],
        },
        persisted: { names: { a: 'A', b: 'B' }, nights: [{}], retired: [], custom: lovePool },
        stageMode: false,
      };
      const next = r.reducer(state, {
        type: 'START_NIGHT', mode: 'custom', decks: [], heatCeiling: 10,
        safeword: 'x', seeds: [], seen: [], boost,
      });
      out.push(next.screen.card?.id ?? null);
    }
    Math.random = realRandom;
    return out;
  };
  const plainFirst = firstDeals(undefined);
  const boostedFirst = firstDeals(['touch']);
  ok('START_NIGHT boost leans the first deal', count(boostedFirst, 'l1') > count(plainFirst, 'l1'),
    `boost=${count(boostedFirst, 'l1')} plain=${count(plainFirst, 'l1')} of 200`);
  ok('START_NIGHT without boost still deals', plainFirst.every((id) => id === 'l1' || id === 'l2'));

  console.log(fails.length === 0 ? `\nCASCADE-BOOST PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
  process.exit(fails.length === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
