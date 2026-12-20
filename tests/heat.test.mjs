/**
 * heat meter contract (20-list #12 zero-ref seed): heatDots 1–10 → 5-dot
 * off/half/on ladder with clamping; heatBand thresholds at gate (4) and
 * deep/reserve (5/9); non-finite levels degrade to 0.
 * Run: node --experimental-strip-types --no-warnings tests/heat.test.mjs
 */
import { heatDots, heatBand, METER_DOTS } from '../src/lib/heat.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
const dots = (lv) => heatDots(lv).join(',');
const OFF5 = 'off,off,off,off,off';
const ON5 = 'on,on,on,on,on';

ok('METER_DOTS is 5', METER_DOTS === 5);
ok('always 5 dots', [0, 1, 3, 7, 10].every((lv) => heatDots(lv).length === 5));
ok('level 0 all off', dots(0) === OFF5, dots(0));
ok('level 1 first dot half', dots(1) === 'half,off,off,off,off', dots(1));
ok('level 2 first dot on (boundary fills)', dots(2) === 'on,off,off,off,off', dots(2));
ok('level 3 on+half', dots(3) === 'on,half,off,off,off', dots(3));
ok('level 5 two on + half', dots(5) === 'on,on,half,off,off', dots(5));
ok('level 9 four on + half', dots(9) === 'on,on,on,on,half', dots(9));
ok('level 10 all on', dots(10) === ON5, dots(10));
ok('clamps above 10', dots(99) === ON5, dots(99));
ok('clamps below 0', dots(-4) === OFF5, dots(-4));
ok('NaN degrades to 0', dots(NaN) === OFF5, dots(NaN));
ok('Infinity degrades to 0 (non-finite)', dots(Infinity) === OFF5, dots(Infinity));

ok('band below gate is empty', heatBand(0) === '' && heatBand(3) === '');
ok('band at gate level 4', heatBand(4) === 'l4');
ok('band deep 5-8', heatBand(5) === 'heat-deep' && heatBand(8) === 'heat-deep');
ok('band reserve 9-10', heatBand(9) === 'heat-reserve' && heatBand(10) === 'heat-reserve');
ok('band NaN is empty', heatBand(NaN) === '');

console.log(fails.length === 0 ? `\nHEAT PASS (${pass} checks)` : `\nHEAT FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
