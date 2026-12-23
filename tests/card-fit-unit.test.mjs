/**
 * Card-fit decision unit tests (next-50 #22 seam) — pure, no DOM.
 * Run: node --experimental-strip-types --no-warnings tests/card-fit-unit.test.mjs
 */
import { computeFitScale, fitFloorForHeight, FIT_STEP, FIT_TOLERANCE_PX, FIT_MAX_STEPS } from '../src/lib/card-fit.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

ok('fits immediately at scale 1', computeFitScale(() => ({ textOver: 0, speakOver: 0 }), 0.68) === 1);
ok('overflow exactly at tolerance fits', computeFitScale(() => ({ textOver: FIT_TOLERANCE_PX, speakOver: FIT_TOLERANCE_PX }), 0.68) === 1);
ok('shrinks until panels fit', near(computeFitScale((k) => ({ textOver: k > 0.8 ? 40 : 0, speakOver: 0 }), 0.68), 0.8));
ok('speak overflow alone drives shrink', near(computeFitScale((k) => ({ textOver: 0, speakOver: k > 0.88 ? 9 : 1 }), 0.68), 0.88));
ok('never shrinks below floor', computeFitScale(() => ({ textOver: 999, speakOver: 999 }), 0.68) === 0.68);
ok('small-height floor is lower', fitFloorForHeight(599) === 0.54 && fitFloorForHeight(699) === 0.54 && fitFloorForHeight(700) === 0.68 && fitFloorForHeight(800) === 0.68); // 700 since 2026-12-23: at 360x640 the 0.68 floor still hid 61px of prompt (decision #63)
ok('art cards get the low floor at any height', fitFloorForHeight(800, true) === 0.54 && fitFloorForHeight(800, false) === 0.68 && fitFloorForHeight(800) === 0.68);

// measurer is consulted at successive scales (1, .96, .92, ...) — the DOM
// contract Card.svelte relies on when it applies --fit inside the callback
const seen = [];
computeFitScale((k) => { seen.push(k); return { textOver: k > 0.9 ? 5 : 0, speakOver: 0 }; }, 0.68);
ok('scales consulted in step order', seen.length === 4 && near(seen[0], 1) && near(seen[1], 1 - FIT_STEP) && near(seen[2], 1 - 2 * FIT_STEP) && near(seen[3], 1 - 3 * FIT_STEP), seen.join(','));
ok('bounded iterations', seen.length <= FIT_MAX_STEPS);

console.log(fails.length === 0 ? `\nCARD-FIT UNIT PASS (${pass} checks)` : `\nCARD-FIT UNIT FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
