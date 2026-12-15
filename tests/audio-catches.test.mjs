/**
 * storageHealth diagnostics unit tests (audio-catches slice).
 * Run: node --experimental-strip-types --no-warnings tests/audio-catches.test.mjs
 */
import { get } from 'svelte/store';
import { storageHealth, noteStorageWrite } from '../src/lib/storage-health.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

storageHealth.set({ failed: false });
ok('starts clean', get(storageHealth).failed === false);
noteStorageWrite(false);
ok('noteStorageWrite(false) sets the failed flag', get(storageHealth).failed === true);
noteStorageWrite(true);
ok('noteStorageWrite(true) resets the failed flag', get(storageHealth).failed === false);
noteStorageWrite(false);
ok('false re-sets after a true', get(storageHealth).failed === true);
noteStorageWrite(true);
ok('true re-resets after a false', get(storageHealth).failed === false);

if (fails.length) { console.log(`\nFAILED ${fails.length}/${pass + fails.length}`); process.exit(1); }
console.log(`\nALL ${pass} PASS`);
