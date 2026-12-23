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
import { mkdir } from 'node:fs/promises';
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
    mode: 'mixup', decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'], cardId: null,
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
  ok('the battery actually exercised the contract', checked > 0, `checked ${checked} changed night fields`);
  console.log(`event types exercised: ${exercised} dispatches changed state out of ${SCREENS.length * EVENTS.length} tries`);
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
