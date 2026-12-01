/**
 * The identity write queue — one record, one writer at a time.
 *
 * Twice this repo shipped the same bug: two read-modify-writes against a caller's snapshot, last one wins, and the field
 * somebody else just set is gone. First in SignalRoom (turn then cursor), then again in the home screen's turn sync
 * (bb0d7c8 — "it was a lost update, not a logic bug"). The queue is the fix for the class.
 *
 * The last case is a CONTROL: it runs the pre-fix pattern inline and asserts that it DOES lose a write, so this test
 * fails loudly if someone removes the queue and keeps the assertions.
 */
import assert from 'node:assert/strict';
import { createIdentityWriteQueue } from '../src/lib/net/identity-write-queue.ts';
import { loadIdentity, saveIdentity, upsertRoom } from '../src/lib/net/identity.ts';

let pass = 0;
let fail = 0;
const t = async (name, fn) => {
  try {
    await fn();
    pass++;
    console.log(`ok   ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n     ${e.message}`);
  }
};

/** A store that yields to the event loop on every operation — that is what lets two writers interleave. */
const makeStore = () => {
  const map = new Map();
  return {
    get: async (k) => {
      await new Promise((r) => setTimeout(r, 1));
      return map.has(k) ? map.get(k) : null;
    },
    set: async (k, v) => {
      await new Promise((r) => setTimeout(r, 1));
      map.set(k, v);
    },
    writes: 0,
    map,
  };
};

/** A queue wired exactly the way session.ts wires it, against a throwaway store. */
const makeQueue = (store) => {
  let cache = null;
  const read = () => (cache ??= loadIdentity(store));
  const write = async (next) => {
    store.writes++;
    await saveIdentity(store, next);
  };
  const setCache = (next) => {
    cache = Promise.resolve(next);
  };
  return createIdentityWriteQueue({ read, write, setCache });
};

const room = (code, extra = {}) => ({ code, game: 'signal', seat: 'a', cursor: 0, turn: null, lastAt: 1, ...extra });

await t('two concurrent remembers both land (the lost-update case)', async () => {
  const store = makeStore();
  const mutate = makeQueue(store);
  const snapshot = await loadIdentity(store); // both callers hold the SAME snapshot, as the components did
  await Promise.all([
    mutate((cur) => upsertRoom(cur, room('AAAA'))),
    mutate((cur) => upsertRoom(cur, room('BBBB'))),
  ]);
  const after = await loadIdentity(store);
  assert.deepEqual(after.rooms.map((r) => r.code).sort(), ['AAAA', 'BBBB']);
});

await t('a stale snapshot cannot resurrect a field someone else changed', async () => {
  const store = makeStore();
  const mutate = makeQueue(store);
  const base = await loadIdentity(store);
  await mutate((cur) => upsertRoom(cur, room('CCCC', { turn: 'b' })));
  // the old code would have written { ...baseRoom, cursor: 7 } — turn back to null
  await mutate((cur) => upsertRoom(cur, { ...cur.rooms.find((r) => r.code === 'CCCC'), cursor: 7 }));
  const r = (await loadIdentity(store)).rooms.find((x) => x.code === 'CCCC');
  assert.equal(r.turn, 'b', `turn was clobbered to ${String(r.turn)}`);
  assert.equal(r.cursor, 7, 'cursor did not land');
});

await t('writes apply in call order', async () => {
  const store = makeStore();
  const mutate = makeQueue(store);
  await mutate((cur) => upsertRoom(cur, room('DDDD', { cursor: 1 })));
  await mutate((cur) => upsertRoom(cur, { ...cur.rooms[0], cursor: 2 }));
  const r = (await loadIdentity(store)).rooms[0];
  assert.equal(r.cursor, 2);
});

await t('a mutation that changes nothing is not persisted', async () => {
  const store = makeStore();
  const mutate = makeQueue(store);
  await mutate((cur) => upsertRoom(cur, room('EEEE', { turn: 'a' })));
  const before = store.writes;
  await mutate((cur) => cur); // identity unchanged
  assert.equal(store.writes, before, `persisted ${store.writes - before} no-op write(s)`);
});

await t('a failed write does not block the next one', async () => {
  const store = makeStore();
  const mutate = makeQueue(store);
  let blewUp = false;
  const realSet = store.set;
  store.set = async (k, v) => {
    if (!blewUp) {
      blewUp = true;
      throw new Error('quota exceeded');
    }
    return realSet(k, v);
  };
  await assert.rejects(() => mutate((cur) => upsertRoom(cur, room('FFFF'))), /quota/);
  await mutate((cur) => upsertRoom(cur, room('GGGG')));
  const codes = (await loadIdentity(store)).rooms.map((r) => r.code);
  assert.ok(codes.includes('GGGG'), `write after a failure did not land: ${JSON.stringify(codes)}`);
});

// ---- CONTROL: the pre-fix pattern, inline, must LOSE the update --------------------------------
await t('CONTROL — the pre-fix pattern loses a write (so this test has teeth)', async () => {
  const store = makeStore();
  const snapshot = await loadIdentity(store);
  const a = upsertRoom(snapshot, room('HHHH'));
  const b = upsertRoom(snapshot, room('IIII'));
  await Promise.all([saveIdentity(store, a), saveIdentity(store, b)]); // no queue — last writer wins
  const persisted = (await loadIdentity(store)).rooms.map((r) => r.code).sort();
  assert.equal(persisted.length, 1, `the pre-fix pattern was expected to lose one write; it kept ${JSON.stringify(persisted)}`);
});

console.log(`\nidentity write queue: ${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
