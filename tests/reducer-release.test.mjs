/**
 * Unit tests for reducer RELEASE_SPEND and RELEASE_GIFT cases — pure logic, no DOM.
 * Bundles src/lib/reducer.ts with esbuild (same harness as tests/game.test.mjs) because
 * the reducer imports ./game.svelte which uses Svelte 5 runes.
 * Run: node --experimental-strip-types --no-warnings tests/reducer-release.test.mjs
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
    screen: { type: 'setup' },
    night,
    persisted: { names: { a: '', b: '' }, nights: [], retired: [], custom: [] },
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
    external: [], // bundle everything
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { reducer } = mod;

  // ---- RELEASE_SPEND ----
  // 1. flips state to 'spent' and KEEPS the holder
  {
    const state = baseState();
    const next = reducer(state, { type: 'RELEASE_SPEND' });
    eq('RELEASE_SPEND: release.state becomes spent', next.night.release?.state, 'spent');
    eq('RELEASE_SPEND: holder stays b', next.night.release?.holder, 'b');
    // turn, tokens, drawIndex unchanged
    eq('RELEASE_SPEND: turn unchanged', next.night.turn, 'a');
    eq('RELEASE_SPEND: tokens unchanged', JSON.stringify(next.night.tokens), JSON.stringify({ a: 3, b: 3 }));
    eq('RELEASE_SPEND: drawIndex unchanged', next.night.drawIndex, 0);
  }

  // 2. no-op when release is missing (state must come back UNCHANGED - assert identity)
  {
    const state = baseState({ night: { ...baseState().night, release: null } });
    const next = reducer(state, { type: 'RELEASE_SPEND' });
    sameRef('RELEASE_SPEND: missing release returns same state object', next, state);
  }

  // 3. no-op when release.state !== 'held' (e.g., 'spent' or 'gifted')
  {
    const state = baseState({ night: { ...baseState().night, release: { holder: 'b', state: 'spent' } } });
    const next = reducer(state, { type: 'RELEASE_SPEND' });
    sameRef('RELEASE_SPEND: spent release returns same state object', next, state);
  }
  {
    const state = baseState({ night: { ...baseState().night, release: { holder: 'b', state: 'gifted' } } });
    const next = reducer(state, { type: 'RELEASE_SPEND' });
    sameRef('RELEASE_SPEND: gifted release returns same state object', next, state);
  }

  // ---- RELEASE_GIFT ----
  // 4. flips holder to the other player and KEEPS state 'held'
  {
    const state = baseState(); // holder 'b', state 'held'
    const next = reducer(state, { type: 'RELEASE_GIFT' });
    eq('RELEASE_GIFT: holder flips to a', next.night.release?.holder, 'a');
    eq('RELEASE_GIFT: state stays held', next.night.release?.state, 'held');
    // turn, tokens, drawIndex unchanged
    eq('RELEASE_GIFT: turn unchanged', next.night.turn, 'a');
    eq('RELEASE_GIFT: tokens unchanged', JSON.stringify(next.night.tokens), JSON.stringify({ a: 3, b: 3 }));
    eq('RELEASE_GIFT: drawIndex unchanged', next.night.drawIndex, 0);
  }

  // 5. gift from 'a' flips to 'b'
  {
    const state = baseState({ night: { ...baseState().night, release: { holder: 'a', state: 'held' } } });
    const next = reducer(state, { type: 'RELEASE_GIFT' });
    eq('RELEASE_GIFT: holder a flips to b', next.night.release?.holder, 'b');
    eq('RELEASE_GIFT: state stays held', next.night.release?.state, 'held');
  }

  // 6. no-op when release is missing (assert identity)
  {
    const state = baseState({ night: { ...baseState().night, release: null } });
    const next = reducer(state, { type: 'RELEASE_GIFT' });
    sameRef('RELEASE_GIFT: missing release returns same state object', next, state);
  }

  // 7. no-op when release.state !== 'held'
  {
    const state = baseState({ night: { ...baseState().night, release: { holder: 'b', state: 'spent' } } });
    const next = reducer(state, { type: 'RELEASE_GIFT' });
    sameRef('RELEASE_GIFT: spent release returns same state object', next, state);
  }
  {
    const state = baseState({ night: { ...baseState().night, release: { holder: 'b', state: 'gifted' } } });
    const next = reducer(state, { type: 'RELEASE_GIFT' });
    sameRef('RELEASE_GIFT: gifted release returns same state object', next, state);
  }

  // ---- Summary ----
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });