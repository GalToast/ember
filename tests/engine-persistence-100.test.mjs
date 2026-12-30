/**
 * Engine/persistence regressions from the 100-bug audit (2026-12-30):
 * #7 seed constraints/author, #14/#15 privacy import shapes/bounds,
 * #23 wheel deck-switch preload/resident guard, #24 END from a resumed
 * gate, #25 draw honours night.seen, #34/#75/#80 lifecycle/App wiring,
 * #70 gated card not burned, #71 landing bookkeeping, #72 phantom count,
 * #73 START_NIGHT stale inheritance, #74 planWrites mirrors, #76 typeRun,
 * #77 love balancing, #79 sanitizeNight economy caps.
 * Run: node tests/engine-persistence-100.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-engine100-test');
const ENTRY = path.join(OUT, 'bundle.mjs');
let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

const firstCard = { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'First.' };
function makeState(night = {}, screen = { type: 'play', card: firstCard, soft: false, landing: false }) {
  return {
    screen,
    night: {
      mode: 'mixup', decks: ['spark', 'closer'], cardId: firstCard.id, count: 1, skips: 6,
      seen: [firstCard.id], loveCounts: {}, drawIndex: 1, lastBombIndex: -99, safeword: '',
      gatedCard: null, gatedFrom: null, landing: false, tokens: { a: 3, b: 3 }, turn: 'b',
      release: { holder: 'b', state: 'held' }, heatCeiling: 6, adultConsent: false,
      strikeOut: [], seeds: [], ptp: false, ...night,
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [{ date: '2026-12-29', cards: 3, mode: 'mixup' }], retired: [], custom: [] },
    stageMode: false,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    stdin: {
      contents: [
        "export { reducer, loadAllDecks } from './src/lib/reducer.ts';",
        "export { planWrites } from './src/lib/engine/screen-adapter.ts';",
        "export { sanitizeNight, seedSeen, seenIds, forgetRecent, draw } from './src/lib/game.svelte.ts';",
        "export { parseImportPayload } from './src/lib/privacy-import.ts';",
      ].join('\n'),
      resolveDir: ROOT, sourcefile: 'entry.ts',
    },
    bundle: true, format: 'esm', platform: 'neutral', write: true, outfile: ENTRY,
    logLevel: 'silent', loader: { '.json': 'json' },
  });
  const m = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { reducer, planWrites, parseImportPayload } = m;

  // ---- #23: wheel switch onto non-resident decks must not switch (before loadAllDecks)
  {
    const wheel = { type: 'wheel', stage: 'landed', targetId: 'H05', landedId: 'H05', returnTo: { type: 'play', card: firstCard, soft: false, landing: false } };
    const s = makeState({ mode: 'mixup', decks: ['spark'], adultConsent: true, heatCeiling: 10 }, wheel);
    const next = reducer(s, { type: 'WHEEL_ACCEPT' });
    eq('#23 switch-decks onto unloaded decks keeps tonight decks', JSON.stringify(next.night.decks), JSON.stringify(['spark']));
    eq('#23 refused switch keeps mode', next.night.mode, 'mixup');
    const app = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
    ok('#23 App preloads wheel target decks before dispatch',
      app.includes('await loadDecks(decksForMode(nextMode))')
      && app.indexOf('await loadDecks(decksForMode(nextMode))') < app.indexOf("dispatch({ type: 'WHEEL_ACCEPT'"));
  }

  await m.loadAllDecks();
  m.forgetRecent(); m.seedSeen([]);

  // ---- #23 after preload the switch lands
  {
    const wheel = { type: 'wheel', stage: 'landed', targetId: 'H06', landedId: 'H06', returnTo: { type: 'play', card: firstCard, soft: false, landing: false } };
    const s = makeState({ mode: 'mixup', decks: ['spark'], adultConsent: true, heatCeiling: 10 }, wheel);
    const next = reducer(s, { type: 'WHEEL_ACCEPT' });
    eq('#23 double-down onto resident decks switches', JSON.stringify(next.night.decks), JSON.stringify(['slowburn', 'afterdark', 'curious']));
  }

  // ---- #7: seed respects ceiling/strike and never lands on its author
  {
    const seed = { who: 'a', wish: 'more anal play please', boundary: '' };
    // Card 3 would be a's turn (turn 'a' deals to a): author + ceiling 1 + strike.
    const blocked = makeState({
      drawIndex: 2, turn: 'a', count: 2, heatCeiling: 1, strikeOut: ['anal'], seeds: [seed],
    });
    const n1 = reducer(blocked, { type: 'NEXT' });
    ok('#7 seed does not preempt ceiling/strike/author', !n1.screen.card?.id.startsWith('seed-'), n1.screen.card?.id);
    ok('#7 blocked seed stays unplanted (deferred, not lost)', !n1.night.seeds[0].at);
    // Clean constraints, but card 3 is still the author's: defer to card 4 (b's).
    const clean = makeState({ drawIndex: 2, turn: 'a', count: 2, seeds: [{ who: 'a', wish: 'slow mornings', boundary: '' }] });
    const c3 = reducer(clean, { type: 'NEXT' });
    ok('#7 seed does not land on its author at card 3', !c3.screen.card?.id.startsWith('seed-'), c3.screen.card?.id);
    const c4 = reducer(c3, { type: 'NEXT' });
    ok('#7 seed arrives as the partner card at card 4', /^seed-a-4-[a-z0-9]+$/.test(c4.screen.card?.id ?? ''), c4.screen.card?.id);
    eq('#7 dealt seed is stamped', c4.night.seeds[0].at, 4);
  }

  // ---- #14/#15: privacy import shapes, enums, bounds
  {
    const bad = (data) => !parseImportPayload(JSON.stringify({ version: 1, data })).ok;
    ok('#14 wrong-shape ember.v1 rejected', bad({ 'ember.v1': '123' }));
    ok('#14 wrong-shape ember.night rejected', bad({ 'ember.night': '"x"' }));
    ok('#14 garbage ember.secure rejected', bad({ 'ember.secure': 'yes' }));
    ok('#14 garbage ember.muted rejected', bad({ 'ember.muted': 'loud' }));
    ok('#14 empty data rejected', bad({}));
    ok('#14 seen of non-strings rejected', bad({ 'ember.seen.v1': '[1,2]' }));
    ok('#14 v1 with non-array nights rejected', bad({ 'ember.v1': '{"nights":{}}' }));
    const good = parseImportPayload(JSON.stringify({ version: 1, data: {
      'ember.v1': '{"names":{"a":"A","b":"B"},"nights":[],"retired":[]}',
      'ember.secure': '1', 'ember.muted': '0', 'ember.coach.economy.v1': '1',
      'ember.towerasync.ABCD': '{"v":1,"moves":[]}', 'ember.book': '[]',
      'ember.loopback.rooms.v1': '[]',
    } }));
    ok('#14 well-shaped export still imports', good.ok, JSON.stringify(good));
    const many = {};
    for (let i = 0; i < 20000; i++) many[`ember.coach.g${i}.v1`] = '1';
    ok('#15 20k coach keys rejected', bad(many));
    ok('#15 giant key rejected', bad({ [`ember.coach.${'x'.repeat(500000)}.v1`]: '1' }));
    ok('#15 junk coach suffix rejected', bad({ 'ember.coach.whatever': '1' }));
    ok('#15 junk tower suffix rejected', bad({ 'ember.towerasync.!!!!': '{"v":1,"moves":[]}' }));
  }

  // ---- #70: gated card is not burned into seen/recent before the decision
  {
    m.forgetRecent(); m.seedSeen([]);
    const s = makeState({ mode: 'extreme', decks: ['extreme'], heatCeiling: 10, safeword: '' });
    const held = reducer(s, { type: 'NEXT' });
    ok('#70 level>=7 draw is held', !!held.night.gatedCard);
    const gatedId = held.night.gatedCard.id;
    ok('#70 held card not in module seen', !m.seenIds().includes(gatedId));
    ok('#70 held card not in persisted recent', !(mem.get('ember.seen.v1') || '').includes(gatedId));
    const under = reducer(held, { type: 'GATE_STAY_UNDER' });
    ok('#70 stay-under leaves held card unburned', !m.seenIds().includes(gatedId) && !under.night.seen.includes(gatedId));
    const released = reducer(held, { type: 'SET_SAFEWORD', word: 'amber' });
    ok('#70 release marks the card seen at deal time', m.seenIds().includes(gatedId) && released.night.seen.includes(gatedId));
  }

  // ---- #24: END from a gate sitting over setup works
  {
    const gated = { id: 'extreme-001', deck: 'extreme', type: 'dare', level: 8, text: 'Held.' };
    const s = makeState({ gatedCard: gated, gatedFrom: 'play', count: 1, cardId: null }, { type: 'setup' });
    const ended = reducer(s, { type: 'END' });
    ok('#24 END from resumed gate leaves setup', ended.screen.type !== 'setup', ended.screen.type);
    eq('#24 END clears the hold', ended.night.gatedCard ?? null, null);
    const lifecycle = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
    ok('#24 resume lands gated first card on play screen',
      lifecycle.includes("if (n.gatedCard && n.gatedFrom !== 'ptp')") && lifecycle.includes("host.screen = 'play';"));
  }

  // ---- #25: draw honours night.seen without seedSeen; seedSeen does not flood recent
  {
    const spark = JSON.parse(await readFile(path.join(ROOT, 'content/decks/spark.json'), 'utf8'));
    const cards = spark.cards ?? spark;
    const remaining = cards.find((c) => c.level <= 6 && !c.bomb);
    const seenAllBut = cards.filter((c) => c.id !== remaining.id).map((c) => c.id);
    m.forgetRecent(); m.seedSeen([]);
    const ns = { ...makeState().night, seen: seenAllBut, loveCounts: {}, drawIndex: 5, typeRun: 0, lastType: undefined };
    const drawn = m.draw('chill', ['spark'], [], ns, undefined, []);
    eq('#25 draw excludes night.seen even without seedSeen', drawn?.id, remaining.id);
    m.forgetRecent();
    m.seedSeen(cards.map((c) => c.id));
    ok('#25 seedSeen does not write the recent window', !mem.has('ember.seen.v1'));
  }

  // ---- #71/#72: landing bookkeeping, ceiling, phantom count
  {
    const s = makeState({ count: 3, drawIndex: 3 });
    const landed = reducer(s, { type: 'END' });
    ok('#71 END deals warm landing', landed.screen.type === 'play' && landed.screen.landing === true);
    eq('#71 landing counts itself', landed.night.count, 4);
    eq('#71 landing cardId is the landing card', landed.night.cardId, landed.screen.card.id);
    ok('#71 landing card is in seen', landed.night.seen.includes(landed.screen.card.id));
    const keeper = reducer(landed, { type: 'KEEPER_PICK', cardId: landed.screen.card.id });
    eq('#71 keeper pick on landing card works', keeper.night.keeper, landed.screen.card.id);
    const low = reducer(makeState({ heatCeiling: 1, count: 3 }), { type: 'END' });
    ok('#71 ceiling-1 landing stays level<=1 (or celebrates)',
      low.screen.type === 'celebrate' || low.screen.card.level <= 1, `${low.screen.type} lvl=${low.screen.card?.level}`);
    // Exhaustion: no decks at all, already on the landing -> celebrate, no phantom.
    const dry = makeState({ decks: [], count: 5, landing: true },
      { type: 'play', card: firstCard, soft: false, landing: true, keepPlaying: false });
    const done = reducer(dry, { type: 'KEEP_PLAYING' });
    eq('#72 exhaustion celebrates without phantom count', done.screen.type === 'celebrate' ? done.screen.cards : -1, 5);
    const dryNext = makeState({ decks: [], count: 5, landing: true },
      { type: 'play', card: firstCard, soft: false, landing: false });
    const done2 = reducer(dryNext, { type: 'NEXT' });
    eq('#72 NEXT exhaustion does not log a phantom card', done2.screen.type === 'celebrate' ? done2.screen.cards : -1, 5);
  }

  // ---- #73: partial START_NIGHT inherits nothing consent-shaped
  {
    const stale = makeState({
      mode: 'extreme', decks: ['extreme'], cardId: 'extreme-001', count: 9, heatCeiling: 10,
      adultConsent: true, safeword: 'old', strikeOut: ['anal'],
      seeds: [{ who: 'a', wish: 'old wish', boundary: '' }],
    }, { type: 'setup' });
    const started = reducer(stale, { type: 'START_NIGHT', mode: 'chill' });
    eq('#73 partial payload decks follow the new mode', JSON.stringify(started.night.decks), JSON.stringify(['spark', 'closer']));
    eq('#73 ceiling resets to default', started.night.heatCeiling, 6);
    eq('#73 consent does not inherit', started.night.adultConsent, false);
    eq('#73 safeword does not inherit', started.night.safeword, '');
    eq('#73 strike-outs do not inherit', JSON.stringify(started.night.strikeOut), '[]');
    eq('#73 seeds do not inherit', JSON.stringify(started.night.seeds), '[]');
    ok('#73 first card is not the stale extreme card', started.night.cardId !== 'extreme-001' && started.screen.card.level <= 6);
    const silent = reducer(stale, { type: 'START_NIGHT', silent: true, seeds: [] });
    eq('#73 silent reset clears stale cardId', silent.night.cardId, null);
    eq('#73 silent reset clears consent', silent.night.adultConsent, false);
  }

  // ---- #74: planWrites mirrors mode/decks (incl. empty)/ptp
  {
    const prev = makeState();
    const next = { ...prev, night: { ...prev.night, mode: 'heat', decks: [], ptp: true } };
    const plan = planWrites(next, prev, { cardId: firstCard.id, mode: 'mixup', heatCeiling: 6, decks: ['spark'] });
    eq('#74 plan mirrors mode local', plan.mode, 'heat');
    eq('#74 plan mirrors empty decks local', JSON.stringify(plan.decks), '[]');
    eq('#74 plan.night carries mode', plan.night?.mode, 'heat');
    eq('#74 plan.night carries empty decks', JSON.stringify(plan.night?.decks), '[]');
    eq('#74 plan.night carries ptp', plan.night?.ptp, true);
  }

  // ---- #76: typeRun counts each dealt card once
  {
    const s = makeState({ drawIndex: 0, count: 0, seen: [], lastType: undefined, typeRun: undefined }, { type: 'setup' });
    const first = reducer(s, { type: 'START_NIGHT', mode: 'chill', decks: ['spark', 'closer'], heatCeiling: 6, adultConsent: false, safeword: '', strikeOut: [], seeds: [], seen: [] });
    eq('#76 first card typeRun is 1', first.night.typeRun, 1);
    const second = reducer(first, { type: 'NEXT' });
    eq('#76 second card typeRun is 1 or 2, never double-counted',
      second.night.typeRun, second.screen.card.type === first.screen.card.type ? 2 : 1);
  }

  // ---- #77: love balancing serves the absent language, not the served one
  {
    m.forgetRecent(); m.seedSeen([]);
    const custom = ['words', 'time', 'touch', 'service', 'gifts'].map((love, i) => ({
      id: `custom-${i}`, deck: 'custom', type: 'truth', level: 1, text: `card ${love}`, love,
    }));
    const ns = { ...makeState().night, seen: [], loveCounts: { words: 1 }, drawIndex: 1, typeRun: 0, lastType: undefined };
    const realRandom = Math.random;
    Math.random = () => 0.4; // inside the balancing half
    try {
      const drawn = m.draw('chill', [], [], ns, undefined, custom);
      ok('#77 balancing prefers an unserved language over words:1', drawn && drawn.love !== 'words', drawn?.love);
    } finally { Math.random = realRandom; }
  }

  // ---- #79: sanitizeNight economy caps
  {
    const n = m.sanitizeNight({
      mode: 'mixup', decks: ['spark'], cardId: 'spark-001', count: 5, skips: 99999,
      seen: ['spark-001'], drawIndex: 5, lastBombIndex: 100000, safeword: '',
      keeper: 'spark-999', awardsDealt: 99, tokens: { a: 99, b: 99 }, turn: 'a',
      loveCounts: { words: 9999 },
    });
    eq('#79 skips capped at 6', n.skips, 6);
    eq('#79 tokens capped at 3', JSON.stringify(n.tokens), JSON.stringify({ a: 3, b: 3 }));
    eq('#79 unseen keeper dropped', n.keeper, null);
    eq('#79 lastBombIndex capped at drawIndex', n.lastBombIndex, 5);
    eq('#79 awards capped at 2', n.awardsDealt, 2);
    ok('#79 loveCounts capped by cards dealt', n.loveCounts.words <= 5, String(n.loveCounts.words));
  }

  // ---- #34/#75/#80: lifecycle/App wiring (source contracts, as elsewhere)
  {
    const lifecycle = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
    const begin = lifecycle.slice(lifecycle.indexOf('function begin('), lifecycle.indexOf('// ---- pass-the-phone flow ----'));
    ok('#34 seeds cleared only after dispatch + stored-night verify',
      begin.indexOf("type: 'START_NIGHT'") < begin.indexOf('clearSeeds()')
      && begin.includes("localStorage.getItem('ember.night')"));
    ok('#80 end() has an in-flight guard', lifecycle.includes('if (st.ending) return;'));
    ok('#80 handoffDone only deals from the handoff screen',
      lifecycle.includes("if (host.screen !== 'handoff') return;"));
    const app = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
    const restore = app.slice(app.indexOf('function restoreData()'), app.indexOf('// ---- the naughty wheel'));
    ok('#75 restoreData defaults optional night fields before assign',
      restore.includes('gatedCard: null') && restore.includes('seeds: []') && restore.includes('adultConsent: false'));
    ok('#74 persistNight keeps reducer cardId in PTP',
      app.includes('(night.gatedCard || lifecycle.state.ptp)'));
  }

  console.log(`\nengine-persistence-100: ${pass} passed, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
