/**
 * A room for two devices — the properties that must hold before any transport exists.
 *
 * The tests that matter here are the ones about PRIVACY and RESUMPTION, because those are the two things a
 * couple would notice if they were wrong: reading each other's secret, and losing a game that was going well.
 */
import {
  createRoom,
  join,
  bothSeated,
  append,
  adopt,
  viewFor,
  digest,
  event,
  since,
  head,
  watch,
  staleness,
  sameDevice,
  REDACTED,
  START,
} from '../../src/lib/net/room.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const A = 'device-a';
const B = 'device-b';

// ---- seats ----------------------------------------------------------------------------------------
{
  let room = createRoom('ABCD');
  check('a fresh room has no seats', !bothSeated(room));
  let out = join(room, 'a', A);
  check('the first device takes seat a', out.ok && room.seats.a === undefined && out.room.seats.a === A);
  room = out.room;
  out = join(room, 'a', B);
  check('a taken seat cannot be stolen', !out.ok && /taken/.test(out.reason), out);
  out = join(room, 'b', A);
  check('one device cannot hold both seats', !out.ok && /already holds/.test(out.reason), out);
  out = join(room, 'b', B);
  check('the second device takes seat b', out.ok && bothSeated(out.room));
  room = out.room;
  out = join(room, 'a', A);
  check('the same device may reclaim its own seat (reconnect)', out.ok && out.room.seats.a === A);
}

// ---- authorisation --------------------------------------------------------------------------------
{
  let room = join(join(createRoom('EFGH'), 'a', A).room, 'b', B).room;
  let out = append(room, event(room, 'a', 'move', { x: 1 }), B);
  check('a connection cannot move for the other seat', !out.ok && /does not hold/.test(out.reason), out);

  out = append(room, { ...event(room, 'a', 'move', { x: 1 }), seq: 5 }, A);
  check('an event out of order is refused', !out.ok && /out of order/.test(out.reason), out);
}

// ---- turn order -----------------------------------------------------------------------------------
{
  let room = join(join(createRoom('IJKL'), 'a', A).room, 'b', B).room;
  room = { ...room, turn: 'a' };
  let out = append(room, event(room, 'b', 'move', { x: 2 }), B);
  check('a seat cannot move out of turn', !out.ok && /turn/.test(out.reason), out);
  out = append(room, event(room, 'a', 'move', { x: 2 }), A);
  check('the seat whose turn it is may move', out.ok);
  check('and the turn passes', out.room.turn === 'b', out.room.turn);
}

// ---- the privacy property -------------------------------------------------------------------------
{
  let room = join(join(createRoom('MNOP'), 'a', A).room, 'b', B).room;
  room = append(room, event(room, 'a', 'secret', { target: 7 }), A).room;

  const viewA = viewFor(room, 'a');
  const viewB = viewFor(room, 'b');
  check('the author sees their own secret', viewA.log[0].payload.target === 7, viewA.log[0].payload);
  check('the other seat receives a tombstone, not the payload', viewB.log[0].payload === REDACTED, viewB.log[0].payload);
  check('the tombstone keeps the envelope so the UI can say "they have chosen"', viewB.log[0].type === 'secret' && viewB.log[0].seat === 'a');
  check('the real log is untouched by redaction', room.log[0].payload.target === 7);

  // revealedSeats is the payoff moment
  let out = append(room, event(room, 'a', 'reveal', { seat: 'a' }), A);
  check('a reveal is accepted when that seat has a secret', out.ok);
  room = out.room;
  check('after the reveal the other seat sees the payload', viewFor(room, 'b').log[0].payload.target === 7);

  out = append(room, event(room, 'b', 'reveal', { seat: 'b' }), B);
  check('a reveal of a seat with no secret is refused', !out.ok && /no secret/.test(out.reason), out);
}

// ---- async: the cursor is the whole feature --------------------------------------------------------
{
  let room = join(join(createRoom('QRST'), 'a', A).room, 'b', B).room;
  room = { ...room, turn: 'a' };
  room = append(room, event(room, 'a', 'move', { day: 1 }, 1000), A).room; // a plays Monday
  // ...two days later, b opens the app
  const cursor = START;
  const caughtUp = since(room, cursor);
  check('an absent partner gets everything they missed', caughtUp.length === 1 && caughtUp[0].payload.day === 1);
  check('the head cursor is the log length', head(room) === 1);
  check('a caught-up client gets nothing new', since(room, head(room)).length === 0);

  const w = watch(room, 'b', cursor);
  check('the absent partner is told it is their move', w.yourTurn === true, w);
  check('with one unread event', w.unread === 1, w);
  const w2 = watch(room, 'a', head(room));
  check('the player who moved waits on the other', w2.yourTurn === false && w2.waitingOn === 'b', w2);

  const quiet = staleness(room, 1000 + 1000 * 60 * 60 * 24 * 3);
  check('three days of silence is worth mentioning', quiet.tooQuiet === true, quiet);
  const fresh = staleness(room, 1000 + 1000 * 60);
  check('a minute of silence is not', fresh.tooQuiet === false, fresh);
}

// ---- the async nudge never leaks a secret ---------------------------------------------------------
{
  let room = join(join(createRoom('UVWX'), 'a', A).room, 'b', B).room;
  room = append(room, event(room, 'a', 'secret', { target: 'hidden answer' }), A).room;
  const w = watch(room, 'b', START);
  check('an unread secret counts as unread without its payload', w.unread === 1 && !JSON.stringify(w).includes('hidden answer'), w);
}

// ---- convergence: two devices, one truth ----------------------------------------------------------
{
  let host = join(join(createRoom('YZ23'), 'a', A).room, 'b', B).room;
  host = { ...host, turn: 'a' };
  host = append(host, event(host, 'a', 'secret', { pick: 1 }), A).room;

  // the wire: b receives exactly the redacted view
  const wire = viewFor(host, 'b');
  check('the wire carries a tombstone', wire.log[0].payload === REDACTED);

  // b's local room catches up from what it received, then replies
  let peerRoom = join(join(createRoom('YZ23'), 'a', A).room, 'b', B).room;
  const adopted = adopt(peerRoom, wire.log, A);
  check('the peer adopts the events it was sent', adopted.ok && adopted.room.log.length === 1, adopted);
  peerRoom = { ...adopted.room, turn: 'b' };
  const reply = event(peerRoom, 'b', 'move', { pick: 2 });
  const out = append(peerRoom, reply, B);
  check('the peer can answer on its turn', out.ok, out);

  // the host adopts the reply; both logs must now have the same shape
  const back = adopt(host, [reply], B);
  check('the host adopts the reply in order', back.ok, back);
  check('both sides agree on the shape of the game', digest(back.room) === digest(out.room), [digest(back.room), digest(out.room)]);
  check('sameDevice says the rooms match', sameDevice(back.room, out.room));
}

// ---- idempotency: replay must not duplicate -------------------------------------------------------
{
  let room = join(join(createRoom('4567'), 'a', A).room, 'b', B).room;
  room = append(room, event(room, 'a', 'move', { n: 1 }), A).room;
  const again = adopt(room, [room.log[0]], A);
  check('replaying a known event is a no-op', again.ok && again.room.log.length === 1, again);
  const behind = adopt(room, [{ ...room.log[0], seq: 0, payload: { n: 99 } }], A);
  check('an event behind the cursor is dropped, not re-applied', behind.ok && behind.room.log[0].payload.n === 1, behind);
  // A fresh seq is a genuinely new event: payloads are opaque to the room, and the same choice made twice is a
  // real thing a couple can do. Dedupe belongs to the game reducer, which keys on seq.
  const fresh = adopt(room, [event(room, 'a', 'move', { n: 1 })], A);
  check('a fresh seq is a new event even with an identical payload', fresh.ok && fresh.room.log.length === 2, fresh);
}

// ---- a reveal opens its own round only, never the seat's future secrets ---------------------------
// Regression: revealedSeats is per-seat and only `reset` cleared it, but Signal/Hot & Cold/Blind Draw
// never send reset — so after round 0's reveal, round 2's fresh secret crossed the wire in full.
{
  let room = join(join(createRoom('LEAK'), 'a', A).room, 'b', B).room;
  room = append(room, event(room, 'a', 'secret', { round: 0, target: 'round-zero' }), A).room;
  room = append(room, event(room, 'a', 'reveal', { seat: 'a', round: 0, target: 'round-zero' }), A).room;
  room = append(room, event(room, 'a', 'secret', { round: 2, target: 'round-two-secret' }), A).room;
  const wire = viewFor(room, 'b');
  check('the revealed round is readable by the partner', wire.log[0].payload.target === 'round-zero', wire.log[0]);
  check('a later round secret stays tombstoned after an earlier reveal', wire.log[2].payload === REDACTED, wire.log[2]);
  check('the future secret bytes are not on the wire at all', !JSON.stringify(wire).includes('round-two-secret'));
  // and its own reveal opens it
  room = append(room, event(room, 'a', 'reveal', { seat: 'a', round: 2, target: 'round-two-secret' }), A).room;
  check('its own reveal publishes it', viewFor(room, 'b').log[2].payload.target === 'round-two-secret');
}

// ---- codes are readable aloud ---------------------------------------------------------------------
{
  const codes = [0.1, 0.5, 0.9].map((s) => createRoom(undefined).code);
  check('codes are four characters', codes.every((c) => c.length === 4), codes);
  check('no ambiguous characters (0/O, 1/I)', codes.every((c) => !/[01OI]/.test(c)), codes);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
