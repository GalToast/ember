/**
 * fix200 lane F regressions — bugs #61-80 (ember-100-more-bugs-20261230).
 * Engine bugs are exercised through the bundled reducer/game modules;
 * component-only bugs are pinned by source contract (the journey suites
 * cover the rendered behavior).
 * Run: node tests/fix200-lane-f.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-fix200-lane-f');
let pass = 0;
const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const eq = (name, got, want) => ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// localStorage stub before the bundle loads (recent window persistence).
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
      "export * from './src/lib/seeds.ts';",
      "export { initTrade, beginTrade, commitRank, passVeil as tradePassVeil, settle } from './src/lib/minigames/trade.ts';",
      "export * from './src/lib/minigames/hot-cold.ts';",
    ].join('\n'),
    resolveDir: ROOT, sourcefile: 'entry.ts',
  },
  bundle: true, format: 'esm', platform: 'neutral',
  outfile: path.join(OUT, 'bundle.mjs'), logLevel: 'silent',
  loader: { '.json': 'json' },
});
const mod = await import(pathToFileURL(path.join(OUT, 'bundle.mjs')).href + '?v=' + Date.now());
const { reducer, loadAllDecks, sanitizeNight, sanitizeCustomCards, sanitizeCard,
  drawWarmLanding, markSeen, recentIds, restoreRecent, forgetRecent, seedSeen,
  seedToCard, settle, beginTrade, commitRank, tradePassVeil, chooseDifficulty,
  beginGame, initGame, hide } = mod;
await loadAllDecks();

const src = async (p) => (await readFile(path.join(ROOT, p), 'utf8')).replace(/\r\n/g, '\n');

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

// ---- #61 wheel Soften next on move segments ----
{
  for (const landedId of ['H10', 'H05', 'H06', 'H07', 'H11', 'H14']) {
    const s = baseState({
      screen: { type: 'wheel', stage: 'landed', targetId: landedId, landedId, returnTo: { type: 'play', card: playCard, soft: false, landing: false } },
      night: { count: 2, drawIndex: 2, decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'] },
    });
    const n = reducer(s, { type: 'WHEEL_ACCEPT', softenNext: true });
    eq(`#61 soften survives move segment ${landedId}`, n.night.softenNext, true);
  }
  // wildcard with a pick deals the picked kind softened
  const s = baseState({
    screen: { type: 'wheel', stage: 'landed', targetId: 'H08', landedId: 'H08', returnTo: { type: 'play', card: playCard, soft: false, landing: false } },
    night: { count: 2, drawIndex: 2 },
  });
  const n = reducer(s, { type: 'WHEEL_ACCEPT', types: ['truth'], softenNext: true });
  ok('#61 wildcard soften deals a soft card', n.screen.type === 'play' && n.screen.soft === true && n.night.soft === true,
    JSON.stringify({ t: n.screen.type, soft: n.screen.soft }));
  const app = await src('src/App.svelte');
  ok('#61 App routes soften through wheelAccept (picker/pass-phone)', app.includes('onsoften={() => wheelAccept(undefined, true)}'));
}

// ---- #62 softened card persists + timer preserved ----
{
  const s = baseState({
    screen: { type: 'play', card: playCard, soft: false, landing: false },
    night: { count: 1, drawIndex: 1, cardId: 'spark-001', seen: ['spark-001'], timeRemaining: 37 },
  });
  const softened = reducer(s, { type: 'SOFTEN' });
  eq('#62 soften sets night.soft', softened.night.soft, true);
  eq('#62 soften preserves timer', softened.night.timeRemaining, 37);
  const back = reducer(softened, { type: 'SOFTEN' });
  eq('#62 un-soften clears night.soft', back.night.soft, false);
  eq('#62 un-soften does not reset timer to full', back.night.timeRemaining, 37);
  const restored = sanitizeNight({ ...softened.night });
  eq('#62 soft survives sanitize/reload', restored.soft, true);
  eq('#62 timer survives sanitize/reload', restored.timeRemaining, 37);
  const card = await src('src/components/Card.svelte');
  ok('#62 Card timer preserves across soft toggle', card.includes('sameCard && nextTotal === 0'));
  const lifecycle = await src('src/lib/engine/night-lifecycle.svelte.ts');
  ok('#62 resume restores soft', lifecycle.includes('host.soft = !!resumedCard'));
}

// ---- #63 resume unresolvable cardId ----
{
  const s = baseState({
    screen: { type: 'setup' },
    night: { count: 3, drawIndex: 3, cardId: 'spark-999', seen: ['spark-001', 'spark-002', 'spark-999'], turn: 'b' },
  });
  const n = reducer(s, { type: 'RESUME_DEAL' });
  ok('#63 replacement deals to play', n.screen.type === 'play' && n.screen.card.id !== 'spark-999', n.screen.card?.id);
  eq('#63 replacement inherits count slot', n.night.count, 3);
  eq('#63 turn returns to next player', n.night.turn, 'b');
  const lifecycle = await src('src/lib/engine/night-lifecycle.svelte.ts');
  ok('#63 resume dispatches RESUME_DEAL, not dead next()', lifecycle.includes("dispatch({ type: 'RESUME_DEAL' })") && !lifecycle.includes('host.next();'));
  const app = await src('src/App.svelte');
  ok('#63 persistNight never erases cardId to null', app.includes('if (nextCardId !== null) night.cardId = nextCardId;'));
}

// ---- #64 PTP exit from private ----
{
  const priv = baseState({
    screen: { type: 'private', card: playCard, turn: 'a' },
    night: { count: 1, drawIndex: 1, cardId: 'spark-001', seen: ['spark-001'], turn: 'a', ptp: true },
  });
  const exited = reducer(priv, { type: 'PTP_EXIT' });
  // Public card recipient is the pre-advance turn; after advance turn flips.
  // Exiting private (a just read) must deal to b: post-advance turn is a.
  eq('#64 exit from private deals public card to partner', exited.night.turn, 'a');
  const hand = baseState({
    screen: { type: 'handoff', turn: 'b', ptp: true },
    night: { count: 1, drawIndex: 1, cardId: 'spark-001', seen: ['spark-001'], turn: 'b', ptp: true },
  });
  const exitedHand = reducer(hand, { type: 'PTP_EXIT' });
  eq('#64 exit from handoff deals to waiting partner', exitedHand.night.turn, 'a');
  ok('#64 both exits land on play', exited.screen.type === 'play' && exitedHand.screen.type === 'play');
}

// ---- #65 custom pool: wheel deck-filter + private ----
{
  const custom = [{ id: 'custom-1', deck: 'custom', type: 'truth', level: 3, text: 'ours', soften: 'soft ours' }];
  // After Dark wheel segment with only custom drawable in filtered decks:
  // custom must not leak; fallback plain draw (deck filter preserved) also
  // must not deal it. Retire every afterdark/curious/inferno card instead
  // is heavy — use decks filter via segment H02 with night decks adult and
  // assert the dealt card is never the custom across many draws.
  let leaked = false;
  for (let i = 0; i < 40; i++) {
    const s = baseState({
      screen: { type: 'wheel', stage: 'landed', targetId: 'H02', landedId: 'H02', returnTo: { type: 'play', card: playCard, soft: false, landing: false } },
      night: { count: 1, drawIndex: 1, decks: ['afterdark', 'curious', 'inferno'], seen: [] },
      persisted: { names: { a: 'A', b: 'B' }, nights: [{ cards: 1 }], retired: [], custom },
    });
    const n = reducer(s, { type: 'WHEEL_ACCEPT' });
    if (n.screen.card?.id === 'custom-1') leaked = true;
  }
  ok('#65 custom never leaks into deck-filtered wheel draw', !leaked);
  // Private draw includes custom when it is the only drawable card.
  const s = baseState({
    night: { decks: ['spark'], heatCeiling: 6 },
    persisted: {
      names: { a: 'A', b: 'B' }, nights: [{ cards: 1 }],
      retired: Array.from({ length: 100 }, (_, i) => `spark-${String(i + 1).padStart(3, '0')}`),
      custom,
    },
  });
  const priv = reducer(s, { type: 'PTP_NEXT' });
  eq('#65 custom deals privately', priv.screen.card?.id, 'custom-1');
}

// ---- #66 first night does not open on warm landing ----
{
  forgetRecent(); seedSeen([]);
  // Every level-6 card in mixup decks is in the recent window: the floor
  // must drop to a drawable level, not pin an empty pool into the landing.
  const { DECKS } = mod;
  const mixup = ['spark', 'closer', 'slowburn', 'afterdark', 'curious'];
  const level6 = mixup.flatMap((d) => DECKS[d].cards.filter((c) => c.level === 6).map((c) => c.id));
  restoreRecent(level6);
  const s = baseState({
    night: { decks: mixup },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [], custom: [] },
  });
  const n = reducer(s, { type: 'START_NIGHT', mode: 'mixup', decks: mixup, heatCeiling: 6, adultConsent: true, safeword: 'ember', seeds: [], seen: [] });
  ok('#66 first night opens on a real card, not the landing',
    n.screen.type === 'play' && n.screen.landing === false && n.night.count === 1,
    JSON.stringify({ t: n.screen.type, landing: n.screen.landing, id: n.screen.card?.id }));
  ok('#66 first card is fresh (not recent level-6)', !level6.includes(n.screen.card.id), n.screen.card.id);
  forgetRecent(); seedSeen([]);
}

// ---- #67 warm landing repeat + recent refresh ----
{
  forgetRecent(); seedSeen([]);
  markSeen('spark-003'); markSeen('spark-004'); markSeen('spark-003');
  eq('#67 re-dealt card refreshes recency', recentIds().at(-1), 'spark-003');
  // Tonight saw spark-003; every gentle card is recent-blocked except it is
  // also tonight's — landing must prefer an unseen-tonight card.
  const { DECKS } = mod;
  const gentle = [...DECKS.spark.cards, ...DECKS.closer.cards]
    .filter((c) => (c.type === 'truth' || c.type === 'topic' || c.type === 'challenge') && c.level <= 2 && c.love !== 'touch');
  restoreRecent(gentle.map((c) => c.id));
  seedSeen(['spark-003']);
  const night = { ...baseState().night, seen: ['spark-003'], heatCeiling: 6, strikeOut: [] };
  let repeats = 0;
  for (let i = 0; i < 20; i++) {
    const w = drawWarmLanding(['spark', 'closer'], [], night);
    if (w?.id === 'spark-003') repeats++;
    seedSeen(['spark-003']);
  }
  eq('#67 landing does not repeat tonight card while unseen exist', repeats, 0);
  forgetRecent(); seedSeen([]);
}

// ---- #68 swipe-undo snapshot ----
{
  const app = await src('src/App.svelte');
  ok('#68 undo snapshot carries landing/keepPlaying', app.includes('landing: snap.landing, keepPlaying: snap.keepPlaying'));
  ok('#68 undo rolls back module seen/recent', app.includes('seedSeen(snap.seen)') && app.includes('restoreRecent(snap.recent)'));
  restoreRecent(['spark-001', 'spark-002']);
  eq('#68 restoreRecent exact', JSON.stringify(recentIds()), JSON.stringify(['spark-001', 'spark-002']));
  forgetRecent();
}

// ---- #69 seed recap visibility + retire ----
{
  const a = seedToCard({ who: 'a', wish: 'slow mornings', boundary: '' }, 3);
  const b = seedToCard({ who: 'a', wish: 'a different wish', boundary: '' }, 3);
  ok('#69 seed ids differ per wish', a.id !== b.id, `${a.id} vs ${b.id}`);
  const s = baseState({
    screen: { type: 'play', card: a, soft: false, landing: false },
    night: { count: 3, drawIndex: 3, cardId: a.id, seen: [a.id] },
  });
  const n = reducer(s, { type: 'RETIRE' });
  ok('#69 retiring a seed does not retire it forever', !n.persisted.retired.includes(a.id));
  const app = await src('src/App.svelte');
  ok('#69 recap lookup resolves seed cards', app.includes('seedCardById(id, night.seeds)'));
}

// ---- #70 wake lock ----
{
  const app = await src('src/App.svelte');
  const lifecycle = await src('src/lib/engine/night-lifecycle.svelte.ts');
  // fix300 #32 moved finish side-effects to App's dispatch celebrate
  // transition (every finish path, not only END): wake lock releases
  // there, and lifecycle end() must not unlock on the landing step.
  const endFn = lifecycle.slice(lifecycle.indexOf('async function end()'));
  const hookAt = app.indexOf("prevScreen !== 'celebrate' && plan.screen === 'celebrate'");
  const unlockAt = app.indexOf('void wakeLock.unlock()', hookAt);
  ok('#70 wake lock released only on celebrate', hookAt >= 0 && unlockAt > hookAt
    && !endFn.includes('unlockScreen()'));
}

// ---- #71 PTP start no drawable pool ----
{
  const s = baseState({ night: { mode: 'extreme', decks: ['extreme'], heatCeiling: 6, count: 0, drawIndex: 0 } });
  const n = reducer(s, { type: 'PTP_NEXT' });
  eq('#71 dry PTP returns to setup, no phantom landing', n.screen.type, 'setup');
  eq('#71 dry PTP logs no night', n.persisted.nights.length, 1);
  eq('#71 dry PTP count stays 0', n.night.count, 0);
  const app = await src('src/App.svelte');
  ok('#71 App checks pool before clearing saved night', app.includes('if (!ptpStartPoolOk()) return;'));
}

// ---- #72 sanitizers cross-field + impersonation ----
{
  const night = sanitizeNight({
    mode: 'chill', decks: ['extreme'], cardId: 'extreme-001', count: 1,
    seen: [], drawIndex: 100000, heatCeiling: 10, adultConsent: true,
    typeRun: 500, landing: true, gatedCard: { id: 'spark-001', deck: 'extreme', type: 'dare', text: 'x', level: 9 },
    gatedFrom: 'play',
  });
  eq('#72 drawIndex clamped to count', night.drawIndex, 1);
  ok('#72 typeRun clamped to drawIndex', night.typeRun <= 1, String(night.typeRun));
  eq('#72 landing flag on non-landing card cleared', night.landing, false);
  eq('#72 impersonating gated card dropped', night.gatedCard, null);
  ok('#72 cardId repaired into seen', night.seen.includes('extreme-001'));
  const custom = sanitizeCustomCards([
    { id: 'spark-001', type: 'truth', text: 'impostor', level: 3 },
    { id: 'seed-a-3', type: 'truth', text: 'seed impostor', level: 3 },
    { id: 'custom-real', type: 'truth', text: 'real', level: 3 },
  ]);
  ok('#72 custom ids rewritten out of deck/seed namespace',
    custom.every((c) => c.id.startsWith('custom-')), custom.map((c) => c.id).join(','));
  eq('#72 non-custom id/deck mismatch rejected',
    sanitizeCard({ id: 'spark-001', deck: 'extreme', type: 'dare', text: 'x', level: 9 }), null);
  const emptyDecks = sanitizeNight({ mode: 'chill', decks: [], cardId: 'spark-001', count: 1, seen: ['spark-001'] });
  eq('#72 empty decks repaired to mode decks', JSON.stringify(emptyDecks.decks), JSON.stringify(['spark', 'closer']));
}

// ---- #73 Trade proposer cannot self-agree ----
{
  let g = beginTrade(initTradeTrade(), 7);
  function initTradeTrade() { return mod.initTrade(); }
  g = commitRank(g); // ranker 0 locks deal order
  g = tradePassVeil(g);
  // ranker 1 reverses so tops differ and negotiation opens
  g = { ...g, draft: [...g.rounds[0].deal].reverse() };
  g = commitRank(g);
  eq('#73 negotiation open', g.phase, 'negotiate');
  const pick = g.rounds[0].deal[0];
  g = settle(g, pick, 0);
  eq('#73 proposal pending', g.phase, 'negotiate');
  g = settle(g, pick, 0);
  eq('#73 proposer tapping own proposal does not settle', g.phase, 'negotiate');
  g = settle(g, pick, 1);
  eq('#73 partner agreement settles', g.phase, 'play');
  const trade = await src('src/components/minigames/Trade.svelte');
  ok('#73 UI always acts as current proposer', trade.includes('settle(g, id, proposer)'));
}

// ---- #74 Rooms push truthfulness ----
{
  const rooms = await src('src/components/Rooms.svelte');
  ok('#74 no-room push does not claim on', rooms.includes('Create or join a room first'));
  ok('#74 push on only after accepted registration', rooms.includes('if (registered === 0)') && rooms.includes('res.ok'));
}

// ---- #75 HotCold marker + rung lock ----
{
  const hc = await src('src/components/minigames/HotCold.svelte');
  ok('#75 hide marker positioned at hidden point',
    hc.includes('data-testid="hot-cold-hidden" style="left:{round.hidden.x * 100}%'));
  ok('#75 rungs disabled after hide', hc.includes('disabled={!!round?.hidden}'));
  let g = beginGame(initGame());
  g = chooseDifficulty(g, 'wide');
  g = hide(g, { x: 0.25, y: 0.75 });
  const after = chooseDifficulty(g, 'close');
  eq('#75 difficulty locked after hide (lib)', after.rounds[0].difficulty, 'wide');
}

// ---- #76 GamesHub veils modal ----
{
  const hub = await src('src/components/GamesHub.svelte');
  for (const id of ['tower-veil', 'tower-solo-veil', 'tower-async-veil', 'tower-grav-veil', 'room-veil']) {
    const line = hub.split('\n').find((l) => l.includes(`data-testid="${id}"`)) ?? '';
    ok(`#76 ${id} is a modal dialog`, line.includes('aria-modal="true"') && line.includes('dialogFocus'), line.trim());
  }
}

// ---- #77 TowerPhysics pointer ownership ----
{
  const tp = await src('src/components/minigames/TowerPhysics.svelte');
  ok('#77 second pointer cannot hijack drag', tp.includes('dragPointerId !== null'));
  ok('#77 move/up/cancel are pointer-scoped',
    tp.includes('e.pointerId !== dragPointerId') && tp.includes('e.pointerId === dragPointerId'));
}

// ---- #78 TowerPull labels + roving tabindex ----
{
  const tp = await src('src/components/minigames/TowerPull.svelte');
  ok('#78 block labels carry layer/position/worth',
    tp.includes('from the bottom, block ${bi + 1} of ${layer.length}') && tp.includes('worth ${blockValue'));
  ok('#78 roving tabindex, one tab stop', tp.includes('focusedBlockId ?? selectedId') && tp.includes('onTowerKey'));
}

// ---- #79 Cascade SR ----
{
  const c = await src('src/components/minigames/Cascade.svelte');
  ok('#79 live-region announcer', c.includes('data-testid="cascade-announcer"') && c.includes('aria-live="polite"'));
  ok('#79 distinct per-player button names', c.includes("names.a || 'Player one'") && c.includes('aria-label='));
  ok('#79 focus restored after phase change', c.includes("'[data-testid=\"cascade-a-0\"]'"));
}

// ---- #80 CustomDeck example undo ----
{
  const cd = await src('src/components/CustomDeck.svelte');
  ok('#80 example snapshots draft', cd.includes('exampleUndo = { text: draft.text'));
  ok('#80 undo example restores draft', cd.includes('data-testid="custom-example-undo"') && cd.includes('draft.text = exampleUndo.text'));
}

console.log(fails.length === 0
  ? `\nFIX200 LANE F PASS (${pass} assertions)`
  : `\nFIX200 LANE F FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
