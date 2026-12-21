/**
 * Unit tests for reducer screen transition cases: BROWSE, BROWSE_CLOSE, CUSTOM, CUSTOM_CLOSE.
 * Pure logic, no DOM. Bundles src/lib/reducer.ts with esbuild.
 * Run: node --experimental-strip-types --no-warnings tests/reducer-screen.test.mjs
 *
 * Slice 3 contract (C:/tmp/ember-games/REDUCER-SLICE-3-SCREEN-DESIGN.md):
 * T1 night object identity is preserved (screen-only transitions never copy the night);
 * T2 persisted object identity is preserved so a just-saved custom deck survives the close;
 * T3 the reducer cases are pure and never touch storage/Date/Math.random;
 * T4 screen transitions have NO current-screen guard; already-on-target returns the SAME state;
 * T5 browse/custom surfaces do not read the stale play mirrors (verified in the report);
 * T6 the seeds onDone handler is left untouched.
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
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
    ...(overrides.night || {}),
  };
  return {
    screen: overrides.screen ?? { type: 'setup' },
    night,
    persisted: overrides.persisted ?? {
      names: { a: '', b: '' },
      nights: [],
      retired: [],
      custom: [{ id: 'custom-1', text: 'Test custom', type: 'dare', level: 2, author: 'a', soften: 'Soft' }],
    },
    stageMode: overrides.stageMode ?? false,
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

  // ---- T3 source check: the four reducer cases never touch storage/randomness ----
  const reducerSrc = await readFile(path.join(ROOT, 'src/lib/reducer.ts'), 'utf8');
  const caseBody = (label) => {
    const m = reducerSrc.match(new RegExp(String.raw`case\s+'` + label + String.raw`':([\s\S]*?)(?=\n\s*case\s+'|\n\s*default:)`));
    return m ? m[1] : '';
  };
  for (const label of ['BROWSE', 'BROWSE_CLOSE', 'CUSTOM', 'CUSTOM_CLOSE']) {
    const body = caseBody(label);
    ok(`T3: reducer case ${label} exists`, body.length > 0);
    ok(`T3: reducer case ${label} is storage/randomness-free`,
      !/localStorage|sessionStorage|loadCustom|saveSeeds|Math\.random|\bnew Date\b|\bDate\.now\b|\bwindow\b|\bdocument\b/.test(body),
      body.trim().slice(0, 120));
  }

  // ---- T4: the no-op decision, made explicit (the contract required a written decision) ----
  // Screen transitions are idempotent and the UI is the only thing that knows which screen the
  // user was on, so there is NO guard: BROWSE from any screen transitions. The no-op path is
  // "already on the target screen", and it returns the SAME state object (identity) - the same
  // pattern COMMAND (no tokens) and NEXT (wrong screen) already use. Decided and tested here,
  // not left open.

  // ---- The App half of this slice: the handlers must DISPATCH, not assign ----
  // A source-level check, because a unit test of the reducer alone cannot see the App. If these
  // handlers went back to `screen = 'browse'`, the reducer cases would become dead code and the
  // build, the unit suite and the journey suites would ALL still be green.
  const appSrc = await readFile(path.join(ROOT, 'src/App.svelte'), 'utf8');
  const dispatches = (handler, type) =>
    new RegExp(handler + String.raw`\s*=\s*\{\s*\(\)\s*=>\s*\{\s*dispatch\(\{\s*type:\s*'` + type + String.raw`'`);
  ok('App: onBrowse dispatches BROWSE', dispatches('onBrowse', 'BROWSE').test(appSrc),
    'the setup screen must dispatch BROWSE, not assign screen');
  ok('App: onCustom dispatches CUSTOM', dispatches('onCustom', 'CUSTOM').test(appSrc),
    'the setup screen must dispatch CUSTOM, not assign screen');
  ok('App: the browse close dispatches BROWSE_CLOSE', dispatches('onClose', 'BROWSE_CLOSE').test(appSrc),
    'closing the browser must dispatch BROWSE_CLOSE, not assign screen');
  ok('App: the custom close dispatches CUSTOM_CLOSE', dispatches('onClose', 'CUSTOM_CLOSE').test(appSrc),
    'closing the custom deck must dispatch CUSTOM_CLOSE, not assign screen');
  ok('App: custom close then reloads persisted.custom from storage (T2)',
    /dispatch\(\{\s*type:\s*'CUSTOM_CLOSE'\s*\}\);\s*persisted\.custom\s*=\s*loadCustom\(\)/.test(appSrc),
    'the saved custom deck must be re-read after the reducer close');
  ok('App: nothing assigns screen = browse directly', !/screen\s*=\s*'browse'/.test(appSrc),
    'a bare screen assignment would bypass the reducer');
  ok('App: nothing assigns screen = custom directly', !/screen\s*=\s*'custom'/.test(appSrc),
    'a bare screen assignment would bypass the reducer');
  ok('T6: seeds onDone handler left untouched (saveSeeds + screen = setup)',
    /onDone=\{\(s:\s*Seed\[\]\)\s*=>\s*\{\s*lifecycle\.state\.pendingSeeds\s*=\s*s;\s*saveSeeds\(s\);\s*screen\s*=\s*'setup';\s*\}\}/.test(appSrc),
    'the seeds onDone handler must stay out of this slice');

  // ---- Summary ----
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });
