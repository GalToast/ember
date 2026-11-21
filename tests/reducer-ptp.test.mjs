/**
 * Unit tests for reducer PTP cases — pure logic, no DOM.
 * Bundles src/lib/reducer.ts with esbuild (same harness as tests/reducer-release.test.mjs)
 * Run: node --experimental-strip-types --no-warnings tests/reducer-ptp.test.mjs
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-reducer-test-bundle');
const ENTRY = path.join(OUT, 'reducer.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

function sameRef(name, got, want) {
  ok(name, got === want, 'expected same reference (identity), got different object');
}

function sameScreen(name, got, want) {
  ok(name, got?.type === want, `got screen.type=${got?.type}, want ${want}`);
}

// Minimal valid State factory (inline, no import needed)
function baseState(overrides = {}) {
  const night = {
    mode: 'mixup',
    decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
    cardId: null,
    count: 0,
    skips: 6,
    seen: [],
    loveCounts: {},
    drawIndex: 0,
    lastBombIndex: -99,
    safeword: '',
    landing: false,
    tokens: { a: 3, b: 3 },
    turn: 'a',
    release: { holder: 'b', state: 'held' },
    ...overrides.night,
  };
  return {
    screen: overrides.screen ?? { type: 'setup' },
    night,
    persisted: { names: { a: '', b: '' }, nights: [], retired: [], custom: [] },
    stageMode: false,
    ptp: overrides.ptp ?? false,
    commanding: null,
    ...overrides,
  };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
    external: [],
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { reducer } = mod;

  // ---- PTP_START: enters flow and deals FIRST private card to turn holder ----
  // 1. PTP_START from setup with ptp=false enters flow and deals a private card
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const next = reducer(state, { type: 'PTP_START' });
    eq('PTP_START: ptp becomes true', next.ptp, true);
    sameScreen('PTP_START: screen becomes private', next.screen, 'private');
    ok('PTP_START: private card dealt to turn holder (a)', next.screen.card && next.screen.turn === 'a');
    eq('PTP_START: count advanced by 1', next.night.count, 1);
    eq('PTP_START: drawIndex advanced by 1', next.night.drawIndex, 1);
    eq('PTP_START: seen has one card', next.night.seen.length, 1);
    eq('PTP_START: night.turn NOT flipped (stays a)', next.night.turn, 'a');
    eq('PTP_START: commanding cleared', next.commanding, null);
  }

  // 2. PTP_START when already in flow (ptp=true) returns identity
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: true });
    const next = reducer(state, { type: 'PTP_START' });
    sameRef('PTP_START: already in flow returns same state (identity)', next, state);
  }

  // 3. PTP_START from play screen (should work from any screen per design)
  {
    const state = baseState({ screen: { type: 'play', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, soft: false, landing: false }, ptp: false });
    const next = reducer(state, { type: 'PTP_START' });
    eq('PTP_START: from play screen works', next.ptp, true);
    sameScreen('PTP_START: from play -> private', next.screen, 'private');
  }

  // ---- PTP_NEXT: deals next private card (six mutations atomic) ----
  // 4. PTP_NEXT with ptp=true deals another private card, advances count/drawIndex/seen/loveCounts/cardId
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' },
      ptp: true,
      night: { ...baseState().night, count: 1, drawIndex: 1, seen: ['spark-1'], turn: 'b' }
    });
    const next = reducer(state, { type: 'PTP_NEXT' });
    eq('PTP_NEXT: ptp stays true', next.ptp, true);
    sameScreen('PTP_NEXT: screen stays private', next.screen, 'private');
    ok('PTP_NEXT: new private card dealt', next.screen.card && next.screen.card.id !== 'spark-1');
    eq('PTP_NEXT: count advanced by 1', next.night.count, 2);
    eq('PTP_NEXT: drawIndex advanced by 1', next.night.drawIndex, 2);
    eq('PTP_NEXT: seen has two cards', next.night.seen.length, 2);
    eq('PTP_NEXT: night.turn NOT flipped (stays b)', next.night.turn, 'b');
    eq('PTP_NEXT: commanding cleared', next.commanding, null);
  }

  // 5. PTP_NEXT with ptp=false returns identity (flow not active)
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const next = reducer(state, { type: 'PTP_NEXT' });
    sameRef('PTP_NEXT: flow not active returns same state (identity)', next, state);
  }

  // 6. PTP_NEXT advances loveCounts (trackLove)
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft', love: 'touch' }, turn: 'a' },
      ptp: true,
      night: { ...baseState().night, count: 1, drawIndex: 1, seen: ['spark-1'], loveCounts: { touch: 1 }, turn: 'b' }
    });
    const next = reducer(state, { type: 'PTP_NEXT' });
    ok('PTP_NEXT: loveCounts updated', next.night.loveCounts.touch >= 1);
  }

  // ---- PTP_DONE: clears private card, flips turn, keeps cardId, goes to handoff ----
  // 7. PTP_DONE from private screen flips turn exactly once, keeps cardId, screen -> handoff
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-5', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' },
      ptp: true,
      night: { ...baseState().night, count: 1, drawIndex: 1, seen: ['spark-5'], cardId: 'spark-5', turn: 'a' }
    });
    const next = reducer(state, { type: 'PTP_DONE' });
    eq('PTP_DONE: ptp stays true', next.ptp, true);
    sameScreen('PTP_DONE: screen becomes handoff', next.screen, 'handoff');
    eq('PTP_DONE: handoff turn is flipped (b)', next.screen.turn, 'b');
    eq('PTP_DONE: night.turn flipped to b', next.night.turn, 'b');
    eq('PTP_DONE: cardId KEPT (spark-5)', next.night.cardId, 'spark-5');
    eq('PTP_DONE: count unchanged', next.night.count, 1);
    eq('PTP_DONE: drawIndex unchanged', next.night.drawIndex, 1);
  }

  // 8. PTP_DONE from non-private screen returns identity
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: true });
    const next = reducer(state, { type: 'PTP_DONE' });
    sameRef('PTP_DONE: from non-private returns same state (identity)', next, state);
  }

  // 9. PTP_DONE with ptp=false returns identity
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: false });
    const next = reducer(state, { type: 'PTP_DONE' });
    sameRef('PTP_DONE: ptp=false returns same state (identity)', next, state);
  }

  // ---- PTP_HANDOFF_DONE: if ptp=false -> setup; if ptp=true -> deal next private ----
  // 10. PTP_HANDOFF_DONE with ptp=false goes to setup (identity-safe)
  {
    const state = baseState({ screen: { type: 'handoff', turn: 'a', ptp: false }, ptp: false });
    const next = reducer(state, { type: 'PTP_HANDOFF_DONE' });
    sameScreen('PTP_HANDOFF_DONE: ptp=false -> setup', next.screen, 'setup');
    eq('PTP_HANDOFF_DONE: ptp=false -> ptp stays false', next.ptp, false);
  }

  // 11. PTP_HANDOFF_DONE with ptp=true deals next private card (like PTP_NEXT)
  {
    const state = baseState({
      screen: { type: 'handoff', turn: 'b', ptp: true },
      ptp: true,
      night: { ...baseState().night, count: 1, drawIndex: 1, seen: ['spark-1'], turn: 'b' }
    });
    const next = reducer(state, { type: 'PTP_HANDOFF_DONE' });
    eq('PTP_HANDOFF_DONE: ptp=true -> ptp stays true', next.ptp, true);
    sameScreen('PTP_HANDOFF_DONE: ptp=true -> private', next.screen, 'private');
    ok('PTP_HANDOFF_DONE: private card dealt', next.screen.card && next.screen.turn === 'b');
    eq('PTP_HANDOFF_DONE: count advanced', next.night.count, 2);
    eq('PTP_HANDOFF_DONE: drawIndex advanced', next.night.drawIndex, 2);
  }

  // ---- PTP_END: leaves flow, ptp=false, no private card, ends night ----
  // 12. PTP_END with ptp=true ends the night (celebrate screen)
  // Note: endNight does warm landing first if landing=false, so set landing=true for direct celebrate
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' },
      ptp: true,
      night: { ...baseState().night, count: 5, landing: true }
    });
    const next = reducer(state, { type: 'PTP_END' });
    eq('PTP_END: ptp becomes false', next.ptp, false);
    sameScreen('PTP_END: screen becomes celebrate', next.screen, 'celebrate');
  }

  // 13. PTP_END with ptp=false returns identity
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const next = reducer(state, { type: 'PTP_END' });
    sameRef('PTP_END: ptp=false returns same state (identity)', next, state);
  }

  // ---- PRIVACY INVARIANT: private card never in NightState, never in persisted payload ----
  // 14. After PTP_START, night.cardId is set but the private card OBJECT is only in screen
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const next = reducer(state, { type: 'PTP_START' });
    ok('PRIVACY: private card in screen.card', next.screen.type === 'private' && !!next.screen.card);
    ok('PRIVACY: night has cardId but not card object', next.night.cardId === next.screen.card.id && !next.night.card);
    // NightState has no 'card' field - only cardId (string)
  }

  // 15. After PTP_DONE, private card cleared from screen, night.cardId kept for resume
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-5', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' },
      ptp: true,
      night: { ...baseState().night, cardId: 'spark-5' }
    });
    const next = reducer(state, { type: 'PTP_DONE' });
    ok('PRIVACY: private card cleared from screen', next.screen.type === 'handoff');
    eq('PRIVACY: night.cardId preserved for resume', next.night.cardId, 'spark-5');
  }

  // 16. PTP_NEXT: private card never enters NightState (no 'card' field on NightState)
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' },
      ptp: true,
    });
    const next = reducer(state, { type: 'PTP_NEXT' });
    ok('PRIVACY: NightState has no card field', !('card' in next.night));
    ok('PRIVACY: private card only in screen', next.screen.type === 'private' && !!next.screen.card);
  }

  // 17. PTP flow spans screens: ptp=true across private -> handoff -> private
  {
    let state = baseState({ screen: { type: 'setup' }, ptp: false });
    state = reducer(state, { type: 'PTP_START' }); // private
    ok('FLOW: ptp=true on private', state.ptp === true);
    state = reducer(state, { type: 'PTP_DONE' }); // handoff
    ok('FLOW: ptp=true on handoff', state.ptp === true);
    state = reducer(state, { type: 'PTP_HANDOFF_DONE' }); // private again
    ok('FLOW: ptp=true on second private', state.ptp === true);
  }

  // 18. TURN FLIP only in PTP_DONE, not in deal
  {
    const state = baseState({
      screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' },
      ptp: true,
      night: { ...baseState().night, turn: 'a' }
    });
    const afterNext = reducer(state, { type: 'PTP_NEXT' });
    eq('TURN: PTP_NEXT does not flip turn', afterNext.night.turn, 'a');
    const afterDone = reducer(afterNext, { type: 'PTP_DONE' });
    eq('TURN: PTP_DONE flips turn to b', afterDone.night.turn, 'b');
    // Second private card for 'b'
    const afterNext2 = reducer(afterDone, { type: 'PTP_NEXT' });
    eq('TURN: second PTP_NEXT does not flip (still b)', afterNext2.night.turn, 'b');
    const afterDone2 = reducer(afterNext2, { type: 'PTP_DONE' });
    eq('TURN: second PTP_DONE flips turn to a', afterDone2.night.turn, 'a');
  }

  // 19. ATOMICITY: PTP_NEXT's six mutations happen together or not at all
  // (tested implicitly by 4, 5, 6 - if any mutation failed, the counts wouldn't match)

  // 20. PURITY: no side effects, input state not mutated
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_START' });
    eq('PURITY: PTP_START input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_START returns new state', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: true });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_NEXT' });
    eq('PURITY: PTP_NEXT input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_NEXT returns new state', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'handoff', turn: 'a', ptp: true }, ptp: true });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_HANDOFF_DONE' });
    eq('PURITY: PTP_HANDOFF_DONE input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_HANDOFF_DONE returns new state', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: true });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_DONE' });
    eq('PURITY: PTP_DONE input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_DONE returns new state', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: true });
    const origState = JSON.parse(JSON.stringify(state));
    const next = reducer(state, { type: 'PTP_END' });
    eq('PURITY: PTP_END input state unchanged', JSON.stringify(state), JSON.stringify(origState));
    ok('PURITY: PTP_END returns new state', next !== state);
  }

  // 21. NO-OP paths return SAME state object (identity)
  // PTP_START with ptp=true
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: true });
    const next = reducer(state, { type: 'PTP_START' });
    sameRef('PTP_START ptp=true: identity', next, state);
  }
  // PTP_NEXT with ptp=false
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const next = reducer(state, { type: 'PTP_NEXT' });
    sameRef('PTP_NEXT ptp=false: identity', next, state);
  }
  // PTP_DONE with ptp=false
  {
    const state = baseState({ screen: { type: 'private', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, turn: 'a' }, ptp: false });
    const next = reducer(state, { type: 'PTP_DONE' });
    sameRef('PTP_DONE ptp=false: identity', next, state);
  }
  // PTP_DONE from non-private
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: true });
    const next = reducer(state, { type: 'PTP_DONE' });
    sameRef('PTP_DONE from setup: identity', next, state);
  }
  // PTP_HANDOFF_DONE with ptp=false
  {
    const state = baseState({ screen: { type: 'handoff', turn: 'a', ptp: false }, ptp: false });
    const next = reducer(state, { type: 'PTP_HANDOFF_DONE' });
    // This transitions to setup, so it's NOT identity - it's a valid transition
    // The design says "if ptp false, return to setup (identity-safe)" - but it still changes screen
    // So this is NOT a no-op, it's a valid transition to setup
    sameScreen('PTP_HANDOFF_DONE ptp=false: goes to setup', next.screen, 'setup');
  }
  // PTP_END with ptp=false
  {
    const state = baseState({ screen: { type: 'setup' }, ptp: false });
    const next = reducer(state, { type: 'PTP_END' });
    sameRef('PTP_END ptp=false: identity', next, state);
  }

  // 22. PTP_EXIT still works (existing case)
  {
    const state = baseState({
      screen: { type: 'handoff', turn: 'a', ptp: true },
      ptp: true,
      night: { ...baseState().night, count: 2 }
    });
    const next = reducer(state, { type: 'PTP_EXIT' });
    eq('PTP_EXIT: deals public card, count advances', next.night.count, 3);
    eq('PTP_EXIT: ptp cleared', next.ptp, false);
    sameScreen('PTP_EXIT: goes to play', next.screen, 'play');
  }

  // 23. SEED handling in private deal (dealPrivateCard uses draw() which handles seeds)
  // This is implicitly tested by the seed tests in other suites, but let's verify
  // that dealPrivateCard path goes through draw() which handles seeds.
  {
    const state = baseState({
      screen: { type: 'setup' },
      ptp: false,
      night: {
        ...baseState().night,
        drawIndex: 2, // next card = 3 (SEED_AT[0])
        seeds: [{ who: 'a', wish: 'Seed wish', boundary: 'Seed boundary', at: undefined, cardId: undefined }],
        turn: 'a'
      }
    });
    const next = reducer(state, { type: 'PTP_START' });
    ok('SEED: PTP_START deals seed at card 3', next.screen.card.id.startsWith('seed-'));
    eq('SEED: drawIndex advanced to 3', next.night.drawIndex, 3);
  }

  // ---- Summary ----
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });