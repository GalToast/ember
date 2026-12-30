/**
 * Signal over two phones — the game the critics' finding was about.
 *
 * The assertion that matters is the privacy one: the guesser's view has NO target until the reveal, so they are
 * reading a person, not a prompt. Everything else here (turn flow, identical scoring, the reveal) serves that.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { openRound, setGuess, revealTarget, project, psychicSeat } from '../../src/lib/net/games/signal-room.ts';
import { hiddenForRound } from '../../src/lib/minigames/signal.ts';

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const A = 'phone-a';
const B = 'phone-b';
const R = (heat, pace, closeness) => ({ heat, pace, closeness });

const t = loopbackTransport();
const code = await t.create();
const pa = new RoomClient(t, code, 'a', A);
const pb = new RoomClient(t, code, 'b', B);
await t.join(code, 'a', A);
await t.join(code, 'b', B);

const sync = async () => {
  await pa.catchUp();
  await pb.catchUp();
};

// ---- round 0 belongs to seat a -------------------------------------------------------------
check('round 0 is player one\'s meaning', psychicSeat(0) === 'a');
check('round 1 is player two\'s', psychicSeat(1) === 'b');

let viewA = project(pa.events, 'a');
check('player one opens on the psychic phase', viewA.phase === 'psychic' && viewA.mine === true, viewA.phase);
let viewB = project(pb.events, 'b');
check('player two is waiting, and not told to act', viewB.phase === 'waiting-on-them' && viewB.mine === false, viewB.phase);

// ---- the psychic sets a meaning ------------------------------------------------------------
const target0 = R(8, 2, 4);
for (const send of openRound(0, target0)) await pa.send(send.type, send.payload);
await sync();

viewA = project(pa.events, 'a');
check('the psychic knows their own reading', viewA.target && viewA.target.heat === 8, viewA.target);
check('and waits for the other to read them', viewA.phase === 'waiting-on-them' && viewA.mine === false, viewA.phase);

viewB = project(pb.events, 'b');
check('THE GUESSER IS NEVER SENT THE TARGET', viewB.target === null, viewB.target);
check('but is given the dials the psychic chose to show', Object.keys(viewB.given).length === 2, viewB.given);
check('and knows exactly which dial to infer', viewB.hidden.length === 1 && viewB.hidden.join() === 'closeness', viewB.hidden);
check('the guesser is told it is their move', viewB.phase === 'guess' && viewB.mine === true, viewB.phase);

// ---- the guesser reads it ----------------------------------------------------------------
const guess0 = R(8, 2, 3); // gets the hidden dial one step off
await pb.send(...Object.values(setGuess(0, guess0)));
await sync();

viewA = project(pa.events, 'a');
check('the psychic is offered the reveal once a guess lands', viewA.phase === 'reveal' && viewA.mine === true, viewA.phase);
viewB = project(pb.events, 'b');
check('the guesser waits for the reveal, not for a score', viewB.phase === 'waiting-on-them', viewB.phase);
check('and still cannot see the target', viewB.target === null);

// ---- the reveal is the payoff ------------------------------------------------------------
// snapshot the wire BEFORE the reveal: this is the moment the guesser must not have the answer
const wireBeforeReveal = JSON.stringify(pb.events);
check("before the reveal the guesser's log holds no target", !wireBeforeReveal.includes('"target"'), wireBeforeReveal.slice(0, 160));

await pa.send(...Object.values(revealTarget('a', 0, target0)));
await sync();

const afterA = project(pa.events, 'a');
const afterB = project(pb.events, 'b');
check("after the reveal the guesser finally sees the meaning", afterB.rounds[0].target?.heat === 8, afterB.rounds[0].target);
check('and the view has moved on to the next round, which is theirs to set', afterB.roundIndex === 1 && afterB.phase === 'psychic', { r: afterB.roundIndex, p: afterB.phase });
check('both phones score the round identically', JSON.stringify(afterA.rounds[0].score) === JSON.stringify(afterB.rounds[0].score), {
  a: afterA.rounds[0].score,
  b: afterB.rounds[0].score,
});
check('the score counts only the hidden dial', Object.keys(afterA.rounds[0].score).join() === hiddenForRound(0).join());
check('a one-step miss scores 2', afterA.rounds[0].score.closeness === 2, afterA.rounds[0].score);
check('both phones agree on the points', afterA.points === afterB.points, { a: afterA.points, b: afterB.points });
check('the next round belongs to player two', project(pb.events, 'b').psychic === 'b');

// ---- round 1: the other seat is the psychic ------------------------------------------------
const target1 = R(3, 4, 5);
for (const send of openRound(1, target1)) await pb.send(send.type, send.payload);
await sync();
const v1a = project(pa.events, 'a');
check('the roles swap: player one is the reader now', v1a.phase === 'guess' && v1a.mine === true, v1a.phase);
check('and player one is given two dials, not the meaning', Object.keys(v1a.given).length === 2 && v1a.target === null, { given: v1a.given, target: v1a.target });
check('round 1 still hides one dial (the hints tighten at round 3)', v1a.hidden.join() === 'closeness', v1a.hidden);

await pa.send(...Object.values(setGuess(1, R(3, 4, 5))));
await sync();
await pb.send(...Object.values(revealTarget('b', 1, target1)));
await sync();

const v1b = project(pb.events, 'b');
const v1aAfter = project(pa.events, 'a');
check('a perfect read scores the maximum on the hidden dial', v1b.rounds[1].score.closeness === 3, v1b.rounds[1].score);
check('and the told dial is not scored at all', !('heat' in v1b.rounds[1].score), Object.keys(v1b.rounds[1].score));
check('both phones still agree', v1aAfter.points === v1b.points, { a: v1aAfter.points, b: v1b.points });
check('the run accumulates across both psychics', v1b.points === 2 + 3, v1b.points);

// ---- and the reveal is what carried it across -----------------------------------------
const rawB = JSON.stringify(pb.events);
const revealEvent = pb.events.find((e) => e.type === 'reveal');
check('the reveal event itself carries the meaning', Boolean(revealEvent) && revealEvent.payload?.target?.heat === 8, revealEvent?.payload);
check('the secret itself is still a tombstone on their phone', rawB.includes('[hidden]'), rawB.slice(0, 200));

// ---- rounds 2 and 3: psychics repeat, reveals are per-round (deadlock regression) ----
for (const [round, psychic, guesser, target] of [[2, pa, pb, R(6, 6, 6)], [3, pb, pa, R(2, 8, 3)]]) {
  for (const send of openRound(round, target)) await psychic.send(send.type, send.payload);
  await sync();
  await guesser.send(...Object.values(setGuess(round, target)));
  await sync();
  const seat = round % 2 === 0 ? 'a' : 'b';
  const pre = project(psychic.events, seat);
  check(`round ${round} psychic is offered the reveal`, pre.phase === 'reveal' && pre.mine === true && pre.roundIndex === round, { phase: pre.phase, mine: pre.mine, roundIndex: pre.roundIndex });
  await psychic.send(...Object.values(revealTarget(seat, round, target)));
  await sync();
}
check('all four rounds finish', project(pa.events, 'a').done === true && project(pb.events, 'b').done === true);

// ---- a room with no second phone still behaves --------------------------------------------
{
  const t2 = loopbackTransport();
  const c2 = await t2.create();
  const solo = new RoomClient(t2, c2, 'a', A);
  await t2.join(c2, 'a', A);
  for (const send of openRound(0, R(5, 3, 3))) await solo.send(send.type, send.payload);
  await solo.catchUp();
  const v = project(solo.events, 'a');
  check('a solo room sits in waiting, not in an impossible state', v.phase === 'waiting-on-them', v.phase);
  check('and still shows the psychic their own meaning', v.target.heat === 5, v.target);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
