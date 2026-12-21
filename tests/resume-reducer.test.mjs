/**
 * Focused contract for task #343's resume flow: RESUME owns the token/turn/release
 * restore instead of App.svelte writing three night fields directly.
 * Run: node tests/resume-reducer.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-resume-reducer-test');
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

function makeState() {
  return {
    screen: { type: 'setup' },
    night: {
      mode: 'mixup',
      decks: ['spark'],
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
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [] },
    stageMode: false,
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
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
await loadAllDecks(); // slice B: lazy decks

  {
    const s = makeState();
    const n = reducer(s, {
      type: 'RESUME',
      tokens: { a: 2, b: 1 },
      turn: 'b',
      release: { holder: 'b', state: 'spent' },
    });
    eq('tokens restored for a', n.night.tokens.a, 2);
    eq('tokens restored for b', n.night.tokens.b, 1);
    eq('turn restored', n.night.turn, 'b');
    eq('release holder restored', n.night.release.holder, 'b');
    eq('release state restored', n.night.release.state, 'spent');
    ok('new night object', n.night !== s.night);
    eq('source tokens untouched', s.night.tokens.a, 3);
    eq('source release untouched', s.night.release.state, 'held');
  }
  {
    const lifecycle = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
    const fn = /function resume\([\s\S]*?\n    \}/.exec(lifecycle)?.[0] ?? '';
    ok('resume dispatches RESUME', fn.includes("type: 'RESUME'"), fn.slice(0, 240));
    ok('resume has no direct token assignment', !fn.includes('night.tokens ='), fn.slice(0, 240));
    ok('resume has no direct turn assignment', !fn.includes('night.turn ='), fn.slice(0, 240));
    ok('resume has no direct release assignment', !fn.includes('night.release ='), fn.slice(0, 240));
    const adapter = await readFile(path.join(ROOT, 'src/lib/engine/screen-adapter.ts'), 'utf8');
    ok('dispatch mirrors release', adapter.includes('release: n.release,'));
  }
}

await main();
console.log(fails.length === 0 ? `\nRESUME REDUCER PASS (${pass} assertions)` : `\nRESUME REDUCER FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
