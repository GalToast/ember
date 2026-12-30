/**
 * Card-juice unit tests — bend / tilt / spring / overshoot math, no DOM.
 * Run: node --experimental-strip-types --no-warnings tests/card-juice.test.mjs
 */
import { dragTransform, rubberBand, springStep, springSettled } from '../src/lib/card-juice.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const pose = (over = {}) => dragTransform({ dx: 0, dy: 0, vx: 0, grabX: 0, grabY: 0, ...over });

// rubber band: 1:1 inside the limit, resisted beyond it
ok('rubber band is 1:1 inside limit', rubberBand(120, 234) === 120);
ok('rubber band resists past limit', rubberBand(334, 234) === 234 + 35 && rubberBand(-334, 234) === -269);

// torque: same drag, top grab turns more than bottom grab, sign follows dx
const top = pose({ dx: 120, grabY: -1 });
const bottom = pose({ dx: 120, grabY: 1 });
ok('top grab torques more than bottom grab', top.rot > bottom.rot && bottom.rot > 0, `${top.rot} vs ${bottom.rot}`);
ok('rotation sign follows drag direction', pose({ dx: -120 }).rot < 0);
ok('rotation is capped', Math.abs(pose({ dx: 900, vx: 2.5, grabY: -1 }).rot) <= 12);

// bend: leading edge curls toward viewer (rotateY opposes dx), capped
ok('bend opposes drag direction', pose({ dx: 120 }).bendY < 0 && pose({ dx: -120 }).bendY > 0);
ok('bend is capped', Math.abs(pose({ dx: 900, vx: 2.5 }).bendY) <= 13);
ok('velocity leans the card further', pose({ dx: 60, vx: 1.5 }).rot > pose({ dx: 60, vx: 0 }).rot);

// pivot sits under the finger
ok('origin follows grab point', pose({ grabX: 1, grabY: -1 }).originX === 88 && pose({ grabX: 1, grabY: -1 }).originY === 12);
ok('css carries perspective bend + squash', /perspective\(900px\)/.test(pose({ dx: 120 }).css) && /skewY/.test(pose({ dx: 120 }).css));

// spring: released off-centre it must OVERSHOOT past rest, then settle
let s = { x: 72, v: 0 };
let minX = Infinity;
let t = 0;
while (!springSettled(s) && t < 2) { s = springStep(s, 1 / 60); minX = Math.min(minX, s.x); t += 1 / 60; }
ok('spring overshoots past rest', minX < -6, `min ${minX.toFixed(1)}px`);
ok('spring settles home', springSettled(s) && Math.abs(s.x) < 0.4, `x=${s.x.toFixed(2)}`);
ok('spring settles in juice time, not forever', t > 0.25 && t < 0.9, `${t.toFixed(2)}s`);

// a flick toward centre carries through harder than a dead release
let f = { x: 40, v: -650 };
let fMin = Infinity;
for (let i = 0; i < 90; i++) { f = springStep(f, 1 / 60); fMin = Math.min(fMin, f.x); }
ok('release velocity feeds the overshoot', fMin < -10, `min ${fMin.toFixed(1)}px`);

// dt clamp: one huge step (backgrounded tab) cannot explode the spring
const jumped = springStep({ x: 72, v: 0 }, 5);
ok('dt is clamped', Number.isFinite(jumped.x) && Math.abs(jumped.x) < 200, `x=${jumped.x}`);

console.log(fails.length === 0 ? `\nCARD-JUICE PASS (${pass} checks)` : `\nCARD-JUICE FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
