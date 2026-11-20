/**
 * Unit tests for src/lib/shoot.ts — pure logic, no DOM.
 * Run: node --experimental-strip-types --no-warnings tests/shoot.test.mjs
 */
import {
  makeTargets,
  hitTest,
  shotsToRoundEnd,
  getPromptsForKind,
  isValidTarget,
  SHOTS_PER_MODE,
} from '../src/lib/shoot.ts';

let pass = 0;
let fail = 0;

function assert(name, cond, detail = '') {
  if (cond) {
    console.log('ok   ' + name);
    pass++;
  } else {
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
    fail++;
  }
}

function assertEqual(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  assert(name, ok, 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}

// ---- SHOTS_PER_MODE ----
assert('SHOTS_PER_MODE.target === 4', SHOTS_PER_MODE.target === 4);
assert('SHOTS_PER_MODE.hunt === 5', SHOTS_PER_MODE.hunt === 5);
assert('SHOTS_PER_MODE.partner === 3', SHOTS_PER_MODE.partner === 3);

// ---- shotsToRoundEnd ----
assertEqual('shotsToRoundEnd(target)', shotsToRoundEnd('target'), 4);
assertEqual('shotsToRoundEnd(hunt)', shotsToRoundEnd('hunt'), 5);
assertEqual('shotsToRoundEnd(partner)', shotsToRoundEnd('partner'), 3);

// ---- getPromptsForKind ----
const heartPrompts = getPromptsForKind('heart');
const shapePrompts = getPromptsForKind('shape');
const objectPrompts = getPromptsForKind('object');

assert('heart prompts exist', heartPrompts.length === 5);
assert('shape prompts exist', shapePrompts.length === 5);
assert('object prompts exist', objectPrompts.length === 5);
assert('all heart prompts are strings', heartPrompts.every(function(p) { return typeof p === 'string'; }));
assert('all shape prompts are strings', shapePrompts.every(function(p) { return typeof p === 'string'; }));
assert('all object prompts are strings', objectPrompts.every(function(p) { return typeof p === 'string'; }));
assert('no empty prompts', heartPrompts.concat(shapePrompts, objectPrompts).every(function(p) { return p.length > 0; }));

// ---- makeTargets ----
const viewport = { width: 390, height: 844 }; // iPhone-like

const targetModeTargets = makeTargets('target', 4, viewport);
assert('makeTargets(target, 4) returns 4 targets', targetModeTargets.length === 4);
assert('all targets have valid structure', targetModeTargets.every(isValidTarget));
assert('target radii >= 35', targetModeTargets.every(function(t) { return t.r >= 35; }));
assert('target radii <= 55', targetModeTargets.every(function(t) { return t.r <= 55; }));
assert('target diameters >= 70px (2*r)', targetModeTargets.every(function(t) { return t.r * 2 >= 70; }));
assert('target x within safe margins', targetModeTargets.every(function(t) { return t.x >= 40 && t.x <= viewport.width - 40; }));
assert('target y within safe margins', targetModeTargets.every(function(t) { return t.y >= 60 && t.y <= viewport.height - 60; }));
assert('target kinds are valid', targetModeTargets.every(function(t) { return ['heart', 'shape', 'object'].includes(t.kind); }));
assert('target prompts are non-empty strings', targetModeTargets.every(function(t) { return typeof t.prompt === 'string' && t.prompt.length > 0; }));

var targetIds = targetModeTargets.map(function(t) { return t.id; });
assert('target ids are unique', new Set(targetIds).size === targetModeTargets.length);

// Different modes produce correct counts
const huntTargets = makeTargets('hunt', 5, viewport);
assert('makeTargets(hunt, 5) returns 5 targets', huntTargets.length === 5);
const partnerTargets = makeTargets('partner', 3, viewport);
assert('makeTargets(partner, 3) returns 3 targets', partnerTargets.length === 3);

// Target separation (no overlapping)
function checkSeparation(targets, minSep) {
  minSep = minSep || 100;
  for (var i = 0; i < targets.length; i++) {
    for (var j = i + 1; j < targets.length; j++) {
      var d = Math.hypot(targets[i].x - targets[j].x, targets[i].y - targets[j].y);
      if (d < minSep) return false;
    }
  }
  return true;
}
assert('target mode targets separated', checkSeparation(targetModeTargets));
assert('hunt targets separated', checkSeparation(huntTargets));
assert('partner targets separated', checkSeparation(partnerTargets));

// ---- hitTest ----
const testTarget = { x: 100, y: 200, r: 40, prompt: 'test', kind: 'heart', id: 't-test' };

assert('hitTest center = true', hitTest(100, 200, testTarget));
assert('hitTest inside radius = true', hitTest(120, 210, testTarget)); // dx=20, dy=10, dist~22 < 40
assert('hitTest on edge = true', hitTest(140, 200, testTarget)); // dx=40, dy=0, dist=40
assert('hitTest outside radius = false', !hitTest(150, 200, testTarget)); // dx=50 > 40
assert('hitTest far away = false', !hitTest(0, 0, testTarget));

// Edge case: zero radius (should not happen but test robustness)
const zeroTarget = { x: 100, y: 100, r: 0, prompt: 'z', kind: 'shape', id: 't-zero' };
assert('hitTest zero radius center = true', hitTest(100, 100, zeroTarget));
assert('hitTest zero radius off-center = false', !hitTest(101, 100, zeroTarget));

// ---- isValidTarget ----
assert('isValidTarget valid target', isValidTarget(testTarget));
assert('isValidTarget rejects null', !isValidTarget(null));
assert('isValidTarget rejects missing x', !isValidTarget({ ...testTarget, x: undefined }));
assert('isValidTarget rejects missing y', !isValidTarget({ ...testTarget, y: undefined }));
assert('isValidTarget rejects missing r', !isValidTarget({ ...testTarget, r: undefined }));
assert('isValidTarget rejects missing prompt', !isValidTarget({ ...testTarget, prompt: undefined }));
assert('isValidTarget rejects missing kind', !isValidTarget({ ...testTarget, kind: undefined }));
assert('isValidTarget rejects missing id', !isValidTarget({ ...testTarget, id: undefined }));
assert('isValidTarget rejects invalid kind', !isValidTarget({ ...testTarget, kind: 'invalid' }));
assert('isValidTarget rejects non-object', !isValidTarget('not an object'));
assert('isValidTarget rejects array', !isValidTarget([]));

// ---- Viewport responsiveness ----
const smallViewport = { width: 360, height: 740 };
const smallTargets = makeTargets('target', 4, smallViewport);
assert('small viewport targets fit', smallTargets.every(function(t) { return t.x + t.r <= smallViewport.width && t.y + t.r <= smallViewport.height; }));
assert('small viewport targets >= 70px diameter', smallTargets.every(function(t) { return t.r * 2 >= 70; }));

const largeViewport = { width: 1024, height: 768 };
const largeTargets = makeTargets('target', 4, largeViewport);
assert('large viewport targets fit', largeTargets.every(function(t) { return t.x + t.r <= largeViewport.width && t.y + t.r <= largeViewport.height; }));

// ---- Summary ----
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail > 0) process.exit(1);