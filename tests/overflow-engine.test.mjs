/**
 * Overflow engine/persistence regressions (audits 2026-12-30, overflow
 * sections): PTP reload burn, load()/sanitize trust, keyboard Next/Skip on
 * the landing + skips -1, keeper >8 finale vanish, custom-id rewrite
 * collision, seed boundary render, silent first-night bypass, resumed
 * timer clamp, finishNight save atomicity, GAME_AWARD exhaustion stamp
 * (already fixed — pinned), draw deckWeight memo, stale Resume on
 * gate-abandon.
 * Run: node tests/overflow-engine.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-overflow-engine-test');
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
const failKeys = new Set();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { if (failKeys.has(k)) throw new Error('quota'); mem.set(k, String(v)); },
  removeItem: (k) => mem.delete(k),
};

const firstCard = { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'First.' };
function makeState(night = {}, screen = { type: 'play', card: firstCard, soft: false, landing: false }, persisted = {}) {
  return {
    screen,
    night: {
      mode: 'mixup', decks: ['spark', 'closer'], cardId: firstCard.id, count: 1, skips: 6,
      seen: [firstCard.id], loveCounts: {}, drawIndex: 1, lastBombIndex: -99, safeword: '',
      gatedCard: null, gatedFrom: null, landing: false, tokens: { a: 3, b: 3 }, turn: 'b',
      release: { holder: 'b', state: 'held' }, heatCeiling: 6, adultConsent: false,
      strikeOut: [], seeds: [], ptp: false, ...night,
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [{ date: '2026-12-29', cards: 3, mode: 'mixup' }], retired: [], custom: [], ...persisted },
    stageMode: false,
  };
}
const baseNight = {
  mode: 'mixup', decks: ['spark'], cardId: 'spark-001', count: 1, skips: 6,
  seen: ['spark-001'], loveCounts: {}, drawIndex: 1, lastBombIndex: -99,
  safeword: '', landing: false, tokens: { a: 3, b: 3 }, turn: 'a', heatCeiling: 6,
};

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    stdin: {
      contents: [
        "export { reducer, loadAllDecks } from './src/lib/reducer.ts';",
        "export { sanitizeNight, sanitizeCustomCards, load, DECKS, seedSeen, forgetRecent } from './src/lib/game.svelte.ts';",
        "export { keptRow } from './src/lib/recap.ts';",
      ].join('\n'),
      resolveDir: ROOT, sourcefile: 'entry.ts',
    },
    bundle: true, format: 'esm', platform: 'neutral', write: true, outfile: ENTRY,
    logLevel: 'silent', loader: { '.json': 'json' },
  });
  const m = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { reducer, sanitizeNight, sanitizeCustomCards, load, keptRow } = m;
  await m.loadAllDecks();
  m.forgetRecent();

  // ---- sanitize: count / safeword / timer / keeper
  {
    const n = sanitizeNight({ ...baseNight, count: 100000, drawIndex: 100000, safeword: '   ', timeRemaining: 3599.7, keeper: 'evil' });
    eq('count 100000 capped', n.count, 10000);
    eq('whitespace safeword is no safeword', n.safeword, '');
    eq('timeRemaining 3599.7 clamped+whole', n.timeRemaining, 1500);
    eq('forged keeper outside namespaces dropped', n.keeper, null);
    const n2 = sanitizeNight({ ...baseNight, timeRemaining: 12.9, keeper: 'spark-999' });
    eq('fractional timer floored', n2.timeRemaining, 12);
    eq('unseen keeper dropped', n2.keeper, null);
    const n3 = sanitizeNight({ ...baseNight, keeper: 'spark-001', safeword: '  red  ' });
    eq('seen keeper kept', n3.keeper, 'spark-001');
    eq('safeword trimmed', n3.safeword, 'red');
  }

  // ---- load(): malformed nights + retired 5000x
  {
    mem.set('ember.v1', JSON.stringify({
      names: { a: 'A'.repeat(200), b: 42 },
      nights: [
        { date: '2026-12-01', cards: 5, mode: 'chill', loves: { words: 99, bogus: 3 }, tokensSpent: { a: 99, b: 1 }, keeper: 'evil' },
        { cards: 'lots', mode: 'nope' },
        'garbage', null, 7,
        { date: '2026-12-02', cards: -4, mode: 'bogus' },
      ],
      retired: [...Array(5000).fill('spark-001'), 'evil', 'closer-002', 42],
    }));
    const p = load();
    eq('malformed nights dropped, valid kept', p.nights.length, 2);
    eq('night loves capped to cards, bogus kind dropped', p.nights[0].loves.words, 5);
    eq('tokensSpent capped at 3', p.nights[0].tokensSpent.a, 3);
    eq('forged log keeper dropped', p.nights[0].keeper, null);
    eq('bogus mode repaired', p.nights[1].mode, 'mixup');
    eq('retired deduped + namespace-filtered', JSON.stringify(p.retired), JSON.stringify(['spark-001', 'closer-002']));
    eq('name capped', p.names.a.length, 60);
    mem.delete('ember.v1');
  }

  // ---- custom-id rewrite collision keeps both cards
  {
    const cards = sanitizeCustomCards([
      { id: 'x', deck: 'custom', type: 'truth', level: 3, text: 'One card here.' },
      { id: 'custom-x', deck: 'custom', type: 'truth', level: 3, text: 'A different card.' },
      { id: 'custom-x', deck: 'custom', type: 'truth', level: 3, text: 'A different card.' },
    ]);
    eq('collision keeps distinct cards, true dupe dedupes', cards.length, 2);
    ok('collision ids unique', cards[0].id !== cards[1].id, JSON.stringify(cards.map((c) => c.id)));
  }

  // ---- keyboard Next/Skip: landing + skips -1
  {
    const landing = { type: 'play', card: firstCard, soft: false, landing: true, keepPlaying: false };
    const s = makeState({ landing: true, skips: 6 }, landing);
    eq('SKIP on landing is a no-op', reducer(s, { type: 'SKIP' }), s);
    eq('NEXT on landing without keepPlaying is a no-op', reducer(s, { type: 'NEXT' }), s);
    const s0 = makeState({ skips: 0 });
    eq('SKIP at 0 skips is a no-op (never -1)', reducer(s0, { type: 'SKIP' }), s0);
    const s1 = makeState({ skips: 1 });
    eq('SKIP at 1 skip still works', reducer(s1, { type: 'SKIP' }).night.skips, 0);
    const keep = makeState({ landing: true }, { ...landing, keepPlaying: true });
    ok('NEXT on landing with keepPlaying advances', reducer(keep, { type: 'NEXT' }).night.count === keep.night.count + 1);
  }

  // ---- keeper >8 stays in the row (finale label lookup)
  {
    const seen = Array.from({ length: 12 }, (_, i) => `spark-${String(i + 1).padStart(3, '0')}`);
    const row = keptRow(seen, (id) => `label ${id}`, 8, 'spark-001');
    eq('row still capped at 8', row.length, 8);
    ok('early keeper still present', row.some((k) => k.id === 'spark-001'));
    const plain = keptRow(seen, (id) => `label ${id}`);
    ok('no keeper: newest 8 unchanged', plain[0].id === 'spark-005' && plain[7].id === 'spark-012');
  }

  // ---- PTP reload: unread private card re-shown, not burned
  {
    const handoff = { type: 'handoff', turn: 'a', ptp: true };
    const s = makeState(
      { ptp: true, ptpPending: true, cardId: 'spark-002', count: 5, drawIndex: 5, seen: ['spark-001', 'spark-002'], turn: 'a' },
      handoff,
    );
    const next = reducer(s, { type: 'PTP_NEXT' });
    eq('re-shows same private card', next.screen.card?.id, 'spark-002');
    eq('count not burned again', next.night.count, 5);
    eq('drawIndex unchanged', next.night.drawIndex, 5);
    const done = reducer({ ...next, screen: { type: 'private', card: next.screen.card, turn: 'a' } }, { type: 'PTP_DONE' });
    eq('PTP_DONE clears pending (partner never re-sees it)', done.night.ptpPending, false);
    // a fresh private deal sets pending
    const fresh = reducer(makeState({ ptp: true, turn: 'a' }, handoff), { type: 'PTP_NEXT' });
    eq('fresh private deal is pending until read', fresh.night.ptpPending, true);
    // sanitize only honours pending on a real ptp night with a card
    eq('sanitize drops pending without ptp', sanitizeNight({ ...baseNight, ptpPending: true }).ptpPending, false);
    eq('sanitize keeps pending on ptp night', sanitizeNight({ ...baseNight, ptp: true, ptpPending: true }).ptpPending, true);
  }

  // ---- finishNight save atomicity
  {
    const landing = { type: 'play', card: firstCard, soft: false, landing: true, keepPlaying: false };
    mem.set('ember.night', JSON.stringify({ ...baseNight, rev: 3 }));
    mem.set('ember.v1', JSON.stringify({ names: { a: 'A', b: 'B' }, nights: [], retired: [] }));
    failKeys.add('ember.v1');
    const s = makeState({ landing: true, rev: 3 }, landing, { nights: [] });
    const end1 = reducer(s, { type: 'END' });
    eq('failed log save still celebrates in-session', end1.screen.type, 'celebrate');
    ok('saved night NOT cleared when log save failed', mem.has('ember.night'));
    failKeys.delete('ember.v1');
    const end2 = reducer(s, { type: 'END' });
    eq('retry finishes', end2.screen.type, 'celebrate');
    ok('saved night cleared once log saved', !mem.has('ember.night'));
    eq('log appended exactly once in storage', JSON.parse(mem.get('ember.v1')).nights.length, 1);
    mem.delete('ember.v1');
  }

  // ---- GAME_AWARD exhaustion stamps landing (already fixed — pinned)
  {
    const sparkIds = m.DECKS.spark.cards.map((c) => c.id);
    const closer = { type: 'closer', game: 'cascade', stage: 'close', round: {}, needsReveal: false, returnTo: { type: 'play', card: firstCard, soft: false, landing: false } };
    const s = makeState(
      { decks: ['spark'], count: 3, drawIndex: 3, seen: sparkIds.slice(0, 3), awardsDealt: 0 },
      closer,
      { retired: sparkIds },
    );
    const next = reducer(s, { type: 'GAME_AWARD' });
    ok('exhaustion lands warm or celebrates', next.screen.type === 'celebrate' || next.screen.landing === true,
      JSON.stringify(next.screen.type));
    eq('award cap not burned on landing', next.night.awardsDealt ?? 0, 0);
    eq('landing card not stamped as award', next.night.lastAwardCardId, undefined);
  }

  // ---- silent first-night bypass: PTP first deal gets the ceiling pin
  {
    m.seedSeen([]);
    const topSpark = Math.max(...m.DECKS.spark.cards.filter((c) => c.level <= 6).map((c) => c.level));
    const s0 = makeState(
      { count: 0, drawIndex: 0, seen: [], cardId: null, decks: ['spark'], heatCeiling: 6, turn: 'a' },
      { type: 'setup' },
      { nights: [] },
    );
    const silent = reducer(s0, { type: 'START_NIGHT', silent: true, mode: 'chill', decks: ['spark'], heatCeiling: 6, adultConsent: false, safeword: '', strikeOut: [], seeds: [], seen: [] });
    const dealt = reducer({ ...silent, screen: { type: 'handoff', turn: 'a', ptp: true } }, { type: 'PTP_NEXT' });
    eq('silent PTP first card pinned at ceiling top', dealt.screen.card?.level, topSpark);
  }

  // ---- source pins: deckWeight memo, seed boundary render, gate-abandon
  {
    const game = await readFile(path.join(ROOT, 'src/lib/game.svelte.ts'), 'utf8');
    ok('draw memoizes deckWeight per deck', game.includes('deckWeights.get(cardDeckId)'));
    const celeb = await readFile(path.join(ROOT, 'src/components/Celebration.svelte'), 'utf8');
    // Privacy contract (seeds.journey): boundaries are honoured but never quoted — the
    // free-text note is private, so the finale renders only the neutral honoured line.
    ok('seed free-text boundary never quoted at finale (honoured line only)',
      !celeb.includes('seed-boundary-note') && !celeb.includes('in their words:') && celeb.includes('seed-boundary-honoured'));
    const life = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
    const gateEnd = life.slice(life.indexOf('function gateEnd'), life.indexOf('function privateDone'));
    ok('gate-abandon clears stale Resume', gateEnd.includes('host.resumeAvailable = null'));
  }

  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
