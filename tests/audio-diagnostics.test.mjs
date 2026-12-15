/**
 * audioHealth diagnostics unit tests (B4 follow-through for audio.svelte.ts).
 * Bundles src/lib/audio-health.ts (plain module, no runes) with esbuild then asserts.
 * Run: node tests/audio-diagnostics.test.mjs
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-audio-diagnostics-test');
const ENTRY = path.join(OUT, 'audio.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/audio-health.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  const { get } = await import('svelte/store');
  const { audioHealth, noteAudioStateChange } = mod;

  audioHealth.set({ failed: false });
  ok('starts clean', get(audioHealth).failed === false);
  noteAudioStateChange(false);
  ok('noteAudioStateChange(false) sets the failed flag', get(audioHealth).failed === true);
  noteAudioStateChange(true);
  ok('noteAudioStateChange(true) resets the failed flag', get(audioHealth).failed === false);
  noteAudioStateChange(false);
  ok('false re-sets after a true', get(audioHealth).failed === true);
  noteAudioStateChange(true);
  ok('true re-resets after a false', get(audioHealth).failed === false);

  if (fails.length) { console.log(`\nFAILED ${fails.length}/${pass + fails.length}`); process.exit(1); }
  console.log(`\nALL ${pass} PASS`);
}

main().catch((e) => { console.error(e); process.exit(1); });
