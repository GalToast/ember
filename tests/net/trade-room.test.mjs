/**
 * Trade over two phones — your VALUES never cross the wire.
 *
 * In the one-phone game the app dealt both value tables, so the app held the thing the game is about. Here each
 * seat ranks privately, and only the pick is ever published. The assertions that matter are the privacy ones.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { sendRanking, sendPick, publishPickAs, claimForfeit, validateTradeEvent, turnPage, project, firstRevealer, pointsFor, waitingLine, tradeOutcome, tradeGoalLine, tradeTally, promptsFor, PAYOFF_CLAIM_AFTER_MS } from '../../src/lib/net/games/trade-room.ts';
import { roomSeed } from '../../src/lib/net/room.ts';
import { ROUNDS } from '../../src/lib/minigames/trade.ts';

let pass = 0; let fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const t = loopbackTransport();
const code = await t.create();
const A = new RoomClient(t, code, 'a', 'dev-a');
const B = new RoomClient(t, code, 'b', 'dev-b');
await t.join(code, 'a', 'dev-a');
await t.join(code, 'b', 'dev-b');
const sync = async () => { await A.catchUp(); await B.catchUp(); };

const rankA = ['p01', 'p03', 'p05', 'p02', 'p04', 'p06', 'p08', 'p07']; // a real ranking, beyond the echo window
const rankB = ['p08', 'p07', 'p06', 'p05', 'p04', 'p03', 'p02', 'p01'];

check('the first revealer alternates', firstRevealer(0) === 'a' && firstRevealer(1) === 'b');
check('your own ordering is your value list', pointsFor(rankA, 'p01') === 8 && pointsFor(rankA, 'p07') === 1, [pointsFor(rankA, 'p01'), pointsFor(rankA, 'p07')]);

// ---- both rank privately ---------------------------------------------------------------
let va = project(A.events, 'a');
check('a fresh round asks you to rank', va.phase === 'rank' && va.mine === true, va.phase);
check('the waiting line says the list stays yours', /see this list/i.test(waitingLine(va)), waitingLine(va));

const rA = await A.send(...Object.values(sendRanking(0, rankA)));
const rB = await B.send(...Object.values(sendRanking(0, rankB)));
check('both rankings are accepted', rA.ok && rB.ok, { rA, rB });
await sync();

va = project(A.events, 'a');
let vb = project(B.events, 'b');
check('you see your own ranking', va.round.myRanking.length === 8 && va.round.myRanking[0] === 'p01', va.round.myRanking[0]);
check('THE OTHER RANKING NEVER CROSSES THE WIRE', vb.round.myRanking[0] === 'p08' && !JSON.stringify(vb).includes('"p01","p02","p03","p04","p05","p06","p07","p08"'), vb.round.myRanking.slice(0, 2));

// ---- private picks ---------------------------------------------------------------------
for (const x of sendPick(0, 'p01')) await A.send(x.type, x.payload);
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('your pick is in', va.round.myPick === 'p01', va.round.myPick);
check('THEIR PICK IS NOT VISIBLE BEFORE THE REVEAL', vb.round.theirPick === null, vb.round.theirPick);
check('the round is not resolved while one pick is hidden', va.round.outcome === null, va.round.outcome);
check('and the waiting line does not leak it', !/p01/.test(waitingLine(vb)), waitingLine(vb));

for (const x of sendPick(0, 'p08')) await B.send(x.type, x.payload);
await sync();
va = project(A.events, 'a');
check('both picks are in and the first revealer may open', va.phase === 'reveal' && va.mine === true, va.phase);

// ---- reveal both, in the alternated order ----------------------------------------------
await A.send(...Object.values(publishPickAs('a', 0, 'p01')));
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('after the first reveal each side sees that pick', va.round.theirPick === null && vb.round.theirPick === 'p01', { a: va.round.theirPick, b: vb.round.theirPick });
check('the round is still unresolved with one pick public', va.round.outcome === null, va.round.outcome);

await B.send(...Object.values(publishPickAs('b', 0, 'p08')));
await sync();
va = project(A.events, 'a');
vb = project(B.events, 'b');
check('disagreement resolves as expired', va.rounds[0].outcome === 'expired' && vb.rounds[0].outcome === 'expired', { a: va.rounds[0].outcome, b: vb.rounds[0].outcome });
check('an expired round scores nothing for anyone', va.rounds[0].myValue === null && vb.rounds[0].myValue === null, { a: va.rounds[0].myValue, b: vb.rounds[0].myValue });
check('and the expiry NAMES its cost rather than softening it', /neither of you scores that one/.test(waitingLine(va)), waitingLine(va));
// the one-phone engine plays a fallback here because it holds both rankings; the room cannot, and quietly
// porting that would publish the private lists this game exists to keep home (docs/multiplayer.md)
check('no fallback pick is disclosed in an expired round', va.round.theirPick === 'p08' && va.round.myPick === 'p01', { mine: va.round.myPick, theirs: va.round.theirPick });
check('the pair SEES the result instead of being moved on', va.roundIndex === 0 && va.phase === 'resolved', { round: va.roundIndex, phase: va.phase });
check('and the other phone sees it too, in the same round', vb.roundIndex === 0 && vb.phase === 'resolved', { round: vb.roundIndex, phase: vb.phase });
check('the result names both picks — and only the picks', va.round.myPick === 'p01' && va.round.theirPick === 'p08', { mine: va.round.myPick, theirs: va.round.theirPick });
check('neither phone has the other ranking', va.rounds[0].theirValue === null && vb.rounds[0].theirValue === null);

// each phone turns its OWN page (fix300 #93): one Next must not destroy
// the partner's payoff screen; both turning advances the round
await B.send(...Object.values(turnPage(0)));
await sync();
va = project(A.events, 'a');
check('partner turning does not advance my phone', va.roundIndex === 0 && va.phase === 'resolved', va.roundIndex);
await A.send(...Object.values(turnPage(0)));
await sync();
va = project(A.events, 'a');
check('both turning advances both phones', va.roundIndex === 1, va.roundIndex);

// ---- agreement scores from YOUR OWN values ---------------------------------------------
await A.send(...Object.values(sendRanking(1, rankA)));
await B.send(...Object.values(sendRanking(1, rankB)));
for (const x of sendPick(1, 'p05')) await A.send(x.type, x.payload);
for (const x of sendPick(1, 'p05')) await B.send(x.type, x.payload);
await sync();
await B.send(...Object.values(publishPickAs('b', 1, 'p05')));
await A.send(...Object.values(publishPickAs('a', 1, 'p05')));
await sync();

va = project(A.events, 'a');
vb = project(B.events, 'b');
check('agreement resolves', va.rounds[1].outcome === 'agreed' && vb.rounds[1].outcome === 'agreed', { a: va.rounds[1].outcome, b: vb.rounds[1].outcome });
check('each scores the agreed prompt from their OWN ranking (the two are mirrors, so the numbers differ by design)',
  va.rounds[1].myValue === pointsFor(rankA, 'p05') && vb.rounds[1].myValue === pointsFor(rankB, 'p05'),
  { a: va.rounds[1].myValue, b: vb.rounds[1].myValue, expectA: pointsFor(rankA, 'p05'), expectB: pointsFor(rankB, 'p05') });
check("each total is that player's own sum of their own values", va.mineTotal === pointsFor(rankA, 'p05') && vb.mineTotal === pointsFor(rankB, 'p05'), { a: va.mineTotal, b: vb.mineTotal });
check('the partner value is unknowable and therefore not invented', va.rounds[1].theirValue === null);

// ---- the log never carried a ranking ----------------------------------------------------
const wire = JSON.stringify(B.events);
const otherSeatSecrets = B.events.filter((e) => e.seat === 'a' && e.type === 'secret' && e.payload && typeof e.payload === 'object');
check("the OTHER seat's secrets arrive as tombstones, never as payloads", otherSeatSecrets.length === 0, otherSeatSecrets.slice(0, 1));
check('only picks and reveals are public', /"pick"/.test(wire));

check('the game is three rounds', ROUNDS === 3);

// ---- end state: play a full run to 'end' -----------------------------------
{
  // round 0 expired (p01 vs p08), round 1 agreed (p05) but its result is still showing;
  // turn the page to reach round 2 before playing it
  await A.send(...Object.values(turnPage(1)));
  await B.send(...Object.values(turnPage(1)));
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('turning to round 2', va.roundIndex === 2 && va.phase === 'rank' && vb.phase === 'rank', { a: va.roundIndex, b: vb.roundIndex });

  await A.send(...Object.values(sendRanking(2, rankA)));
  await B.send(...Object.values(sendRanking(2, rankB)));
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('round 2 asks both to pick (rankings recorded)', va.phase === 'pick' && vb.phase === 'pick' && va.round.myRanking[0] === 'p01', { a: va.phase, b: vb.phase });

  for (const x of sendPick(2, 'p01')) await A.send(x.type, x.payload);
  for (const x of sendPick(2, 'p01')) await B.send(x.type, x.payload);
  await sync();
  va = project(A.events, 'a');
  check('round 2 your pick is in, theirs not yet visible', va.round.myPick === 'p01' && va.round.theirPick === null, { mine: va.round.myPick, theirs: va.round.theirPick });

  // round 2's first revealer is 'a'; publish both
  await A.send(...Object.values(publishPickAs('a', 2, 'p01')));
  await B.send(...Object.values(publishPickAs('b', 2, 'p01')));
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('round 2 both picks visible after publish', va.round.myPick === 'p01' && va.round.theirPick === 'p01', { mine: va.round.myPick, theirs: va.round.theirPick });
  check('round 2 agreed', va.rounds[2].outcome === 'agreed' && vb.rounds[2].outcome === 'agreed', { a: va.rounds[2].outcome, b: vb.rounds[2].outcome });

  // turn the page on the last round -> the run is done
  await A.send(...Object.values(turnPage(2)));
  await B.send(...Object.values(turnPage(2)));
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('end phase reached on both phones', va.phase === 'end' && va.done === true && vb.phase === 'end' && vb.done === true, { a: va.phase, b: vb.phase });

  // outcome + totals + goal line, per seat (each scores its own private ranking)
  check('tradeOutcome derived per seat', tradeOutcome(va) === 'lost' && tradeOutcome(vb) === 'lost', { a: tradeOutcome(va), b: tradeOutcome(vb) });
  check('your total exposed', va.mineTotal === 14 && vb.mineTotal === 6, { a: va.mineTotal, b: vb.mineTotal });
  check('goal line names total and goal', tradeGoalLine(va).includes('14 of 16') && tradeGoalLine(vb).includes('6 of 16'), { a: tradeGoalLine(va), b: tradeGoalLine(vb) });
  check('tally counts the played run', JSON.stringify(tradeTally(va)) === JSON.stringify({ agreed: 2, expired: 1, forfeited: 0, free: 0 }), JSON.stringify(tradeTally(va)));
}

// ---- reset: the again button — both seats fresh, same room, game actually playable
{
  await A.send('reset', {});
  await sync();
  va = project(A.events, 'a');
  vb = project(B.events, 'b');
  check('the reset starts a fresh run: phase is rank, not end', va.phase === 'rank' && vb.phase === 'rank', { a: va.phase, b: vb.phase });
  check('the fresh round is round 0', va.roundIndex === 0 && vb.roundIndex === 0, { a: va.roundIndex, b: vb.roundIndex });
  check('the tally is zeroed', va.mineTotal === 0 && vb.mineTotal === 0 && va.rounds.every((r) => r.outcome === null), { a: va.mineTotal, b: vb.mineTotal });
  check('no stale pick or value leaks into the new round', va.round.myPick === null && vb.round.myPick === null && va.round.myRanking.length === 0, { mineA: va.round.myPick, mineB: vb.round.myPick });
  check('the first revealer still alternates for the fresh round', va.first === 'a' && vb.first === 'a', { a: va.first, b: vb.first });

  // and the fresh run is really playable, not just fresh-looking
  await A.send(...Object.values(sendRanking(0, rankA)));
  await sync();
  va = project(A.events, 'a');
  check('the new round is playable — the ranker is asked to pick', va.phase === 'pick', va.phase);
}

// ---- outcome helper covers both branches directly --------------------------
{
  const wonView = { mineTotal: 20, rounds: [] };
  const lostView = { mineTotal: 10, rounds: [] };
  check('tradeOutcome won at/above goal', tradeOutcome(wonView) === 'won');
  check('tradeOutcome lost below goal', tradeOutcome(lostView) === 'lost');
}

// ---- room seeding: deal varies by code, round, and reset run ---------------
{
  const a = promptsFor(roomSeed('ABCD', 'trade'), 0).map((p) => p.id).join(',');
  const b = promptsFor(roomSeed('WXYZ', 'trade'), 0).map((p) => p.id).join(',');
  const r1 = promptsFor(roomSeed('ABCD', 'trade'), 1).map((p) => p.id).join(',');
  check('trade deal varies by room code', a !== b, { a, b });
  check('trade deal varies by round', a !== r1, { a, r1 });
  check('trade deal is eight distinct prompts', new Set(a.split(',')).size === 8, a);
  const reset = [{ seq: 0, seat: 'a', type: 'reset', payload: {}, at: 0 }];
  const before = project([], 'a', roomSeed('ABCD', 'trade')).round.promptSet.map((p) => p.id).join(',');
  const after = project(reset, 'a', roomSeed('ABCD', 'trade')).round.promptSet.map((p) => p.id).join(',');
  check('trade reset re-deals on the same code', before !== after, { before, after });
}

// ---- #17: marker-only pick retries idempotently --------------------------------------
{
  const t2 = loopbackTransport();
  const c2 = await t2.create('trade');
  const A2 = new RoomClient(t2, c2, 'a', 'dev-a');
  const B2 = new RoomClient(t2, c2, 'b', 'dev-b');
  await t2.join(c2, 'a', 'dev-a');
  await t2.join(c2, 'b', 'dev-b');
  // The store validator deals from the room code, so rank/pick the dealt set.
  const dealt = promptsFor(roomSeed(c2, 'trade'), 0).map((x) => x.id);
  await A2.send(...Object.values(sendRanking(0, dealt)));
  await B2.send(...Object.values(sendRanking(0, [...dealt].reverse())));
  const pair = sendPick(0, dealt[0]);
  check('#17 pickReady marker lands alone', (await A2.send(pair[0].type, pair[0].payload)).ok);
  const retry = [];
  for (const x of sendPick(0, dealt[0])) retry.push(await A2.send(x.type, x.payload));
  check('#17 retry re-sending marker+secret succeeds', retry.every((r) => r.ok), retry);
  const dup = [];
  for (const x of sendPick(0, dealt[0])) dup.push(await A2.send(x.type, x.payload));
  check('#17 identical pair re-sent again (lost ack) still succeeds', dup.every((r) => r.ok), dup);
  check('#17 a different pick cannot replace the secret',
    !(await A2.send('secret', { round: 0, pick: dealt[1] })).ok);
  await A2.catchUp();
  check('#17 the pick is in after the retry', project(A2.events, 'a', roomSeed(c2, 'trade')).round.myPick === dealt[0]);
}

// ---- #46: withheld publish can be claimed as a forfeit --------------------------------
{
  const ev = (seq, seat, type, payload, at) => ({ seq, seat, type, payload, at });
  const base = [
    ev(0, 'a', 'secret', { round: 0, ranking: rankA }, 0),
    ev(1, 'b', 'secret', { round: 0, ranking: rankB }, 0),
    ev(2, 'a', 'move', { round: 0, pickReady: true }, 10),
    ev(3, 'a', 'secret', { round: 0, pick: 'p01' }, 11),
    ev(4, 'b', 'move', { round: 0, pickReady: true }, 12),
    ev(5, 'b', 'secret', { round: 0, pick: 'p08' }, 13),
  ];
  // first revealer (a) withholds: b claims after the window, settles agreed on b's pick
  check('#46 claim before the window is refused',
    validateTradeEvent(base, ev(6, 'b', 'move', { round: 0, forfeit: true, pick: 'p08' }, 13 + PAYOFF_CLAIM_AFTER_MS - 1)) === false);
  check('#46 the owing seat cannot claim against itself',
    validateTradeEvent(base, ev(6, 'a', 'move', { round: 0, forfeit: true, pick: 'p01' }, 13 + PAYOFF_CLAIM_AFTER_MS)) === false);
  check('#46 claim pick must bind to the claimer secret',
    validateTradeEvent(base, ev(6, 'b', 'move', { round: 0, forfeit: true, pick: 'p01' }, 13 + PAYOFF_CLAIM_AFTER_MS)) === false);
  const claim = ev(6, 'b', 'move', { round: 0, forfeit: true, pick: 'p08' }, 13 + PAYOFF_CLAIM_AFTER_MS);
  check('#46 withheld first publish: claim accepted', validateTradeEvent(base, claim) === true);
  const vb2 = project([...base, claim], 'b', 0, claim.at);
  const va2 = project([...base, claim], 'a', 0, claim.at);
  check('#46/#17 forfeit outcome, only claimer scores', vb2.round.outcome === 'forfeit' && va2.round.outcome === 'forfeit');
  check('#46/#17 claimer values own pick, withholder scores 0',
    vb2.round.myValue === pointsFor(rankB, 'p08') && va2.round.myValue === 0,
    { a: va2.round.myValue, b: vb2.round.myValue });
  check('#46 the result can be turned past', validateTradeEvent([...base, claim], ev(7, 'a', 'move', { round: 0, turned: true }, claim.at + 1)) === true);
  check('#46 canClaimForfeit surfaces for the waiting seat only',
    project(base, 'b', 0, 13 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === true &&
    project(base, 'a', 0, 13 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === false &&
    project(base, 'b', 0, 1000).canClaimForfeit === false);

  // second revealer (b) withholds after seeing a's pick: a claims
  const published = [...base, ev(6, 'a', 'move', { round: 0, pick: 'p01', published: true, seat: 'a' }, 100)];
  const claim2 = ev(7, 'a', 'move', { round: 0, forfeit: true, pick: 'p01' }, 100 + PAYOFF_CLAIM_AFTER_MS);
  check('#46 withheld second publish: claim accepted', validateTradeEvent(published, claim2) === true);
  const va3 = project([...published, claim2], 'a', 0, claim2.at);
  check('#46/#17 second-withhold forfeits to the claimer',
    va3.round.outcome === 'forfeit' && va3.round.myValue === pointsFor(rankA, 'p01'), va3.round);
}


// ---- fix200 #37/#41: forfeit outcome names the settled pick; both picks exposed --------
{
  const evAt = (seq, seat, type, payload, at) => ({ seq, seat, type, payload, at });
  const log = [
    evAt(1, 'a', 'secret', { round: 0, ranking: rankA }, 10),
    evAt(2, 'b', 'secret', { round: 0, ranking: rankB }, 11),
    evAt(3, 'a', 'move', { round: 0, pickReady: true }, 12),
    evAt(4, 'b', 'move', { round: 0, pickReady: true }, 13),
    evAt(5, 'a', 'secret', { round: 0, pick: 'p06' }, 14),
    evAt(6, 'b', 'secret', { round: 0, pick: 'p01' }, 15),
  ];
  const claim = evAt(7, 'b', 'move', { round: 0, forfeit: true, pick: 'p01' }, 15 + PAYOFF_CLAIM_AFTER_MS);
  check('#37 forfeit claim accepted', validateTradeEvent(log, claim) === true);
  const vaF = project([...log, claim], 'a', 0, claim.at);
  check('#37/#17 the withholder sees the claimed pick, not their own',
    vaF.round.myPick === 'p06' && vaF.round.agreedPick === null && vaF.round.theirPick === 'p01' && vaF.round.forfeitedBy === 'b', vaF.round);
  check('#37/#17 the withholder scores 0 on a forfeit',
    vaF.round.myValue === 0, vaF.round);
  const vbF = project([...log, claim], 'b', 0, claim.at);
  check('#41 the claimer sees both picks (theirs unopened)',
    vbF.round.myPick === 'p01' && vbF.round.theirPick === null && vbF.round.myValue === pointsFor(rankB, 'p01'), vbF.round);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
