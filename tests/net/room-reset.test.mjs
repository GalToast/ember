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
  adopt,
  digest,
  liveEvents,
  viewFor,
  watch,
  since,
  bothSeated,
  REDACTED,
} from '../../src/lib/net/room.ts';
import { revealTarget } from '../../src/lib/net/games/signal-room.ts';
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
await CB.send(...Object.values(turnPage(0))); // both turn (fix300 #93)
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
  // A redundant reset now coalesces (fix200 #19: nothing live to reset), so
  // put a live move in first — the marker under test must actually append.
  await CA.send('move', { n: 'live-before-reset' });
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

// ---- 6. reveal payloads across a reset: no old-round secret on the partner wire ---------------
{
  const tt = loopbackTransport();
  const code3 = await tt.create();
  await tt.join(code3, 'a', 'dev-a');
  await tt.join(code3, 'b', 'dev-b');
  const RA = new RoomClient(tt, code3, 'a', 'dev-a');
  const RB = new RoomClient(tt, code3, 'b', 'dev-b');
  const target = { heat: 7, spice: 4, crunch: 2 };

  check('signal secret is accepted', (await RA.send('secret', { round: 0, target })).ok);
  await RB.catchUp();
  check('the partner wire hides the secret target before the reveal', !JSON.stringify(RB.events).includes('"heat":7'), RB.events);

  const rev = revealTarget('a', 0, target);
  check('signal reveal is accepted', (await RA.send(rev.type, rev.payload)).ok);
  await RB.catchUp();
  check('the partner sees the reveal payload before the reset', JSON.stringify(RB.events).includes('"heat":7'));
  const liveRoom = tt.get(code3);
  const liveView = viewFor(liveRoom, 'b');
  check('current-round reveal payload is visible to the partner view', liveView.log[1].payload?.target?.heat === 7 && JSON.stringify(since(liveView, 0)).includes('"heat":7'));

  check('reset after a reveal is accepted', (await RB.send('reset', {})).ok);
  await RA.catchUp();
  await RB.catchUp();
  const roomAfter = tt.get(code3);
  const partnerView = viewFor(roomAfter, 'b');
  check('after reset the old secret is a tombstone for the partner', partnerView.log[0].payload === REDACTED, partnerView.log[0].payload);
  check('after reset the old reveal payload is a tombstone for the partner', partnerView.log[1].payload === REDACTED, partnerView.log[1].payload);
  check(
    'after reset neither viewFor nor since(view,0) carries the old token',
    !JSON.stringify(partnerView).includes('"heat":7') && !JSON.stringify(since(partnerView, 0)).includes('"heat":7'),
  );
  // an async partner catching up from cursor 0 on the post-reset room receives no old token
  const fresh = new RoomClient(tt, code3, 'b', 'dev-b');
  const pulled = await fresh.catchUp();
  check('a fresh client catching up from cursor 0 sees no old reveal token', !JSON.stringify(pulled).includes('"heat":7') && !JSON.stringify(fresh.events).includes('"heat":7'));
  // the author still sees its own reveal payload after the reset
  const authorView = viewFor(roomAfter, 'a');
  check('the author still sees its own reveal payload after reset', authorView.log.some((e) => e.type === 'reveal' && e.payload?.target?.heat === 7));

  // a new-round reveal publishes the new payload and does not resurrect the old one
  const target2 = { heat: 1, spice: 9, crunch: 5 };
  check('new-round secret is accepted', (await RA.send('secret', { round: 1, target: target2 })).ok);
  const rev2 = revealTarget('a', 1, target2);
  check('new-round reveal is accepted', (await RA.send(rev2.type, rev2.payload)).ok);
  const roomNew = tt.get(code3);
  const partnerNew = viewFor(roomNew, 'b');
  const partnerNewDump = JSON.stringify(partnerNew);
  const partnerNewCatchup = JSON.stringify(since(partnerNew, 0));
  check('new-round reveal publishes the new payload to the partner', partnerNewDump.includes('"spice":9'));
  check('new-round reveal does not resurrect the pre-reset payload', !partnerNewDump.includes('"heat":7') && !partnerNewCatchup.includes('"heat":7') && partnerNewCatchup.includes('"spice":9'));
  const fresh2 = new RoomClient(tt, code3, 'b', 'dev-b');
  const pulled2 = await fresh2.catchUp();
  check('fresh catch-up from 0 has only the new reveal payload', JSON.stringify(pulled2).includes('"spice":9') && !JSON.stringify(fresh2.events).includes('"heat":7'));
}

// ---- 7. async partner offline across secret + reveal + reset: catch-up carries no old payload ----
{
  const tt = loopbackTransport();
  const code4 = await tt.create();
  await tt.join(code4, 'a', 'dev-a');
  await tt.join(code4, 'b', 'dev-b');
  const RA = new RoomClient(tt, code4, 'a', 'dev-a');
  const RB = new RoomClient(tt, code4, 'b', 'dev-b'); // never pulls until after the reset
  const target = { heat: 8, spice: 3, crunch: 6 };
  check('offline-partner room accepts the secret', (await RA.send('secret', { round: 0, target })).ok);
  const rev = revealTarget('a', 0, target);
  check('offline-partner room accepts the reveal', (await RA.send(rev.type, rev.payload)).ok);
  check('offline-partner room accepts the reset', (await RA.send('reset', {})).ok);

  const pulled = await RB.catchUp();
  check('the offline partner catch-up carries no old secret token', !JSON.stringify(pulled).includes('"heat":8') && !JSON.stringify(RB.events).includes('"heat":8'));
  const revealEv = pulled.find((e) => e.type === 'reveal');
  check('the reveal event arrives as a tombstone, not a payload', revealEv?.payload === REDACTED, revealEv?.payload);
  check('the offline partner view and since(0) carry no old token', !JSON.stringify(viewFor(tt.get(code4), 'b')).includes('"heat":8') && !JSON.stringify(since(viewFor(tt.get(code4), 'b'), 0)).includes('"heat":8'));
  check('the author still sees its own secret on the offline-partner room', JSON.stringify(viewFor(tt.get(code4), 'a')).includes('"heat":8'));
}

// ---- 8. adopting a redacted post-reset wire view: reveal tombstones merge cleanly --------------
{
  const tt = loopbackTransport();
  const code5 = await tt.create();
  await tt.join(code5, 'a', 'dev-a');
  await tt.join(code5, 'b', 'dev-b');
  const RA = new RoomClient(tt, code5, 'a', 'dev-a');
  const target = { heat: 5, spice: 1, crunch: 9 };
  check('adopt-wire room accepts the secret', (await RA.send('secret', { round: 0, target })).ok);
  const rev = revealTarget('a', 0, target);
  check('adopt-wire room accepts the reveal', (await RA.send(rev.type, rev.payload)).ok);
  check('adopt-wire room accepts the reset', (await RA.send('reset', {})).ok);

  const serverRoom = tt.get(code5);
  const wire = viewFor(serverRoom, 'b').log;
  check(
    'the post-reset partner wire carries the reveal as a tombstone',
    wire[1]?.type === 'reveal' && wire[1].payload === REDACTED,
    wire[1]?.payload,
  );

  // a fresh peer room merges the redacted wire event by event through adopt()
  let peer = join(join(createRoom('ADPT'), 'a', DEV_A).room, 'b', DEV_B).room;
  let rejected = null;
  for (const ev of wire) {
    const out = adopt(peer, [ev], ev.seat === 'a' ? DEV_A : DEV_B);
    if (!out.ok) {
      rejected = { type: ev.type, reason: out.reason };
      break;
    }
    peer = out.room;
  }
  check('every redacted wire event (secret, reveal tombstone, reset) is adopted', rejected === null, rejected);
  check('the adopted peer log matches the server digest', digest(peer) === digest(serverRoom), [digest(peer), digest(serverRoom)]);
  check(
    'the adopted reveal payload stays a tombstone on the peer with no old token',
    peer.log[1]?.payload === REDACTED && !JSON.stringify(peer).includes('"heat":5'),
    peer.log[1]?.payload,
  );
  check('the adopted reset cleared revealedSeats on the peer', peer.revealedSeats.length === 0, peer.revealedSeats);

  // adopt keeps the authorisation rules: right holder, and a current-round secret must exist
  let probePeer = join(join(createRoom('ADP2'), 'a', DEV_A).room, 'b', DEV_B).room;
  const okSecret = adopt(probePeer, [wire[0]], DEV_A);
  check('adopt accepts the partner secret tombstone with the author connection', okSecret.ok, okSecret);
  if (okSecret.ok) {
    const wrongHolder = adopt(okSecret.room, [wire[1]], DEV_B);
    check('a tombstoned reveal from the wrong connection is refused', !wrongHolder.ok && /does not hold seat/.test(wrongHolder.reason ?? ''), wrongHolder);
    const rightHolder = adopt(okSecret.room, [wire[1]], DEV_A);
    check(
      'the author connection may adopt its own tombstoned reveal, but it never marks the seat revealed',
      rightHolder.ok && rightHolder.room.revealedSeats.length === 0,
      rightHolder,
    );
  }
  const emptyPeer = join(join(createRoom('ADP3'), 'a', DEV_A).room, 'b', DEV_B).room;
  const fakeTomb = { seq: 0, seat: 'a', type: 'reveal', payload: REDACTED, at: 1 };
  const noSecret = adopt(emptyPeer, [fakeTomb], DEV_A);
  check('a tombstoned reveal with no current-round secret is refused', !noSecret.ok && /no secret/.test(noSecret.reason ?? ''), noSecret);
  const afterReset = adopt(peer, [{ seq: peer.log.length, seat: 'a', type: 'reveal', payload: REDACTED, at: 99 }], DEV_A);
  check('a tombstoned reveal after the reset has no current-round secret and is refused', !afterReset.ok && /no secret/.test(afterReset.reason ?? ''), afterReset);
  const liveTomb = append(peer, { seq: peer.log.length, seat: 'a', type: 'reveal', payload: REDACTED, at: 99 }, DEV_A);
  check('append() stays strict: a live event cannot submit a tombstoned reveal', !liveTomb.ok && /must name a seat/.test(liveTomb.reason ?? ''), liveTomb);

  // forged-tombstone regression (task #465 hold): a REDACTED reveal adopted via adopt() is
  // authorization-neutral and can never publish a current-round secret to the partner wire.
  {
    const ttF = loopbackTransport();
    const codeF = await ttF.create();
    await ttF.join(codeF, 'a', DEV_A);
    await ttF.join(codeF, 'b', DEV_B);
    const FA = new RoomClient(ttF, codeF, 'a', DEV_A);
    check('forged-tombstone room accepts the current-round secret', (await FA.send('secret', { token: 'CURRENT-ROUND-SECRET' })).ok);
    const forgedRoom = ttF.get(codeF);
    check('before any reveal the partner view hides the current-round secret', !JSON.stringify(viewFor(forgedRoom, 'b')).includes('CURRENT-ROUND-SECRET'));
    const forged = { seq: forgedRoom.log.length, seat: 'a', type: 'reveal', payload: REDACTED, at: 2 };
    const forgedOut = adopt(forgedRoom, [forged], DEV_A);
    check('a forged tombstoned reveal is adopted as a log envelope', forgedOut.ok, forgedOut);
    const merged = forgedOut.ok ? forgedOut.room : forgedRoom;
    check('a forged tombstoned reveal never marks a seat revealed', merged.revealedSeats.length === 0, merged.revealedSeats);
    const afterViewB = viewFor(merged, 'b');
    const afterDump = JSON.stringify(afterViewB);
    check('after a forged tombstone the partner view still hides the secret', !afterDump.includes('CURRENT-ROUND-SECRET') && afterViewB.log[0].payload === REDACTED, afterViewB.log[0].payload);
    check('after a forged tombstone the partner reveal event stays REDACTED', afterViewB.log[1]?.payload === REDACTED, afterViewB.log[1]?.payload);
    check('after a forged tombstone since(view, 0) catch-up carries no secret', !JSON.stringify(since(afterViewB, 0)).includes('CURRENT-ROUND-SECRET'));
    check('after a forged tombstone watch() carries no secret', !JSON.stringify(watch(merged, 'b', 0)).includes('CURRENT-ROUND-SECRET'));
    const liveAfter = adopt(merged, [{ seq: merged.log.length, seat: 'a', type: 'reveal', payload: { seat: 'a' }, at: 3 }], DEV_A);
    check('a live reveal after a forged tombstone still authorizes the payoff', liveAfter.ok && JSON.stringify(viewFor(liveAfter.room, 'b')).includes('CURRENT-ROUND-SECRET'), liveAfter);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
