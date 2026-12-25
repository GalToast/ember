/**
 * B4 component/App silent-catch sweep (next-50 milestone 38).
 *
 * Source-contract pin (the release-reducer absence-assertion pattern):
 * every STATE-CHANGING catch site in App/components must report via
 * noteStorageWrite — never a bare swallow — and every BENIGN site must
 * carry its intent comment. Behavior itself is pinned by the journeys
 * (consent-release, rooms, custom, record); this suite pins that the
 * diagnostics wiring does not silently regress.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

const app = read('src/App.svelte');
const coach = read('src/lib/app-coach.ts');
const wakelock = read('src/lib/app-wakelock.ts');
const privacy = read('src/components/Privacy.svelte');
const rooms = read('src/components/Rooms.svelte');
const gorow = read('src/components/GoRow.svelte');
const life = read('src/components/minigames/Life.svelte');

// --- state-changing sites report (true arm + false arm) ---
ok('App book append reports storage health',
  /ember\.book[\s\S]{0,200}noteStorageWrite\(true\)[\s\S]{0,200}noteStorageWrite\(false\)/.test(app));
ok('App counters report storage health',
  /COUNTERS_KEY, serializeCounters[\s\S]{0,160}noteStorageWrite\(true\)[\s\S]{0,160}noteStorageWrite\(false\)/.test(app));
ok('App coach flag write reports storage health',
  /markEconomyCoachDismissed\(\)/.test(app) &&
  /setItem\(ECONOMY_COACH_KEY, '1'\); noteStorageWrite\(true\); \} catch \{ noteStorageWrite\(false\); \}/.test(coach));
ok('Privacy import reports on success AND failure',
  /noteStorageWrite\(true\);\s+secure = localStorage\.getItem\('ember\.secure'\)/.test(privacy) &&
  /noteStorageWrite\(false\);\s+noteFailure\('privacy'\)/.test(privacy) &&
  /That file could not be imported/.test(privacy));
ok('Privacy secure toggle reports both arms',
  /ember\.secure', secure \? '1' : '0'\); noteStorageWrite\(true\); \} catch \{ noteStorageWrite\(false\); \}/.test(privacy));
ok('Rooms webStore.set reports storage health',
  /localStorage\.setItem\(k, v\);\s+noteStorageWrite\(true\);/.test(rooms) &&
  /noteStorageWrite\(false\);/.test(rooms));
ok('Life clearCarry remove reports storage health',
  /localStorage\.removeItem\(CARRY_KEY\);\s+noteStorageWrite\(true\);/.test(life) &&
  /noteStorageWrite\(false\);/.test(life));
ok('Setup install-dismiss writes report storage health (both sites)',
  (gorow.match(/ember\.install-card-dismissed', '1'\); noteStorageWrite\(true\); \} catch \{ noteStorageWrite\(false\); \}/g) || []).length === 2);

// --- no bare-swallow regressions at the classified sites ---
ok('no bare private-mode swallow remains on the coach write', !/ember\.coach\.economy\.v1', '1'\); \} catch \{ \/\* private mode \*\//.test(app + '\n' + coach));
ok('no bare storage-nicety swallow remains on Life clearCarry', !/storage is a nicety/.test(life));

// --- benign sites keep intent comments (spot pins) ---
ok('App wake-lock catch declares benign intent', /benign: wake lock unsupported/.test(app + '\n' + wakelock));
ok('Privacy probe catch declares the actionable surface', /Storage-health warning below is the actionable surface/.test(privacy));
ok('Rooms push catch declares benign intent', /benign: permission denied \/ no SW \/ no VAPID/.test(rooms));

// --- CustomDeck import names the failure (UX50 #30) ---
const custom = read('src/components/CustomDeck.svelte');
ok('CustomDeck import failure names its detail',
  /that file did not import —/.test(custom) && /not valid JSON/.test(custom));

console.log(fails.length === 0 ? `\nB4-COMPONENT-CATCHES PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
process.exit(fails.length === 0 ? 0 : 1);
