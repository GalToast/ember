/**
 * Privacy ops helpers (fix200 #11/#13/#14/#15): cross-tab epoch, exportable
 * key filter, install-link stripping, fetch deadline.
 * Run: node --experimental-strip-types --no-warnings tests/privacy-ops.test.mjs
 */
import { DATA_EPOCH_KEY, bumpDataEpoch, dataEpochStale, exportableData, fetchWithTimeout, installLink } from '../src/lib/privacy-ops.ts';
import { parseImportPayload } from '../src/lib/privacy-import.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };

// #11 epoch: a tab that loaded before delete/import is stale afterwards.
const store = new Map();
const ls = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
ok('fresh tab not stale', !dataEpochStale(null, ls));
const loaded = ls.getItem(DATA_EPOCH_KEY);
bumpDataEpoch(ls); // delete-all in another tab
ok('stale after other-tab bump', dataEpochStale(loaded, ls));
ok('current after reload captures new epoch', !dataEpochStale(ls.getItem(DATA_EPOCH_KEY), ls));
store.delete(DATA_EPOCH_KEY); // bump write failed / key removed
ok('missing epoch after bump is stale (fail closed)', dataEpochStale('anything', ls));

// #14 export carries only importable keys, so Ember's own export always
// re-imports. fix300 #49: the age timestamp is NOT exported either.
const exported = exportableData({
  'ember.v1': '{"names":{"a":"A","b":"B"}}',
  'ember.muted': '1',
  'ember.age.v1': '{"confirmed":true}',
  'ember.diag.probe': '1',
  'ember.focusCustom': '1',
  'ember.data-epoch': 'xyz',
  'ember.night': null,
});
ok('export drops transient/test/epoch/age keys', !('ember.diag.probe' in exported) && !('ember.focusCustom' in exported) && !('ember.data-epoch' in exported) && !('ember.night' in exported) && !('ember.age.v1' in exported));
const roundTrip = parseImportPayload(JSON.stringify({ version: 1, data: exported }));
ok('own export re-imports', roundTrip.ok && roundTrip.incoming['ember.muted'] === '1' && !('ember.age.v1' in roundTrip.incoming), JSON.stringify(roundTrip));

// #15 install link never carries the room code or other query/hash state.
ok('room code stripped', installLink('https://example.com/ember/?room=ABCD') === 'https://example.com/ember/');
ok('query+hash stripped', installLink('https://example.com/app?room=ABCD&x=1#frag') === 'https://example.com/app');
ok('plain link unchanged', installLink('https://example.com/ember/') === 'https://example.com/ember/');

// #13 fetch deadline: a server that never answers rejects instead of hanging.
const hanging = (_url, init) => new Promise((_resolve, reject) => {
  init.signal.addEventListener('abort', () => reject(new Error('aborted')));
});
const t0 = Date.now();
let rejected = false;
try { await fetchWithTimeout('https://rooms.invalid/room/ABCD', {}, 30, hanging); } catch { rejected = true; }
ok('hanging fetch rejects at deadline', rejected && Date.now() - t0 < 2000, `${Date.now() - t0}ms`);
const fast = async () => ({ ok: true, status: 200 });
ok('fast fetch passes through', (await fetchWithTimeout('https://x/', {}, 1000, fast)).status === 200);

console.log(`\nprivacy-ops: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
