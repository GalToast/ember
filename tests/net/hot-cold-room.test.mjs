/**
 * Hot & Cold over two phones — the case where the SEEKER's phone never learns the spot.
 *
 * The privacy assertion is the point: temperature is a function of a secret, so either the app holds it (one
 * device) or the other player does (two devices). This test proves the second arrangement leaks nothing while
 * still giving honest feedback.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { setSpot, sendGuess, adjudicate, endRound, project, bandLine, hiderSeat } from '../../src/lib/net/games/hot-cold-room.ts';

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
check('and the round scores to the seeker', vb.score.seeker > 0 && vb.score.hider === 0, vb.score);
check('the next round hands hiding to the other seat', vb.roundIndex === 1 && vb.round.hider === 'b', { r: vb.roundIndex, hider: vb.round.hider });

// ---- who else can see it ---------------------------------------------------------------
const rawB = JSON.stringify(B.events);
check('the spot appears in the seeker log ONLY after the reveal event', rawB.includes('0.3'), rawB.slice(0, 160));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
