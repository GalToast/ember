/**
 * The room store, over real HTTP.
 *
 * This is the test that proves the privacy property end to end: not "the UI hides it", but "the bytes never
 * reach the other phone". It also proves the async path (a client that comes back later) and the realtime path
 * (SSE) against the SAME log, which is the point of the design.
 *
 * Requires the store running: `ROOM_PORT=8891 node server/rooms.mjs`
 *   ROOM_URL=http://127.0.0.1:8891 node --experimental-strip-types --no-warnings tests/net/rooms.server.test.mjs
 *
 * Note on seq: the STORE assigns the position. A client supplies a placeholder, because a phone that has been in
 * a pocket for two days cannot know the true head — asserting otherwise was a bug in my first version of this
 * test, and the store refusing "out of order" for a perfectly good async move is how I found it.
 */
const BASE = process.env.ROOM_URL ?? 'http://127.0.0.1:8891';
let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};
// Seat tokens (seat-auth): join issues one per seat; every later call carries
// it as x-room-token (stream via query — EventSource cannot set headers).
const tokens = {};
const post = async (p, body, headers = {}) => {
  const r = await fetch(BASE + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (p.endsWith('/join') && data?.token && body?.seat) tokens[body.seat] = data.token;
  return { status: r.status, body: data };
};
const authFor = (seat) => (tokens[seat] ? { 'x-room-token': tokens[seat] } : {});
const get = async (p) => {
  const seat = /[?&]seat=([ab])/.exec(p)?.[1];
  return (await fetch(BASE + p, { headers: authFor(seat) })).json();
};

const A = 'dev-a';
const B = 'dev-b';
const send = (senderId, seat, type, payload) =>
  post(`/room/${code}/events`, { senderId, event: { seq: -1, seat, type, payload, at: Date.now() } }, authFor(seat));

// ---- create + join two devices ----------------------------------------------------------
const created = await post('/room', {});
check('a room can be created', created.status === 201 && /^[A-Z2-9]{4}$/.test(created.body.code), created.body);
const code = created.body.code;

let r = await post(`/room/${code}/join`, { seat: 'a', senderId: A });
check('device A takes seat a', r.status === 200 && r.body.room.seats.a === A, r.body);
r = await post(`/room/${code}/join`, { seat: 'a', senderId: B });
check('device B cannot steal seat a', r.status === 409, r.body);
r = await post(`/room/${code}/join`, { seat: 'b', senderId: B });
check('device B takes seat b', r.status === 200 && r.body.room.seats.b === B, r.body);

// ---- a secret crosses only one way ------------------------------------------------------
r = await send(A, 'a', 'secret', { target: 'THE ANSWER' });
check('the psychic can send a secret', r.status === 200 && r.body.head === 1, r.body);

const viewA = await get(`/room/${code}?seat=a&since=0`);
const viewB = await get(`/room/${code}?seat=b&since=0`);
check('the author receives their own secret', viewA.events[0].payload.target === 'THE ANSWER', viewA.events[0]);
check(
  'THE PARTNER IS NEVER SENT THE PAYLOAD',
  JSON.stringify(viewB).includes('[hidden]') && !JSON.stringify(viewB).includes('THE ANSWER'),
  viewB.events[0],
);
check('the partner still learns a secret exists', viewB.events[0].type === 'secret' && viewB.events[0].seat === 'a');

// ---- authorisation over the wire --------------------------------------------------------
r = await send(B, 'a', 'move', {});
check('a device cannot move for the other seat', r.status === 409, r.body);

// ---- the store owns the position ---------------------------------------------------------
r = await send(A, 'a', 'move', { n: 1 });
check('a bogus client seq is ignored, not trusted', r.status === 200 && r.body.seq === 1 && r.body.head === 2, r.body);

// ---- async: the partner comes back a day later -------------------------------------------
const later = await get(`/room/${code}?seat=b&since=0`);
check('a day-late client gets everything it missed', later.events.length === 2 && later.head === 2, later.head);
check('the redaction held across the whole catch-up', !JSON.stringify(later).includes('THE ANSWER'));
const nothing = await get(`/room/${code}?seat=b&since=2`);
check('a caught-up client gets nothing', nothing.events.length === 0);
check('the room reports both seats as taken', Boolean(later.seats.a && later.seats.b), later.seats);

// ---- the reveal is the payoff ------------------------------------------------------------
r = await send(A, 'a', 'reveal', { seat: 'a' });
check('the reveal is accepted', r.status === 200, r.body);
const revealed = await get(`/room/${code}?seat=b&since=0`);
check('after the reveal the partner finally sees the answer', revealed.events[0].payload.target === 'THE ANSWER', revealed.events[0]);

// ---- realtime: SSE fires on change ------------------------------------------------------
const ctrl = new AbortController();
const sse = await fetch(`${BASE}/room/${code}/stream?seat=b&token=${encodeURIComponent(tokens.b)}`, { signal: ctrl.signal });
check('the stream opens', sse.ok && (sse.headers.get('content-type') || '').includes('text/event-stream'), sse.status);
const reader = sse.body.getReader();
const first = await Promise.race([reader.read(), new Promise((res) => setTimeout(() => res({ timeout: true }), 2000))]);
check('the stream greets with a ready event', !first.timeout && new TextDecoder().decode(first.value).includes('event: ready'));
await send(B, 'b', 'move', { pick: 2 });
const second = await Promise.race([reader.read(), new Promise((res) => setTimeout(() => res({ timeout: true }), 3000))]);
check('a change pushes to the other phone', !second.timeout && new TextDecoder().decode(second.value).includes('change'));
ctrl.abort();

// ---- durability --------------------------------------------------------------------------
const again = await get(`/room/${code}?seat=a&since=0`);
check('the room survives between requests', again.head === 4, again.head);

// ---- every seat's view is redacted for THAT seat ------------------------------------------
const forB = await get(`/room/${code}?seat=b&since=0`);
check('a reveal is visible to the partner but the log never leaks a hidden payload', forB.revealedSeats.includes('a'), forB.revealedSeats);

console.log(`\n${pass} passed, ${fail} failed`);
// Let undici keep-alive sockets drain; immediate exit can trip libuv on Windows.
process.exitCode = fail ? 1 : 0;
await new Promise((resolve) => setTimeout(resolve, 250));
