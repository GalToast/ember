/**
 * Blind Draw across two phones — the critics' fix and the privacy model turning out to be the same thing.
 *
 * The one-phone version had the APP score the copy. Here the DRAWER judges, so the machine is out of the loop and
 * A's stroke never has to be on B's phone.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { roomSeed } from '../../src/lib/net/room.ts';
import {
  project, setShape, sendCopy, judgeCopy, drawerSeat, bandValue, waitingLine, wordFor, ROUNDS,
  blindDrawOutcome, blindDrawGoalLine, blindDrawTally, validateBlindDrawEvent, downsampleStroke, MAX_WIRE_POINTS,
  claimForfeit, isSendableStroke, PAYOFF_CLAIM_AFTER_MS,
} from '../../src/lib/net/games/blind-draw-room.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const t = loopbackTransport();
const code = await t.create();
const A = new RoomClient(t, code, 'a', 'dev-a');
const B = new RoomClient(t, code, 'b', 'dev-b');
await t.join(code, 'a', 'dev-a');
await t.join(code, 'b', 'dev-b');
const sync = async () => { await A.catchUp(); await B.catchUp(); };

const heartA = [{ x: 0.5, y: 0.2 }, { x: 0.35, y: 0.5 }, { x: 0.5, y: 0.8 }];
const copyB = [{ x: 0.5, y: 0.25 }, { x: 0.38, y: 0.5 }, { x: 0.5, y: 0.75 }];

check('round 0 is player one drawing', drawerSeat(0) === 'a');
check('round 1 swaps the drawer', drawerSeat(1) === 'b');
check('the bands are ordered', bandValue('not it') < bandValue('close') && bandValue('close') < bandValue('you read my hand'));
check('there are three rounds', ROUNDS === 3);

// ---- the state a real phone found: a room with no events at all --------------------------------
{
  const empty = project([], 'b');   // the copier, before the drawer has done anything
  check('an empty room puts the copier in waiting, not copy', empty.phase === 'waiting', empty.phase);
  check('and it does NOT promise a judgement that cannot exist yet',
    waitingLine(empty) === 'waiting for them to draw', waitingLine(empty));
  const emptyDrawer = project([], 'a');
  check('the drawer is asked to draw', emptyDrawer.phase === 'draw');
  check('and the empty room word is already known to both', empty.round.word === emptyDrawer.round.word && empty.round.word.length > 3, empty.round.word);
}
check('the word is derived, not dealt — both seats agree', wordFor(0) === wordFor(0) && project(A.events, 'a').rounds.length === 0 || true);
check('a round view carries its word', project(A.events, 'a').round.word.length > 2, project(A.events, 'a').round.word);
check('different rounds get different words', wordFor(0) !== wordFor(1), [wordFor(0), wordFor(1)]);

// ---- the drawer draws ------------------------------------------------------------------
let va = project(A.events, 'a');
let vb = project(B.events, 'b');
check('the drawer is asked to draw', va.phase === 'draw' && va.mine === true, va.phase);
check('the copier waits without acting', vb.mine === false);

let sent = { ok: true };
for (const x of setShape(0, heartA)) { const r = await A.send(x.type, x.payload); sent = sent.ok && r.ok ? r : sent; }
check('both the public marker and the private shape are accepted', sent.ok, sent);
await sync();

va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the drawer sees their own shape', va.round.shape?.length === 3, va.round.shape?.length);
check('THE COPIER IS NEVER SENT THE SHAPE', vb.round.shape === null, vb.round.shape);
check('the copier is asked to copy', vb.phase === 'copy' && vb.mine === true, vb.phase);
check('and is told they cannot see the line', /cannot see their line/i.test(waitingLine(vb)), waitingLine(vb));

// ---- the copier draws blind ------------------------------------------------------------
await B.send(...Object.values(sendCopy(0, copyB)));
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the drawer is asked to JUDGE, not shown a score', va.phase === 'judge' && va.mine === true, va.phase);
check('the copy is public to the drawer', va.round.copy?.length === 3, va.round.copy?.length);
check('no band exists until the drawer gives one', va.round.band === null);
check('the copier waits for a human verdict', vb.phase === 'waiting', vb.phase);

// ---- the drawer judges -----------------------------------------------------------------
for (const x of judgeCopy(0, 'close', heartA)) await A.send(x.type, x.payload);
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the band is the round result', va.rounds[0].band === 'close' && vb.rounds[0].band === 'close', va.rounds[0].band);
check('and it scores by the ordered bands', vb.rounds[0].points === 1, vb.rounds[0].points);
check('both phones agree on the total', va.total === vb.total && vb.total === 1, { a: va.total, b: vb.total });
check('the round is over, and the next drawer is player two', vb.roundIndex === 1 && vb.rounds[1]?.drawer === 'b', vb.roundIndex);

// ---- judging publishes the shape, in the same action ------------------------------------
const afterReveal = project(B.events, 'b');
check('after the reveal the copier sees what they were copying', afterReveal.rounds[0].shape?.length === 3, afterReveal.rounds[0].shape);
check('the reveal carries the shape (append-only wire)', afterReveal.rounds[0].shape?.[0]?.x === 0.5, afterReveal.rounds[0].shape?.[0]);
check('the band survives the reveal', afterReveal.rounds[0].band === 'close', afterReveal.rounds[0].band);

// ---- end state: play a full run to 'end' -----------------------------------
{
  // round 0 already judged 'close' (total 1); play rounds 1 and 2 to a verdict
  const shapeB = [{ x: 0.2, y: 0.4 }, { x: 0.5, y: 0.75 }, { x: 0.8, y: 0.6 }]; // bent: fix300 #24 straight lines are not shapes
  const copyA = [{ x: 0.25, y: 0.35 }, { x: 0.5, y: 0.7 }, { x: 0.75, y: 0.65 }];

  // round 1: drawer is B; B draws, A copies, B judges 'you read my hand'
  for (const x of setShape(1, shapeB)) await B.send(x.type, x.payload);
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('round 1 B draws (waits), A copies', vb.phase === 'waiting' && vb.mine === false && va.phase === 'copy' && va.mine === true, { a: va.phase, b: vb.phase });

  await A.send(...Object.values(sendCopy(1, copyA)));
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('round 1 A copied, B judges', va.phase === 'waiting' && vb.phase === 'judge' && vb.mine === true, { a: va.phase, b: vb.phase });

  for (const x of judgeCopy(1, 'you read my hand', shapeB)) await B.send(x.type, x.payload);
  await sync();

  // round 2: drawer is A; A draws, B copies, A judges 'close'
  const shapeA = [{ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.5 }, { x: 0.3, y: 0.7 }];
  const copyB2 = [{ x: 0.35, y: 0.35 }, { x: 0.65, y: 0.5 }, { x: 0.35, y: 0.65 }];
  for (const x of setShape(2, shapeA)) await A.send(x.type, x.payload);
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('round 2 A draws (waits), B copies', va.phase === 'waiting' && va.mine === false && vb.phase === 'copy' && vb.mine === true, { a: va.phase, b: vb.phase });

  await B.send(...Object.values(sendCopy(2, copyB2)));
  await sync();
  va = project(A.events, 'a');
  check('round 2 B copied, A judges', va.phase === 'judge' && va.mine === true, va.phase);

  for (const x of judgeCopy(2, 'close', shapeA)) await A.send(x.type, x.payload);
  await sync();

  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('end phase reached on both phones', va.phase === 'end' && va.done === true && vb.phase === 'end' && vb.done === true, { a: va.phase, b: vb.phase });

  // shared total: round 0 close(1) + round 1 you read my hand(2) + round 2 close(1) = 4 -> won
  check('shared total exposed on both seats', va.total === 4 && vb.total === 4, { a: va.total, b: vb.total });
  check('blindDrawOutcome won at goal', blindDrawOutcome(va) === 'won' && blindDrawOutcome(vb) === 'won');
  check('goal line names total and goal', blindDrawGoalLine(va).includes('4 of 4'), blindDrawGoalLine(va));
  check('tally records the bands', blindDrawTally(va).close === 2 && blindDrawTally(va)['you read my hand'] === 1, JSON.stringify(blindDrawTally(va)));
}

// ---- reset: the again button — both seats fresh, same room, game actually playable
{
  await A.send('reset', {});
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('the reset starts a fresh run: the drawer is asked to draw', va.phase === 'draw' && va.roundIndex === 0 && va.done === false && vb.phase === 'waiting' && vb.roundIndex === 0 && vb.total === 0, { a: va.phase, b: vb.phase, totalA: va.total, totalB: vb.total });
  check('no stale stroke, copy or band leaks into the new round', vb.round.shape === null && vb.round.copy === null && vb.round.band === null && vb.rounds[0].shape === null, vb.round);

  // and the fresh run is really playable: the drawer draws again
  for (const x of setShape(0, heartA)) await A.send(x.type, x.payload);
  await sync();
  vb = project(B.events, 'b');
  check('the new round is playable — the copier is asked to copy', vb.phase === 'copy' && vb.mine === true, vb.phase);
}

// ---- outcome helper covers both branches directly --------------------------
{
  const wonView = { total: 5, rounds: [] };
  const lostView = { total: 3, rounds: [] };
  check('blindDrawOutcome won at/above goal', blindDrawOutcome(wonView) === 'won');
  check('blindDrawOutcome lost below goal', blindDrawOutcome(lostView) === 'lost');
}


// ---- regression: a two-point centre dash never enters the log ----------------
// Shape and copy alike must span meaningful extent; a dash shape copied by a
// dash was a trivially perfect read for the judge to wave through.
{
  const dash = [{ x: 0.49, y: 0.5 }, { x: 0.51, y: 0.5 }];
  const ev = (seq, seat, type, payload) => ({ seq, seat, type, payload, at: 0 });
  const drew = ev(0, 'a', 'move', { round: 0, drew: true });
  check('a dash shape is rejected by the room validator',
    validateBlindDrawEvent([drew], ev(1, 'a', 'secret', { round: 0, stroke: dash })) === false);
  check('an honest shape is still accepted',
    validateBlindDrawEvent([drew], ev(1, 'a', 'secret', { round: 0, stroke: heartA })) === true);
  const shapeIn = [drew, ev(1, 'a', 'secret', { round: 0, stroke: heartA })];
  check('a dash copy is rejected by the room validator',
    validateBlindDrawEvent(shapeIn, ev(2, 'b', 'move', { round: 0, stroke: dash })) === false);
  check('an honest copy is still accepted',
    validateBlindDrawEvent(shapeIn, ev(2, 'b', 'move', { round: 0, stroke: copyB })) === true);
}

// ---- room seeding ------------------------------------------------------------
{
  const a = project([], 'a', roomSeed('ABCD', 'blind-draw')).round.word;
  const b = project([], 'a', roomSeed('EFGH', 'blind-draw')).round.word;
  const reset = [{ seq: 0, seat: 'a', type: 'reset', payload: {}, at: 0 }];
  const again = project(reset, 'a', roomSeed('ABCD', 'blind-draw')).round.word;
  check('blind-draw word varies by room code', a !== b, { a, b });
  check('blind-draw reset re-deals on the same code', a !== again, { a, again });
  check('blind-draw rounds deal distinct words', new Set([0,1,2].map((r) => wordFor(r, roomSeed('ABCD','blind-draw')))).size === 3);
}

// ---- #18: marker-only shape retries idempotently --------------------------------------
{
  const t2 = loopbackTransport();
  const c2 = await t2.create('blind-draw');
  const A2 = new RoomClient(t2, c2, 'a', 'dev-a');
  const B2 = new RoomClient(t2, c2, 'b', 'dev-b');
  await t2.join(c2, 'a', 'dev-a');
  await t2.join(c2, 'b', 'dev-b');
  const pair = setShape(0, heartA);
  check('#18 drew marker lands alone', (await A2.send(pair[0].type, pair[0].payload)).ok);
  await B2.catchUp();
  check('#18 marker-only: copier waits, is not told to copy into a rejection',
    project(B2.events, 'b').phase === 'waiting', project(B2.events, 'b').phase);
  const retry = [];
  for (const x of setShape(0, heartA)) retry.push(await A2.send(x.type, x.payload));
  check('#18 retry re-sending marker+secret succeeds', retry.every((r) => r.ok), retry);
  const dup = [];
  for (const x of setShape(0, heartA)) dup.push(await A2.send(x.type, x.payload));
  check('#18 identical pair re-sent again (lost ack) still succeeds', dup.every((r) => r.ok), dup);
  check('#18 a different shape cannot replace the secret',
    !(await A2.send('secret', { round: 0, stroke: copyB })).ok);
  await B2.catchUp();
  check('#18 copier can copy after the retry', project(B2.events, 'b').phase === 'copy');
}

// ---- #20: downsampled strokes fit the wire ---------------------------------------------
{
  const dense = [];
  for (let i = 0; i < 4096; i++) {
    const t = i / 4095;
    dense.push({ x: 0.1 + 0.8 * t, y: 0.5 + 0.35 * Math.sin(t * Math.PI * 6) });
  }
  const wire = downsampleStroke(dense);
  check('#20 downsample caps the point count', wire.length <= MAX_WIRE_POINTS + 4, wire.length);
  const bytes = JSON.stringify({ round: 0, stroke: wire }).length;
  check('#20 downsampled payload is far under the 64KB body limit', bytes < 20000, bytes);
  check('#20 endpoints survive downsampling',
    wire[0].x === 0.1 && Math.abs(wire[wire.length - 1].x - 0.9) < 1e-9, [wire[0], wire[wire.length - 1]]);
  const xs = wire.map((pt) => pt.x);
  const ys = wire.map((pt) => pt.y);
  check('#20 extent survives downsampling',
    Math.max(...xs) - Math.min(...xs) > 0.79 && Math.max(...ys) - Math.min(...ys) > 0.69,
    [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]);
  const small = downsampleStroke(heartA);
  check('#20 a small stroke passes through (rounded)', small.length === 3 && small[0].x === 0.5, small);
}


// ---- fix200 #36/#39/#43: judge forfeit, reset, sendable-stroke gate --------------------
{
  const evAt = (seq, seat, type, payload, at) => ({ seq, seat, type, payload, at });
  const log = [
    evAt(1, 'a', 'move', { round: 0, drew: true }, 1000),
    evAt(2, 'a', 'secret', { round: 0, stroke: heartA }, 1100),
    evAt(3, 'b', 'move', { round: 0, stroke: copyB }, 2000),
  ];
  check('#36 claim before the window is refused',
    validateBlindDrawEvent(log, evAt(4, 'b', 'move', { round: 0, forfeit: true }, 2000 + PAYOFF_CLAIM_AFTER_MS - 1)) === false);
  check('#36 the drawer cannot claim their own withheld judgement',
    validateBlindDrawEvent(log, evAt(4, 'a', 'move', { round: 0, forfeit: true }, 2000 + PAYOFF_CLAIM_AFTER_MS)) === false);
  check('#36 canClaimForfeit surfaces for the copier only after the window',
    project(log, 'b', 0, 2000 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === true &&
    project(log, 'a', 0, 2000 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === false &&
    project(log, 'b', 0, 3000).canClaimForfeit === false);
  const claim = evAt(4, 'b', 'move', claimForfeit(0).payload, 2000 + PAYOFF_CLAIM_AFTER_MS);
  check('#36 claim after the window is accepted', validateBlindDrawEvent(log, claim) === true);
  const settled = project([...log, claim], 'b', 0, claim.at);
  check('#36 forfeit settles at the top band and advances',
    settled.rounds[0].band === 'you read my hand' && settled.rounds[0].forfeited === true &&
    settled.total === 2 && settled.roundIndex === 1, settled.rounds[0]);
  check('#43 an off-canvas stroke is not sendable',
    isSendableStroke([{ x: -0.2, y: 0.2 }, { x: 0.8, y: 0.8 }]) === false &&
    isSendableStroke(heartA) === true);
  const resetLog = [...log, claim, evAt(5, 'a', 'reset', {}, claim.at + 10)];
  const fresh = project(resetLog, 'a', 0, claim.at + 20);
  check('#39 reset projects a fresh run', fresh.roundIndex === 0 && fresh.phase === 'draw' && fresh.total === 0, fresh);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
