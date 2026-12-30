/**
 * planWrites completeness - the dual-truth seam.
 *
 * App.svelte mirrors the reducer's State into $state variables through planWrites()
 * plus 16 hand-written write-back lines. A reducer field that changes but is NOT in
 * the plan is silently dropped in the UI. This test asserts the contract directly:
 * for a battery of events, every field the reducer changed must be covered by the plan.
 *
 * Bundles reducer.ts + screen-adapter.ts with esbuild (same harness as reducer-ptp.test.mjs).
 * Run: node tests/plan-writes-completeness.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-plan-writes-bundle');
const ENTRY = path.join(OUT, 'bundle.mjs');

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` - ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` - ${detail}` : '')); }
}

function baseState(overrides = {}) {
  const night = {
    mode: 'mixup', decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'], cardId: null, adultConsent: true,
    count: 0, skips: 6, seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '',
    landing: false, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'b', state: 'held' },
    ...(overrides.night || {}),
  };
  return {
    screen: overrides.screen ?? { type: 'setup' },
    night,
    persisted: overrides.persisted ?? { names: { a: 'Fred', b: 'Christen' }, nights: [], retired: [], custom: [] },
    stageMode: overrides.stageMode ?? false,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    stdin: { contents: "export * from './src/lib/reducer.ts';\nexport * from './src/lib/engine/screen-adapter.ts';\n", resolveDir: ROOT, sourcefile: 'entry.ts' },
    bundle: true, format: 'esm', platform: 'neutral', write: true, outfile: ENTRY,
    logLevel: 'silent', loader: { '.json': 'json' },
  });
  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { reducer, loadAllDecks, planWrites } = mod;
  await loadAllDecks();
  ok('bundle exposes reducer, loadAllDecks and planWrites', !!reducer && !!loadAllDecks && !!planWrites);

  // Every event type the machine declares, with a payload where one is known.
  const TYPES = 'BROWSE BROWSE_CLOSE CLOSER_BEGIN CLOSER_CLOSE CLOSER_LEAVE CLOSER_PICK_COMFORT CLOSER_SKIP CLOSER_START CLOSER_TAP CLOSER_TICK CLOSING_START COMMAND CUSTOM CUSTOM_CLOSE END GAME_AWARD GATE_STAY_UNDER HOME KEEPER_CLEAR KEEPER_PICK KEEP_PLAYING NEXT PTP_DONE PTP_EXIT PTP_NEXT RELEASE_GIFT RELEASE_SPEND RESUME RETIRE SET_SAFEWORD SET_STAGE_MODE SHOOT_EXIT SHOOT_FALLBACK SHOOT_HIT SHOOT_ROUND_END SHOOT_START SKIP SOFTEN START START_NIGHT WHEEL_ACCEPT WHEEL_EXIT WHEEL_LANDED WHEEL_SKIP WHEEL_START'.split(' ');
  const PAYLOAD = {
    SET_SAFEWORD: { word: 'red' },
    SET_STAGE_MODE: { value: true },
    KEEPER_PICK: { cardId: 'spark-1' },
    RETIRE: { cardId: 'spark-1' },
  };
  const EVENTS = TYPES.map((t) => ({ type: t, ...(PAYLOAD[t] || {}) }));
  let exercised = 0;
  const SCREENS = [
    { type: 'setup' },
    { type: 'play', card: { id: 'spark-1', deck: 'spark', text: 'x', type: 'truth', level: 1 }, soft: false, landing: false },
    { type: 'private', card: { id: 'spark-2', deck: 'spark', text: 'y', type: 'truth', level: 1 }, turn: 'a' },
    { type: 'handoff', turn: 'b', ptp: true },
  ];
  let checked = 0, missed = 0;
  for (const screen of SCREENS) {
    for (const ev of EVENTS) {
      const prev = baseState({ screen });
      let next;
      try { next = reducer(prev, ev); } catch { continue; }
      if (!next || next === prev) continue;
      exercised++;
      const current = { cardId: prev.screen.card?.id, mode: prev.night.mode, heatCeiling: 6, decks: prev.night.decks };
      const plan = planWrites(next, prev, current);
      const where = `${screen.type}/${ev.type}`;
      ok(`${where}: screen planned`, plan.screen === next.screen.type, `plan ${plan.screen} vs next ${next.screen.type}`);
      if (next.screen.type === 'private') ok(`${where}: private card planned`, plan.private?.card?.id === next.screen.card.id, `plan ${plan.private?.card?.id} vs next ${next.screen.card.id}`);
      const plannedNight = new Set(Object.keys(plan.night ?? {}));
      for (const k of Object.keys(next.night)) {
        if (next.night[k] === prev.night[k]) continue;
        checked++;
        if (!plannedNight.has(k)) { missed++; ok(`${where}: night.${k} changed -> planned`, false, 'not in plan.night'); }
        else ok(`${where}: night.${k} changed -> planned`, true);
      }
      if (next.night.count !== prev.night.count) ok(`${where}: count planned`, plan.count !== null);
      if (next.night.skips !== prev.night.skips) ok(`${where}: skips planned`, plan.skips !== null);
    }
  }
  // Seed boundary tags: START_NIGHT merges them into night.strikeOut, but the
  // setup chips never contain them. The mirror must carry the merged set or
  // App's night keeps the pre-start set and persistNight erases the seed tags
  // after one draw. The fresh-night award reset rides the same mirror.
  {
    const prev = baseState({
      persisted: { names: { a: 'Fred', b: 'Christen' }, nights: [{ date: '2026-12-29', cards: 3 }], retired: [], custom: [] },
      night: { strikeOut: ['oral'], awardsDealt: 2, lastAwardCardId: 'stale-1' },
    });
    const started = reducer(prev, {
      type: 'START_NIGHT', mode: 'mixup', decks: ['spark'], heatCeiling: 6,
      adultConsent: false, safeword: '', strikeOut: ['oral', 'anal'],
      seeds: [{ who: 'a', wish: 'slow', boundaryTags: ['anal'] }], seen: [],
    });
    const current = { cardId: undefined, mode: prev.night.mode, heatCeiling: 6, decks: prev.night.decks };
    const plan = planWrites(started, prev, current);
    ok('START_NIGHT plan mirrors seed-merged strikeOut', JSON.stringify(plan.night?.strikeOut) === JSON.stringify(['oral', 'anal']), JSON.stringify(plan.night?.strikeOut));
    ok('START_NIGHT plan mirrors award tally reset', plan.night?.awardsDealt === 0, String(plan.night?.awardsDealt));
    ok('START_NIGHT plan clears stale lastAwardCardId', !!plan.night && 'lastAwardCardId' in plan.night && plan.night.lastAwardCardId === undefined);
    // Apply the plan the way App dispatch does, then draw again: tags survive.
    const appNight = { ...prev.night };
    for (const [k, v] of Object.entries(plan.night ?? {})) appNight[k] = v;
    ok('applied mirror carries seed tags into App night', JSON.stringify(appNight.strikeOut) === JSON.stringify(['oral', 'anal']), JSON.stringify(appNight.strikeOut));
    const drawn = reducer(started, { type: 'NEXT' });
    const plan2 = planWrites(drawn, started, { ...current, cardId: started.screen.card?.id });
    ok('strikeOut still mirrored after one more draw', JSON.stringify(plan2.night?.strikeOut) === JSON.stringify(['oral', 'anal']), JSON.stringify(plan2.night?.strikeOut));
  }

  // Award cap: GAME_AWARD reads awardsDealt from the night App hands back, so
  // the tally + stamp must mirror or the cap never engages (farmable awards).
  {
    // fix200 #5: a legitimate award round was opened from live play (returnTo play)
    const closer = { type: 'closer', game: 'cascade', stage: 'run', round: { secondsLeft: 60, rally: 0 }, needsReveal: false, returnTo: { type: 'play', card: { id: 'spark-001', deck: 'spark', type: 'truth', level: 1, text: 'x' }, soft: false, landing: false } };
    const prev = baseState({ screen: closer, night: { drawIndex: 1, count: 1, awardsDealt: 1, lastAwardCardId: 'old-1' } });
    const next = reducer(prev, { type: 'GAME_AWARD' });
    const plan = planWrites(next, prev, { cardId: undefined, mode: prev.night.mode, heatCeiling: 6, decks: prev.night.decks });
    ok('GAME_AWARD plan mirrors awardsDealt at cap', plan.night?.awardsDealt === 2, String(plan.night?.awardsDealt));
    ok('GAME_AWARD plan mirrors lastAwardCardId stamp', plan.night?.lastAwardCardId === next.night.cardId, String(plan.night?.lastAwardCardId));
    // Feed the mirrored night back the way App does: the next award must no-op.
    const appNight = { ...prev.night };
    for (const [k, v] of Object.entries(plan.night ?? {})) appNight[k] = v;
    const again = { ...next, screen: closer, night: appNight };
    ok('mirrored tally makes the award cap engage (no farming)', reducer(again, { type: 'GAME_AWARD' }) === again);
  }

  // persistNight must union the setup chips with the night's seed-merged set,
  // never replace it with the chips alone.
  {
    const appSrc = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
    ok('persistNight unions strikeOut instead of clobbering seed tags',
      appSrc.includes('night.strikeOut = [...new Set([...(night.strikeOut ?? []), ...strikeOut])];')
      && !appSrc.includes('night.strikeOut = [...strikeOut];'));
  }

  ok('the battery actually exercised the contract', checked > 0, `checked ${checked} changed night fields`);
  console.log(`event types exercised: ${exercised} dispatches changed state out of ${SCREENS.length * EVENTS.length} tries`);
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
