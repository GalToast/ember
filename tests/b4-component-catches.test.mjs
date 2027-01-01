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
  /ember\.book[\s\S]{0,200}noteStorageWrite\(true, 'ember\.book'\)[\s\S]{0,200}noteStorageWrite\(false, 'ember\.book'\)/.test(app));
ok('App counters report storage health',
  /COUNTERS_KEY, serializeCounters[\s\S]{0,160}noteStorageWrite\(true, COUNTERS_KEY\)[\s\S]{0,160}noteStorageWrite\(false, COUNTERS_KEY\)/.test(app));
ok('App coach flag write reports storage health',
  /markEconomyCoachDismissed\(\)/.test(app) &&
  /setItem\(ECONOMY_COACH_KEY, '1'\); noteStorageWrite\(true, ECONOMY_COACH_KEY\); \} catch \{ noteStorageWrite\(false, ECONOMY_COACH_KEY\); \}/.test(coach));
ok('Privacy import reports on success AND failure',
  /for \(const key of Object\.keys\(p\.incoming\)\) noteStorageWrite\(true, key\);/.test(privacy) &&
  /noteStorageWrite\(false, key\);[\s\S]{0,80}noteFailure\('privacy'\)/.test(privacy) &&
  /That file could not be imported/.test(privacy));
ok('Privacy secure toggle reports both arms',
  /ember\.secure', secure \? '1' : '0'\); noteStorageWrite\(true, 'ember\.secure'\); \} catch \{ noteStorageWrite\(false, 'ember\.secure'\); \}/.test(privacy));
ok('Rooms webStore.set reports storage health',
  /localStorage\.setItem\(k, v\);\s+noteStorageWrite\(true, k\);/.test(rooms) &&
  /noteStorageWrite\(false, k\);/.test(rooms));
ok('Life clearCarry remove reports storage health',
  /localStorage\.removeItem\(CARRY_KEY\);\s+noteStorageWrite\(true, CARRY_KEY\);/.test(life) &&
  /noteStorageWrite\(false, CARRY_KEY\);/.test(life));
ok('Setup install-dismiss writes report storage health (both sites)',
  (gorow.match(/ember\.install-card-dismissed', '1'\); noteStorageWrite\(true, 'ember\.install-card-dismissed'\); \} catch \{ noteStorageWrite\(false, 'ember\.install-card-dismissed'\); \}/g) || []).length === 2);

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

// --- 100-bug lane-h source pins ---
ok('#8 deleteAll drops staged import before deleting',
  /async function deleteAll\(\) \{[\s\S]{0,400}pendingImport = null;/.test(privacy));
const kept = read('src/components/Kept.svelte');
ok('#33 Kept only says Noted after a landed write',
  /localStorage\.setItem\(BOOK_KEY[\s\S]{0,600}saved = 'Noted\.';/.test(kept)
  && /could not be saved on this phone/.test(kept));
ok('#33 CustomDeck keeps draft / reverts on failed save',
  /if \(!saveCustom\(next\)\)/.test(custom) && /your draft is still here/.test(custom)
  && /nothing was imported/.test(custom));
ok('#95 CustomDeck import filters per entry and dedupes in-file',
  /malformed\+\+/.test(custom) && /seen\.add\(norm\(card\.text\)\)/.test(custom)
  && /sanitizeCard\(/.test(custom));
ok('#78 swipe-undo cleared by token/retire/soften/release',
  (app.match(/clearSwipeUndo\(\);/g) || []).length >= 5
  && /commanding = snap\.commanding;/.test(app));

console.log(fails.length === 0 ? `\nB4-COMPONENT-CATCHES PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
process.exit(fails.length === 0 ? 0 : 1);
