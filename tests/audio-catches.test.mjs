/**
 * storageHealth diagnostics unit tests (audio-catches slice).
 * Run: node --experimental-strip-types --no-warnings tests/audio-catches.test.mjs
 */
import { get } from 'svelte/store';
import { storageHealth, noteStorageWrite, resetStorageHealth } from '../src/lib/storage-health.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

resetStorageHealth();
ok('starts clean', get(storageHealth).failed === false);
noteStorageWrite(false);
ok('noteStorageWrite(false) sets the failed flag', get(storageHealth).failed === true);
noteStorageWrite(true);
ok('noteStorageWrite(true) resets the failed flag', get(storageHealth).failed === false);
noteStorageWrite(false);
ok('false re-sets after a true', get(storageHealth).failed === true);
noteStorageWrite(true);
ok('true re-resets after a false', get(storageHealth).failed === false);


// 100-bug #98: one bit cleared by any success (incl. unrelated keys/reads)
resetStorageHealth();
noteStorageWrite(false, 'ember.night');
ok('#98 night failure flags', get(storageHealth).failed === true);
noteStorageWrite(true, 'ember.themes');
ok('#98 unrelated key success does NOT clear night failure', get(storageHealth).failed === true
  && get(storageHealth).keys.join() === 'ember.night', JSON.stringify(get(storageHealth)));
noteStorageWrite(true);
ok('#98 default-bucket success does NOT clear keyed failure', get(storageHealth).failed === true);
noteStorageWrite(false, 'ember.book');
noteStorageWrite(true, 'ember.night');
ok('#98 own-key success clears only itself', get(storageHealth).failed === true
  && get(storageHealth).keys.join() === 'ember.book', JSON.stringify(get(storageHealth)));
noteStorageWrite(true, 'ember.book');
ok('#98 all keys recovered clears flag', get(storageHealth).failed === false);
resetStorageHealth();

if (fails.length) { console.log(`\nFAILED ${fails.length}/${pass + fails.length}`); process.exit(1); }
console.log(`\nALL ${pass} PASS`);
