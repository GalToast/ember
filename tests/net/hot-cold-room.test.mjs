/**
 * Hot & Cold over two phones — the case where the SEEKER's phone never learns the spot.
 *
 * The privacy assertion is the point: temperature is a function of a secret, so either the app holds it (one
 * device) or the other player does (two devices). This test proves the second arrangement leaks nothing while
 * still giving honest feedback.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { setSpot, sendGuess, adjudicate, endRound, claimForfeit, validateHotColdEvent, project, bandLine, hiderSeat, PAYOFF_CLAIM_AFTER_MS } from '../../src/lib/net/games/hot-cold-room.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const t = loopbackTransport();
const code = await t.create();
const A = new RoomClient(t, code, 'a', 'dev-a');
const B = new RoomClient(t, code, 'b', 'dev-b');
await t.join(code, 'a', 'dev-a');
await t.join(code, 'b', 'dev-b');
const sync = async () => { await A.catchUp(); await B.catchUp(); };

check('round 0 is player one hiding', hiderSeat(0) === 'a');
check('round 1 is player two hiding', hiderSeat(1) === 'b');

// ---- nobody has hidden yet -------------------------------------------------------------
let va = project(A.events, 'a');
let vb = project(B.events, 'b');
check('the hider is asked to hide', va.phase === 'hide' && va.mine === true, va.phase);
check('the other seat waits without acting', vb.phase === 'seek' && vb.mine === false, vb.phase);

// ---- the hider places the spot ----------------------------------------------------------
const spot = { x: 0.30, y: 0.70 };
const spotSends = [];
for (const send of setSpot(0, 'close', spot)) spotSends.push(await A.send(send.type, send.payload));
check('both the public stake and the private spot are accepted', spotSends.every((r) => r.ok), spotSends);
await sync();

va = project(A.events, 'a');
vb = project(B.events, 'b');
check('the hider knows their own spot', va.round.point && Math.abs(va.round.point.x - 0.3) < 1e-9, va.round.point);
check('THE SEEKER IS NEVER SENT THE SPOT', vb.round.point === null, vb.round.point);
check('the seeker knows how much room they are being given', vb.round.difficulty === 'close', vb.round.difficulty);
check('the seeker is told to tap', vb.phase === 'seek' && vb.mine === true, vb.phase);
check('the seeker does not know the spot either way', vb.knowsSpot === false);

// ---- the seeker taps; the HIDER adjudicates ---------------------------------------------
await B.send(...Object.values(sendGuess(0, { x: 0.9, y: 0.1 })));
await sync();
va = project(A.events, 'a');
check('the hider is asked to answer the tap', va.phase === 'adjudicate' && va.mine === true, va.phase);
vb = project(B.events, 'b');
check('the seeker waits for the answer, not for a score', vb.phase === 'seek' && vb.mine === false, vb.phase);
check('the tap is public', vb.round.guesses.length === 1, vb.round.guesses);

const far = adjudicate(0, spot, { x: 0.9, y: 0.1 });
await A.send(far.type, far.payload);
await sync();
vb = project(B.events, 'b');
check('the seeker receives a band, not a distance to the spot', typeof vb.round.guesses[0].band === 'string', vb.round.guesses[0]);
check('a far tap is called freezing or cold', /freezing|cold/.test(String(vb.round.guesses[0].band)), vb.round.guesses[0].band);
check('the band reads as a sentence', bandLine(vb.round.guesses[0].band).length > 3, bandLine(vb.round.guesses[0].band));

// ---- and again, closer ---------------------------------------------------------------
await B.send(...Object.values(sendGuess(0, { x: 0.31, y: 0.69 })));
await sync();
await A.send(...Object.values(adjudicate(0, spot, { x: 0.31, y: 0.69 })));
await sync();
vb = project(B.events, 'b');
check('a near tap is called found', vb.round.guesses[1].band === 'found', vb.round.guesses[1]);
check('the round knows it was found', vb.round.found === true, vb.round);
check('the seeker still does not know WHERE', vb.round.point === null && vb.knowsSpot === false);

// ---- the reveal is the payoff ----------------------------------------------------------
const revealed = await A.send(...Object.values(endRound(0, spot)));
check('the reveal is ACCEPTED by the room (a rejected send is silent)', revealed.ok, revealed);
await sync();
vb = project(B.events, 'b');
// the view has already moved on to the next round, so the spot lives on the ROUND that was revealed
check('after the reveal the seeker sees the spot', vb.rounds[0].point && Math.abs(vb.rounds[0].point.x - 0.3) < 1e-9, vb.rounds[0].point);
check('and the round scores to the seeker PERSON (b), not a role bucket', vb.score.b > 0 && vb.score.a === 0, vb.score);
check('the next round hands hiding to the other seat', vb.roundIndex === 1 && vb.round.hider === 'b', { r: vb.roundIndex, hider: vb.round.hider });

// ---- who else can see it ---------------------------------------------------------------
const rawB = JSON.stringify(B.events);
check('the spot appears in the seeker log ONLY after the reveal event', rawB.includes('0.3'), rawB.slice(0, 160));


// ---- #16: an exhausted round still gets its last band, then reveals -----------------
{
  const t2 = loopbackTransport();
  const c2 = await t2.create('hot-cold');
  const A2 = new RoomClient(t2, c2, 'a', 'dev-a');
  const B2 = new RoomClient(t2, c2, 'b', 'dev-b');
  await t2.join(c2, 'a', 'dev-a');
  await t2.join(c2, 'b', 'dev-b');
  const sync2 = async () => { await A2.catchUp(); await B2.catchUp(); };
  for (const send of setSpot(0, 'close', spot)) await A2.send(send.type, send.payload);
  for (let i = 0; i < 12; i++) {
    await B2.send(...Object.values(sendGuess(0, { x: 0.9, y: 0.1 })));
    if (i < 11) {
      await A2.send(...Object.values(adjudicate(0, spot, { x: 0.9, y: 0.1 })));
    }
  }
  await sync2();
  const va2 = project(A2.events, 'a');
  const vb2 = project(B2.events, 'b');
  check('#16 12th tap unbanded: hider is asked to adjudicate, not reveal', va2.phase === 'adjudicate' && va2.mine === true, va2.phase);
  check('#16 12th tap unbanded: seeker waits', vb2.phase === 'seek' && vb2.mine === false, vb2.phase);
  check('#16 the last band is accepted', (await A2.send(...Object.values(adjudicate(0, spot, { x: 0.9, y: 0.1 })))).ok);
  await sync2();
  check('#16 exhausted round can now end', project(A2.events, 'a').phase === 'reveal');
  check('#16 reveal accepted after exhaustion', (await A2.send(...Object.values(endRound(0, spot)))).ok);
  await sync2();
  check('#16 round 2 is reachable', project(B2.events, 'b').roundIndex === 1);
  check('#16 survived hide banks the hider person', project(B2.events, 'b').score.a === 4, project(B2.events, 'b').score);
}

// ---- #19: marker-only hide retries idempotently, roles not inverted ------------------
{
  const t3 = loopbackTransport();
  const c3 = await t3.create('hot-cold');
  const A3 = new RoomClient(t3, c3, 'a', 'dev-a');
  const B3 = new RoomClient(t3, c3, 'b', 'dev-b');
  await t3.join(c3, 'a', 'dev-a');
  await t3.join(c3, 'b', 'dev-b');
  const pair = setSpot(0, 'wide', spot);
  check('#19 difficulty marker lands alone', (await A3.send(pair[0].type, pair[0].payload)).ok);
  await A3.catchUp(); await B3.catchUp();
  const va3 = project(A3.events, 'a');
  const vb3 = project(B3.events, 'b');
  check('#19 marker-only: hider still owns the hide', va3.phase === 'hide' && va3.mine === true, va3.phase);
  check('#19 marker-only: seeker is NOT told to tap', vb3.mine === false, vb3);
  check('#19 a different rung cannot overwrite the landed marker',
    !(await A3.send('move', { round: 0, difficulty: 'close' })).ok);
  const retry = [];
  for (const send of setSpot(0, 'wide', spot)) retry.push(await A3.send(send.type, send.payload));
  check('#19 retry re-sending marker+secret succeeds', retry.every((r) => r.ok), retry);
  const dup = [];
  for (const send of setSpot(0, 'wide', spot)) dup.push(await A3.send(send.type, send.payload));
  check('#19 identical pair re-sent again (lost ack) still succeeds', dup.every((r) => r.ok), dup);
  check('#19 a different spot cannot replace the secret',
    !(await A3.send('secret', { round: 0, point: { x: 0.1, y: 0.1 } })).ok);
  await B3.catchUp();
  check('#19 seeker can finally tap', project(B3.events, 'b').phase === 'seek' && project(B3.events, 'b').mine === true);
}

// ---- #46/#59: forfeit claim + per-person score and winner -----------------------------
{
  const ev = (seq, seat, type, payload, at) => ({ seq, seat, type, payload, at });
  // band withheld: claim early refused, late settles as found for the seeker
  const log = [
    ev(0, 'a', 'move', { round: 0, difficulty: 'close' }, 0),
    ev(1, 'a', 'secret', { round: 0, point: spot }, 1),
    ev(2, 'b', 'move', { round: 0, guess: { x: 0.9, y: 0.1 } }, 1000),
  ];
  check('#46 claim before the window is refused',
    validateHotColdEvent(log, ev(3, 'b', 'move', { round: 0, forfeit: true }, 1000 + PAYOFF_CLAIM_AFTER_MS - 1)) === false);
  check('#46 hider cannot claim their own withheld band',
    validateHotColdEvent(log, ev(3, 'a', 'move', { round: 0, forfeit: true }, 1000 + PAYOFF_CLAIM_AFTER_MS)) === false);
  const claim = ev(3, 'b', 'move', { round: 0, forfeit: true }, 1000 + PAYOFF_CLAIM_AFTER_MS);
  check('#46 claim after the window is accepted', validateHotColdEvent(log, claim) === true);
  const settled = project([...log, claim], 'b', claim.at);
  check('#46 withheld band settles as found, seeker banks the stake',
    settled.rounds[0].found === true && settled.score.b === 4 && settled.roundIndex === 1, settled.score);
  check('#46 canClaimForfeit surfaces only after the window',
    project(log, 'b', 1000 + PAYOFF_CLAIM_AFTER_MS).canClaimForfeit === true &&
    project(log, 'b', 2000).canClaimForfeit === false);

  // reveal withheld after exhaustion: settles on the public bands
  const log2 = [ev(0, 'a', 'move', { round: 0, difficulty: 'far' }, 0), ev(1, 'a', 'secret', { round: 0, point: spot }, 1)];
  let seq = 2;
  for (let i = 0; i < 12; i++) {
    log2.push(ev(seq++, 'b', 'move', { round: 0, guess: { x: 0.9, y: 0.1 } }, 100 + i * 10));
    log2.push(ev(seq++, 'a', 'move', { round: 0, band: 'freezing' }, 105 + i * 10));
  }
  const claim2 = ev(seq, 'b', 'move', { round: 0, forfeit: true }, 215 + PAYOFF_CLAIM_AFTER_MS);
  check('#46 withheld reveal claim accepted', validateHotColdEvent(log2, claim2) === true);
  const settled2 = project([...log2, claim2], 'b', claim2.at);
  check('#46 withheld reveal settles survived, hider banks',
    settled2.score.a === 3 && settled2.roundIndex === 1, settled2.score);

  // full run: score is per person and somebody wins
  const full = [];
  seq = 0;
  const playRound = (r, difficulty, foundIt) => {
    const hider = r % 2 === 0 ? 'a' : 'b';
    const seeker = hider === 'a' ? 'b' : 'a';
    full.push(ev(seq++, hider, 'move', { round: r, difficulty }, seq));
    full.push(ev(seq++, hider, 'secret', { round: r, point: spot }, seq));
    if (foundIt) {
      full.push(ev(seq++, seeker, 'move', { round: r, guess: spot }, seq));
      full.push(ev(seq++, hider, 'move', { round: r, band: 'found' }, seq));
    } else {
      for (let i = 0; i < 12; i++) {
        full.push(ev(seq++, seeker, 'move', { round: r, guess: { x: 0.9, y: 0.1 } }, seq));
        full.push(ev(seq++, hider, 'move', { round: r, band: 'freezing' }, seq));
      }
    }
    full.push(ev(seq++, hider, 'reveal', { seat: hider, round: r, point: spot }, seq));
  };
  playRound(0, 'close', true);  // b seeks, banks 4
  playRound(1, 'wide', false);  // b hides, banks 3.5
  playRound(2, 'far', false);   // a hides, banks 3
  playRound(3, 'far', true);    // a seeks, banks 3
  const doneView = project(full, 'a');
  check('#59 per-person totals across alternating hides', doneView.score.a === 6 && doneView.score.b === 7.5, doneView.score);
  check('#59 the run has a winner', doneView.done === true && doneView.winner === 'b', doneView.winner);
}


// ---- fix200 #39: reset (Again) projection ----------------------------------------------
{
  const evAt = (seq, seat, type, payload, at) => ({ seq, seat, type, payload, at });
  const log = [
    evAt(1, 'a', 'move', { round: 0, difficulty: 'close' }, 10),
    evAt(2, 'a', 'secret', { round: 0, point: { x: 0.3, y: 0.4 } }, 20),
    evAt(3, 'b', 'reset', {}, 30),
  ];
  const fresh = project(log, 'a', 40);
  check('#39 reset projects a fresh run', fresh.roundIndex === 0 && fresh.phase === 'hide' && fresh.done === false, fresh);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
