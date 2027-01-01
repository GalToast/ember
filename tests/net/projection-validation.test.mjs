/**
 * Seat / phase / first-wins validation, projection and store.
 *
 * The audit finding: async projections were last-wins and trusted payload
 * seat claims, so either seat could forge the other's pick/band/verdict or
 * overwrite their own after seeing the partner move. These tests attack each
 * game the way that audit did and assert the first legal event stands.
 */
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { validateGameEvent } from '../../src/lib/net/validate.ts';
import { project as signalProject, openRound, setGuess, revealTarget } from '../../src/lib/net/games/signal-room.ts';
import { project as hotColdProject, setSpot, sendGuess, adjudicate, endRound } from '../../src/lib/net/games/hot-cold-room.ts';
import { project as tradeProject, sendRanking, sendPick, publishPickAs, turnPage, promptsFor } from '../../src/lib/net/games/trade-room.ts';
import { roomSeed } from '../../src/lib/net/room.ts';
import { project as blindProject, setShape, sendCopy, judgeCopy } from '../../src/lib/net/games/blind-draw-room.ts';
import { projectCascade, openSend, tapSend, codeSeed } from '../../src/lib/net/games/cascade-room.ts';
import { projectPulse, startSend, tapSend as pulseTap } from '../../src/lib/net/games/pulse-room.ts';
import { acceptedRoomLog } from '../../src/lib/minigames/tower-async.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };
let seq = 0;
const ev = (seat, type, payload, at = 1000 + seq * 10) => ({ seq: seq++, seat, type, payload, at });
const sends = (seat, list) => list.map((s) => ev(seat, s.type, s.payload));

// ---- Signal: guesser cannot open/guess early/overwrite/reveal ----------------
{
  seq = 0;
  const target = { heat: 8, pace: 2, closeness: 4 };
  const log = [
    ...sends('b', openRound(0, { heat: 1, pace: 1, closeness: 1 })), // wrong seat opens
    ev('b', 'move', { round: 0, guess: target }), // guess before open
    ...sends('a', openRound(0, target)),
    ev('a', 'move', { round: 0, guess: target }), // psychic guesses own round
    ...sends('b', [setGuess(0, { heat: 8, pace: 2, closeness: 3 })]),
    ...sends('b', [setGuess(0, target)]), // overwrite after seeing nothing change: still first-wins
    ...sends('b', [revealTarget('b', 0, target)]), // guesser reveals
    ...sends('a', [revealTarget('a', 0, { heat: 8, pace: 2, closeness: 5 })]), // unbound reveal
  ];
  const v = signalProject(log, 'b');
  check('signal: first guess stands, forged reveal ignored', v.phase === 'waiting-on-them' && v.rounds[0].guess.closeness === 3 && v.target === null, v.rounds[0]);
  const bound = [...log, ev('a', 'reveal', revealTarget('a', 0, target).payload)];
  check('signal: bound reveal lands', signalProject(bound, 'b').rounds[0].target.closeness === 4);
}

// ---- Hot & Cold: seeker cannot band found; hider cannot lie/overwrite -------
{
  seq = 0;
  const spot = { x: 0.3, y: 0.7 };
  const log = [
    ...sends('b', setSpot(0, 'close', { x: 0.1, y: 0.1 })), // seeker hides
    ...sends('a', setSpot(0, 'close', spot)),
    ...sends('a', [sendGuess(0, spot)]), // hider guesses
    ...sends('b', [sendGuess(0, { x: 0.9, y: 0.1 })]),
    ev('b', 'move', { round: 0, band: 'found' }), // seeker self-awards
    ev('a', 'move', { round: 0, band: 'found' }), // hider lies (full log: recomputed)
    ...sends('a', [adjudicate(0, spot, { x: 0.9, y: 0.1 }, 'close')]),
    ev('a', 'move', { round: 0, band: 'found' }), // overwrite band
    ...sends('b', [endRound(0, spot)]), // seeker reveals (payload seat a, envelope b)
  ];
  const v = hotColdProject(log, 'b');
  check('hot-cold: first true band stands, no forged found', v.round.guesses.length === 1 && v.round.guesses[0].band !== 'found' && v.round.found === false, v.round);
  check('hot-cold: adjudicate carries no distance', !('distance' in adjudicate(0, spot, { x: 0.9, y: 0.1 }, 'close').payload));
}

// ---- Trade: payload.seat forgery, overwrite, publish order ------------------
{
  seq = 0;
  const rankA = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08'];
  const rankB = [...rankA].reverse();
  const log = [
    ...sends('a', [sendRanking(0, rankA)]),
    ...sends('a', [sendRanking(0, rankB)]), // overwrite ranking
    ...sends('b', [sendRanking(0, rankB)]),
    ...sends('a', sendPick(0, 'p01')),
    ...sends('b', sendPick(0, 'p08')),
    ev('a', 'move', { round: 0, pick: 'p08', published: true, seat: 'b' }), // forge partner publish
    ...sends('b', [publishPickAs('b', 0, 'p08')]), // second revealer first
    ...sends('a', [publishPickAs('a', 0, 'p02')]), // publish != secret pick
    ...sends('a', [publishPickAs('a', 0, 'p01')]),
    ...sends('a', [publishPickAs('a', 0, 'p03')]), // overwrite publish
    ...sends('b', [publishPickAs('b', 0, 'p08')]),
    ...sends('a', [turnPage(1)]), // future turn
  ];
  const va = tradeProject(log, 'a');
  const vb = tradeProject(log, 'b');
  check('trade: envelope seat wins, first publish stands', va.round.myPick === 'p01' && va.round.theirPick === 'p08' && va.round.outcome === 'expired', va.round);
  check('trade: ranking first-wins', va.round.myRanking[0] === 'p01' && vb.round.myRanking[0] === 'p08');
}

// ---- Blind Draw: copier cannot judge, drawer cannot copy/overwrite ----------
{
  seq = 0;
  const shape = [{ x: 0.5, y: 0.2 }, { x: 0.35, y: 0.5 }, { x: 0.5, y: 0.8 }]; // bent (fix300 #24)
  const copy = [{ x: 0.4, y: 0.2 }, { x: 0.55, y: 0.5 }, { x: 0.4, y: 0.8 }];
  const log = [
    ...sends('b', setShape(0, copy)), // copier draws the shape
    ...sends('a', setShape(0, shape)),
    ...sends('a', [sendCopy(0, shape)]), // drawer copies own shape
    ...sends('b', [sendCopy(0, copy)]),
    ...sends('b', [sendCopy(0, shape)]), // overwrite copy
    ...sends('b', judgeCopy(0, 'you read my hand', shape)), // copier judges + reveals
    ev('a', 'move', { round: 0, band: 'close' }),
    ev('a', 'move', { round: 0, band: 'you read my hand' }), // overwrite verdict
    ev('a', 'reveal', { seat: 'a', round: 0, stroke: copy }), // unbound reveal
  ];
  const v = blindProject(log, 'b');
  check('blind-draw: first copy/verdict stand, shape stays hidden', v.rounds[0].band === 'close' && v.rounds[0].copy[0].x === 0.4 && v.rounds[0].shape === null, v.rounds[0]);
}

// ---- Cascade/Pulse: tap cannot start, later start cannot move origin --------
{
  seq = 0;
  const seed = codeSeed('TEST');
  const tapFirst = [ev('a', 'move', tapSend(0, 0, 1100).payload, 1110)];
  check('cascade: tap alone does not open a round', projectCascade(tapFirst, 'a', 1200, seed).needOpen === true);
  const log = [ev('a', 'move', openSend(0).payload, 1000), ev('b', 'move', openSend(0).payload, 900)];
  check('cascade: first open by seq sets origin', projectCascade(log, 'a', 1100, seed).origin === 1000);

  seq = 0;
  const pulseLog = [
    ev('a', 'move', pulseTap(0, 1750).payload, 1760), // tap before start
    ev('a', 'move', startSend().payload, 1000),
    ev('b', 'move', startSend().payload, 500), // later start, earlier stamp
  ];
  check('pulse: first start by seq sets origin', projectPulse(pulseLog, 'a', 1100).origin === 1000);
}

// ---- Tower: payload.by forgery and illegal moves dropped --------------------
{
  const log = acceptedRoomLog([
    { seq: 0, seat: 'a', type: 'move', payload: { tower: { by: 'b', ev: { type: 'init', seed: 7 } } } },
    { seq: 1, seat: 'a', type: 'move', payload: { tower: { by: 'a', ev: { type: 'init', seed: 7 } } } },
    { seq: 2, seat: 'a', type: 'move', payload: { tower: { by: 'a', ev: { type: 'init', seed: 9 } } } },
  ]);
  check('tower: forged/duplicate init dropped', log.length === 1 && log[0].ev.seed === 7, log);
}

// ---- Store: known-game rooms reject illegal events before append ------------
{
  const t = loopbackTransport();
  const code = await t.create('trade');
  await t.join(code, 'a', 'dev-a');
  await t.join(code, 'b', 'dev-b');
  const A = new RoomClient(t, code, 'a', 'dev-a');
  const rankA = promptsFor(roomSeed(code, 'trade'), 0).map((p) => p.id);
  check('store: legal ranking accepted', (await A.send(...Object.values(sendRanking(0, rankA)))).ok);
  const again = await A.send(...Object.values(sendRanking(0, [...rankA].reverse())));
  check('store: ranking overwrite rejected', again.ok === false, again);
  const forged = await A.send('move', { round: 0, pick: rankA[7], published: true, seat: 'b' });
  check('store: forged partner publish rejected', forged.ok === false, forged);
  const snapshot = await A.send('state', { turn: 'a' });
  check('store: state snapshot is not a back door', snapshot.ok === false, snapshot);

  const room = t.get(code);
  check('store: rejected events never entered the log', room.log.length === 1, room.log.length);
  check('validate: mid-game reset refused for either seat (fix300 #96)', !validateGameEvent(room, 'b', 'reset', {}, Date.now()).ok && !validateGameEvent(room, 'a', 'reset', {}, Date.now()).ok);
  const proposed = { ...room, log: [...room.log, { seq: room.log.length, seat: 'a', type: 'move', payload: { kind: 'reset-propose' }, at: Date.now() }] };
  check('validate: reset legal after partner proposal', validateGameEvent(proposed, 'b', 'reset', {}, Date.now()).ok);
  check('validate: unknown games keep generic rules', validateGameEvent({ ...room, game: 'unknown' }, 'a', 'state', {}, Date.now()).ok);
}

// ---- Tower: store stamps roll/seed, client forgery never enters the log -----
{
  const t = loopbackTransport();
  const code = await t.create('tower-async');
  await t.join(code, 'a', 'dev-a');
  await t.join(code, 'b', 'dev-b');
  const A = new RoomClient(t, code, 'a', 'dev-a');
  check('tower store: init accepted', (await A.send('move', { tower: { by: 'a', ev: { type: 'init', seed: 424242 } } })).ok);
  const room1 = t.get(code);
  const initEv = room1.log[room1.log.length - 1].payload.tower.ev;
  check('tower store: init seed is store-stamped, not client-chosen', initEv.seed !== 424242, initEv);
  const { replayAsync } = await import('../../src/lib/minigames/tower-async.ts');
  const { legalPulls } = await import('../../src/lib/minigames/tower-pull.ts');
  const blk = legalPulls(replayAsync(acceptedRoomLog(room1.log)))[0];
  const forged = { type: 'pull', blockId: blk.blockId, roll: 0.999999, tremble: 0, charge: 2.5 };
  check('tower store: pull accepted', (await A.send('move', { tower: { by: 'a', ev: forged } })).ok);
  const pullEv = t.get(code).log.at(-1).payload.tower.ev;
  check('tower store: roll is store-stamped, not the forged 0.999999', pullEv.roll !== 0.999999 && pullEv.roll >= 0 && pullEv.roll < 1, pullEv);
  check('tower store: max charge floors tremble', pullEv.tremble >= 0.18, pullEv);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
