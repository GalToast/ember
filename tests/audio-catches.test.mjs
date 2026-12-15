/**
 * storageHealth diagnostics test (B5 surface).
 *
 * Covers the noteStorageWrite contract the B4 follow-through relies on:
 * a failed write latches the failure flag the Privacy warning reads;
 * a successful write clears it. Plain-assert style like the other suites;
 * run with --experimental-strip-types (imports the .ts source directly).
 */
import { get } from 'svelte/store';
import { storageHealth, noteStorageWrite } from '../src/lib/storage-health.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`); }
};

storageHealth.set({ failed: false });
noteStorageWrite(false);
check('noteStorageWrite(false) sets failed flag', get(storageHealth).failed === true, get(storageHealth));

noteStorageWrite(true);
check('noteStorageWrite(true) resets failed flag', get(storageHealth).failed === false, get(storageHealth));

console.log(fail === 0 ? `\nAUDIO-CATCHES (storageHealth) PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
