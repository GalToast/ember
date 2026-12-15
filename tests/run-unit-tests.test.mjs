/**
 * Runner integrity checks (top-25 #11): the list is the contract — every
 * listed file exists, order anchors match the old chain ends, no orphans.
 * Run: node --experimental-strip-types --no-warnings tests/run-unit-tests.test.mjs
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { UNIT_TESTS, findOrphans } from '../scripts/run-unit-tests.mjs';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const ROOT = path.resolve(import.meta.dirname, '..');
ok('list is non-empty', UNIT_TESTS.length >= 50, String(UNIT_TESTS.length));
ok('first suite is near-dupe-audit', UNIT_TESTS[0].at(-1) === 'scripts/near-dupe-audit.mjs');
const idx = (f) => UNIT_TESTS.findIndex((a) => a.at(-1) === f);
ok('tail suites keep append order (sw-update < runner integrity < chunk budget) and count-registry is listed', idx('tests/sw-update.test.mjs') !== -1 && idx('tests/sw-update.test.mjs') < idx('tests/run-unit-tests.test.mjs') && idx('tests/run-unit-tests.test.mjs') < idx('tests/chunk-budget.test.mjs') && idx('tests/count-registry.test.mjs') !== -1, `sw=${idx('tests/sw-update.test.mjs')} runner=${idx('tests/run-unit-tests.test.mjs')} chunk=${idx('tests/chunk-budget.test.mjs')} counts=${idx('tests/count-registry.test.mjs')}`);
const missing = UNIT_TESTS.map((argv) => argv.at(-1)).filter((f) => !existsSync(path.join(ROOT, f)));
ok('every listed file exists on disk', missing.length === 0, missing.join(', '));
const dupes = UNIT_TESTS.map((a) => a.at(-1)).filter((f, i, arr) => arr.indexOf(f) !== i);
ok('no suite listed twice', dupes.length === 0, dupes.join(', '));
ok('strip-types suites carry the flags', UNIT_TESTS.filter((a) => a.includes('--experimental-strip-types')).every((a) => a.includes('--no-warnings')));
ok('no orphan unit tests on disk', findOrphans().length === 0, findOrphans().join(', '));

console.log(fails.length === 0 ? `\nRUN-UNIT-TESTS PASS (${pass} checks)` : `\nRUN-UNIT-TESTS FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
