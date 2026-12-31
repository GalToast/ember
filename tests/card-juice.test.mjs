/**
 * Card-juice unit tests — bend / tilt / spring / overshoot math, no DOM.
 * Run: node --experimental-strip-types --no-warnings tests/card-juice.test.mjs
 */
import { dragTransform, flyTransform, rubberBand, smoothToward, springStep, springSettled } from '../src/lib/card-juice.ts';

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
ok('rotation is capped', Math.abs(pose({ dx: 900, vx: 2.5, grabY: -1 }).rot) <= 11);

// bend: leading edge curls toward viewer (rotateY opposes dx), capped
ok('bend opposes drag direction', pose({ dx: 120 }).bendY < 0 && pose({ dx: -120 }).bendY > 0);
ok('bend is capped', Math.abs(pose({ dx: 900, vx: 2.5 }).bendY) <= 16);
// flex v2: soft first touch, smooth saturation, velocity curls at small offset
ok('flex is soft at first touch', Math.abs(pose({ dx: 12 }).flex) < 0.1, String(pose({ dx: 12 }).flex));
ok('flex saturates smoothly, never exceeds 1', pose({ dx: 900, vx: 2.5 }).flex <= 1 && pose({ dx: 300 }).flex > pose({ dx: 150 }).flex && pose({ dx: 150 }).flex > pose({ dx: 60 }).flex);
ok('velocity curls harder at same offset', Math.abs(pose({ dx: 40, vx: 1.8 }).bendY) > Math.abs(pose({ dx: 40, vx: 0 }).bendY) + 3);
ok('flex sign follows drag, rest is flat', pose({ dx: 120 }).flex > 0 && pose({ dx: -120 }).flex < 0 && pose().flex === 0 && pose().bendY === 0);
ok('css carries bend-light vars', /--flex:/.test(pose({ dx: 120 }).css) && /--crease:/.test(pose({ dx: 120 }).css) && /--shadow-x:/.test(pose({ dx: 120 }).css));
ok('crease travels toward leading edge', parseFloat(pose({ dx: 200 }).css.match(/--crease: ([\d.]+)%/)[1]) > 65 && parseFloat(pose({ dx: -200 }).css.match(/--crease: ([\d.]+)%/)[1]) < 35);
ok('velocity leans the card further', pose({ dx: 60, vx: 1.5 }).rot > pose({ dx: 60, vx: 0 }).rot);

// pivot sits under the finger
ok('origin follows grab point (damped, no door-hinge swing)', pose({ grabX: 1, grabY: -1 }).originX === 80 && pose({ grabX: 1, grabY: -1 }).originY === 20);
ok('css carries perspective bend + shear', /perspective\(1150px\)/.test(pose({ dx: 120 }).css) && /skewY/.test(pose({ dx: 120 }).css));

// fly pose: same function list + pivot as drag, so release has no snap
const flyR = flyTransform('right', 0.5, -0.5);
ok('fly keeps drag pivot + bend vars', flyR.includes('transform-origin: 65.0% 35.0%') && flyR.includes('--flex-abs: 1.000'));
ok('fly transform list matches drag list', ['perspective(1150px)','translate3d','rotate(','rotateY(','rotateX(','skewY(','scale('].every((f) => flyR.includes(f) && pose({ dx: 120 }).css.includes(f)));
ok('fly curls away from travel', /rotateY\(-19/.test(flyR) && /rotateY\(19/.test(flyTransform('left', 0, 0)));

// pose smoothing: frame-rate independent, monotonic, no overshoot
ok('smoothing converges without overshoot', (() => { let x = 0; for (let i = 0; i < 120; i++) x = smoothToward(x, 100, 1 / 60); return x === 100; })());
ok('smoothing is frame-rate independent', Math.abs((() => { let x = 0; for (let i = 0; i < 30; i++) x = smoothToward(x, 100, 1 / 30); return x; })() - (() => { let x = 0; for (let i = 0; i < 60; i++) x = smoothToward(x, 100, 1 / 60); return x; })()) < 2);
ok('smoothing lags then catches up (paper trail)', smoothToward(0, 100, 1 / 60) > 20 && smoothToward(0, 100, 1 / 60) < 45);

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
