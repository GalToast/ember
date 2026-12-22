/** Service-worker update watcher unit tests (50-shittiest 2026-12-14 Tier-1 #6).
 * Pure decision tests with fake registration/worker objects — no DOM, no browser.
 * Run: node --experimental-strip-types --no-warnings tests/sw-update.test.mjs
 */
import { watchServiceWorkerUpdate, shouldShowUpdatePrompt, isUpdateTransition } from '../src/lib/sw-update.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }

}

class FakeWorker {
  constructor() { this.state = 'installing'; this._l = new Map(); }
  addEventListener(type, fn) {
    const a = this._l.get(type) ?? [];
    a.push(fn);
    this._l.set(type, a);
  }
  setState(s) {
    this.state = s;
    for (const fn of this._l.get('statechange') ?? []) fn();
  }
}

class FakeReg {
  constructor() { this.installing = null; this.waiting = null; this._l = new Map(); }
  addEventListener(type, fn) {
    const a = this._l.get(type) ?? [];
    a.push(fn);
    this._l.set(type, a);
  }
  emitUpdateFound() { for (const fn of this._l.get('updatefound') ?? []) fn(); }
}

// 0. new helper: shouldShowUpdatePrompt never returns true on first-ever install
{
  const reg = { installing: null, waiting: null };
  ok('shouldShowUpdatePrompt: no controller → false', shouldShowUpdatePrompt(reg, false) === false);
  ok('shouldShowUpdatePrompt: with controller but no waiting → false', shouldShowUpdatePrompt(reg, true) === false);
  ok('shouldShowUpdatePrompt: with controller + waiting (installed) → true', shouldShowUpdatePrompt({ installing: null, waiting: { state: 'installed' } }, true) === true);
}

// 1. first-ever install (no controller yet) NEVER prompts
{
  const reg = new FakeReg();
  let shown = 0;
  watchServiceWorkerUpdate(reg, false, () => shown++);
  const w = new FakeWorker();
  reg.installing = w;
  reg.emitUpdateFound();
  w.setState('installed');
  w.setState('activated');
  ok('first install (no controller) never prompts', shown === 0, String(shown));
}

// 2. new worker activates while a controller exists → prompt once
{
  const reg = new FakeReg();
  let shown = 0;
  watchServiceWorkerUpdate(reg, true, () => shown++);
  const w = new FakeWorker();
  reg.installing = w;
  reg.emitUpdateFound();
  w.setState('installed'); // skipWaiting path: no waiting stage
  ok('installed without waiting does not prompt yet', shown === 0, String(shown));
  w.setState('activated');
  ok('activated on a controlled page prompts', shown === 1, String(shown));
  w.setState('redundant');
  ok('prompt fires at most once', shown === 1, String(shown));
}

// 2b. isUpdateTransition: activated fires true
{
  ok('isUpdateTransition: activated with controller → true', isUpdateTransition('activated', null, true) === true);
  ok('isUpdateTransition: activated without controller → false', isUpdateTransition('activated', null, false) === false);
  ok('isUpdateTransition: activated no regWaiting → true (activated always wins)', isUpdateTransition('activated', undefined, true) === true);
}

// 2c. isUpdateTransition: installed + waiting fires true
{
  ok('isUpdateTransition: installed + waiting with controller → true', isUpdateTransition('installed', { state: 'installed' }, true) === true);
  ok('isUpdateTransition: installed + waiting without controller → false', isUpdateTransition('installed', { state: 'installed' }, false) === false);
  ok('isUpdateTransition: installed without waiting → false', isUpdateTransition('installed', null, true) === false);
}

// 3. non-skipWaiting path: installed + waiting → prompt
{
  const reg = new FakeReg();
  let shown = 0;
  watchServiceWorkerUpdate(reg, true, () => shown++);
  const w = new FakeWorker();
  reg.installing = w;
  reg.emitUpdateFound();
  reg.waiting = w;
  w.setState('installed');
  ok('installed + waiting prompts', shown === 1, String(shown));
}

// 3b. shouldShowUpdatePrompt: pre-existing waiting worker
{
  const reg = { installing: null, waiting: { state: 'installed' } };
  ok('shouldShowUpdatePrompt: with controller + waiting → true', shouldShowUpdatePrompt(reg, true) === true);
  ok('shouldShowUpdatePrompt: without controller + waiting → false', shouldShowUpdatePrompt(reg, false) === false);
}

// 4. a worker already waiting at registration time prompts on a controlled page
{
  const reg = new FakeReg();
  reg.waiting = new FakeWorker();
  let shown = 0;
  watchServiceWorkerUpdate(reg, true, () => shown++);
  ok('pre-existing waiting worker prompts', shown === 1, String(shown));
  const reg2 = new FakeReg();
  reg2.waiting = new FakeWorker();
  let shown2 = 0;
  watchServiceWorkerUpdate(reg2, false, () => shown2++);
  ok('pre-existing waiting worker without controller does not prompt', shown2 === 0, String(shown2));
}

// 5. worker already installing at registration time is still watched
{
  const reg = new FakeReg();
  reg.installing = new FakeWorker();
  let shown = 0;
  watchServiceWorkerUpdate(reg, true, () => shown++);
  reg.installing.setState('activated');
  ok('pre-existing installing worker is watched to activation', shown === 1, String(shown));
}

// 5b. shouldShowUpdatePrompt: installing worker watched to activation
{
  const reg = { installing: { state: 'activated' }, waiting: null };
  ok('shouldShowUpdatePrompt: installing→activated with controller → false (no waiting yet)', shouldShowUpdatePrompt(reg, true) === false);
}

// 6. cancel function stops any future prompt
{
  const reg = new FakeReg();
  let shown = 0;
  const cancel = watchServiceWorkerUpdate(reg, true, () => shown++);
  cancel();
  const w = new FakeWorker();
  reg.installing = w;
  reg.emitUpdateFound();
  w.setState('activated');
  ok('cancelled watcher does not prompt', shown === 0, String(shown));
}

console.log(fails.length === 0 ? `\nSW UPDATE PASS (${pass} checks)` : `\nSW UPDATE FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);