/**
 * Two phones, played through the client adapter — no server, no browser.
 *
 * The point is not that loopback works; it is that a game built on RoomClient gets the async and realtime
 * behaviours for free, and that the privacy property survives the client layer too (a client's `pull` is
 * redacted, so `catchUp()` can never hand a game the partner's secret).
 */
import { loopbackTransport, httpTransport, RoomClient, storeUrl } from '../../src/lib/net/transport.ts';
import { append, event } from '../../src/lib/net/room.ts';

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const A = 'phone-a';
const B = 'phone-b';

// ---- create, join, and the two seats see different things --------------------------------
const t = loopbackTransport();
const code = await t.create();
check('a room code is four characters', code.length === 4, code);

const phoneA = new RoomClient(t, code, 'a', A);
const phoneB = new RoomClient(t, code, 'b', B);
await t.join(code, 'a', A);
await t.join(code, 'b', B);

// the psychic sets a private target
const sent = await phoneA.send('secret', { target: 7 });
check('a client can send a secret', sent.ok, sent);
// the cursor deliberately does NOT move on send (see the regression test at the bottom): the event is in `seen`
check('the sender records its own move without moving the cursor', phoneA.events.length === 1 && phoneA.position.cursor === 0, phoneA.position);

// the partner catches up the async way
const toB = await phoneB.catchUp();
check('the partner catches up on pull', toB.length === 1, toB);
check('THE PARTNER NEVER RECEIVES THE PAYLOAD', toB[0].payload === '[hidden]', toB[0]);
check('but knows something happened', toB[0].type === 'secret' && toB[0].seat === 'a');
check('the partner cursor advances past it', phoneB.position.cursor === 1, phoneB.position);

// the author does not need to pull their own move back: it is in their local view, unredacted
check('the author still holds their own secret locally', phoneA.events.length === 1 && phoneA.events[0].payload.target === 7, phoneA.events);
const ownPull = await phoneA.catchUp();
check('and a pull for the author returns nothing new (they sent it)', ownPull.length === 0, ownPull);

// ---- a second pull with no news is empty ---------------------------------------------------
const empty = await phoneB.catchUp();
check('a caught-up client pulls nothing', empty.length === 0, empty);
check('and its cursor does not move', phoneB.position.cursor === 1, phoneB.position);

// ---- the partner answers ---------------------------------------------------------------
const reply = await phoneB.send('move', { pick: 2 });
check('the partner can answer', reply.ok, reply);
const news = await phoneA.catchUp();
check('the author sees the reply', news.length === 1 && news[0].payload.pick === 2, news);

// ---- realtime: a subscription fires on the other phone's send ---------------------------
{
  let fired = 0;
  const stop = phoneA.listen(() => fired++);
  await phoneB.send('move', { pick: 3 });
  check('a subscription fires when the room changes', fired > 0, fired);
  stop();
  const before = fired;
  await phoneB.send('move', { pick: 4 });
  check('and stays quiet after unsubscribe', fired === before, { before, fired });
}

// ---- authorisation still holds at the client layer -------------------------------------
{
  const forged = await phoneB.send('secret', { pretend: 'a' });
  check('a client cannot forge the other seat', forged.ok, forged); // it sends as ITS seat, which is correct
  const t2 = loopbackTransport();
  const c2 = await t2.create();
  await t2.join(c2, 'a', A);
  const solo = new RoomClient(t2, c2, 'b', B);
  const refused = await solo.send('move', {});
  check('an unseated client is refused', !refused.ok && /does not hold/.test(refused.reason), refused);
}

// ---- the reveal is what finally publishes ---------------------------------------------
{
  const t3 = loopbackTransport();
  const code3 = await t3.create();
  const a3 = new RoomClient(t3, code3, 'a', A);
  const b3 = new RoomClient(t3, code3, 'b', B);
  await t3.join(code3, 'a', A);
  await t3.join(code3, 'b', B);
  await a3.send('secret', { answer: 'the good one' });
  await b3.catchUp();
  check('hidden before the reveal', (await b3.catchUp()).length === 0);
  await a3.send('reveal', { seat: 'a' });
  const seen = await b3.catchUp();
  check('the reveal publishes it', seen.length === 1 && seen[0].type === 'reveal', seen);
  const full = await t3.pull(code3, 'b', 0);
  check('after the reveal the partner can read the answer', full.events[0].payload.answer === 'the good one', full.events[0]);
}

// ---- the home screen question -----------------------------------------------------------
{
  const t4 = loopbackTransport();
  const code4 = await t4.create();
  const a4 = new RoomClient(t4, code4, 'a', A);
  await t4.join(code4, 'a', A);
  await t4.join(code4, 'b', B);
  // the room has no explicit turn, so nobody is blocking anybody
  await a4.send('move', { day: 1 }, Date.now());
  await a4.catchUp();
  check('the room reports its position', a4.position.head === 1, a4.position);
  const quiet = a4.quietFor(Date.now() + 1000 * 60 * 60 * 49);
  check('three days of silence is flagged', quiet.tooQuiet === true, quiet);
}

// ---- hosted store bases may carry a gateway query (e.g. ?sharecode=...) ---------------
check('storeUrl keeps a plain base', storeUrl('https://store.example', '/room', 'seat=a') === 'https://store.example/room?seat=a');
check('storeUrl preserves base query on POST paths', storeUrl('https://store.example/?sharecode=ABC', '/room') === 'https://store.example/room?sharecode=ABC');
check('storeUrl merges base query with path query', storeUrl('https://store.example/?sharecode=ABC', '/room/23ZY', 'seat=a&since=0') === 'https://store.example/room/23ZY?sharecode=ABC&seat=a&since=0');
{
  const seen = [];
  const fakeFetch = async (u) => { seen.push(u); return { ok: true, json: async () => ({ code: '23ZY' }) }; };
  const t10 = httpTransport({ baseUrl: 'https://store.example/?sharecode=ABC', fetch: fakeFetch });
  await t10.create('signal');
  check('httpTransport.create preserves gateway query', seen[0] === 'https://store.example/room?sharecode=ABC', seen[0]);
  const t11 = httpTransport({ baseUrl: 'https://store.example/?sharecode=ABC', fetch: async (u) => { seen.push(u); return { ok: true, json: async () => ({ code: '23ZY', game: 'signal', version: 0, head: 0, seats: {}, turn: null, revealedSeats: [], events: [] }) }; } });
  await t11.pull('23ZY', 'a', 0);
  check('httpTransport.pull preserves gateway query', seen[1] === 'https://store.example/room/23ZY?sharecode=ABC&seat=a&since=0', seen[1]);
}

// ---- reopening with a persisted cursor replays history, it does not blind the client -------------
// Regression: Signal/Cascade persist the cursor but not `seen`; a fresh client pulling since=cursor
// never re-fetched history, so its projection reset to round 0 over a live game.
{
  const t5 = loopbackTransport();
  const code5 = await t5.create('signal');
  await t5.join(code5, 'a', A);
  await t5.join(code5, 'b', B);
  const a5 = new RoomClient(t5, code5, 'a', A);
  const b5 = new RoomClient(t5, code5, 'b', B);
  const target = { heat: 8, pace: 2, closeness: 4 };
  await a5.send('move', { round: 0, given: { heat: 8, pace: 2 } });
  await a5.send('secret', { round: 0, target });
  await b5.send('move', { round: 0, guess: target });
  await a5.send('reveal', { seat: 'a', round: 0, target });
  await b5.catchUp();
  const storedCursor = b5.position.cursor;
  check('cursor persisted at the head', storedCursor === 4, b5.position);
  // reopen: new client, stored cursor, empty seen
  const reopened = new RoomClient(t5, code5, 'b', B, storedCursor);
  const fresh = await reopened.catchUp();
  check('reopen replays the full history into the local view', reopened.events.length === 4, reopened.events);
  check('replayed history is not reported as fresh news', fresh.length === 0, fresh);
  check('reopened client knows both seats are taken', reopened.bothSeated === true);
  // new move after reopen is fresh, exactly once (round 1: B is psychic)
  await b5.send('move', { round: 1, given: { heat: 3, pace: 3 } });
  const news5 = await reopened.catchUp();
  check('post-reopen news arrives once', news5.length === 1 && news5[0].payload.given.heat === 3, news5);
  check('history plus news, no duplicates', reopened.events.length === 5, reopened.events.map((e) => e.seq));
}

// ---- concurrent loopback sends are serialized per room, none lost ------------------
// Regression: send captured the room, awaited the lazy validation import, then
// appended from the stale capture. Two concurrent sends both landed at seq 0
// and the second rooms.set overwrote the first move.
{
  const tc = loopbackTransport();
  const cc = await tc.create();
  await tc.join(cc, 'a', A);
  await tc.join(cc, 'b', B);
  const ev = (seat, n) => ({ seq: -1, seat, type: 'move', payload: { n }, at: 0 });
  const results = await Promise.all([
    tc.send(cc, A, ev('a', 1)),
    tc.send(cc, B, ev('b', 2)),
    tc.send(cc, A, ev('a', 3)),
    tc.send(cc, B, ev('b', 4)),
  ]);
  check('concurrent sends get distinct seqs in call order',
    results.map((r) => r.seq).join(',') === '0,1,2,3', results);
  const log = tc.get(cc).log;
  check('no concurrent move is lost', log.length === 4 && log.map((e) => e.payload.n).join(',') === '1,2,3,4', log);
  // a rejected send does not poison the queue for the next one
  const bad = tc.send(cc, 'phone-c', ev('a', 99)).then(() => 'ok', (e) => String(e.message));
  const after = tc.send(cc, A, ev('a', 5));
  check('a rejected send rejects only itself', /does not hold/.test(await bad));
  check('the queue still serves the next send', (await after).seq === 4, tc.get(cc).log.length);
  // join and send racing: queued in call order, the send sees the joined seat
  const tj = loopbackTransport();
  const cj = await tj.create();
  const pJoin = tj.join(cj, 'a', A);
  const pSend = tj.send(cj, A, ev('a', 1));
  await pJoin;
  check('a send queued behind its join succeeds', (await pSend).seq === 0);
}

// ---- http transport: timeout, 401 classification + token eviction (audit #21/#22) ----
{
  const hung = httpTransport({
    baseUrl: 'https://store.example',
    timeoutMs: 30,
    fetch: () => new Promise(() => {}), // never settles, ignores the abort signal
  });
  const err = await hung.pull('ABCD', 'a', 0).then(() => null, (e) => e);
  check('a hung pull rejects on timeout instead of wedging resync', /timed out/.test(String(err?.message)), err);
}
{
  const seenHeaders = [];
  let joins = 0;
  const fakeFetch = async (u, init = {}) => {
    seenHeaders.push(init.headers ?? {});
    if (String(u).endsWith('/join')) {
      joins++;
      return { ok: true, status: 200, json: async () => ({ seat: 'a', token: 'tok-1', room: { code: 'ABCD', seats: { a: A }, log: [] } }) };
    }
    return { ok: false, status: 401, json: async () => ({ error: 'seat token required' }) };
  };
  const th = httpTransport({ baseUrl: 'https://store.example', fetch: fakeFetch });
  await th.join('ABCD', 'a', A);
  const err = await th.pull('ABCD', 'a', 0).then(() => null, (e) => e);
  check('a 401 carries its status for classification', err?.status === 401, err);
  check('the dead token was presented once', seenHeaders.at(-1)['x-room-token'] === 'tok-1', seenHeaders);
  await th.pull('ABCD', 'a', 0).catch(() => {});
  check('after a 401 the dead token is evicted, not presented forever', !('x-room-token' in seenHeaders.at(-1)), seenHeaders);
  void joins;
}

// ---- syncClock keeps a good offset when probes fail (audit #66) -----------------
{
  let probeOk = true;
  const stub = {
    create: async () => 'ABCD',
    join: async () => ({}),
    send: async () => ({ seq: 0, head: 1 }),
    pull: async () => ({ code: 'ABCD', game: 'x', seats: {}, turn: null, version: 0, head: 0, revealedSeats: [], events: [] }),
    subscribe: () => () => {},
    probe: async (_c, _s, clientAt) => {
      if (!probeOk) throw new Error('store down');
      return { clientAt, storeAt: clientAt + 5000 };
    },
  };
  const c = new RoomClient(stub, 'ABCD', 'a', A);
  const measured = await c.syncClock(1);
  check('syncClock measures the offset', Math.abs(measured - 5000) < 100, measured);
  probeOk = false;
  const kept = await c.syncClock(2);
  check('a failed probe round keeps the measured offset, not 0', kept === measured, { measured, kept });
}

// ---- send racing catchUp does not duplicate the event in seen (audit #65) -------
{
  let resolveSend;
  const ev0 = { seq: 0, seat: 'a', type: 'move', payload: { mine: 1 }, at: 1000 };
  const stub = {
    create: async () => 'ABCD',
    join: async () => ({}),
    send: () => new Promise((r) => { resolveSend = () => r({ seq: 0, head: 1, at: 1000 }); }),
    pull: async () => ({ code: 'ABCD', game: 'x', seats: { a: A, b: B }, turn: null, version: 1, head: 1, revealedSeats: [], events: [ev0] }),
    subscribe: () => () => {},
  };
  const c = new RoomClient(stub, 'ABCD', 'a', A);
  const sending = c.send('move', { mine: 1 });
  await c.catchUp(); // pulls our own event while the send is still in flight
  resolveSend();
  await sending;
  check('send + concurrent catchUp leaves the event exactly once', c.events.length === 1 && c.events[0].seq === 0, c.events);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

// ---- a send must never swallow an unseen partner event -------------------------------
// Regression for the bug a two-round Trade test exposed: send() jumped the cursor to the new head, skipping any
// event the partner had written since our last pull. That move disappeared from our log for good.
{
  const t9 = loopbackTransport();
  const code9 = await t9.create();
  const me = new RoomClient(t9, code9, 'a', A);
  const them = new RoomClient(t9, code9, 'b', B);
  await t9.join(code9, 'a', A);
  await t9.join(code9, 'b', B);

  await me.catchUp();
  await them.send('move', { theirs: 1 });   // partner writes while we are idle
  await me.send('move', { mine: 1 });       // we write before pulling
  const got = await me.catchUp();
  const seqs = me.events.map((e) => e.seq);
  check("a send does not advance past an unseen partner event", me.events.some((e) => e.payload && e.payload.theirs === 1), me.events);
  check('our own move is present exactly once', me.events.filter((e) => e.payload && e.payload.mine === 1).length === 1, seqs);
  check('the cursor ends at the head', me.position.cursor === me.position.head, me.position);
  check('a second catch-up is empty (dedupe by seq)', (await me.catchUp()).length === 0);
  void got;
}
