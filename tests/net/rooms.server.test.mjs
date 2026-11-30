/**
 * The room store, over real HTTP.
 *
 * This is the test that proves the privacy property end to end: not "the UI hides it", but "the bytes never
 * reach the other phone". It also proves the async path (a client that comes back later) and the realtime path
 * (SSE) against the SAME log, which is the point of the design.
 *
 * Requires the store running: `ROOM_PORT=8891 node server/rooms.mjs`
 *   ROOM_URL=http://127.0.0.1:8891 node --experimental-strip-types --no-warnings tests/net/rooms.server.test.mjs
 */
const BASE = process.env.ROOM_URL ?? 'http://127.0.0.1:8791';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok?'ok  ':'FAIL'} ${n}${!ok&&d!==undefined?' — '+JSON.stringify(d):''}`); };
const post = async (p, body) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const get = async (p) => (await fetch(BASE + p)).json();

// ---- create + join two devices
const created = await post('/room', {});
check('a room can be created', created.status === 201 && /^[A-Z2-9]{4}$/.test(created.body.code), created.body);
const code = created.body.code;
const A = 'dev-a', B = 'dev-b';

let r = await post(`/room/${code}/join`, { seat: 'a', senderId: A });
check('device A takes seat a', r.status === 200 && r.body.room.seats.a === A, r.body);
r = await post(`/room/${code}/join`, { seat: 'a', senderId: B });
check('device B cannot steal seat a', r.status === 409, r.body);
r = await post(`/room/${code}/join`, { seat: 'b', senderId: B });
check('device B takes seat b', r.status === 200 && r.body.room.seats.b === B, r.body);

// ---- a secret crosses only one way
const secret = await post(`/room/${code}/events`, { senderId: A, event: { seq: 0, seat: 'a', type: 'secret', payload: { target: 'THE ANSWER' }, at: Date.now() } });
check('the psychic can send a secret', secret.status === 200 && secret.body.head === 1, secret.body);

const viewA = await get(`/room/${code}?seat=a&since=0`);
const viewB = await get(`/room/${code}?seat=b&since=0`);
check('the author receives their own secret', viewA.events[0].payload.target === 'THE ANSWER', viewA.events[0]);
check('THE PARTNER IS NEVER SENT THE PAYLOAD', JSON.stringify(viewB).includes('[hidden]') && !JSON.stringify(viewB).includes('THE ANSWER'), viewB.events[0]);
check('the partner still learns a secret exists', viewB.events[0].type === 'secret' && viewB.events[0].seat === 'a');

// ---- authorisation over the wire
r = await post(`/room/${code}/events`, { senderId: B, event: { seq: 1, seat: 'a', type: 'move', payload: {}, at: Date.now() } });
check('a device cannot move for the other seat', r.status === 409, r.body);
r = await post(`/room/${code}/events`, { senderId: A, event: { seq: 7, seat: 'a', type: 'move', payload: {}, at: Date.now() } });
check('an out-of-order event is refused with the expected seq', r.status === 409 && r.body.expectedSeq === 1, r.body);

// ---- async: the partner comes back a day later
const later = await get(`/room/${code}?seat=b&since=0`);
check('a day-late client gets everything it missed', later.events.length === 1 && later.head === 1, later);
const nothing = await get(`/room/${code}?seat=b&since=1`);
check('a caught-up client gets nothing', nothing.events.length === 0);
check('the room reports both seats as taken', Boolean(later.seats.a && later.seats.b), later.seats);

// ---- the reveal is the payoff
r = await post(`/room/${code}/events`, { senderId: A, event: { seq: 1, seat: 'a', type: 'reveal', payload: { seat: 'a' }, at: Date.now() } });
check('the reveal is accepted', r.status === 200, r.body);
const revealed = await get(`/room/${code}?seat=b&since=0`);
check('after the reveal the partner finally sees the answer', revealed.events[0].payload.target === 'THE ANSWER', revealed.events[0]);

// ---- realtime: SSE fires on change
const ctrl = new AbortController();
const sse = await fetch(`${BASE}/room/${code}/stream?seat=b`, { signal: ctrl.signal });
check('the stream opens', sse.ok && (sse.headers.get('content-type') || '').includes('text/event-stream'), sse.status);
const reader = sse.body.getReader();
const first = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ timeout: true }), 2000))]);
check('the stream greets with a ready event', !first.timeout && new TextDecoder().decode(first.value).includes('event: ready'));
await post(`/room/${code}/events`, { senderId: B, event: { seq: 2, seat: 'b', type: 'move', payload: { pick: 2 }, at: Date.now() } });
const second = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ timeout: true }), 3000))]);
check('a change pushes to the other phone', !second.timeout && new TextDecoder().decode(second.value).includes('change'));
ctrl.abort();

// ---- durability: kill nothing, just ask again (the store writes through)
const again = await get(`/room/${code}?seat=a&since=0`);
check('the room survives between requests', again.head === 3, again);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
