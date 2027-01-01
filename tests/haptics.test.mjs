/**
 * haptics contract (20-list #12 zero-ref seed): vocabulary ms values, muted
 * suppression via ember.muted, missing/throwing Vibration API is a no-op.
 * Run: node --experimental-strip-types --no-warnings tests/haptics.test.mjs
 */
import { haptics } from '../src/lib/haptics.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

let calls = [];
let mutedRead = null;
let timers = [];
const realSetTimeout = globalThis.setTimeout;

function install({ nav, muted }) {
  calls = [];
  timers = [];
  Object.defineProperty(globalThis, 'navigator', {
    value: nav, configurable: true, writable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k) => { mutedRead = k; return muted; } },
    configurable: true, writable: true,
  });
}
function recordingNav() {
  return { vibrate: (ms) => { calls.push(ms); return true; } };
}

// vocabulary (unmuted)
install({ nav: recordingNav(), muted: null });
haptics.deal();
haptics.next();
haptics.skip();
haptics.landed();
ok('vocabulary ms values', JSON.stringify(calls) === JSON.stringify([10, 12, 8, 18]), JSON.stringify(calls));
ok('mute switch read from ember.muted key', mutedRead === 'ember.muted', String(mutedRead));

// bomb: two 10ms pulses, second scheduled 18ms later
install({ nav: recordingNav(), muted: null });
globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return 0; };
try { haptics.bomb(); } finally { globalThis.setTimeout = realSetTimeout; }
ok('bomb first pulse immediate', JSON.stringify(calls) === '[10]', JSON.stringify(calls));
ok('bomb second pulse scheduled at 18ms', timers.length === 1 && timers[0].ms === 18, JSON.stringify(timers.map((t) => t.ms)));
timers[0]?.fn();
ok('bomb second pulse fires 10ms', JSON.stringify(calls) === JSON.stringify([10, 10]), JSON.stringify(calls));

// setup vibe picks: felt intensity follows heat; deep vibes double-pulse
install({ nav: recordingNav(), muted: null });
haptics.vibe('chill'); haptics.vibe('mixup'); haptics.vibe('heat');
ok('vibe ms by heat', JSON.stringify(calls) === JSON.stringify([6, 8, 12]), JSON.stringify(calls));
install({ nav: recordingNav(), muted: null });
globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return 0; };
try { haptics.vibe('inferno'); haptics.start(); } finally { globalThis.setTimeout = realSetTimeout; }
ok('deep vibe + start first pulses', JSON.stringify(calls) === JSON.stringify([12, 14]), JSON.stringify(calls));
ok('deep vibe + start second pulses scheduled', timers.length === 2 && timers[0].ms === 26 && timers[1].ms === 30, JSON.stringify(timers.map((t) => t.ms)));
timers.forEach((t) => t.fn());
ok('deep vibe + start second pulses fire', JSON.stringify(calls) === JSON.stringify([12, 14, 12, 14]), JSON.stringify(calls));

// muted suppresses everything
install({ nav: recordingNav(), muted: '1' });
haptics.deal(); haptics.next(); haptics.skip(); haptics.landed(); haptics.bomb(); haptics.vibe('inferno'); haptics.start();
ok('muted: no vibration for any vocab', calls.length === 0, JSON.stringify(calls));

// missing Vibration API: no-op, no throw
install({ nav: {}, muted: null });
let threw = false;
try { haptics.deal(); haptics.bomb(); } catch { threw = true; }
ok('no navigator.vibrate: no-op without throwing', !threw && calls.length === 0);

// no navigator at all
install({ nav: undefined, muted: null });
threw = false;
try { haptics.next(); } catch { threw = true; }
ok('navigator undefined: no-op without throwing', !threw);

// throwing vibrate is swallowed (best-effort contract)
install({ nav: { vibrate: () => { throw new Error('denied'); } }, muted: null });
threw = false;
try { haptics.landed(); } catch { threw = true; }
ok('throwing vibrate swallowed', !threw);

console.log(fails.length === 0 ? `\nHAPTICS PASS (${pass} checks)` : `\nHAPTICS FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
