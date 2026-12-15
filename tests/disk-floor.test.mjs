/**
 * Disk-floor gate tests — pure logic only (no real fs dependence beyond a
 * shape smoke). Run: node tests/disk-floor.test.mjs
 */
import { freeBytesOf, evaluateFloor, parseFloorGB, DEFAULT_FLOOR_GB } from '../scripts/disk-floor.mjs';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// freeBytesOf math + shape guards
ok('bytes = bsize*bfree', freeBytesOf({ bsize: 4096, bfree: 1000 }) === 4096000);
ok('null stat -> null', freeBytesOf(null) === null);
ok('missing fields -> null', freeBytesOf({ bsize: 4096 }) === null);
ok('zero bsize -> null', freeBytesOf({ bsize: 0, bfree: 5 }) === null);
ok('negative bfree -> null', freeBytesOf({ bsize: 4096, bfree: -1 }) === null);
ok('zero free is a valid number', freeBytesOf({ bsize: 4096, bfree: 0 }) === 0);

// evaluateFloor thresholds (1e9-based GB, matching the script header)
const GB = 1e9;
ok('above floor passes', evaluateFloor(9 * GB, 8.59).ok === true);
ok('exactly at floor passes', evaluateFloor(8.59 * GB, 8.59).ok === true);
ok('below floor fails', evaluateFloor(8 * GB, 8.59).ok === false);
ok('3MB emergency fails loudly', evaluateFloor(3e6, 8.59).ok === false);
ok('null free is not ok (statfs-unavailable)', evaluateFloor(null, 8.59).ok === false && evaluateFloor(null, 8.59).reason === 'statfs-unavailable');
ok('custom floor respected', evaluateFloor(5 * GB, 4).ok === true && evaluateFloor(5 * GB, 6).ok === false);

// parseFloorGB
ok('default floor is 8.59', DEFAULT_FLOOR_GB === 8.59 && parseFloorGB(undefined) === 8.59);
ok('empty env -> default', parseFloorGB('') === 8.59);
ok('valid override parses', parseFloorGB('20') === 20 && parseFloorGB('0.5') === 0.5);
ok('garbage env -> default (never NaN-poisons the gate)', parseFloorGB('lots') === 8.59);
ok('negative env -> default', parseFloorGB('-3') === 8.59);
ok('zero env -> default', parseFloorGB('0') === 8.59);

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
