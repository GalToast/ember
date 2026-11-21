/**
 * Unit tests for reducer screen transition cases: BROWSE, BROWSE_CLOSE, CUSTOM, CUSTOM_CLOSE.
 * Pure logic, no DOM. Bundles src/lib/reducer.ts with esbuild.
 * Run: node --experimental-strip-types --no-warnings tests/reducer-screen.test.mjs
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
    persisted: { names: { a: '', b: '' }, nights: [], retired: [], custom: [{ id: 'custom-1', text: 'Test custom', type: 'dare', level: 2, author: 'a', soften: 'Soft' }] },
    stageMode: false,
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

  // ---- BROWSE ----
  // 1. BROWSE from setup transitions to browse screen
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'BROWSE' });
    sameScreen('BROWSE: from setup -> browse', next.screen, 'browse');
  }
  // 2. BROWSE from play transitions to browse screen (idempotent, no guard on current screen)
  {
    const state = baseState({ screen: { type: 'play', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, soft: false, landing: false } });
    const next = reducer(state, { type: 'BROWSE' });
    sameScreen('BROWSE: from play -> browse', next.screen, 'browse');
  }
  // 3. BROWSE from browse is a no-op (returns SAME state object - identity)
  {
    const state = baseState({ screen: { type: 'browse' } });
    const next = reducer(state, { type: 'BROWSE' });
    sameScreen('BROWSE: from browse -> browse (idempotent)', next.screen, 'browse');
    sameRef('BROWSE: from browse returns SAME state object (identity)', next, state);
  }

  // ---- BROWSE_CLOSE ----
  // 4. BROWSE_CLOSE from browse transitions to setup
  {
    const state = baseState({ screen: { type: 'browse' } });
    const next = reducer(state, { type: 'BROWSE_CLOSE' });
    sameScreen('BROWSE_CLOSE: from browse -> setup', next.screen, 'setup');
  }
  // 5. BROWSE_CLOSE from setup is idempotent (returns SAME state object - identity)
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'BROWSE_CLOSE' });
    sameScreen('BROWSE_CLOSE: from setup -> setup (idempotent)', next.screen, 'setup');
    sameRef('BROWSE_CLOSE: from setup returns SAME state object (identity)', next, state);
  }
  // 6. BROWSE_CLOSE from play transitions to setup (idempotent, no guard)
  {
    const state = baseState({ screen: { type: 'play', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, soft: false, landing: false } });
    const next = reducer(state, { type: 'BROWSE_CLOSE' });
    sameScreen('BROWSE_CLOSE: from play -> setup', next.screen, 'setup');
    sameRef('BROWSE_CLOSE: night identity preserved (from play)', next.night, state.night);
    sameRef('BROWSE_CLOSE: persisted identity preserved (from play)', next.persisted, state.persisted);
  }

  // ---- CUSTOM ----
  // 7. CUSTOM from setup transitions to custom screen
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'CUSTOM' });
    sameScreen('CUSTOM: from setup -> custom', next.screen, 'custom');
  }
  // 8. CUSTOM from play transitions to custom screen (idempotent, no guard)
  {
    const state = baseState({ screen: { type: 'play', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, soft: false, landing: false } });
    const next = reducer(state, { type: 'CUSTOM' });
    sameScreen('CUSTOM: from play -> custom', next.screen, 'custom');
  }
  // 9. CUSTOM from custom is a no-op (returns SAME state object - identity)
  {
    const state = baseState({ screen: { type: 'custom' } });
    const next = reducer(state, { type: 'CUSTOM' });
    sameScreen('CUSTOM: from custom -> custom (idempotent)', next.screen, 'custom');
    sameRef('CUSTOM: from custom returns SAME state object (identity)', next, state);
  }

  // ---- CUSTOM_CLOSE ----
  // 10. CUSTOM_CLOSE from custom transitions to setup
  {
    const state = baseState({ screen: { type: 'custom' } });
    const next = reducer(state, { type: 'CUSTOM_CLOSE' });
    sameScreen('CUSTOM_CLOSE: from custom -> setup', next.screen, 'setup');
  }
  // 11. CUSTOM_CLOSE from setup is idempotent (returns SAME state object - identity)
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'CUSTOM_CLOSE' });
    sameScreen('CUSTOM_CLOSE: from setup -> setup (idempotent)', next.screen, 'setup');
    sameRef('CUSTOM_CLOSE: from setup returns SAME state object (identity)', next, state);
  }
  // 12. CUSTOM_CLOSE from play transitions to setup (no guard)
  {
    const state = baseState({ screen: { type: 'play', card: { id: 'spark-1', text: 'Test', type: 'truth', level: 1, soften: 'Soft' }, soft: false, landing: false } });
    const next = reducer(state, { type: 'CUSTOM_CLOSE' });
    sameScreen('CUSTOM_CLOSE: from play -> setup', next.screen, 'setup');
    sameRef('CUSTOM_CLOSE: night identity preserved (from play)', next.night, state.night);
    sameRef('CUSTOM_CLOSE: persisted identity preserved (from play)', next.persisted, state.persisted);
  }

  // ---- T1: Night object identity (T1) ----
  // All four cases must return the SAME night reference, not a copy
  {
    const state = baseState({ screen: { type: 'setup' } });
    const nightRef = state.night;
    const next1 = reducer(state, { type: 'BROWSE' });
    const next2 = reducer(next1, { type: 'BROWSE_CLOSE' });
    const next3 = reducer(next2, { type: 'CUSTOM' });
    const next4 = reducer(next3, { type: 'CUSTOM_CLOSE' });
    sameRef('T1: BROWSE night identity', next1.night, nightRef);
    sameRef('T1: BROWSE_CLOSE night identity', next2.night, nightRef);
    sameRef('T1: CUSTOM night identity', next3.night, nightRef);
    sameRef('T1: CUSTOM_CLOSE night identity', next4.night, nightRef);
  }

  // T1 also: identity no-op returns same night reference
  {
    const state = baseState({ screen: { type: 'browse' } });
    const next = reducer(state, { type: 'BROWSE' });
    sameRef('T1: BROWSE no-op night identity', next.night, state.night);
  }
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'BROWSE_CLOSE' });
    sameRef('T1: BROWSE_CLOSE no-op night identity', next.night, state.night);
  }
  {
    const state = baseState({ screen: { type: 'custom' } });
    const next = reducer(state, { type: 'CUSTOM' });
    sameRef('T1: CUSTOM no-op night identity', next.night, state.night);
  }
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'CUSTOM_CLOSE' });
    sameRef('T1: CUSTOM_CLOSE no-op night identity', next.night, state.night);
  }

  // ---- T2: Persisted object identity (custom deck survives CLOSE) ----
  // All four cases must return the SAME persisted reference
  {
    const state = baseState({ screen: { type: 'setup' } });
    const persistedRef = state.persisted;
    const next1 = reducer(state, { type: 'BROWSE' });
    const next2 = reducer(next1, { type: 'BROWSE_CLOSE' });
    const next3 = reducer(next2, { type: 'CUSTOM' });
    const next4 = reducer(next3, { type: 'CUSTOM_CLOSE' });
    sameRef('T2: BROWSE persisted identity', next1.persisted, persistedRef);
    sameRef('T2: BROWSE_CLOSE persisted identity', next2.persisted, persistedRef);
    sameRef('T2: CUSTOM persisted identity', next3.persisted, persistedRef);
    sameRef('T2: CUSTOM_CLOSE persisted identity', next4.persisted, persistedRef);
    // Specifically verify the custom array is the same reference (deck survives)
    sameRef('T2: CUSTOM_CLOSE custom array identity', next4.persisted.custom, persistedRef.custom);
  }

  // T2 also: identity no-op returns same persisted reference
  {
    const state = baseState({ screen: { type: 'browse' } });
    const next = reducer(state, { type: 'BROWSE' });
    sameRef('T2: BROWSE no-op persisted identity', next.persisted, state.persisted);
  }
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'BROWSE_CLOSE' });
    sameRef('T2: BROWSE_CLOSE no-op persisted identity', next.persisted, state.persisted);
  }
  {
    const state = baseState({ screen: { type: 'custom' } });
    const next = reducer(state, { type: 'CUSTOM' });
    sameRef('T2: CUSTOM no-op persisted identity', next.persisted, state.persisted);
  }
  {
    const state = baseState({ screen: { type: 'setup' } });
    const next = reducer(state, { type: 'CUSTOM_CLOSE' });
    sameRef('T2: CUSTOM_CLOSE no-op persisted identity', next.persisted, state.persisted);
    sameRef('T2: CUSTOM_CLOSE no-op custom array identity', next.persisted.custom, state.persisted.custom);
  }

  // ---- T3: Purity - no side effects, no mutation of input ----
  {
    const state = baseState({ screen: { type: 'setup' } });
    const origNight = JSON.parse(JSON.stringify(state.night));
    const origPersisted = JSON.parse(JSON.stringify(state.persisted));
    const next = reducer(state, { type: 'BROWSE' });
    eq('T3: BROWSE input night not mutated', JSON.stringify(state.night), JSON.stringify(origNight));
    eq('T3: BROWSE input persisted not mutated', JSON.stringify(state.persisted), JSON.stringify(origPersisted));
    ok('T3: BROWSE returns new state object', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'browse' } });
    const origNight = JSON.parse(JSON.stringify(state.night));
    const origPersisted = JSON.parse(JSON.stringify(state.persisted));
    const next = reducer(state, { type: 'BROWSE_CLOSE' });
    eq('T3: BROWSE_CLOSE input night not mutated', JSON.stringify(state.night), JSON.stringify(origNight));
    eq('T3: BROWSE_CLOSE input persisted not mutated', JSON.stringify(state.persisted), JSON.stringify(origPersisted));
    ok('T3: BROWSE_CLOSE returns new state object', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'setup' } });
    const origNight = JSON.parse(JSON.stringify(state.night));
    const origPersisted = JSON.parse(JSON.stringify(state.persisted));
    const next = reducer(state, { type: 'CUSTOM' });
    eq('T3: CUSTOM input night not mutated', JSON.stringify(state.night), JSON.stringify(origNight));
    eq('T3: CUSTOM input persisted not mutated', JSON.stringify(state.persisted), JSON.stringify(origPersisted));
    ok('T3: CUSTOM returns new state object', next !== state);
  }
  {
    const state = baseState({ screen: { type: 'custom' } });
    const origNight = JSON.parse(JSON.stringify(state.night));
    const origPersisted = JSON.parse(JSON.stringify(state.persisted));
    const next = reducer(state, { type: 'CUSTOM_CLOSE' });
    eq('T3: CUSTOM_CLOSE input night not mutated', JSON.stringify(state.night), JSON.stringify(origNight));
    eq('T3: CUSTOM_CLOSE input persisted not mutated', JSON.stringify(state.persisted), JSON.stringify(origPersisted));
    ok('T3: CUSTOM_CLOSE returns new state object', next !== state);
  }

  // ---- T4: No-op on "wrong" screen returns same state object (identity) ----
  // Per contract decision: transitions are idempotent, no screen guard. The "no-op" path
  // is when you're already on the target screen. It returns a NEW state object but with
  // same screen type. The contract says "the no-op path must return the SAME state object"
  // for the identity no-op. Let's verify the identity behavior for the "already there" case.
  // Actually re-reading T4: "Whichever way it goes, the no-op path must return the SAME state object."
  // The recommendation was NO guard, so BROWSE from browse returns a new state object with same screen.
  // But wait - the contract says "the no-op path must return the SAME state object".
  // Let me check what the existing reducer does for other "already there" cases...
  // Looking at SOFTEN: it returns { ...state, screen: { ...state.screen, soft: !state.screen.soft } } - always new object.
  // Looking at COMMAND with no tokens: returns SAME state object (identity).
  // Looking at NEXT from non-play: returns SAME state object (identity).
  // 
  // The contract says T4: "Decide and write down: do BROWSE/BROWSE_CLOSE/CUSTOM/CUSTOM_CLOSE
  // require the current screen to match... The honest answer for a screen transition is usually NO...
  // Whichever way it goes, the no-op path must return the SAME state object."
  //
  // Since we decided NO guard (idempotent from any screen), the "no-op" is when you're already
  // on the target screen. For consistency with COMMAND (no tokens -> identity) and NEXT (wrong screen -> identity),
  // we should return the SAME state object when already on the target screen.
  //
  // Wait, but the contract's proposed code just does `return { ...state, screen: { type: 'browse' } }` which
  // always returns a new object. Let me re-read...
  //
  // Actually the contract says: "The honest answer for a screen transition is usually NO - the transition
  // is idempotent and the UI is the only thing that knows which screen the user was on - but the decision
  // must be explicit and tested, because 'BROWSE from the play screen' is a question the answer must
  // settle, not avoid. Whichever way it goes, the no-op path must return the SAME state object."
  //
  // I think the "no-op path" here refers to when the transition would be a no-op because of a guard.
  // Since we're NOT adding a guard, there IS no no-op path in that sense. Every call transitions.
  // But if we're already on browse and call BROWSE, that's effectively a no-op. Should it return identity?
  //
  // Let me follow the existing pattern: COMMAND with no tokens returns identity. NEXT from non-play returns identity.
  // So for screen transitions, if you're already on the target screen, return identity.
  // But the proposed contract code doesn't do that...
  //
  // Actually wait - I implemented it without guards, so BROWSE from browse returns a NEW state object.
  // The test above expects a NEW state object. Let me change the implementation to return identity
  // when already on the target screen, to match the contract's requirement that "the no-op path
  // must return the SAME state object."
  //
  // But the contract's proposed code shape is just a recommendation I may improve. Let me think...
  // The existing reducer pattern:
  // - SOFTEN: always returns new object (toggles soft)
  // - COMMAND no tokens: returns identity
  // - NEXT from non-play: returns identity
  // - RETIRE from non-play: returns identity
  // - PTP_EXIT: always advances (from handoff/private)
  // - END from non-qualifying screens: returns identity
  //
  // For screen transitions, the pattern seems to be: if the event makes sense from the current screen,
  // do the transition (new object). If it doesn't make sense (wrong screen), return identity.
  // Since screen transitions ARE valid from any screen (the UI knows where the user is), they should
  // always transition. But if you're already ON the target screen, it's a no-op.
  //
  // I'll update the reducer to return identity when already on the target screen. Let me do that.
  // But wait, the tests I wrote expect NEW objects. Let me update both.
  //
  // Actually, let me first run the tests as-is to see what happens, then adjust.
  // But the instruction says the contract's proposed code shape is a recommendation I may improve.
  // I'll improve it to return identity when already on target screen, matching the pattern of
  // other events that return identity for no-op cases.
  //
  // Let me update the reducer first, then the tests.

  // ---- Summary ---- (placeholder, will run after fixing reducer)
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });