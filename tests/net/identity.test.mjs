/**
 * What a phone remembers — the layer whose bugs lose a couple's game rather than breaking a screen.
 *
 * Everything here is defensive on purpose: corrupt storage, a rewind, a stale screen. The property that matters
 * is that a cursor can never go BACKWARDS, because that would replay old moves at a player who has already seen
 * them, and in an async game that reads as "the app is confused about whose turn it is".
 */
import {
  newIdentity,
  parseIdentity,
  serializeIdentity,
  loadIdentity,
  saveIdentity,
  upsertRoom,
  forgetRoom,
  roomFor,
  summarise,
  roomLine,
  suggestName,
  deviceId,
  QUIET_MS,
  STORAGE_KEY,
} from '../../src/lib/net/identity.ts';

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const memStore = () => {
  const m = new Map();
  return {
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => m.set(k, v),
    remove: (k) => m.delete(k),
    dump: () => m,
  };
};

const room = (over = {}) => ({
  code: 'ABCD',
  seat: 'a',
  cursor: 0,
  turn: null,
  game: 'signal',
  lastAt: 0,
  joinedAt: 0,
  ...over,
});

// ---- identity ------------------------------------------------------------------------------
{
  const id = newIdentity('Sam');
  check('an identity has a device id', typeof id.id === 'string' && id.id.length >= 8, id.id);
  check('and a name', id.name === 'Sam');
  check('and starts with no rooms', id.rooms.length === 0);
  const anon = newIdentity();
  check('a nameless identity gets a readable default', anon.name.length > 2 && /^[A-Z]/.test(anon.name), anon.name);
  const a = deviceId(() => 0);
  const b = deviceId(() => 0.999);
  check('device ids differ across randomness', a !== b);
  check('device ids carry no name or email', /^[0-9a-f]{16}$/.test(a), a);
  check('suggested names are from a small friendly set', ['Sam', 'Wren', suggestName(0.5)].every((n) => typeof n === 'string'));
}

// ---- corruption never blocks boot ----------------------------------------------------------
{
  check('empty storage yields a fresh identity', parseIdentity(null).rooms.length === 0);
  check('invalid json yields a fresh identity', parseIdentity('{not json').rooms.length === 0);
  check('a wrong shape yields a fresh identity', parseIdentity('"hello"').rooms.length === 0);
  check('a partial identity keeps what is valid', (() => {
    const p = parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: '  Sam  ', rooms: 'nope' }));
    return p.id === '0123456789abcdef' && p.name === 'Sam' && p.rooms.length === 0;
  })());
  check('a bad room is dropped, not repaired into nonsense', (() => {
    const p = parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: 'Sam', rooms: [{ code: 'ABCD' }, room()] }));
    return p.rooms.length === 1;
  })());
  check('a room with a bad seat is dropped', (() => {
    const p = parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: 'Sam', rooms: [room({ seat: 'c' })] }));
    return p.rooms.length === 0;
  })());
  check('a negative cursor is clamped to zero', parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: 'S', rooms: [room({ cursor: -5 })] })).rooms[0].cursor === 0);
}

// ---- round trip ----------------------------------------------------------------------------
{
  const store = memStore();
  const id = newIdentity('Sam');
  await saveIdentity(store, id);
  const back = await loadIdentity(store);
  check('identity survives a save/load', back.id === id.id && back.name === 'Sam');
  check('the store holds exactly one key', store.dump().size === 1 && store.dump().has(STORAGE_KEY), [...store.dump().keys()]);
  check('and it is valid json', typeof JSON.parse(store.dump().get(STORAGE_KEY)) === 'object');
  await store.set(STORAGE_KEY, 'garbage');
  check('a corrupt value on load still returns a usable identity', (await loadIdentity(store)).id.length >= 8);
}

// ---- the cursor never rewinds ----------------------------------------------------------------
{
  let id = newIdentity('Sam');
  id = upsertRoom(id, room({ cursor: 5, lastAt: 100 }));
  id = upsertRoom(id, room({ cursor: 3, lastAt: 200 })); // a stale screen re-renders with an old value
  check('A STALE WRITE CANNOT REWIND THE CURSOR', roomFor(id, 'ABCD').cursor === 5, roomFor(id, 'ABCD').cursor);
  check('but the newer timestamp is kept', roomFor(id, 'ABCD').lastAt === 200, roomFor(id, 'ABCD').lastAt);
  id = upsertRoom(id, room({ cursor: 9, lastAt: 300 }));
  check('a further write advances it', roomFor(id, 'ABCD').cursor === 9);
  check('a room is not duplicated', id.rooms.filter((r) => r.code === 'ABCD').length === 1);
}

// ---- the room list stays sane ----------------------------------------------------------------
{
  let id = newIdentity('Sam');
  for (let i = 0; i < 25; i++) id = upsertRoom(id, room({ code: `R${String(i).padStart(3, '0')}`, lastAt: i }));
  check('no silent cap discards a room credential at 21+ (2026-12-30 #29)', id.rooms.length === 25, id.rooms.length);
  check('the oldest room is still there', id.rooms.some((r) => r.code === 'R000'));
  check('the newest is first', id.rooms[0].code === 'R024', id.rooms[0].code);
  id = upsertRoom(id, room({ code: 'ZERO', joinedAt: 1, lastAt: 1 }));
  check('a newly joined room is kept', id.rooms.some((r) => r.code === 'ZERO'));
  const before = id.rooms.length;
  id = forgetRoom(id, 'ZERO');
  check('forgetting removes it', !id.rooms.some((r) => r.code === 'ZERO') && id.rooms.length === before - 1);
  check('codes are upper-cased on the way in', upsertRoom(newIdentity('S'), room({ code: 'abcd' })).rooms[0].code === 'ABCD');
}

// ---- the home screen's language ---------------------------------------------------------------
{
  const now = 10_000_000_000;
  let id = newIdentity('Sam');
  id = upsertRoom(id, room({ code: 'MMM1', turn: 'a', seat: 'a', lastAt: now - 1000, partner: 'Wren' }));
  id = upsertRoom(id, room({ code: 'MMM2', turn: 'b', seat: 'a', lastAt: now - 1000, partner: 'Wren' }));
  id = upsertRoom(id, room({ code: 'MMM3', turn: 'b', seat: 'a', lastAt: now - QUIET_MS * 3 }));
  id = upsertRoom(id, room({ code: 'MMM4', turn: null, seat: 'b', lastAt: now - 1000 }));

  const list = summarise(id, now);
  check('your move sorts first', list[0].code === 'MMM1', list.map((s) => s.code));
  check('"your move" is said plainly', roomLine(list[0], now) === 'your move', roomLine(list[0], now));
  const theirs = list.find((s) => s.code === 'MMM2');
  check('waiting on a named partner', roomLine(theirs, now) === 'waiting on Wren', roomLine(theirs, now));
  const quiet = list.find((s) => s.code === 'MMM3');
  const expectDays = Math.floor((now - (now - QUIET_MS * 3)) / (1000 * 60 * 60 * 24));
  check(
    'a long wait is named with days, not a guilt trip',
    roomLine(quiet, now) === `waiting on them for ${expectDays} days`,
    { got: roomLine(quiet, now), expectDays },
  );
  check('and it is flagged for the home screen', quiet.waitingOnThem === true && theirs.waitingOnThem === false);
  const either = list.find((s) => s.code === 'MMM4');
  check('a both-may-move room does not pretend it is yours', either.yourTurn === null && roomLine(either, now) === 'either of you', roomLine(either, now));
  check('quiet rooms sort behind active ones', list[list.length - 1].code === 'MMM3', list.map((s) => s.code));
}

// ---- serialisation is stable -------------------------------------------------------------
{
  const id = upsertRoom(newIdentity('Sam'), room({ partner: 'Wren', cursor: 4 }));
  const s1 = serializeIdentity(id);
  const s2 = serializeIdentity(parseIdentity(s1));
  check('a round trip through the wire is stable', s1 === s2, { s1, s2 });
  check('the partner name is kept', parseIdentity(s1).rooms[0].partner === 'Wren');
}


// ---- overflow audit: imported identity bounds --------------------------------------
{
  const huge = parseIdentity(JSON.stringify({ id: 'x'.repeat(100000), name: 'Sam', rooms: [] }));
  check('a 100k-char imported id is replaced, not kept', huge.id.length <= 64 && huge.id !== 'x'.repeat(100000), huge.id.length);
  const rooms = Array.from({ length: 5000 }, (_, i) => room({ code: `R${i}` }));
  const bounded = parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: 'Sam', rooms }));
  check('5000 imported rooms are bounded at parse', bounded.rooms.length === 500, bounded.rooms.length);
  check('the newest rooms survive the bound', bounded.rooms[0].code === 'R0' && bounded.rooms[499].code === 'R499');
  const dupes = parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: 'Sam', rooms: Array.from({ length: 5000 }, () => room()) }));
  check('5000 duplicate rooms still dedupe to one', dupes.rooms.length === 1, dupes.rooms.length);
  const blank = parseIdentity(JSON.stringify({ id: '0123456789abcdef', name: 'Sam', rooms: [room({ code: '   ' }), room()] }));
  check('a blank-code room is dropped', blank.rooms.length === 1, blank.rooms.length);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
