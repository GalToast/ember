/**
 * Room reset — the in-room restart protocol for two-phone rooms.
 *
 * 'Again' must start a FRESH run on the SAME room code, for both phones, with the previous run's events neither
 * leaking into the new round nor deciding either seat's state. The room stays open; the protocol stays the log.
 *
 * Two layers under test:
 *   1. the room protocol (pure room.ts): the reset marker is appended/validated like any other event, clears the
 *      reveal/turn state, and is idempotent under double-tap and concurrent resets.
 *   2. the transport path (loopback + RoomClient, the only transport the tests can be deterministic with):
 *      both seats project a fresh run, stale cursors still learn about the reset, and no pre-reset id leaks
 *      into the new round's views.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import {
  createRoom,
  join,
  append,
  liveEvents,
  viewFor,
  bothSeated,
  REDACTED,
} from '../../src/lib/net/room.ts';
import {
  project as tradeProject,
  sendRanking,
  sendPick,
  publishPickAs,
  turnPage,
} from '../../src/lib/net/games/trade-room.ts';
import {
  project as blindDrawProject,
  setShape,
  sendCopy,
  judgeCopy,
} from '../../src/lib/net/games/blind-draw-room.ts';

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const DEV_A = 'dev-a';
const DEV_B = 'dev-b';

// ---- 1. the protocol, on the pure room object --------------------------------------------
{
  let room = join(join(createRoom('RSET'), 'a', DEV_A).room, 'b', DEV_B).room;
  check('the room is seated', bothSeated(room));

  // play a little: a secret, then a reveal, then a turn-based state so turn is set
  room = append(room, { seq: room.log.length, seat: 'a', type: 'secret', payload: { round: 0, ranking: ['p01'] }, at: 1 }, DEV_A).room;
  room = append(room, { seq: room.log.length, seat: 'a', type: 'reveal', payload: { seat: 'a' }, at: 2 }, DEV_A).room;
  check('the secret was revealed', room.revealedSeats.includes('a'), room.revealedSeats);
  room = { ...room, turn: 'b' }; // turn-based game, seat b to move

  // a reset is allowed on an off-turn (room-level op, not a game move) and by either seat
  const off = append(room, { seq: room.log.length, seat: 'b', type: 'reset', payload: {}, at: 3 }, DEV_B);
  check('a reset is accepted on an off-turn', off.ok, off);
  check('the reset clears the reveals', off.ok && off.room.revealedSeats.length === 0, off.room?.revealedSeats);
  check('the reset clears the turn', off.ok && off.room.turn === null, off.room?.turn);
  check('the reset marker is appended at the end of the log', off.ok && off.room.log[off.room.log.length - 1].type === 'reset', off.room?.log.map((e) => e.type));
  check('the marker keeps the seq in order', off.ok && off.room.log[off.room.log.length - 1].seq === off.room.log.length - 1, off.room?.log.map((e) => e.seq));

  // double-tap on the same seat: the second reset is a no-op in spirit (the marker is the boundary either way)
  const again = append(off.room, { seq: off.room.log.length, seat: 'b', type: 'reset', payload: {}, at: 4 }, DEV_B);
  check('a second reset is accepted and stays a marker, not a duplicate game', again.ok && again.room.log.length === off.room.log.length + 1, again.room?.log.length);
  check('resetting twice still leaves a fresh state', again.ok && again.room.revealedSeats.length === 0 && again.room.turn === null, again.room);

  // an auth failure is still an auth failure on a reset
  const bad = append(room, { seq: room.log.length, seat: 'b', type: 'reset', payload: {}, at: 5 }, 'intruder');
  check('a reset from a connection that does not hold the seat is refused', !bad.ok && /does not hold/.test(bad.reason ?? ''), bad);

  // a stale position is refused like any other event
  const stale = append(room, { seq: 0, seat: 'b', type: 'reset', payload: {}, at: 5 }, DEV_B);
  check('a reset with the wrong seq is refused', !stale.ok && /out of order/.test(stale.reason ?? ''), stale);

  // liveEvents: the marker is the boundary, everything before it is history
  const withReset = off.room;
  check('liveEvents returns everything when there is no reset', liveEvents(room.log).length === room.log.length);
  const live = liveEvents(withReset.log);
  check('liveEvents drops everything before the marker', live.length === 1 && live[0].type === 'reset', live.map((e) => e.type));
}

// ---- 2. the transport path: both seats project a fresh run, on the same room code -----------
const t = loopbackTransport();
const code = await t.create();
const CA = new RoomClient(t, code, 'a', DEV_A);
const CB = new RoomClient(t, code, 'b', DEV_B);
await t.join(code, 'a', 'dev-a');
await t.join(code, 'b', 'dev-b');
const sync = async () => { await CA.catchUp(); await CB.catchUp(); };
const rankA = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08'];

// Trade, played far enough to leave state on the wire
await CA.send(...Object.values(sendRanking(0, rankA)));
await CB.send(...Object.values(sendRanking(0, [...rankA].reverse())));
for (const x of sendPick(0, 'p01')) await CA.send(x.type, x.payload);
for (const x of sendPick(0, 'p05')) await CB.send(x.type, x.payload);
await CA.send(...Object.values(publishPickAs('a', 0, 'p01')));
await CB.send(...Object.values(publishPickAs('b', 0, 'p05')));
await CA.send(...Object.values(turnPage(0)));
await sync();
let viewA = tradeProject(CA.events, 'a');
check('the pre-reset game is in progress', viewA.roundIndex === 1 && !viewA.done, { idx: viewA.roundIndex, done: viewA.done });

// the reset: one seat sends it, the room stays open, both phones see a fresh run
const resetSent = await CA.send('reset', {});
check('the reset is accepted', resetSent.ok, resetSent);
await sync();
viewA = tradeProject(CA.events, 'a');
let viewB = tradeProject(CB.events, 'b');
check('seat a projects a fresh run', viewA.phase === 'rank' && viewA.roundIndex === 0 && viewA.rounds.every((r) => r.outcome === null), viewA);
check('seat b projects a fresh run', viewB.phase === 'rank' && viewB.roundIndex === 0 && viewB.rounds.every((r) => r.outcome === null), viewB);
check('no stale pick or value leaks into the new round', viewA.round.myPick === null && viewB.round.myPick === null && viewA.mineTotal === 0 && viewB.mineTotal === 0 && viewA.round.myRanking.length === 0, { mineA: viewA.round.myPick, mineB: viewB.round.myPick, totalA: viewA.mineTotal, totalB: viewB.mineTotal });
check('seat a keeps its first-move choice for the fresh round', viewA.first === 'a' && viewB.first === 'a', { a: viewA.first, b: viewB.first });

// concurrent resets: both phones act at once, the room ends up fresh either way
const [rA, rB] = await Promise.all([CA.send('reset', {}), CB.send('reset', {})]);
check('concurrent resets are accepted', rA.ok && rB.ok, { a: rA, b: rB });
await sync();
viewA = tradeProject(CA.events, 'a');
viewB = tradeProject(CB.events, 'b');
check('after concurrent resets both seats are fresh', viewA.phase === 'rank' && viewB.phase === 'rank' && viewA.mineTotal === 0 && viewB.mineTotal === 0, { a: viewA.phase, b: viewB.phase });

// ---- 3. the stale-cursor path: a phone that missed the reset still learns about it ------
{
  // drain the cursor first so the LATER reset is what arrives in the catch-up
  await CA.catchUp();
  const cursor = CA.head;
  await CB.send('reset', {});
  const fresh = await CA.catchUp();
  check('a caught-up client still learns about a reset the server appended behind it', fresh.some((e) => e.type === 'reset'), fresh.map((e) => e.type));
  check('the view is fresh after catch-up', tradeProject(CA.events, 'a').phase === 'rank' && CA.events.some((e) => e.type === 'reset'), tradeProject(CA.events, 'a').phase);
  // the cursor moved forward past the reset marker
  check('the cursor advances past the reset marker', CA.head > cursor, { before: CA.head, cursor });
  }

// ---- 4. the privacy property across a reset ------------------------------------------------
{
  // a secret that existed before the reset stays redacted for the other seat, forever
  await CA.send('secret', { round: 0, password: 'the answer' });
  const before = JSON.stringify(viewFor(t.get(code), 'b'));
  check('the partner is never sent the secret payload', before.includes(REDACTED) && !before.includes('the answer'), before.slice(0, 200));
  await CB.send('reset', {});
  await CA.catchUp();
  await CB.catchUp();
  const after = JSON.stringify(viewFor(t.get(code), 'b'));
  check('the reset does not resurrect or publish a stale secret to the partner', !after.includes('the answer'), after.slice(0, 200));
  // and the author is still the only one who sees their own secret
  const authorView = viewFor(t.get(code), 'a');
  check('the author still sees their own secret', authorView.log.some((e) => e.seat === 'a' && e.type === 'secret' && String(e.payload?.password ?? '') === 'the answer'), authorView.log.map((e) => `${e.type}:${e.seat}`));
  // revealedSeats were cleared by the reset: the secret is RE-redacted for everyone
  // (the room is not asked to reveal it again — nothing asks for it)
  const resetRoom = t.get(code);
  check('the reset really did clear the reveals', resetRoom.revealedSeats.length === 0, resetRoom.revealedSeats);
}

// ---- 5. blind draw: play → reset → both seats fresh ----------------------------------------
{
  const tt = loopbackTransport();
  const code2 = await tt.create();
  const SA = new RoomClient(tt, code2, 'a', 'dev-a');
  const SB = new RoomClient(tt, code2, 'b', 'dev-b');
  await tt.join(code2, 'a', 'dev-a');
  await tt.join(code2, 'b', 'dev-b');
  const heartA = [{ x: 0.5, y: 0.2 }, { x: 0.35, y: 0.5 }, { x: 0.5, y: 0.8 }];
  const copyB = [{ x: 0.5, y: 0.25 }, { x: 0.38, y: 0.5 }, { x: 0.5, y: 0.75 }];
  for (const x of setShape(0, heartA)) await SA.send(x.type, x.payload);
  await SB.send(...Object.values(sendCopy(0, copyB)));
  for (const x of judgeCopy(0, 'close', heartA)) await SA.send(x.type, x.payload);
  await SA.catchUp();
  await SB.catchUp();
  let va = blindDrawProject(SA.events, 'a');
  check('blind draw is judged before the reset', va.rounds[0].band === 'close' && va.total === 1, { band: va.rounds[0].band, total: va.total });

  const r = await SA.send('reset', {});
  check('blind draw reset is accepted', r.ok, r);
  await SA.catchUp();
  await SB.catchUp();
  va = blindDrawProject(SA.events, 'a');
  const vb = blindDrawProject(SB.events, 'b');
  check('after the reset seat a is fresh', va.roundIndex === 0 && !va.done && va.total === 0 && va.phase === 'draw', { idx: va.roundIndex, phase: va.phase, total: va.total, done: va.done });
  check('after the reset seat b is fresh', vb.roundIndex === 0 && !vb.done && vb.total === 0 && vb.phase === 'waiting', { idx: vb.roundIndex, phase: vb.phase, total: vb.total, done: vb.done });
  check('no stale shape or band leaks into the new round', vb.round.copy === null && vb.round.band === null && vb.round.shape === null, vb.round);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
