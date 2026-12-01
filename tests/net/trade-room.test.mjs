/**
 * Trade over two phones — your VALUES never cross the wire.
 *
 * In the one-phone game the app dealt both value tables, so the app held the thing the game is about. Here each
 * seat ranks privately, and only the pick is ever published. The assertions that matter are the privacy ones.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { sendRanking, sendPick, publishPickAs, turnPage, project, firstRevealer, pointsFor, waitingLine } from '../../src/lib/net/games/trade-room.ts';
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

const rankA = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08'];
const rankB = ['p08', 'p07', 'p06', 'p05', 'p04', 'p03', 'p02', 'p01'];

check('the first revealer alternates', firstRevealer(0) === 'a' && firstRevealer(1) === 'b');
check('your own ordering is your value list', pointsFor(rankA, 'p01') === 8 && pointsFor(rankA, 'p08') === 1, [pointsFor(rankA, 'p01'), pointsFor(rankA, 'p08')]);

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

// either phone can turn the page, and the move is on the wire so both advance together
await B.send(...Object.values(turnPage(0)));
await sync();
va = project(A.events, 'a');
check('turning the page advances BOTH phones', va.roundIndex === 1, va.roundIndex);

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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
