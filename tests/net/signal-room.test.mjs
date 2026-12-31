/**
 * Signal over two phones — the game the critics' finding was about.
 *
 * The assertion that matters is the privacy one: the guesser's view has NO target until the reveal, so they are
 * reading a person, not a prompt. Everything else here (turn flow, identical scoring, the reveal) serves that.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { openRound, setGuess, revealTarget, claimForfeit, validateSignalEvent, project, psychicSeat, PAYOFF_CLAIM_AFTER_MS, IDENTICAL_RETRY_MIN_MS } from '../../src/lib/net/games/signal-room.ts';
import { roomSeed } from '../../src/lib/net/room.ts';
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
const target0 = R(8, 2, 6); // closeness 6: full-value (4 is the new neutral, fix300 #22)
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
const guess0 = R(8, 2, 5); // gets the hidden dial one step off (and off neutral)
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
const target1 = R(3, 4, 5); // interior hidden dial, varied from round 0: exact read pays max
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
for (const [round, psychic, guesser, target] of [[2, pa, pb, R(6, 5, 5)], [3, pb, pa, R(2, 5, 3)]]) {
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

// ---- given-only round recovers instead of bricking ---------------------------------
// Regression: openRound is two sends; if the secret send fails after the given
// lands, the guess was rejected (no secret) AND re-opening was rejected (given
// slot taken), bricking the round. Now the psychic may re-give (superseding)
// while no secret/guess exists, and the guesser waits instead of guessing into
// a rejection. The store validator shares this reducer, so HTTP matches.
{
  const t3 = loopbackTransport();
  const c3 = await t3.create('signal');
  const a3 = new RoomClient(t3, c3, 'a', A);
  const b3 = new RoomClient(t3, c3, 'b', B);
  await t3.join(c3, 'a', A);
  await t3.join(c3, 'b', B);
  const sync3 = async () => { await a3.catchUp(); await b3.catchUp(); };

  // only the given lands; the secret send "fails" (never sent)
  const first = openRound(0, R(8, 2, 4));
  check('given lands alone', (await a3.send(first[0].type, first[0].payload)).ok);
  await sync3();
  const gv = project(b3.events, 'b');
  check('guesser waits on a given-only round, not told to guess',
    gv.phase === 'waiting-on-them' && gv.mine === false, gv.phase);
  const pv = project(a3.events, 'a');
  check('psychic is offered the round again', pv.phase === 'psychic' && pv.mine === true, pv.phase);
  const earlyGuess = await b3.send(...Object.values(setGuess(0, R(8, 2, 4))));
  check('a guess before the secret is still rejected', !earlyGuess.ok, earlyGuess);

  // re-open with a DIFFERENT target: both sends accepted, newest given wins
  const reopened = openRound(0, R(5, 4, 6));
  const reResults = [];
  for (const send of reopened) reResults.push(await a3.send(send.type, send.payload));
  check('re-opening a given-only round succeeds', reResults.every((r) => r.ok), reResults);
  await sync3();
  const gv2 = project(b3.events, 'b');
  check('guesser sees the superseding given dials',
    gv2.given.heat === 5 && gv2.given.pace === 4 && gv2.phase === 'guess' && gv2.mine === true, gv2.given);
  check('guesser still never sees the target', gv2.target === null);

  // once the secret exists, given is frozen again (first-wins resumes)
  const lateGiven = await a3.send('move', { round: 0, given: { heat: 1, pace: 1 } });
  check('re-give after the secret is rejected', !lateGiven.ok, lateGiven);

  // the round now completes against the NEW target
  check('guess against the new given is accepted',
    (await b3.send(...Object.values(setGuess(0, R(5, 4, 6))))).ok);
  await sync3();
  check('reveal of the new target is accepted',
    (await a3.send(...Object.values(revealTarget('a', 0, R(5, 4, 6))))).ok);
  await sync3();
  const doneA = project(a3.events, 'a');
  const doneB = project(b3.events, 'b');
  check('recovered round scores identically on both phones',
    doneA.rounds[0].score?.closeness === 3 && doneB.rounds[0].score?.closeness === 3,
    { a: doneA.rounds[0].score, b: doneB.rounds[0].score });
  check('recovered round advances to round 1', doneB.roundIndex === 1 && doneB.phase === 'psychic',
    { r: doneB.roundIndex, p: doneB.phase });

  // identical-target retry (the plain network-retry shape) also recovers
  const t4 = loopbackTransport();
  const c4 = await t4.create('signal');
  const a4 = new RoomClient(t4, c4, 'a', A);
  const b4 = new RoomClient(t4, c4, 'b', B);
  await t4.join(c4, 'a', A);
  await t4.join(c4, 'b', B);
  const sends = openRound(0, R(8, 2, 4));
  await a4.send(sends[0].type, sends[0].payload); // given lands, secret "fails"
  const retry = [];
  for (const send of openRound(0, R(8, 2, 4))) retry.push(await a4.send(send.type, send.payload));
  // fix200 #38: the identical given may be spaced out, but the SECRET — the
  // send that actually recovers the round — must land on the retry.
  check('identical re-open retry: the secret lands', retry[1].ok, retry);
  await b4.catchUp();
  check('guesser can guess after the identical retry', project(b4.events, 'b').phase === 'guess');
}

// ---- room seeding ------------------------------------------------------------
{
  const a = project([], 'a', roomSeed('ABCD', 'signal')).prompt;
  const b = project([], 'a', roomSeed('EFGH', 'signal')).prompt;
  const reset = [{ seq: 0, seat: 'a', type: 'reset', payload: {}, at: 0 }];
  const again = project(reset, 'a', roomSeed('ABCD', 'signal')).prompt;
  check('signal prompt varies by room code', a !== b, { a, b });
  check('signal reset re-deals on the same code', a !== again, { a, again });
}

// ---- #55/#56/#61/#46: cap, pre-reveal score, re-give bounds, forfeit ------------------
{
  const ev = (seq, seat, type, payload, at = seq) => ({ seq, seat, type, payload, at });
  const sendsToEvents = (sends, seat, startSeq, at) =>
    sends.map((x, i) => ev(startSeq + i, seat, x.type, x.payload, at + i));

  // #56: before the reveal both phones show the same (zero) score
  const target = R(8, 2, 5); // full-value closeness (4 = neutral since fix300 #22)
  let log = [
    ...sendsToEvents(openRound(0, target), 'a', 0, 0),
    ev(2, 'b', 'move', { round: 0, guess: target }, 10),
  ];
  const preA = project(log, 'a', 0, 20);
  const preB = project(log, 'b', 0, 20);
  check('#56 pre-reveal points agree on both phones', preA.points === 0 && preB.points === 0, { a: preA.points, b: preB.points });
  check('#56 pre-reveal round score is null on both', preA.rounds[0].score === null && preB.rounds[0].score === null);

  // #55: identical meaning next round caps every hidden dial at 1
  log = [
    ...log,
    ev(3, 'a', 'reveal', { seat: 'a', round: 0, target }, 20),
    ...sendsToEvents(openRound(1, target), 'b', 4, 30),
    ev(6, 'a', 'move', { round: 1, guess: target }, 40),
    ev(7, 'b', 'reveal', { seat: 'b', round: 1, target }, 50),
  ];
  const capped = project(log, 'a', 0, 60);
  check('#55 first exact meaning pays full', capped.rounds[0].score.closeness === 3, capped.rounds[0].score);
  check('#55 repeated meaning caps at 1', capped.rounds[1].score.closeness === 1, capped.rounds[1].score);
  check('#55 total reflects the cap', capped.points === 4, capped.points);
  check('#55 both phones agree on the capped total', project(log, 'b', 0, 60).points === 4);
  // #22: alternating meanings A,B,A — the third round repeats round 0's
  // hidden dial inside the two-round window and caps at 1 in rooms too.
  const alt = [];
  [R(8, 2, 5), R(3, 4, 6), R(6, 5, 5)].forEach((t, r) => {
    const psychic = r % 2 === 0 ? 'a' : 'b';
    const guesser = psychic === 'a' ? 'b' : 'a';
    alt.push(...sendsToEvents(openRound(r, t), psychic, alt.length, r * 100));
    alt.push(ev(alt.length, guesser, 'move', { round: r, guess: t }, r * 100 + 10));
    alt.push(ev(alt.length, psychic, 'reveal', { seat: psychic, round: r, target: t }, r * 100 + 20));
  });
  const altView = project(alt, 'a', 0, 1000);
  check('#22 alternating convention caps in rooms (A,B,A)', altView.rounds[2].score.closeness === 1, altView.rounds[2].score);

  // #61: junk fields never enter; re-gives are capped
  const junk = 'x'.repeat(60000);
  check('#61 given with junk fields is refused',
    validateSignalEvent([], ev(0, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 }, junk })) === false);
  check('#61 target with junk fields is refused',
    validateSignalEvent([ev(0, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } })],
      ev(1, 'a', 'secret', { round: 0, target: { heat: 8, pace: 2, closeness: 4 }, junk })) === false);
  check('#61 readings with junk dials are refused',
    validateSignalEvent([ev(0, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } })],
      ev(1, 'a', 'secret', { round: 0, target: { heat: 8, pace: 2, closeness: 4, junk: 1 } })) === false);
  let regiveLog = [];
  let acceptedGives = 0;
  for (let i = 0; i < 8; i++) {
    const cand = ev(i, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } }, i);
    if (validateSignalEvent(regiveLog, cand)) { regiveLog.push(cand); acceptedGives++; }
  }
  // fix200 #38: identical re-gives are spaced, not count-capped — 8 gives
  // 1ms apart accept only the first; superseding gives keep the cap (below).
  check('#61 identical re-gives are spaced, not capped', acceptedGives === 1, acceptedGives);

  // #46: withheld reveal claimed at full marks
  const withheld = [
    ...sendsToEvents(openRound(0, target), 'a', 0, 0),
    ev(2, 'b', 'move', { round: 0, guess: R(8, 2, 1) }, 1000),
  ];
  check('#46 claim before the window is refused',
    validateSignalEvent(withheld, ev(3, 'b', 'move', { round: 0, forfeit: true }, 1000 + PAYOFF_CLAIM_AFTER_MS - 1)) === false);
  check('#46 psychic cannot claim their own withheld reveal',
    validateSignalEvent(withheld, ev(3, 'a', 'move', { round: 0, forfeit: true }, 1000 + PAYOFF_CLAIM_AFTER_MS)) === false);
  const claim = ev(3, 'b', 'move', claimForfeit(0).payload, 1000 + PAYOFF_CLAIM_AFTER_MS);
  check('#46 claim after the window is accepted', validateSignalEvent(withheld, claim) === true);
  const settledA = project([...withheld, claim], 'a', 0, claim.at);
  const settledB = project([...withheld, claim], 'b', 0, claim.at);
  check('#46 forfeit settles at full marks on both phones',
    settledA.points === 3 && settledB.points === 3, { a: settledA.points, b: settledB.points });
  check('#46 forfeit advances the run', settledB.roundIndex === 1 && settledB.phase === 'psychic', settledB.phase);
  check('#46 canClaimForfeit surfaces for the guesser only after the window',
    project(withheld, 'b', 0, 1000 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === true &&
    project(withheld, 'a', 0, 1000 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === false &&
    project(withheld, 'b', 0, 2000).canClaimForfeit === false);
}


// ---- fix200 #38/#39: identical retries never brick; reset projection -------------------
{
  const evAt = (seq, seat, type, payload, at) => ({ seq, seat, type, payload, at });
  let log = [evAt(0, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } }, 0)];
  let accepted = 0;
  for (let i = 1; i <= 8; i++) {
    const cand = evAt(i, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } }, i * IDENTICAL_RETRY_MIN_MS);
    if (validateSignalEvent(log, cand)) { log.push(cand); accepted++; }
  }
  check('#38 spaced identical re-gives keep being accepted past the old cap', accepted === 8, accepted);
  check('#38 an unspaced identical re-give is refused (log-growth bound)',
    validateSignalEvent(log, evAt(20, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } }, 8 * IDENTICAL_RETRY_MIN_MS + 1)) === false);
  check('#38 the secret is still attemptable after many retries',
    validateSignalEvent(log, evAt(21, 'a', 'secret', { round: 0, target: R(8, 2, 4) }, 9000)) === true);
  let sup = [];
  let supAccepted = 0;
  for (let i = 0; i < 6; i++) {
    const cand = evAt(i, 'a', 'move', { round: 0, given: { heat: i + 1, pace: 2 } }, i * 2000);
    if (validateSignalEvent(sup, cand)) { sup.push(cand); supAccepted++; }
  }
  check('#38 superseding re-gives are still capped at 4', supAccepted === 4, supAccepted);
  const resetLog = [
    evAt(0, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } }, 0),
    evAt(1, 'a', 'secret', { round: 0, target: R(8, 2, 4) }, 10),
    evAt(2, 'b', 'move', { round: 0, guess: R(8, 2, 4) }, 20),
    evAt(3, 'a', 'reveal', { seat: 'a', round: 0, target: R(8, 2, 4) }, 30),
    evAt(4, 'b', 'reset', {}, 40),
  ];
  const fresh = project(resetLog, 'a', 0, 50);
  check('#39 reset projects a fresh run', fresh.roundIndex === 0 && fresh.phase === 'psychic' && fresh.points === 0, fresh);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
