// storageHealth diagnostics (audio-catches slice) - plain-node harness, no globals.
// Run: node --experimental-strip-types --no-warnings tests/audio-catches.test.mjs
import { get } from 'svelte/store';
import { storageHealth, noteStorageWrite } from '../src/lib/storage-health.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fails.push(name); console.log(`  FAIL ${name}${detail ? ` - ${detail}` : ''}`); }
}

storageHealth.set({ failed: false });
noteStorageWrite(false);
ok('noteStorageWrite(false) sets failed flag', get(storageHealth).failed === true);
noteStorageWrite(true);
ok('noteStorageWrite(true) resets failed flag', get(storageHealth).failed === false);

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
