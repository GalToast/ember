/**
 * Unit tests for src/lib/app-wakelock.ts (audit #29) — fake navigator/document.
 * Run: node --experimental-strip-types --no-warnings tests/wakelock.test.mjs
 */
import { createWakeLockController } from '../src/lib/app-wakelock.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { console.log('ok   ' + name); pass++; }
  else { console.error('FAIL ' + name + (detail ? ' — ' + detail : '')); fail++; }
};

// Fake document: visibilitychange listeners + hidden flag.
const listeners = new Set();
globalThis.document = {
  hidden: false,
  addEventListener: (t, cb) => { if (t === 'visibilitychange') listeners.add(cb); },
  removeEventListener: (t, cb) => listeners.delete(cb),
};
const fireVisibility = () => { for (const cb of [...listeners]) cb(); };

// Fake wakeLock: each request mints a sentinel; release() fires 'release'.
let requests = 0;
const sentinels = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  wakeLock: {
    request: async () => {
      requests++;
      const s = {
        released: false,
        _cbs: [],
        addEventListener(t, cb) { if (t === 'release') this._cbs.push(cb); },
        async release() {
          if (this.released) return;
          this.released = true;
          for (const cb of this._cbs) cb();
        },
      };
      sentinels.push(s);
      return s;
    },
  },
} });

const wl = createWakeLockController();
await wl.lock();
await wl.lock(); // double-request (Shoot) must not leak/overwrite
ok('double lock mints one sentinel', requests === 1 && sentinels.length === 1, `requests=${requests}`);

// Hide auto-releases the sentinel; showing again re-acquires while wanted.
await sentinels[0].release();
document.hidden = true; fireVisibility();
ok('no reacquire while hidden', requests === 1);
document.hidden = false; fireVisibility();
await Promise.resolve(); await Promise.resolve();
ok('reacquires on visible', requests === 2 && !sentinels[1].released);

await wl.unlock();
ok('unlock releases held sentinel', sentinels[1].released);
document.hidden = false; fireVisibility();
await Promise.resolve();
ok('no reacquire after unlock', requests === 2);

// Unlock racing an in-flight request: the late sentinel releases itself.
let resolveReq;
navigator.wakeLock.request = () => new Promise((res) => { resolveReq = res; });
const wl2 = createWakeLockController();
const locking = wl2.lock();
await wl2.unlock();
const late = { released: false, addEventListener() {}, async release() { this.released = true; } };
resolveReq(late);
await locking;
ok('request resolving after unlock self-releases', late.released);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
