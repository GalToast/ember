/**
 * seeds-lib.test.mjs — unit coverage for src/lib/seeds.ts (task 478 coverage-floor work
 * item: block coverage 81.8% < 83.1% floor; seeds.ts was 2/10 blocks covered).
 * Bundles seeds.ts with esbuild against a functional localStorage stub and exercises
 * every branch: load filters/fallbacks, save empty/non-empty/throwing, clear/throwing,
 * dueSeed timing, seedToCard shape, seedCardById resume rebuild, plantedLine attribution.
 * Run: node tests/seeds-lib.test.mjs
 */

let pass = 0;
const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
};

const mode = { setThrows: false, removeThrows: false };
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { if (mode.setThrows) throw new Error('quota'); store.set(k, String(v)); },
  removeItem: (k) => { if (mode.removeThrows) throw new Error('denied'); store.delete(k); },
};

async function main() {
  // Import the ORIGINAL src modules (not an esbuild bundle) so V8 coverage attributes
  // blocks to src/lib/seeds.ts and src/lib/themes.ts. The runner passes
  // --experimental-strip-types; manual runs need it too.
  const seeds = await import('../src/lib/seeds.ts');
  const themes = await import('../src/lib/themes.ts');

  // loadSeeds
  ok('loadSeeds empty store -> []', seeds.loadSeeds().length === 0);
  store.set('ember.seeds', 'not json');
  ok('loadSeeds garbage JSON -> []', seeds.loadSeeds().length === 0);
  store.set('ember.seeds', JSON.stringify({ who: 'a' }));
  ok('loadSeeds non-array -> []', seeds.loadSeeds().length === 0);
  store.set('ember.seeds', JSON.stringify([
    { who: 'a', wish: '  more dawn walks  ', boundary: ' no phones ' },
    { who: 'x', wish: 'bad who' },
    { who: 'b', wish: '   ' },
    null,
    { who: 'b', wish: 'slower kisses' },
  ]));
  const loaded = seeds.loadSeeds();
  ok('loadSeeds filters bad entries + trims', loaded.length === 2 && loaded[0].who === 'a' && loaded[0].wish === 'more dawn walks' && loaded[0].boundary === 'no phones' && loaded[1].wish === 'slower kisses', JSON.stringify(loaded));

  // saveSeeds
  seeds.saveSeeds(loaded);
  ok('saveSeeds non-empty writes', (store.get('ember.seeds') || '').includes('dawn walks'));
  seeds.saveSeeds([]);
  ok('saveSeeds empty removes key', !store.has('ember.seeds'));
  mode.setThrows = true;
  seeds.saveSeeds([{ who: 'a', wish: 'w', boundary: '' }]);
  mode.setThrows = false;
  ok('saveSeeds throwing storage does not throw', true);
  mode.removeThrows = true;
  seeds.clearSeeds();
  mode.removeThrows = false;
  ok('clearSeeds throwing storage does not throw', true);

  // dueSeed
  const s2 = [{ who: 'a', wish: 'w1', boundary: '' }, { who: 'b', wish: 'w2', boundary: '' }];
  ok('dueSeed undefined seeds -> undefined', seeds.dueSeed(undefined, 3) === undefined);
  // c87ecf6 (12-30, #7 deferral): dueSeed is plant-first — an unplanted seed's slot is the EARLIEST it may arrive, not the only card. Two unplanted seeds both sit at SEED_AT[0]=3, so card 4 is still due.
  ok('dueSeed off-card (card 4, seed deferred from 3) -> still due', seeds.dueSeed(s2, 4)?.who === 'a');
  ok('dueSeed card 3 -> first un-at', seeds.dueSeed(s2, 3)?.who === 'a');
  const marked = s2.map((s) => ({ ...s, at: 3 }));
  ok('dueSeed all dealt -> undefined', seeds.dueSeed(marked, 3) === undefined);
  ok('dueSeed card 7 -> next un-at', seeds.dueSeed(s2, 7)?.who === 'a');

  // seedToCard
  const card = seeds.seedToCard({ who: 'b', wish: 'slow mornings', boundary: '' }, 7);
  // fix200 #69: the id carries a hash of the wish (seed-<who>-<slot>-<hash>) so retiring one seed card no longer retires every future wish in the same slot.
  ok('seedToCard id/shape/no-author-badge', /^seed-b-7-[0-9a-z]+$/.test(card.id) && card.deck === 'custom' && card.text.includes('slow mornings') && !/b wrote/i.test(card.text), JSON.stringify(card).slice(0, 120));

  // seedCardById
  ok('seedCardById null id -> null', seeds.seedCardById(null, s2) === null);
  ok('seedCardById no seeds -> null', seeds.seedCardById('seed-a-3', undefined) === null);
  const dealt = [{ who: 'a', wish: 'w', boundary: '', at: 3, cardId: 'seed-a-3' }];
  ok('seedCardById by cardId', !!seeds.seedCardById('seed-a-3', dealt)?.text.includes('w'));
  const byAt = [{ who: 'a', wish: 'w', boundary: '', at: 3 }];
  ok('seedCardById by at', !!seeds.seedCardById('seed-a-3', byAt)?.text.includes('w'));
  ok('seedCardById no match -> null', seeds.seedCardById('seed-z-9', dealt) === null);

  // plantedLine
  ok('plantedLine a', seeds.plantedLine({ who: 'a', wish: '', boundary: '' }, { a: 'Fred', b: 'Chris' }) === 'Fred');
  ok('plantedLine b', seeds.plantedLine({ who: 'b', wish: '', boundary: '' }, { a: 'Fred', b: 'Chris' }) === 'Chris');
  ok('plantedLine fallback', seeds.plantedLine({ who: 'a', wish: '', boundary: '' }, { a: '', b: '' }) === 'They');

  // ---- themes.ts (coverage-floor item) ----
  ok('sanitizeNames non-object -> {}', Object.keys(themes.sanitizeNames(null)).length === 0 && Object.keys(themes.sanitizeNames('x')).length === 0);
  const san = themes.sanitizeNames({ money: { split: -3, agreed: 2 }, play: { split: 'x', agreed: 1 }, work: { split: 1, agreed: 1 } });
  ok('sanitizeNames clamps + filters', san.money.split === 0 && san.money.agreed === 2 && san.play === undefined && san.work.split === 1, JSON.stringify(san));
  ok('loadThemes empty store -> {}', Object.keys(themes.loadThemes()).length === 0);
  store.set('ember.themes', '{bad json');
  ok('loadThemes garbage -> {}', Object.keys(themes.loadThemes()).length === 0);
  const run = { split: { money: 2, family: 0 }, agreed: { money: 1, time: 1 } };
  const rec = themes.recordRun({}, run);
  ok('recordRun accumulates + skips zeros', rec.money.split === 2 && rec.money.agreed === 1 && rec.family === undefined && rec.time.agreed === 1, JSON.stringify(rec));
  const rec2 = themes.recordRun(rec, run);
  ok('recordRun folds again', rec2.money.split === 4 && rec2.money.agreed === 2);
  themes.saveThemes(rec2);
  ok('saveThemes writes sanitized', (store.get('ember.themes') || '').includes('money'));
  mode.setThrows = true;
  themes.saveThemes(rec2);
  mode.setThrows = false;
  ok('saveThemes throwing storage does not throw', true);
  const lines = themes.themeLines({ money: { split: 3, agreed: 1 }, family: { split: 1, agreed: 3 }, time: { split: 2, agreed: 2 }, mess: { split: 0, agreed: 0 } });
  ok('themeLines split>agreed', lines.some((l) => /split more than you agreed on money \(3 of 4\)/.test(l)), lines.join(' | '));
  ok('themeLines agreed>split', lines.some((l) => /agreed more than you split on family \(3 of 4\)/.test(l)));
  ok('themeLines even', lines.some((l) => /evenly on time \(2 of 4\)/.test(l)));
  ok('themeLines skips zero', !lines.some((l) => /mess/.test(l)));
  themes.clearThemes();
  ok('clearThemes removes', !store.has('ember.themes'));
  mode.removeThrows = true;
  themes.clearThemes();
  mode.removeThrows = false;
  ok('clearThemes throwing storage does not throw', true);
  const fin = themes.recordFinishedRun(run);
  ok('recordFinishedRun persists', fin.money.split === 2 && (store.get('ember.themes') || '').includes('money'));

  console.log(`\n${fails.length ? 'SEEDS+THEMES LIB FAIL (' + fails.length + ')' : 'SEEDS+THEMES LIB PASS'} (${pass} ok)`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });