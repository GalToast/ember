/**
 * Ember engine tests — bundle src/lib/game.svelte.ts with esbuild (already a
 * dependency) then assert the persistent-night and draw invariants.
 * Run: node tests/game.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const REG = JSON.parse(readFileSync(new URL('../docs/counts-registry.json', import.meta.url), 'utf8'));
const REG_TOTAL = REG.decks.total;
const REG_EXTREME = REG.decks.byDeck.extreme.cards;
const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle');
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

  // Reactive registry (#24): loadDeck must publish to decksStore (the reactive
  // source components subscribe to) AND keep the plain DECKS mirror identical
  // for synchronous draw() reads. Before this, components keyed deriveds off
  // hand-bumped counters (decksLoaded / version / decksReady proxies).
  ok('decksStore exported with subscribe', typeof g.decksStore?.subscribe === 'function');
  if (typeof g.decksStore?.subscribe === 'function') {
    const seen = [];
    const unsub = g.decksStore.subscribe((v) => seen.push(v));
    await g.loadDeck('spark');
    const snap = seen[seen.length - 1];
    ok('decksStore publishes spark on loadDeck', !!snap?.spark && snap.spark.cards.length > 0);
    ok('decksStore subscriber was notified', seen.length >= 2, `notifications=${seen.length}`);
    ok('DECKS mirror identical to store snapshot', g.DECKS.spark === snap?.spark);
    unsub();
  }

  await g.loadAllDecks(); // slice B: decks are lazy-loaded now

  // F1 updated 2026-11-28: the extreme deck landed under owner ruling A (board 1794520594375), so the
  // library is seven decks / 1400 cards. The old 6/800 was true until tonight.
  // F1 updated 2026-12-04: the mindfuck deck landed under owner ruling (board 5678, "its own 260-char
  // cap - ingest proceeds"; the 400 were their OWN deck, not an inferno expansion — see 5725), so the
  // library is eight decks / 1820 cards (600 extreme + 20 EXN truths). Updated to the new truth rather than loosened, and the new
  // deck is asserted explicitly, exactly as the extreme precedent did.
  // ---- F1: eight decks, 1820 cards, no duplicate card ids ----
  const ids = Object.keys(g.DECKS);
  eq('eight decks', ids.length, 8);
  let total = 0;
  const seenIds = new Set();
  for (const id of ids) {
    const cards = g.DECKS[id].cards;
    total += cards.length;
    for (const c of cards) {
      ok(`deck ${id} card ${c.id} has unique id`, !seenIds.has(c.id), c.id);
      seenIds.add(c.id);
    }
  }
  eq('registry total cards', total, REG_TOTAL);
  eq('extreme deck matches registry', g.DECKS.extreme?.cards.length, REG_EXTREME);
  ok('extreme cards are prefixed', g.DECKS.extreme.cards.every((c) => c.id.startsWith('extreme-')));
  eq('mindfuck deck is 400 cards', g.DECKS.mindfuck?.cards.length, 400);
  ok('mindfuck cards are prefixed', g.DECKS.mindfuck.cards.every((c) => c.id.startsWith('mindfuck-')));
  ok('mindfuck cards are heat 8-10', g.DECKS.mindfuck.cards.every((c) => c.level >= 8 && c.level <= 10));

  // ---- F2: mode → deck membership matches the fixed bundles ----
  eq('chill = spark+closer', g.decksFor('chill').join(','), 'spark,closer');
  eq('heat = slowburn,afterdark,curious', g.decksFor('heat').join(','), 'slowburn,afterdark,curious');
  eq('mixup = everything but inferno', g.decksFor('mixup').join(','), 'spark,closer,slowburn,afterdark,curious');
  eq('inferno = inferno only', g.decksFor('inferno').join(','), 'inferno');
  eq('extreme = extreme only', g.decksFor('extreme').join(','), 'extreme');
  eq('mindfuck = mindfuck only', g.decksFor('mindfuck').join(','), 'mindfuck');
  ok('mixup does not pick up extreme', !g.decksFor('mixup').includes('extreme'));
  ok('mixup does not pick up mindfuck', !g.decksFor('mixup').includes('mindfuck'));
  // ONE AUTHORITY: the reducer's mapping must never disagree with the screen's (this is the bug the
  // seven-site gate caught — decksForMode used to re-derive from ALL_DECKS.filter).
  const vibes = ['chill', 'heat', 'mixup', 'inferno', 'extreme', 'mindfuck'];
  eq('decksForMode agrees with decksFor for every vibe',
    vibes.map((m) => `${m}:${g.decksForMode(m).join('+')}`).join('|'),
    vibes.map((m) => `${m}:${g.decksFor(m).join('+')}`).join('|'));

  // ---- F3: draw excludes retired cards, never returns null while pool remains ----
  const allIds = [...seenIds];
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent(); // cross-night window (seen-memory): within-night suites start clean
  const retiredTwo = allIds.slice(0, 2);
  const drawn = new Set();
  for (let i = 0; i < 120; i++) {
    const ns = { mode: 'mixup', decks: g.decksFor('mixup'), cardId: null, count: 0, skips: 6, seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '', landing: false };
    const c = g.draw('mixup', g.decksFor('mixup'), retiredTwo, ns);
    ok('draw non-null with pool left', c !== null);
    if (!c) break;
    ok('draw respects retirement', !retiredTwo.includes(c.id), c.id);
    drawn.add(c.id);
  }
  ok('draw covers a wide swath of the pool', drawn.size > 100, `${drawn.size} unique in 120 draws`);

  // ---- F4: bomb pacing — never two bombs within 3 draws ----
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  let paced = true;
  for (let i = 0; i < 400; i++) {
    const ns = { mode: 'mixup', decks: g.decksFor('mixup'), cardId: null, count: 0, skips: 6, seen: [], loveCounts: {}, drawIndex: i, lastBombIndex: -99, safeword: '', landing: false };
    const c = g.draw('mixup', g.decksFor('mixup'), [], ns);
    if (!c) break;
    if (c.bomb) {
      if (i - ns.lastBombIndex < 3) { paced = false; break; }
      ns.lastBombIndex = i;
    }
  }
  ok('bomb gap >= 3 draws across 400 draws', paced);

  // ---- F5: THE REGRESSION — seedSeen(seen) must make those cards non-drawable ----
  g.seedSeen([]);
  if (g.forgetRecent) g.forgetRecent();
  g.seedSeen(['spark-001', 'spark-002', 'spark-003']);
  const sparkIds = new Set(g.DECKS.spark.cards.map((c) => c.id));
  const eliminated = ['spark-001', 'spark-002', 'spark-003'];
  let reused = null;
  for (let i = 0; i < 40; i++) {
    const ns = { mode: 'mixup', decks: g.decksFor('mixup'), cardId: null, count: 0, skips: 6, seen: [], loveCounts: {}, drawIndex: i, lastBombIndex: -99, safeword: '', landing: false };
    // isolate to spark so the seeded IDs are actually in the eligible pool
    const c = g.draw('mixup', ['spark'], [], ns);
    if (!c) break;
    if (sparkIds.has(c.id) && eliminated.includes(c.id)) { reused = c.id; break; }
  }
  ok('resume seeding removes already-served cards', reused === null, reused || '');

  // ---- F6: save/load round-trip through localStorage ----
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const names = { a: 'Fred', b: 'Christen' };
  const nights = [{ date: '2026-11-07', cards: 12, mode: 'heat' }];
  g.save({ names, nights, retired: ['spark-001'] });
  const back = g.load();
  eq('persisted names round-trip', back.names.a, 'Fred');
  eq('persisted nights round-trip', back.nights[0].cards, 12);
  eq('persisted retired round-trip', back.retired[0], 'spark-001');

  const live = { mode: 'heat', decks: ['slowburn'], cardId: 'slowburn-003', count: 4, skips: 3, seen: ['slowburn-001'], loveCounts: { words: 2 }, drawIndex: 4, lastBombIndex: -99, safeword: 'red', landing: false, cardId2: undefined };
  g.saveNight(live);
  const restored = g.loadNight();
  eq('live night restores card id', restored.cardId, 'slowburn-003');
  eq('live night restores seen list', restored.seen[0], 'slowburn-001');

  g.clearNight();
  eq('clearNight drops the resume offer', g.loadNight(), null);

  // ---- F7: token economy defaults + round-trip ----
  const withTokens = { ...live, tokens: { a: 2, b: 1 }, turn: 'b' };
  g.saveNight(withTokens);
  const rt = g.loadNight();
  ok('token state round-trips', rt && rt.tokens && rt.tokens.a === 2 && rt.tokens.b === 1 && rt.turn === 'b');
  const fresh = { mode: 'heat', decks: ['slowburn'], cardId: 'slowburn-003', count: 2, skips: 3, seen: ['slowburn-001'] };
  g.saveNight(fresh);
  const defaulted = g.loadNight();
  ok('token state defaults 3/3 + turn a when absent', defaulted && defaulted.tokens && defaulted.tokens.a === 3 && defaulted.tokens.b === 3 && defaulted.turn === 'a');

  // ---- F8: degraded storage must not throw ----
  globalThis.localStorage = {
    getItem: () => '{broken json',
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('denied'); },
  };
  eq('corrupt store degrades to fresh', g.load().names.a, '');
  eq('corrupt live store degrades to null', g.loadNight(), null);
  let threw = false;
  try { g.save({ names, nights, retired: [] }); g.saveNight(live); g.clearNight(); } catch { threw = true; }
  ok('quota/private-mode writes never throw', !threw);
  // #19 follow-through: those swallowed failures now flag storageHealth so
  // Privacy can warn; the next successful write clears it.
  const { get } = await import('svelte/store');
  ok('failed write flags storageHealth', get(g.storageHealth).failed === true);
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.save({ names, nights, retired: [] });
  // 100-bug #98: ember.v1 recovering must not clear ember.night's failure.
  ok('#98 unrelated success does not clear night failure', get(g.storageHealth).failed === true
    && get(g.storageHealth).keys.includes('ember.night'), JSON.stringify(get(g.storageHealth)));
  g.saveNight(live);
  // ember.seen.v1 failed earlier (no storage at first draw) and has not
  // succeeded since — keyed health correctly keeps flagging it (#98).
  ok('#98 only the still-failing key remains', JSON.stringify(get(g.storageHealth).keys) === '["ember.seen.v1"]',
    JSON.stringify(get(g.storageHealth)));
  g.noteStorageWrite(true, 'ember.seen.v1');
  ok('successful write clears storageHealth', get(g.storageHealth).failed === false, JSON.stringify(get(g.storageHealth)));
  // 100-bug #33: saveCustom reports whether the write landed.
  ok('#33 saveCustom returns true on landed write', g.saveCustom([]) === true);
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  ok('#33 saveCustom returns false on quota', g.saveCustom([]) === false);
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.saveCustom([]);
  // 100-bug #93: Infinity theme counts must not NaN the draw weight.
  const w = g.themeWeight({ category: 'money' }, { money: { split: Infinity, agreed: Infinity } });
  ok('#93 themeWeight finite for Infinity counts', Number.isFinite(w) && w === 1, String(w));
  g.noteStorageWrite(false);
  ok('noteStorageWrite(false) flags failed', get(g.storageHealth).failed === true);
  g.noteStorageWrite(true);

    // Night-arc A: computeOutcomesTop carries the night's measured skips/softens into the book.
  ok('computeOutcomesTop undefined on undefined', g.computeOutcomesTop(undefined) === undefined);
  ok('computeOutcomesTop undefined when nothing recorded', g.computeOutcomesTop({ x1: { skipped: 0, softened: 0 } }) === undefined);
  const ot = g.computeOutcomesTop({ x1: { skipped: 3, softened: 1 }, x2: { skipped: 1, softened: 4 }, x3: { skipped: 2, softened: 0 } });
  ok('computeOutcomesTop skipped sorted desc top3', ot !== undefined && ot.skipped.map((e) => e.id).join(',') === 'x1,x3,x2');
  ok('computeOutcomesTop softened sorted desc', ot !== undefined && ot.softened[0].id === 'x2' && ot.softened[0].count === 4);

console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });