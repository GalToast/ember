/**
 * B4 lib-sweep tests: state-changing storage failures in game.clearNight,
 * themes.clearThemes, seeds.saveSeeds/clearSeeds must surface via
 * storageHealth (never bare-swallowed); successes clear the flag.
 * Bundles the three modules with esbuild (like game.test.mjs) so they
 * share one storageHealth instance, with a throwing localStorage stub.
 * Run: node tests/b4-lib-catches.test.mjs
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-b4-lib-test');
const ENTRY = path.join(OUT, 'bundle.mjs');

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const mode = { setThrows: false, removeThrows: false };
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { if (mode.setThrows) throw new Error('quota'); store.set(k, String(v)); },
  removeItem: (k) => { if (mode.removeThrows) throw new Error('denied'); store.delete(k); },
};

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    stdin: {
      contents: [
        "export * as game from './src/lib/game.svelte.ts';",
        "export * as themes from './src/lib/themes.ts';",
        "export * as seeds from './src/lib/seeds.ts';",
        "export { storageHealth } from './src/lib/storage-health.ts';",
      ].join('\n'),
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { get } = await import('svelte/store');
  const { game, themes, seeds, storageHealth } = mod;
  const failed = () => get(storageHealth).failed;

  ok('starts clean', failed() === false);

  mode.removeThrows = true;
  game.clearNight();
  ok('clearNight remove failure flags storageHealth', failed() === true);
  mode.removeThrows = false;
  game.clearNight();
  ok('clearNight success clears flag', failed() === false);

  mode.removeThrows = true;
  themes.clearThemes();
  ok('clearThemes remove failure flags', failed() === true);
  mode.removeThrows = false;
  themes.clearThemes();
  ok('clearThemes success clears flag', failed() === false);

  mode.setThrows = true;
  seeds.saveSeeds([{ who: 'a', wish: 'tonight', boundary: '' }]);
  ok('saveSeeds write failure flags', failed() === true);
  mode.setThrows = false;
  seeds.saveSeeds([{ who: 'a', wish: 'tonight', boundary: '' }]);
  ok('saveSeeds success clears flag', failed() === false);

  mode.removeThrows = true;
  seeds.clearSeeds();
  ok('clearSeeds remove failure flags', failed() === true);
  mode.removeThrows = false;
  seeds.clearSeeds();
  ok('clearSeeds success clears flag', failed() === false);

  console.log(`\n${pass} PASS, ${fails.length} FAIL`);
  if (fails.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
