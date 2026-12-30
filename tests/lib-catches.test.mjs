/**
 * Lib silent-catch routing tests (critique slice C2, salvaged main-lane).
 *
 * The worker draft of this test used jest globals, a nonexistent
 * storageHealth.get(), and `|| true` tautologies — replaced wholesale.
 * What is actually true on gate (verified by reading the sources):
 * saveSeeds / saveThemes / loopback-persist DO route failures via
 * noteStorageWrite(false) (top50-v2 #13 slice). The remaining catches in
 * src/lib are benign fallbacks (parse/lazy/quota) now intent-commented.
 *
 * In node there is no localStorage, so save calls exercise the real catch
 * path: ReferenceError -> catch -> noteStorageWrite(false), observable via
 * subscribe. Source contracts are asserted WITHOUT escape hatches.
 *
 * Run: node --experimental-strip-types --no-warnings tests/lib-catches.test.mjs
 */
import { readFileSync } from 'node:fs';
import { storageHealth, noteStorageWrite, resetStorageHealth } from '../src/lib/storage-health.ts';
import { saveSeeds } from '../src/lib/seeds.ts';
import { saveThemes } from '../src/lib/themes.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
const current = () => {
  let v;
  const unsub = storageHealth.subscribe((s) => { v = s; });
  unsub();
  return v;
};

resetStorageHealth();
ok('starts clean', current().failed === false);

// Real catch-path exercise: no localStorage in node -> save catches -> flag set
saveSeeds([{ who: 'a', wish: 'test wish' }]);
ok('saveSeeds failure routes via noteStorageWrite(false)', current().failed === true);

noteStorageWrite(true);
ok('#98 default success does not clear ember.seeds failure', current().failed === true);
noteStorageWrite(true, 'ember.seeds');
ok('reset works', current().failed === false);

saveThemes({ Music: ['slow'] });
ok('saveThemes failure routes via noteStorageWrite(false)', current().failed === true);

noteStorageWrite(true, 'ember.themes');
ok('reset works again', current().failed === false);

// Source contracts (no escape hatches — these must be literally true)
const seedsSrc = readFileSync(new URL('../src/lib/seeds.ts', import.meta.url), 'utf8');
ok('seeds.ts saveSeeds catch routes', /catch\s*\{[^}]*noteStorageWrite\(false, /.test(seedsSrc));
const themesSrc = readFileSync(new URL('../src/lib/themes.ts', import.meta.url), 'utf8');
ok('themes.ts saveThemes catch routes', /catch\s*\{[^}]*noteStorageWrite\(false, /.test(themesSrc));
const transportSrc = readFileSync(new URL('../src/lib/net/transport.ts', import.meta.url), 'utf8');
ok('transport.ts loopback persist catch routes', /catch\s*\{[^}]*noteStorageWrite\(false, /.test(transportSrc));

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
