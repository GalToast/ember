/**
 * D5 anchor-at-END closing ritual + D6 first-night path contract.
 * Bundles src/lib/reducer.ts like fresh-night-reducer.test.mjs.
 * Run: node --experimental-strip-types --no-warnings tests/first-night.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import {
  FIRST_NIGHT_GAME,
  isFirstNight,
  clampHeat,
  firstNightMinLevel,
  firstNightDrawOpts,
  firstNightSuggestion,
} from '../src/lib/first-night.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-first-night-test');
const ENTRY = path.join(OUT, 'reducer.mjs');
let pass = 0;
const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const eq = (name, got, want) => ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

let reducer;
const MIXUP_DECKS = ['spark', 'closer', 'slowburn', 'afterdark', 'curious'];

function makeState({ decks = MIXUP_DECKS, heatCeiling = 6, nights = [], retired = [] } = {}) {
  return {
    screen: { type: 'setup' },
    night: {
      mode: 'mixup', decks, cardId: null, count: 0, skips: 6, seen: [], loveCounts: {},
      drawIndex: 0, lastBombIndex: -99, safeword: 'ember', landing: false,
      tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'b', state: 'held' },
      heatCeiling, adultConsent: false, seeds: [],
    },
    persisted: { names: { a: 'A', b: 'B' }, nights, retired },
    stageMode: false,
  };
}

function startNight(s) {
  return reducer(s, {
    type: 'START_NIGHT', mode: 'mixup', decks: s.night.decks, heatCeiling: s.night.heatCeiling,
    adultConsent: false, safeword: 'ember', seeds: [], seen: [],
  });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')], bundle: true, format: 'esm',
    platform: 'neutral', write: true, outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  reducer = mod.reducer;
  await mod.loadAllDecks();

  // ---- D6 pure helpers ----
  {
    eq('FIRST_NIGHT_GAME is cascade', FIRST_NIGHT_GAME, 'cascade');
    eq('isFirstNight true when no nights', isFirstNight({ nights: [] }), true);
    eq('isFirstNight false after a night', isFirstNight({ nights: [{ cards: 1 }] }), false);
    eq('isFirstNight true for null persisted', isFirstNight(null), true);
    eq('clampHeat clamps below 1', clampHeat(0), 1);
    eq('clampHeat clamps above 10', clampHeat(99), 10);
    eq('clampHeat defaults non-finite to 1', clampHeat(undefined), 1);

    const cards = [
      { id: 'a', level: 1, tags: [] },
      { id: 'b', level: 6, tags: ['heavy'] },
      { id: 'c', level: 9, tags: [] },
    ];
    eq('minLevel picks highest at or under ceiling', firstNightMinLevel(cards, 6), 6);
    eq('minLevel picks highest under a lower ceiling', firstNightMinLevel(cards, 2), 1);
    eq('minLevel skips struck tags', firstNightMinLevel(cards, 6, { struck: ['heavy'] }), 1);
    eq('minLevel skips retired ids', firstNightMinLevel(cards, 6, { retired: ['b'] }), 1);
    eq('minLevel skips seen ids', firstNightMinLevel(cards, 6, { seen: ['b'] }), 1);
    eq('minLevel undefined when every card is seen', firstNightMinLevel(cards, 6, { seen: ['a', 'b', 'c'] }), undefined);
    eq('minLevel undefined when nothing fits under ceiling', firstNightMinLevel([{ id: 'x', level: 6 }], 2), undefined);
    eq('minLevel undefined for empty cards', firstNightMinLevel([], 6), undefined);
    eq('drawOpts returns the level floor', JSON.stringify(firstNightDrawOpts(cards, 6)), JSON.stringify({ minLevel: 6 }));
    eq('drawOpts undefined when every card is seen', firstNightDrawOpts(cards, 6, { seen: ['a', 'b', 'c'] }), undefined);
    eq('drawOpts undefined when empty', firstNightDrawOpts([], 6), undefined);

    const rows = [
      { id: 'life', kind: 'minigame' },
      { id: 'cascade', kind: 'minigame' },
      { id: 'anchor', kind: 'prompt' },
    ];
    eq('suggestion null when not first night', firstNightSuggestion(rows, false), null);
    eq('suggestion cascade on first night', firstNightSuggestion(rows, true), 'cascade');
    eq('suggestion null without cascade', firstNightSuggestion([{ id: 'life', kind: 'minigame' }], true), null);
    eq('suggestion null when cascade is not a minigame', firstNightSuggestion([{ id: 'cascade', kind: 'prompt' }], true), null);
  }

  // ---- D6 reducer: first night lands ON the ceiling ----
  {
    const realRandom = Math.random;
    Math.random = () => 0;
    try {
      const first = startNight(makeState({ decks: MIXUP_DECKS, heatCeiling: 6 }));
      eq('first-night START_NIGHT enters play', first.screen.type, 'play');
      eq('first-night ceiling 6 lands on level 6', first.screen.card?.level, 6);
      eq('first-night counts the first card once', first.night.count, 1);

      const gentleFirst = startNight(makeState({ decks: ['spark', 'closer'], heatCeiling: 2 }));
      eq('first-night ceiling 2 lands on level 2', gentleFirst.screen.card?.level, 2);

      const second = startNight(makeState({ decks: ['spark', 'closer'], heatCeiling: 6, nights: [{ cards: 1 }] }));
      ok('second night is not pinned to the ceiling floor', second.screen.card?.level < 3, String(second.screen.card?.level));
    } finally {
      Math.random = realRandom;
    }
  }

  // ---- D5: END -> warm landing -> END -> anchor closing ritual -> celebrate ----
  {
    let s = startNight(makeState());
    const landingState = reducer(s, { type: 'END' });
    ok('first END still yields the warm landing', landingState.screen.type === 'play' && landingState.screen.landing === true, JSON.stringify(landingState.screen.type));
    eq('landing does not log a night yet', landingState.persisted.nights.length, 0);
    const countAtLanding = landingState.night.count;

    const closingState = reducer(landingState, { type: 'END' });
    ok('second END opens the closer screen', closingState.screen.type === 'closer', closingState.screen.type);
    eq('closing ritual is the anchor', closingState.screen.game, 'anchor');
    eq('closing ritual is flagged closing', closingState.screen.closing, true);
    eq('closing ritual starts at intro', closingState.screen.stage, 'intro');
    eq('closing ritual needs no reveal', closingState.screen.needsReveal, false);
    eq('closing ritual round runs 75s', closingState.screen.round?.secondsTotal, 75);
    eq('closing ritual returnTo is setup fallback', closingState.screen.returnTo?.type, 'setup');
    eq('closing ritual does not log the night yet', closingState.persisted.nights.length, 0);
    eq('closing ritual keeps the card count', closingState.night.count, countAtLanding);

    let run = reducer(closingState, { type: 'CLOSER_BEGIN' });
    eq('CLOSER_BEGIN enters run', run.screen.stage, 'run');
    for (let i = 0; i < 80 && run.screen.stage === 'run'; i++) run = reducer(run, { type: 'CLOSER_TICK' });
    eq('ticks land on the close stage', run.screen.stage, 'close');
    eq('close stage still has not logged', run.persisted.nights.length, 0);

    const done = reducer(run, { type: 'CLOSER_CLOSE' });
    eq('CLOSER_CLOSE on closing close stage celebrates', done.screen.type, 'celebrate');
    eq('closing ritual logs one night', done.persisted.nights.length, 1);
    eq('celebrate reports the logged night count', done.screen.nights, 1);
    eq('celebrate keeps the card count', done.screen.cards, countAtLanding);
    eq('celebrate cleared landing flag', done.night.landing, false);
  }

  // ---- D5: CLOSER_SKIP -> close stage (still closing) -> CLOSER_CLOSE -> celebrate ----
  {
    let s = startNight(makeState());
    s = reducer(s, { type: 'END' });
    s = reducer(s, { type: 'END' });
    eq('skip-path reaches closing ritual', s.screen.closing, true);
    const skipped = reducer(s, { type: 'CLOSER_SKIP' });
    eq('CLOSER_SKIP moves closing ritual to close', skipped.screen.stage, 'close');
    eq('CLOSER_SKIP keeps closing flag', skipped.screen.closing, true);
    eq('CLOSER_SKIP does not log the night', skipped.persisted.nights.length, 0);
    const done = reducer(skipped, { type: 'CLOSER_CLOSE' });
    eq('CLOSER_CLOSE after skip celebrates', done.screen.type, 'celebrate');
    eq('skip path logs one night', done.persisted.nights.length, 1);
  }

  // ---- D5: CLOSER_CLOSE during the run moves to close; second close finishes ----
  {
    let s = startNight(makeState());
    s = reducer(s, { type: 'END' });
    s = reducer(s, { type: 'END' });
    let r = reducer(s, { type: 'CLOSER_BEGIN' });
    r = reducer(r, { type: 'CLOSER_CLOSE' });
    ok('CLOSER_CLOSE mid-run goes to close stage', r.screen.type === 'closer' && r.screen.stage === 'close', JSON.stringify(r.screen.stage));
    eq('mid-run close does not log yet', r.persisted.nights.length, 0);
    const done = reducer(r, { type: 'CLOSER_CLOSE' });
    eq('close-stage CLOSER_CLOSE celebrates', done.screen.type, 'celebrate');
    eq('mid-run close path logs one night', done.persisted.nights.length, 1);
  }

  // ---- D5: END inside the closing ritual finishes the night; LEAVE too ----
  {
    let s = startNight(makeState());
    s = reducer(s, { type: 'END' });
    s = reducer(s, { type: 'END' });
    const ended = reducer(s, { type: 'END' });
    eq('END inside closing ritual celebrates', ended.screen.type, 'celebrate');
    eq('END inside closing logs one night', ended.persisted.nights.length, 1);

    let s2 = startNight(makeState());
    s2 = reducer(s2, { type: 'END' });
    s2 = reducer(s2, { type: 'END' });
    const left = reducer(s2, { type: 'CLOSER_LEAVE' });
    eq('CLOSER_LEAVE inside closing ritual celebrates', left.screen.type, 'celebrate');
    eq('CLOSER_LEAVE inside closing logs one night', left.persisted.nights.length, 1);
  }

  // ---- D5: no warm landing available -> END goes straight to the closing ritual ----
  {
    const spark = JSON.parse(await readFile(path.join(ROOT, 'content/decks/spark.json'), 'utf8'));
    const closer = JSON.parse(await readFile(path.join(ROOT, 'content/decks/closer.json'), 'utf8'));
    const retired = [...(spark.cards ?? spark), ...(closer.cards ?? closer)].map((c) => c.id);
    const base = makeState({ decks: ['spark', 'closer'], retired });
    const play = {
      ...base,
      screen: { type: 'play', card: { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'x' }, soft: false, landing: false },
      night: { ...base.night, count: 1, cardId: 'spark-001' },
    };
    const noLanding = reducer(play, { type: 'END' });
    eq('END with no warm landing goes straight to closer', noLanding.screen.type, 'closer');
    eq('no-landing closing ritual is anchor', noLanding.screen.game, 'anchor');
    eq('no-landing closing ritual is closing', noLanding.screen.closing, true);
    eq('no-landing closing ritual logs nothing yet', noLanding.persisted.nights.length, 0);
    ok('retired list covers spark + closer', retired.length === 200, String(retired.length));
  }

  // ---- source wiring ----
  {
    const app = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
    const adapter = await readFile(path.join(ROOT, 'src/lib/engine/screen-adapter.ts'), 'utf8');
    ok('Screen adapter mirrors closing flag on closer screen', adapter.includes('closing: next.screen.closing ?? false'));
    ok('App labels closing close button', app.includes("closerState.closing ? 'Finish the night'"));
    ok('App passes firstNight to GamesHub', app.includes('firstNight={persisted.nights.length === 0}'));
    ok('App unlocks wake lock when closing finishes', app.includes('endedNight'));
    const hub = await readFile(path.join(ROOT, 'src/components/GamesHub.svelte'), 'utf8');
    ok('GamesHub imports first-night helper', hub.includes('firstNightSuggestion'));
    ok('GamesHub surfaces first-night suggestion as a Start here row', hub.includes('data-testid="games-first-night"') && hub.includes('class="start-here first-pick"') && !hub.includes('class="chip-badge"'));
    ok('GamesHub does not reorder realGames', /const realGames = \$derived\(rows\.filter\(\(g\) => g\.kind === 'minigame'\)\)/.test(hub));
    const reducerSrc = await readFile(path.join(ROOT, 'src/lib/reducer.ts'), 'utf8');
    ok('reducer first-night floor ignores seen cards', reducerSrc.includes('seen: started.night.seen ?? []'));
    const machine = await readFile(path.join(ROOT, 'src/lib/machine.ts'), 'utf8');
    ok('machine closer screen carries optional closing flag', machine.includes('closing?: boolean'));
    const games = JSON.parse(await readFile(path.join(ROOT, 'content/games.json'), 'utf8'));
    const list = games.games ?? games;
    const anchor = list.find((g) => g.id === 'anchor');
    const cascade = list.find((g) => g.id === 'cascade');
    ok('anchor is the 75s closing ritual', anchor?.closingRitual === true && anchor?.seconds === 75, JSON.stringify(anchor));
    ok('cascade is a single-device minigame', cascade?.kind === 'minigame' && cascade?.players === 1, JSON.stringify(cascade));
    eq('firstNightSuggestion picks cascade from real roster', firstNightSuggestion(list, true), 'cascade');
    eq('firstNightSuggestion hides suggestion after first night', firstNightSuggestion(list, false), null);
    const registry = await readFile(path.join(ROOT, 'src/lib/minigames/registry.ts'), 'utf8');
    ok('cascade is registered as a minigame', registry.includes('cascade'));
    ok('Cascade component exists', existsSync(path.join(ROOT, 'src/components/minigames/Cascade.svelte')));
    const runner = await readFile(path.join(ROOT, 'scripts/run-unit-tests.mjs'), 'utf8');
    ok('unit runner lists first-night suite', runner.includes('tests/first-night.test.mjs'));
  }
}

await main();
console.log(fails.length === 0 ? `\nFIRST NIGHT + CLOSING RITUAL PASS (${pass} assertions)` : `\nFIRST NIGHT + CLOSING RITUAL FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
