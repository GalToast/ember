/**
 * Privacy import parser: BOTH Ember-produced export shapes round-trip —
 * Privacy {version:1,data} and Recovery {app:'ember',localStorage} (the
 * recovery file used to be a dead backup: "unsupported version").
 * Run: node --experimental-strip-types --no-warnings tests/privacy-import.test.mjs
 */
import { parseImportPayload } from '../src/lib/privacy-import.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };

const data = { 'ember.muted': '1', 'ember.night': '{"cardId":"x"}', 'ember.seen.v1': '[]' };

const privacy = parseImportPayload(JSON.stringify({ version: 1, data }));
ok('privacy export parses', privacy.ok && privacy.incoming['ember.muted'] === '1');

const recoveryOld = parseImportPayload(JSON.stringify({ app: 'ember', exportedAt: '2026-12-30T00:00:00Z', note: 'x', localStorage: data }));
ok('legacy recovery export parses (round-trip)', recoveryOld.ok && recoveryOld.incoming['ember.night'] === data['ember.night'], JSON.stringify(recoveryOld));

const recoveryNew = parseImportPayload(JSON.stringify({ app: 'ember', version: 1, exportedAt: 'x', data, localStorage: data }));
ok('new recovery export parses', recoveryNew.ok && Object.keys(recoveryNew.incoming).length === 3);

const withAge = parseImportPayload(JSON.stringify({ version: 1, data: { ...data, 'ember.age.v1': '{"confirmed":true}' } }));
ok('own export round-trips, age key dropped not imported', withAge.ok && !('ember.age.v1' in withAge.incoming) && withAge.incoming['ember.muted'] === '1', JSON.stringify(withAge));

ok('wrong version rejected', !parseImportPayload(JSON.stringify({ version: 2, data })).ok);
ok('foreign key rejected', !parseImportPayload(JSON.stringify({ version: 1, data: { 'evil.key': 'x' } })).ok);
ok('foreign key in recovery shape rejected', !parseImportPayload(JSON.stringify({ app: 'ember', localStorage: { 'evil.key': 'x' } })).ok);
ok('non-JSON rejected', !parseImportPayload('{nope').ok);
ok('empty object rejected', !parseImportPayload('{}').ok);
ok('non-ember app rejected', !parseImportPayload(JSON.stringify({ app: 'other', localStorage: data })).ok);

// #14: server-room records are surfaced, never silently dropped on import.
const withRooms = parseImportPayload(JSON.stringify({
  version: 1, data,
  serverRooms: [
    { code: 'ABCD', seat: 'a', room: { code: 'ABCD', log: [] } },
    { code: 'WXYZ', seat: 'b', error: 'unreachable or timed out' },
  ],
}));
ok('server rooms counted, missing counted', withRooms.ok && withRooms.serverRooms === 1 && withRooms.serverRoomsMissing === 1, JSON.stringify(withRooms));
const legacyRooms = parseImportPayload(JSON.stringify({ version: 1, data, serverRooms: [{ code: 'ABCD', log: [] }, { code: 'WXYZ', error: 'http 500' }] }));
ok('legacy raw-room entries counted', legacyRooms.ok && legacyRooms.serverRooms === 1 && legacyRooms.serverRoomsMissing === 1, JSON.stringify(legacyRooms));
ok('malformed serverRooms rejected, not ignored', !parseImportPayload(JSON.stringify({ version: 1, data, serverRooms: 'oops' })).ok);
ok('no serverRooms -> zero counts', privacy.ok && privacy.serverRooms === 0 && privacy.serverRoomsMissing === 0);

console.log(`\nprivacy-import: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
