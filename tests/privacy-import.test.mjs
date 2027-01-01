/**
 * Privacy import parser: BOTH Ember-produced export shapes round-trip —
 * Privacy {version:1,data} and Recovery {app:'ember',localStorage} (the
 * recovery file used to be a dead backup: "unsupported version").
 * Run: node --experimental-strip-types --no-warnings tests/privacy-import.test.mjs
 */
import { parseImportPayload, applyStagedImport, MAX_IMPORT_CHARS } from '../src/lib/privacy-import.ts';
import { readFileSync } from 'node:fs';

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

// ---- overflow audit: own export focusCustom/diag keys (already fixed, pinned) ----
const withTransient = parseImportPayload(JSON.stringify({ version: 1, data: { ...data, 'ember.focusCustom': '1', 'ember.diag.probe': '1', 'ember.data-epoch': 'x' } }));
ok('own export with focusCustom/diag/epoch round-trips, transient keys dropped',
  withTransient.ok && !('ember.focusCustom' in withTransient.incoming) && !('ember.diag.probe' in withTransient.incoming) && !('ember.data-epoch' in withTransient.incoming),
  JSON.stringify(withTransient));

// ---- overflow audit: size cap runs before parse ----
ok('oversized payload rejected before parse', !parseImportPayload(' '.repeat(MAX_IMPORT_CHARS + 1)).ok);
ok('oversized padded valid JSON rejected', !parseImportPayload(JSON.stringify({ version: 1, data }) + ' '.repeat(MAX_IMPORT_CHARS)).ok);
const privacySrc = readFileSync(new URL('../src/components/Privacy.svelte', import.meta.url), 'utf8');
ok('Privacy checks file.size before file.text()',
  privacySrc.indexOf('file.size > MAX_IMPORT_CHARS') > -1
  && privacySrc.indexOf('file.size > MAX_IMPORT_CHARS') < privacySrc.indexOf('await file.text()'));
const customSrc = readFileSync(new URL('../src/components/CustomDeck.svelte', import.meta.url), 'utf8');
ok('CustomDeck checks f.size before f.text()',
  customSrc.indexOf('f.size > 4_000_000') > -1
  && customSrc.indexOf('f.size > 4_000_000') < customSrc.indexOf('await f.text()'));

// ---- overflow audit: imported Signal/book/Celebration entries crash screens ----
const wrap = (d) => JSON.stringify({ version: 1, data: d });
const goodBook = [{ at: 1700000000000, kind: 'night', title: 'A night', counts: { cards: 12 }, note: 'kept' }];
ok('valid book entries import', parseImportPayload(wrap({ 'ember.book': JSON.stringify(goodBook) })).ok);
for (const [label, book] of [
  ['null entry', [null]], ['number entry', [42]], ['bad at', [{ at: 'x', kind: 'night', title: 't', counts: {} }]],
  ['bad kind', [{ at: 1, kind: 'evil', title: 't', counts: {} }]],
  ['bad counts', [{ at: 1, kind: 'night', title: 't', counts: { cards: 'x' } }]],
  ['bad note', [{ at: 1, kind: 'night', title: 't', counts: {}, note: 7 }]],
]) ok(`book ${label} rejected`, !parseImportPayload(wrap({ 'ember.book': JSON.stringify(book) })).ok);

const goodNight = { date: '2026-12-30', cards: 20, mode: 'ember', loves: { words: 2 }, keeper: 'spark-001', outcomesTop: { skipped: [{ id: 'spark-001', count: 1 }], softened: [] } };
const v1 = (nights) => wrap({ 'ember.v1': JSON.stringify({ names: { a: 'A', b: 'B' }, nights, retired: [] }) });
ok('valid night log imports', parseImportPayload(v1([goodNight])).ok);
for (const [label, nights] of [
  ['null night', [null]], ['numeric date', [{ ...goodNight, date: 42 }]],
  ['string cards', [{ ...goodNight, cards: 'x' }]], ['numeric mode', [{ ...goodNight, mode: 7 }]],
  ['string love count', [{ ...goodNight, loves: { words: 'x' } }]],
  ['junk outcomesTop', [{ ...goodNight, outcomesTop: { skipped: [null] } }]],
]) ok(`nights ${label} rejected (Celebration crash)`, !parseImportPayload(v1(nights)).ok);

const readings = { heat: 5, pace: 3, closeness: 4 };
const goodSignal = { seed: 7, g: { phase: 'veil', roundIndex: 0, draft: readings, rounds: [{ promptIndex: 1, psychic: 'a', target: readings, guess: null, score: null }] } };
const sig = (run) => parseImportPayload(wrap({ 'ember.muted': '1', 'ember:signal:run': JSON.stringify(run) }));
const goodSig = sig(goodSignal);
ok('valid signal run imports', goodSig.ok && 'ember:signal:run' in goodSig.incoming, JSON.stringify(goodSig));
for (const [label, run] of [
  ['rounds null', { seed: 1, g: { phase: 'guess', roundIndex: 0, rounds: null, draft: readings } }],
  ['draft null', { seed: 1, g: { phase: 'psychic', roundIndex: 0, rounds: goodSignal.g.rounds, draft: null } }],
  ['missing current round', { seed: 1, g: { phase: 'guess', roundIndex: 2, rounds: goodSignal.g.rounds, draft: readings } }],
  ['junk round entry', { seed: 1, g: { phase: 'veil', roundIndex: 0, rounds: [null], draft: readings } }],
  ['bad phase', { seed: 1, g: { phase: 'evil', roundIndex: 0, rounds: [], draft: readings } }],
]) {
  const r = sig(run);
  ok(`signal ${label} dropped, rest of import survives`, r.ok && !('ember:signal:run' in r.incoming) && r.incoming['ember.muted'] === '1', JSON.stringify(r));
}

// ---- overflow audit: rollback must not use the stale staging snapshot ----
{
  const store = new Map([['ember.v1', 'staged-era'], ['ember.night', 'night-1']]);
  const api = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { if (v === 'imported-book') throw new Error('quota'); store.set(k, v); },
    removeItem: (k) => store.delete(k),
  };
  // Between staging and confirming: another tab rewrites ember.v1, a new
  // key appears that the import also carries, and ember.night is deleted.
  store.set('ember.v1', 'written-while-confirm-open');
  store.set('ember.book', 'created-while-confirm-open');
  store.delete('ember.night');
  const r = applyStagedImport(api, { 'ember.v1': 'imported', 'ember.book': 'imported-book', 'ember.muted': '1' });
  ok('failed import reports rollback', !r.ok && r.lost === 0, JSON.stringify(r));
  ok('rollback restores confirm-time value, not staging snapshot', store.get('ember.v1') === 'written-while-confirm-open', store.get('ember.v1'));
  ok('key created while confirm open is not deleted as "added"', store.get('ember.book') === 'created-while-confirm-open');
  ok('key deleted while confirm open is not resurrected', !store.has('ember.night'));
  ok('genuinely added key is removed on rollback', !store.has('ember.muted'));
}
{
  const store = new Map([['ember.v1', 'old']]);
  const api = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const r = applyStagedImport(api, { 'ember.v1': 'new', 'ember.muted': '1' });
  ok('successful import counts confirm-time added/updated', r.ok && r.added === 1 && r.updated === 1, JSON.stringify(r));
  ok('successful import writes land', store.get('ember.v1') === 'new' && store.get('ember.muted') === '1');
}

console.log(`\nprivacy-import: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
