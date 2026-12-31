/**
 * fix300 lane F regressions — bugs #31-40 (ember-100-more-more-bugs-20261230).
 * Engine/lifecycle: ghost-night seeds, exhaustion finish side-effects,
 * Wheel H02 eligibility, draw exhaustion tiers/seen dupes, cross-tab
 * overwrite guard, deck-load failure surface, GAME_AWARD into gate,
 * release token/gift/releaseUsed, Wheel Golden/Mystery/TorD silent
 * degrade, request token on seed/gated/landing.
 * Run: node tests/fix300-lane-f.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-fix300-lane-f');
let pass = 0;
const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const eq = (name, got, want) => ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

await mkdir(OUT, { recursive: true });
await build({
  stdin: {
    contents: [
      "export * from './src/lib/reducer.ts';",
      "export * from './src/lib/game.svelte.ts';",
      "export * from './src/lib/wheel.ts';",
      "export * from './src/lib/seeds.ts';",
    ].join('\n'),
    resolveDir: ROOT, sourcefile: 'entry.ts',
  },
  bundle: true, format: 'esm', platform: 'neutral',
  outfile: path.join(OUT, 'bundle.mjs'), logLevel: 'silent',
  loader: { '.json': 'json' },
});
const mod = await import(pathToFileURL(path.join(OUT, 'bundle.mjs')).href + '?v=' + Date.now());
const { reducer, loadAllDecks, sanitizeNight, draw, DECKS, seedSeen, forgetRecent,
  markSeen, saveNight, clearNight, loadNight, eligibleSegments, poolAvailability } = mod;
await loadAllDecks();

const src = async (p) => (await readFile(path.join(ROOT, p), 'utf8')).replace(/\r\n/g, '\n');
const app = await src('src/App.svelte');
const lifecycle = await src('src/lib/engine/night-lifecycle.svelte.ts');
const celebration = await src('src/components/Celebration.svelte');

function baseState(overrides = {}) {
  return {
    screen: overrides.screen ?? { type: 'setup' },
    night: {
      mode: 'mixup', decks: ['spark', 'closer'], cardId: null, count: 0, skips: 6,
      seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: 'ember',
      landing: false, tokens: { a: 3, b: 3 }, turn: 'a',
      release: { holder: 'b', state: 'held' }, heatCeiling: 6, adultConsent: true,
      seeds: [], ...(overrides.night ?? {}),
    },
    persisted: overrides.persisted ?? { names: { a: 'A', b: 'B' }, nights: [{ cards: 3 }], retired: [], custom: [] },
    stageMode: false,
  };
}
const playCard = { id: 'spark-001', deck: 'spark', type: 'dare', level: 2, text: 'x', soften: 'softer x', timebox: 60 };
const resetDraw = () => { forgetRecent(); seedSeen([]); };

// ---- #31 ghost-night seeds ----
{
  ok('#31 silent begin keeps seeds planted', lifecycle.includes('nextSeeds.length && silent')
    && lifecycle.includes('count-0 ghost'));
  ok('#31 planted seeds clear only on a real stored night',
    app.includes('saved && count > 0 && lifecycle.state.pendingSeeds.length > 0'));
  eq('#31 count-0 ghost night still sanitizes to null (seeds live in ember.seeds)',
    sanitizeNight({ mode: 'mixup', decks: ['spark'], cardId: null, count: 0, seeds: [{ who: 'a', wish: 'w', boundary: '' }] }), null);
}

// ---- #32 exhaustion/closing finish side-effects ----
{
  ok('#32 dispatch celebrate transition books/counters/clears/unlocks',
    app.includes("prevScreen !== 'celebrate' && plan.screen === 'celebrate'")
    && app.includes("keep('night', 'A night of cards'")
    && app.includes("recordNightEnd('completed', s)")
    && app.includes('resumeAvailable = null')
    && app.includes('void wakeLock.unlock()'));
  ok('#32 lifecycle end() no longer owns finish side-effects alone',
    !lifecycle.includes("keep('night'") && lifecycle.includes('fix300 #32'));
  // Exhaustion NEXT really reaches celebrate through the reducer (the hook above fires).
  resetDraw();
  const sparkIds = DECKS.spark.cards.map((c) => c.id);
  const closerIds = DECKS.closer.cards.map((c) => c.id);
  const s = baseState({
    screen: { type: 'play', card: playCard, soft: false, landing: true },
    night: { decks: ['spark'], count: 9, drawIndex: 9, seen: sparkIds, landing: true },
    persisted: { names: { a: 'A', b: 'B' }, nights: [{ cards: 3 }], retired: [...sparkIds, ...closerIds], custom: [] },
  });
  seedSeen(sparkIds);
  const n = reducer(s, { type: 'KEEP_PLAYING' });
  eq('#32 dry-pool finish reaches celebrate', n.screen.type, 'celebrate');
}

// ---- #33 Wheel H02 eligibility ----
{
  const extremeOnly = eligibleSegments({ heatCeiling: 10, adultUnlocked: true, decks: ['extreme'] });
  ok('#33 H02 not offered on Extreme-only night', !extremeOnly.some((s) => s.id === 'H02'));
  const mindfuckOnly = eligibleSegments({ heatCeiling: 10, adultUnlocked: true, decks: ['mindfuck', 'slowburn'] });
  ok('#33 H02 not offered on Mindfuck/SlowBurn-only night', !mindfuckOnly.some((s) => s.id === 'H02'));
  const afterDark = eligibleSegments({ heatCeiling: 6, adultUnlocked: true, decks: ['spark', 'afterdark'] });
  ok('#33 H02 offered when an After Dark deck is in play', afterDark.some((s) => s.id === 'H02'));
  // Stale landed H02 on an Extreme night: accept stays on the wheel, no landing.
  resetDraw();
  const s = baseState({
    screen: { type: 'wheel', stage: 'landed', targetId: 'H02', landedId: 'H02', returnTo: { type: 'play', card: playCard, soft: false, landing: false } },
    night: { mode: 'extreme', decks: ['extreme'], count: 2, drawIndex: 2, heatCeiling: 10 },
  });
  const n = reducer(s, { type: 'WHEEL_ACCEPT' });
  eq('#33 stale H02 accept stays on wheel', n.screen.type, 'wheel');
  eq('#33 stale H02 accept does not count a phantom card', n.night.count, 2);
}

// ---- #34 draw exhaustion tiers / seen dupes ----
{
  resetDraw();
  const spark = DECKS.spark.cards;
  const unseenTonight = spark[spark.length - 1];
  const tonight = spark.filter((c) => c.id !== unseenTonight.id).map((c) => c.id);
  markSeen(unseenTonight.id); // recent-blocked, but unseen tonight
  seedSeen(tonight);
  const ns = { mode: 'chill', decks: ['spark'], cardId: tonight[0], count: tonight.length, skips: 6, seen: tonight, loveCounts: {}, drawIndex: tonight.length, lastBombIndex: -99, safeword: 'ember', landing: false, heatCeiling: 6, strikeOut: [] };
  const c = draw('chill', ['spark'], [], ns);
  eq('#34 exhaustion sheds recent before repeating tonight', c?.id, unseenTonight.id);

  // Repeat tier: seen list gains no duplicates.
  resetDraw();
  const allIds = spark.map((x) => x.id);
  seedSeen(allIds);
  const s = baseState({
    screen: { type: 'play', card: spark[50], soft: false, landing: false },
    night: { decks: ['spark'], count: 100, drawIndex: 100, seen: [...allIds], cardId: spark[50].id },
  });
  const n = reducer(s, { type: 'NEXT' });
  eq('#34 repeat deal keeps seen duplicate-free', new Set(n.night.seen).size, n.night.seen.length);
  eq('#34 repeat deal does not grow seen', n.night.seen.length, allIds.length);
}

// ---- #35 cross-tab overwrite guard ----
{
  store.clear();
  const tab1 = { mode: 'chill', decks: ['spark'], cardId: 'spark-001', count: 1, skips: 6, seen: ['spark-001'], loveCounts: {}, drawIndex: 1, lastBombIndex: -99, safeword: '', landing: false, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'b', state: 'held' }, heatCeiling: 6, adultConsent: false, seeds: [] };
  eq('#35 first save lands', saveNight(tab1), true);
  const tab2 = { ...tab1, cardId: 'spark-002', count: 1, seen: ['spark-002'] }; // same rev snapshot
  tab1.cardId = 'spark-003'; tab1.count = 2; tab1.seen = ['spark-001', 'spark-003'];
  eq('#35 live tab save lands', saveNight(tab1), true);
  eq('#35 stale tab save refused', saveNight(tab2), false);
  eq('#35 stored night is the live tab\'s', loadNight()?.cardId, 'spark-003');
  clearNight(tab2.rev);
  ok('#35 stale tab cannot clear the live night', loadNight() !== null);
  clearNight(tab1.rev);
  eq('#35 live tab can clear its night', loadNight(), null);
  ok('#35 setup refreshes resume offer on cross-tab night change',
    app.includes("e.key === 'ember.night' && screen === 'setup'"));
}

// ---- #36 deck-load failure surface ----
{
  ok('#36 resume surfaces deck-load failure', lifecycle.includes('fix300 #36')
    && lifecycle.includes("st.startError = 'Could not load the decks"));
  const surfaces = (app.match(/Could not load the decks — your saved night is untouched/g) || []).length;
  ok('#36 PTP/Shoot/Wheel entry surface deck-load failure', surfaces >= 3, `found ${surfaces}`);
  ok('#36 wheel deck-switch failure surfaces a notice', app.includes('wheelNotice')
    && app.includes('data-testid="wheel-notice"'));
}

// ---- #37 GAME_AWARD into gate ----
{
  resetDraw();
  const closerScreen = { type: 'closer', game: 'anchor', stage: 'close', round: {}, needsReveal: false, returnTo: { type: 'play', card: playCard, soft: false, landing: false } };
  const s = baseState({
    screen: closerScreen,
    night: { mode: 'extreme', decks: ['extreme'], count: 5, drawIndex: 5, cardId: 'spark-001', seen: ['spark-001'], safeword: '', heatCeiling: 10, awardsDealt: 0 },
  });
  const gated = reducer(s, { type: 'GAME_AWARD' });
  ok('#37 award deal held at gate', !!gated.night.gatedCard, JSON.stringify(gated.screen.type));
  eq('#37 cap not burned while held', gated.night.awardsDealt ?? 0, 0);
  ok('#37 previous card not stamped as award', gated.night.lastAwardCardId !== 'spark-001');
  eq('#37 award pending while held', gated.night.pendingAward, true);
  const released = reducer(gated, { type: 'SET_SAFEWORD', word: 'ember' });
  eq('#37 cap burns when the award card deals', released.night.awardsDealt, 1);
  eq('#37 award stamp is the dealt card', released.night.lastAwardCardId, gated.night.gatedCard.id);
  eq('#37 pending award cleared on release', released.night.pendingAward, false);

  // Stay-under: replacement card is the award card (inferno has sub-gate cards).
  const under = reducer({ ...gated, night: { ...gated.night, decks: ['extreme', 'inferno'] } }, { type: 'GATE_STAY_UNDER' });
  if (under.screen.type === 'play' && !under.screen.landing) {
    eq('#37 stay-under replacement burns cap', under.night.awardsDealt, 1);
    eq('#37 stay-under stamp is replacement', under.night.lastAwardCardId, under.night.cardId);
  } else {
    eq('#37 stay-under exhaustion clears pending without burn', under.night.pendingAward, false);
  }
}

// ---- #38 release token / gift / releaseUsed ----
{
  resetDraw();
  const s = baseState({
    screen: { type: 'play', card: playCard, soft: false, landing: false },
    night: { count: 3, drawIndex: 3, cardId: 'spark-001', seen: ['spark-001'], release: { holder: 'b', state: 'held' } },
  });
  const gifted = reducer(s, { type: 'RELEASE_GIFT' });
  eq('#38 gift flips holder', gifted.night.release.holder, 'a');
  eq('#38 gift remembers it changed hands', gifted.night.release.gifted, true);
  const spentAfterGift = reducer(gifted, { type: 'RELEASE_SPEND' });
  eq('#38 gifted release is spendable by new holder', spentAfterGift.night.release.state, 'spent');
  eq('#38 spent-after-gift keeps gifted flag', spentAfterGift.night.release.gifted, true);
  ok('#38 spend ends the night warm (landing or celebrate)',
    spentAfterGift.screen.type === 'celebrate'
    || (spentAfterGift.screen.type === 'play' && spentAfterGift.screen.landing),
    JSON.stringify(spentAfterGift.screen.type));
  const spent = reducer(s, { type: 'RELEASE_SPEND' });
  ok('#38 held spend also ends warm',
    spent.screen.type === 'celebrate' || (spent.screen.type === 'play' && spent.screen.landing));
  ok('#38 releaseUsed resets on START_NIGHT', app.includes("if (event.type === 'START_NIGHT') releaseUsed = null;"));
  ok('#38 celebration captures release on finish', app.includes('releaseUsed = night.release ?? releaseUsed;'));
  ok('#38 celebration changed-hands line reachable', celebration.includes('release.gifted'));
  ok('#38 star/popover stay usable while gifted', app.includes("night.release.state !== 'spent'"));
}

// ---- #39 Wheel Golden/Mystery/TorD silent degrade ----
{
  const sparkAvail = poolAvailability(DECKS.spark.cards, 6);
  const segs = eligibleSegments({ heatCeiling: 6, adultUnlocked: false, decks: ['spark'], available: sparkAvail, lastType: 'truth' });
  ok('#39 Golden not offered when pool tops below ceiling', !segs.some((s) => s.id === 'H13'));
  const iceOnly = eligibleSegments({ heatCeiling: 6, adultUnlocked: false, decks: ['spark'], available: { types: ['ice', 'topic'], maxLevel: 2 }, lastType: 'ice' });
  ok('#39 Truth-or-Dare not offered with no truth/dare/challenge', !iceOnly.some((s) => s.id === 'H03' || s.id === 'H04'));
  const truthOnly = eligibleSegments({ heatCeiling: 6, adultUnlocked: false, decks: ['spark'], available: { types: ['truth'], maxLevel: 2 }, lastType: 'truth' });
  ok('#39 Mystery not offered when only the last kind exists', !truthOnly.some((s) => s.id === 'H12'));

  const wheelState = (landedId, nightOver = {}, persistedOver = {}) => baseState({
    screen: { type: 'wheel', stage: 'landed', targetId: landedId, landedId, returnTo: { type: 'play', card: playCard, soft: false, landing: false } },
    night: { count: 2, drawIndex: 2, cardId: 'spark-001', seen: ['spark-001'], ...nightOver },
    persisted: { names: { a: 'A', b: 'B' }, nights: [{ cards: 3 }], retired: [], custom: [], ...persistedOver },
  });
  // Golden on spark at ceiling 6: no level-6 card — stay, never deal level 1.
  resetDraw();
  const golden = reducer(wheelState('H13', { decks: ['spark'] }), { type: 'WHEEL_ACCEPT' });
  eq('#39 Golden exhausted stays on wheel', golden.screen.type, 'wheel');
  eq('#39 Golden exhausted does not count', golden.night.count, 2);
  // Truth-or-Dare with every truth/dare/challenge retired.
  resetDraw();
  const retiredTorD = [...DECKS.spark.cards, ...DECKS.closer.cards]
    .filter((c) => ['truth', 'dare', 'challenge'].includes(c.type)).map((c) => c.id);
  const tord = reducer(wheelState('H03', {}, { retired: retiredTorD }), { type: 'WHEEL_ACCEPT' });
  eq('#39 TorD exhausted stays on wheel', tord.screen.type, 'wheel');
  // Mystery when everything but truth is retired and truth came last.
  resetDraw();
  const retiredNonTruth = [...DECKS.spark.cards, ...DECKS.closer.cards]
    .filter((c) => c.type !== 'truth').map((c) => c.id);
  const mystery = reducer(wheelState('H12', { lastType: 'truth', typeRun: 1 }, { retired: retiredNonTruth }), { type: 'WHEEL_ACCEPT' });
  eq('#39 Mystery exhausted stays on wheel', mystery.screen.type, 'wheel');
  ok('#39 strict stay surfaces a wheel notice', app.includes('No card like that is left tonight'));
}

// ---- #40 request token on seed/gated/landing ----
{
  // Seed due at card 3: COMMAND deals a normal card, seed stays due.
  resetDraw();
  const s = baseState({
    screen: { type: 'play', card: playCard, soft: false, landing: false },
    night: {
      count: 2, drawIndex: 2, cardId: 'spark-001', seen: ['spark-001'], turn: 'a',
      seeds: [{ who: 'b', wish: 'slow dancing in the kitchen', boundary: '' }],
    },
  });
  const cmd = reducer(s, { type: 'COMMAND' });
  ok('#40 command does not deal the seed', !String(cmd.night.cardId).startsWith('seed-'), cmd.night.cardId);
  eq('#40 command token spent on a real request card', cmd.night.tokens.a, 2);
  eq('#40 seed stays due after command', cmd.night.seeds[0].at, undefined);

  // Gated deal: token refunded.
  resetDraw();
  const g = baseState({
    screen: { type: 'play', card: playCard, soft: false, landing: false },
    night: { mode: 'extreme', decks: ['extreme'], count: 2, drawIndex: 2, cardId: 'spark-001', seen: ['spark-001'], safeword: '', heatCeiling: 10, turn: 'a' },
  });
  const gatedCmd = reducer(g, { type: 'COMMAND' });
  ok('#40 command deal held at gate', !!gatedCmd.night.gatedCard);
  eq('#40 gated command refunds the token', gatedCmd.night.tokens.a, 3);

  // Landing exhaustion: token refunded.
  resetDraw();
  const sparkIds = DECKS.spark.cards.map((c) => c.id);
  seedSeen(sparkIds);
  const l = baseState({
    screen: { type: 'play', card: playCard, soft: false, landing: false },
    night: { decks: ['spark'], count: 9, drawIndex: 9, cardId: 'spark-001', seen: sparkIds, turn: 'a' },
    persisted: { names: { a: 'A', b: 'B' }, nights: [{ cards: 3 }], retired: sparkIds, custom: [] },
  });
  const landingCmd = reducer(l, { type: 'COMMAND' });
  ok('#40 command exhausts into landing/celebrate',
    landingCmd.screen.type === 'celebrate' || (landingCmd.screen.type === 'play' && landingCmd.screen.landing),
    JSON.stringify(landingCmd.screen.type));
  eq('#40 landing command refunds the token', landingCmd.night.tokens.a, 3);
  ok('#40 banner only when token really spent', app.includes('commanding = (night.tokens?.[who] ?? 0) < before ? who : null;'));
}

console.log(fails.length ? `\nFIX300 LANE F FAIL (${fails.length}): ${fails.join('; ')}` : `\nFIX300 LANE F PASS (${pass} checks)`);
process.exit(fails.length ? 1 : 0);
