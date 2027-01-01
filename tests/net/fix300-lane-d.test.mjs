/**
 * fix300 lane D — room games bugs #14-20, #81-96 (third hundred).
 * Logic-level regressions; component-only fixes (#90/#94) are pinned by
 * source checks where no DOM harness exists in this suite.
 */
import { readFileSync } from 'node:fs';
import { appendMove, acceptedRoomLog, replayAsync, shouldAcceptServerLog } from '../../src/lib/minigames/tower-async.ts';
import { applyEvent, replay } from '../../src/lib/minigames/tower-room.ts';
import { initialTower, trembleFloor, TUNING_CURRENT_VERSION } from '../../src/lib/minigames/tower-pull.ts';
import { validateGameEvent } from '../../src/lib/net/validate.ts';
import { createRoom, join } from '../../src/lib/net/room.ts';
import * as trade from '../../src/lib/net/games/trade-room.ts';
import * as signal from '../../src/lib/net/games/signal-room.ts';
import * as blind from '../../src/lib/net/games/blind-draw-room.ts';
import * as hot from '../../src/lib/net/games/hot-cold-room.ts';
import * as pulse from '../../src/lib/net/games/pulse-room.ts';
import * as cascade from '../../src/lib/net/games/cascade-room.ts';

let pass = 0; let fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };
const ev = (log, seat, type, payload, at = 0) => ({ seq: log.length, seat, type, payload, at });
const push = (log, seat, send, at = 0) => { log.push(ev(log, seat, send.type, send.payload, at)); return log[log.length - 1]; };
const DAY = 24 * 60 * 60 * 1000;

// ---- #14 Tower pause is not a free Steady; pause/resume cannot fill segment
{
  let log = appendMove([], 'a', { type: 'init', seed: 7 }).log;
  const st = { ...replayAsync(log), wobble: 0.9 };
  check('#14 pause preserves wobble', applyEvent(st, { type: 'pause' }).wobble === 0.9);
  log = appendMove(log, 'b', { type: 'pause' }).log;
  log = appendMove(log, 'a', { type: 'resume' }).log;
  const again = appendMove(log, 'b', { type: 'pause' });
  check('#14 pause right after resume refused (no cycle fill)', !again.ok, again);
  // a real move re-arms pause
  const legal = replayAsync(log).layers.slice(0, -1).flat()[0];
  log = appendMove(log, replayAsync(log).turn, { type: 'pull', blockId: legal.id, roll: 0.99, tremble: 0, charge: 1 }).log;
  check('#14 pause available again after a pull', appendMove(log, 'b', { type: 'pause' }).ok);
}

// ---- #15/#16/#86 Tower store stamps constsV, tremble floor, exact ev
{
  let room = join(join(createRoom('TWR1', 'tower-async'), 'a', 'alice').room, 'b', 'bob').room;
  const init = validateGameEvent(room, 'a', 'move',
    { tower: { by: 'a', ev: { type: 'init', seed: 1, constsV: 2, junk: 'x'.repeat(5000) } } }, 0);
  check('#15 client constsV overridden by store', init.ok && init.payload.tower.ev.constsV === TUNING_CURRENT_VERSION, init.payload);
  check('#86 tower ev junk stripped', init.ok && !('junk' in init.payload.tower.ev));
  room = { ...room, log: [{ seq: 0, seat: 'a', type: 'move', payload: init.payload, at: 0 }] };
  const st = replayAsync(acceptedRoomLog(room.log));
  const hotBlock = st.layers.slice(0, -1).flat().sort((x, y) => y.heat - x.heat)[0];
  const pull = validateGameEvent(room, 'a', 'move',
    { tower: { by: 'a', ev: { type: 'pull', blockId: hotBlock.id, roll: 0.999, tremble: 0, charge: 2.5, junk: 1 } } }, 1);
  check('#16 max-charge tremble floored by heat', pull.ok && pull.payload.tower.ev.tremble >= trembleFloor(2.5, hotBlock.heat) && pull.payload.tower.ev.tremble > 0.18, pull.payload);
  check('#16 trembleFloor prices the hold', trembleFloor(2.5, 10) > 0.5 && trembleFloor(1, 10) === 0);
  const badKind = validateGameEvent(room, 'a', 'move', { tower: { by: 'a', ev: { type: 'warp' } } }, 1);
  check('#86 unknown tower ev refused', !badKind.ok);
}

// ---- #84 shrink reconciliation
{
  const mk = (by, type, extra = {}) => ({ seq: 0, by, ev: { type, ...extra } });
  const local = [mk('a', 'init', { seed: 1 }), mk('a', 'pull', { blockId: 'x', roll: 0.1 })];
  check('#84 stale prefix refresh keeps local', shouldAcceptServerLog(local, [mk('a', 'init', { seed: 999 })]) === false);
  check('#84 empty server (reused code) wins over stale local', shouldAcceptServerLog(local, []) === true);
  const diverged = [mk('b', 'init', { seed: 2 })];
  check('#84 different-history shorter log wins', shouldAcceptServerLog(local, diverged) === true);
}

// ---- Trade helpers
const rankA = ['p01', 'p03', 'p05', 'p02', 'p04', 'p06', 'p08', 'p07'];
const rankB = ['p08', 'p07', 'p06', 'p05', 'p04', 'p03', 'p02', 'p01'];
function tradeLog() {
  const log = [];
  push(log, 'a', trade.sendRanking(0, rankA), 0);
  push(log, 'b', trade.sendRanking(0, rankB), 0);
  return log;
}

// ---- #17 withholding never pays: claimer scores, withholder 0
{
  const log = tradeLog();
  for (const x of trade.sendPick(0, 'p01')) push(log, 'a', x, 1000);
  for (const x of trade.sendPick(0, 'p08')) push(log, 'b', x, 1000);
  // a (first revealer) withholds; b claims after the window
  const claim = ev(log, 'b', 'move', trade.claimForfeit(0, 'p08').payload, 1000 + DAY);
  check('#17 claim accepted', trade.validateTradeEvent(log, claim));
  log.push(claim);
  const va = trade.project(log, 'a', 0, 1000 + DAY);
  const vb = trade.project(log, 'b', 0, 1000 + DAY);
  check('#17 outcome is forfeit, not agreed', va.round.outcome === 'forfeit' && va.round.agreedPick === null, va.round);
  check('#17 withholder scores 0', va.round.myValue === 0, va.round.myValue);
  check('#17 claimer scores own pick', vb.round.myValue > 0, vb.round.myValue);
}

// ---- #82 marker-only partner: claim is a legal move
{
  const log = tradeLog();
  for (const x of trade.sendPick(0, 'p01')) push(log, 'a', x, 1000);
  push(log, 'b', trade.sendPick(0, 'p08')[0], 1000); // marker only, secret never lands
  const va = trade.project(log, 'a', 0, 1000 + DAY);
  check('#82 marker-only: no reveal phase offered', va.phase !== 'reveal', va.phase);
  check('#82 marker-only: claim offered after window', va.canClaimForfeit === true);
  const claim = ev(log, 'a', 'move', trade.claimForfeit(0, 'p01').payload, 1000 + DAY);
  check('#82 marker-only claim accepted by validator', trade.validateTradeEvent(log, claim));
}

// ---- #81/#87 Trade per-kind retries; ranking retry frozen after ready
{
  const log = tradeLog();
  push(log, 'a', trade.sendPick(0, 'p01')[0], 1000); // marker
  for (let i = 0; i < 4; i++) {
    const retry = ev(log, 'a', 'move', { round: 0, pickReady: true }, 1000 + i);
    check(`#81 marker retry ${i + 1} accepted`, trade.validateTradeEvent(log, retry));
    log.push(retry);
  }
  const secret = ev(log, 'a', 'secret', { round: 0, pick: 'p01' }, 2000);
  check('#81 secret still accepted after marker budget spent', trade.validateTradeEvent(log, secret));
  const rankRetry = ev(log, 'a', 'secret', { round: 0, ranking: rankA }, 3000);
  check('#87 ranking retry after ready rejected', !trade.validateTradeEvent(log, rankRetry));
}

// ---- #93 both seats turn the page
{
  const log = tradeLog();
  for (const x of trade.sendPick(0, 'p01')) push(log, 'a', x, 1000);
  for (const x of trade.sendPick(0, 'p01')) push(log, 'b', x, 1000);
  push(log, 'a', trade.publishPickAs('a', 0, 'p01'), 2000);
  push(log, 'b', trade.publishPickAs('b', 0, 'p01'), 2000);
  push(log, 'a', trade.turnPage(0), 3000);
  const vb = trade.project(log, 'b', 0, 3000);
  check('#93 partner Next does not destroy my payoff screen', vb.roundIndex === 0 && vb.phase === 'resolved' && vb.iTurned === false, vb);
  push(log, 'b', trade.turnPage(0), 3000);
  check('#93 both turned advances', trade.project(log, 'b', 0, 3000).roundIndex === 1);
}

// ---- #19/#89/#95 Signal
{
  const target = { heat: 8, pace: 2, closeness: 4 };
  const log = [];
  const [given, secret] = signal.openRound(0, target);
  push(log, 'a', given, 0);
  let accepted = 0;
  for (let i = 1; i <= 30; i++) {
    const retry = ev(log, 'a', 'move', given.payload, i * 1000);
    if (signal.validateSignalEvent(log, retry)) { accepted++; log.push(retry); }
  }
  check('#19 identical given retries count-capped', accepted === signal.MAX_IDENTICAL_RETRIES, accepted);
  push(log, 'a', secret, 31000);
  push(log, 'b', signal.setGuess(0, { heat: 8, pace: 2, closeness: 4 }), 32000);
  push(log, 'a', signal.revealTarget('a', 0, target), 33000);
  // round 1 (b psychic): guess, reveal withheld, a claims forfeit
  const t1 = { heat: 3, pace: 4, closeness: 1 };
  for (const x of signal.openRound(1, t1)) push(log, 'b', x, 34000);
  push(log, 'a', signal.setGuess(1, t1), 35000);
  const claim = ev(log, 'a', 'move', signal.claimForfeit(1).payload, 35000 + DAY);
  check('#95 signal forfeit claim accepted', signal.validateSignalEvent(log, claim));
  log.push(claim);
  // #95 late reveal of the forfeited round is publishable and visible
  const late = ev(log, 'b', 'reveal', signal.revealTarget('b', 1, t1).payload, 35000 + DAY + 1000);
  check('#95 late reveal after forfeit accepted', signal.validateSignalEvent(log, late));
  const vb = signal.project(log, 'b', 0, 35000 + DAY);
  check('#95 lateRevealOwed surfaced to psychic', vb.lateRevealOwed?.round === 1, vb.lateRevealOwed);
  log.push(late);
  const va = signal.project(log, 'a', 0, 35000 + DAY + 2000);
  check('#95 guesser sees late-revealed target', va.rounds[1].target?.heat === 3, va.rounds[1]);
  // round 2 (a psychic, hints pace only): repeat round-0 target exactly;
  // guess it exactly — repeat cap must still apply despite the forfeit
  // between (here late-revealed t1 differs, so use a fresh log below).
  const log2 = [];
  for (const x of signal.openRound(0, target)) push(log2, 'a', x, 0);
  push(log2, 'b', signal.setGuess(0, target), 1000);
  push(log2, 'a', signal.revealTarget('a', 0, target), 2000);
  for (const x of signal.openRound(1, t1)) push(log2, 'b', x, 3000);
  push(log2, 'a', signal.setGuess(1, t1), 4000);
  push(log2, 'a', signal.claimForfeit(1), 4000 + DAY); // forfeit, never revealed
  for (const x of signal.openRound(2, target)) push(log2, 'a', x, 5000 + DAY);
  push(log2, 'b', signal.setGuess(2, target), 6000 + DAY);
  push(log2, 'a', signal.revealTarget('a', 2, target), 7000 + DAY);
  const v2 = signal.project(log2, 'a', 0, 8000 + DAY);
  const r2score = Object.values(v2.rounds[2].score ?? {}).reduce((n, x) => n + x, 0);
  check('#89 forfeit does not launder repeat cap (round2 capped at 1/dial)', r2score <= 2, v2.rounds[2].score);
}

// ---- Pulse #18/#88/#91/#92
{
  check('#91 lead-in before beat 0', pulse.clickAtFor(10000, 0) === 10000 + pulse.PULSE_LEAD_IN_MS + 750);
  check('#18 tap claim clamped to arrival window',
    pulse.clampTapClaim(0, 10000) === 10000 - pulse.TAP_CLAIM_BACK_MS &&
    pulse.clampTapClaim(20000, 10000) === 10000 + pulse.TAP_CLAIM_FWD_MS);
  const log = [];
  const start0 = ev(log, 'a', 'move', { kind: 'start' }, 0);
  check('#91 start refused before ready handshake', !pulse.validatePulseEvent(log, start0));
  push(log, 'a', pulse.readySend(), 0);
  push(log, 'b', pulse.readySend(), 0);
  check('#91 start accepted after both ready', pulse.validatePulseEvent(log, ev(log, 'a', 'move', { kind: 'start' }, 0)));
  push(log, 'a', pulse.startSend(), 10000);
  const click0 = pulse.clickAtFor(10000, 0);
  // arrivals 600ms apart, both claiming the click: clamped, not both perfect
  push(log, 'a', pulse.tapSend(0, click0), click0);
  push(log, 'b', pulse.tapSend(0, click0), click0 + 600);
  const v = pulse.projectPulse(log, 'a', click0 + 1000);
  check('#18 forged tappedAt cannot score perfect together', v.history[0]?.verdict !== 'together', v.history[0]);
  // #86 junk keys refused
  check('#86 pulse tap junk refused', !pulse.validatePulseEvent(log,
    { seq: 99, seat: 'a', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: click0, junk: 1 }, at: click0 }));
}
{
  // #92 push after both taps known; #88 closing beat that could end run
  const log = [];
  push(log, 'a', pulse.readySend(), 0);
  push(log, 'b', pulse.readySend(), 0);
  push(log, 'a', pulse.startSend(), 0);
  // three together beats -> streak 3, push window on beat 3
  for (let n = 0; n < 3; n++) {
    const c = pulse.clickAtFor(0, n);
    push(log, 'a', pulse.tapSend(n, c), c);
    push(log, 'b', pulse.tapSend(n, c), c);
  }
  const c3 = pulse.clickAtFor(0, 3);
  const before = pulse.projectPulse(log, 'a', c3 - 100);
  check('#92 push window open before taps', before.pushWindow === true, before);
  push(log, 'a', pulse.tapSend(3, c3), c3);
  push(log, 'b', pulse.tapSend(3, c3), c3);
  const after = pulse.projectPulse(log, 'a', c3 + 10);
  check('#92 push window closed once both taps known', after.pushWindow === false, after);
  check('#92 push refused by validator after both taps',
    !pulse.validatePulseEvent(log, { seq: log.length, seat: 'a', type: 'move', payload: { kind: 'push', beat: 4 }, at: c3 + 10 }));
}
{
  // #88: slips at MAX-1 entering a closing beat -> input must not advance
  const log = [];
  push(log, 'a', pulse.readySend(), 0);
  push(log, 'b', pulse.readySend(), 0);
  push(log, 'a', pulse.startSend(), 0);
  // two slips: a taps on-beat, b taps far off-beat (presence, slip)
  for (let n = 0; n < 2; n++) {
    const c = pulse.clickAtFor(0, n);
    push(log, 'a', pulse.tapSend(n, c), c);
    push(log, 'b', pulse.tapSend(n, c + 300), c + 300);
  }
  const c2 = pulse.clickAtFor(0, 2);
  const closing = pulse.projectPulse(log, 'a', c2 + 100); // past click+tolerance, inside grace
  check('#88 closing beat that could end run does not advance input',
    closing.beat === 2 && closing.closingBeat === null, { beat: closing.beat, closing: closing.closingBeat });
  check('#88 tap for next beat refused while closing unresolved',
    !pulse.validatePulseEvent(log, { seq: log.length, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c2 + 100 }, at: c2 + 100 }));
}

// ---- Cascade #20/#83/#86/#91
{
  const seed = 12345;
  const fresh = cascade.projectCascade([], 'a', 0, seed);
  const resetLog = [{ seq: 0, seat: 'a', type: 'reset', payload: {}, at: 0 }];
  const afterReset = cascade.projectCascade(resetLog, 'a', 0, seed);
  const shifted = cascade.projectCascade([], 'a', 0, seed + 104729);
  check('#20 reset offsets the deal seed', JSON.stringify(afterReset.event) === JSON.stringify(shifted.event) || afterReset.phase === 'open');
  // event identity: open round 0 in both and compare dealt event
  const openLog = (base) => [...base, { seq: base.length, seat: 'a', type: 'move', payload: { round: 0, kind: 'open' }, at: 1000 }];
  const e1 = cascade.projectCascade(openLog([]), 'a', 1100, seed).event;
  const e2 = cascade.projectCascade(openLog(resetLog), 'a', 1100, seed).event;
  check('#20 redeal is not the identical deck (seeded)', JSON.stringify(e1) !== JSON.stringify(e2) || seed === 0, { e1: e1?.text, e2: e2?.text });
  void fresh;
  const log = [];
  const open0 = ev(log, 'a', 'move', { round: 0, kind: 'open' }, 1000);
  check('#91 cascade round 0 open refused before ready', !cascade.validateCascadeEvent(log, open0, seed));
  push(log, 'a', cascade.readySend(), 900);
  push(log, 'b', cascade.readySend(), 900);
  check('#91 cascade open accepted after both ready', cascade.validateCascadeEvent(log, ev(log, 'a', 'move', { round: 0, kind: 'open' }, 1000), seed));
  push(log, 'a', cascade.openSend(0), 1000);
  const view = cascade.projectCascade(log, 'a', 1100, seed);
  const deadline = view.deadline;
  const backdated = ev(log, 'a', 'secret', { round: 0, kind: 'tap', choice: 0, tappedAt: deadline }, deadline + 400);
  check('#83 backdated tap (arrives deadline+400 claiming deadline) refused',
    !cascade.validateCascadeEvent(log, backdated, seed));
  const junk = ev(log, 'a', 'secret', { round: 0, kind: 'tap', choice: 0, tappedAt: 1100, junk: 'x'.repeat(1000) }, 1100);
  check('#86 cascade tap junk refused', !cascade.validateCascadeEvent(log, junk, seed));
}

// ---- BlindDraw #81/#85/#86 + HotCold #81/#86/#95
{
  const stroke = [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.9 }, { x: 0.9, y: 0.2 }];
  const log = [];
  push(log, 'a', blind.setShape(0, stroke)[0], 0); // drew marker
  for (let i = 0; i < 4; i++) {
    const retry = ev(log, 'a', 'move', { round: 0, drew: true }, i + 1);
    if (blind.validateBlindDrawEvent(log, retry)) log.push(retry);
  }
  const secret = ev(log, 'a', 'secret', { round: 0, stroke }, 10);
  check('#81 blind secret accepted after marker budget spent', blind.validateBlindDrawEvent(log, secret));
  log.push(secret);
  const junkStroke = stroke.map((p) => ({ ...p, junk: 'x'.repeat(500) }));
  check('#86 blind stroke point junk refused',
    !blind.validateBlindDrawEvent(log, ev(log, 'b', 'move', { round: 0, stroke: junkStroke }, 11)));
  push(log, 'b', blind.sendCopy(0, stroke), 12);
  const [band, reveal] = blind.judgeCopy(0, 'close', stroke);
  push(log, 'a', band, 13);
  const bandDup = ev(log, 'a', 'move', band.payload, 14);
  check('#85 identical band duplicate accepted (reveal can follow)', blind.validateBlindDrawEvent(log, bandDup));
  check('#85 reveal after band duplicate accepted', blind.validateBlindDrawEvent(log, ev(log, 'a', 'reveal', reveal.payload, 15)));
}
{
  const log = [];
  const [marker, secret] = hot.setSpot(0, 'close', { x: 0.2, y: 0.3 });
  push(log, 'a', marker, 0);
  for (let i = 0; i < 4; i++) {
    const retry = ev(log, 'a', 'move', marker.payload, i + 1);
    if (hot.validateHotColdEvent(log, retry)) log.push(retry);
  }
  check('#81 hotcold secret accepted after marker budget spent',
    hot.validateHotColdEvent(log, ev(log, 'a', 'secret', secret.payload, 10)));
  log.push(ev(log, 'a', 'secret', secret.payload, 10));
  check('#86 hotcold guess point junk refused',
    !hot.validateHotColdEvent(log, ev(log, 'b', 'move', { round: 0, guess: { x: 0.2, y: 0.3, junk: 1 } }, 11)));
  push(log, 'b', hot.sendGuess(0, { x: 0.2, y: 0.3 }), 12);
  // band withheld past window -> seeker claims; spot still revealable late
  const claim = ev(log, 'b', 'move', hot.claimForfeit(0).payload, 12 + DAY);
  check('#95 hotcold forfeit claim accepted', hot.validateHotColdEvent(log, claim));
  log.push(claim);
  const late = ev(log, 'a', 'reveal', hot.endRound(0, { x: 0.2, y: 0.3 }).payload, 12 + DAY + 1000);
  check('#95 hotcold late reveal after forfeit accepted', hot.validateHotColdEvent(log, late));
  log.push(late);
  const v = hot.project(log, 'b', 12 + DAY + 2000);
  check('#95 seeker sees late-revealed spot', v.rounds[0].revealed && v.rounds[0].point?.x === 0.2, v.rounds[0]);
}

// ---- #96 reset consent + tower incremental equivalence
{
  let room = join(join(createRoom('RST1', 'signal'), 'a', 'alice').room, 'b', 'bob').room;
  room = { ...room, log: [{ seq: 0, seat: 'a', type: 'move', payload: { round: 0, given: { heat: 5, pace: 3 } }, at: 0 }] };
  check('#96 unilateral mid-game reset refused', !validateGameEvent(room, 'b', 'reset', {}, 1).ok);
  const propose = validateGameEvent(room, 'a', 'move', { kind: 'reset-propose' }, 1);
  check('#96 reset proposal accepted', propose.ok && !propose.noop);
  room = { ...room, log: [...room.log, { seq: 1, seat: 'a', type: 'move', payload: { kind: 'reset-propose' }, at: 1 }] };
  check('#96 partner reset after proposal accepted', validateGameEvent(room, 'b', 'reset', {}, 2).ok);
  check('#96 duplicate proposal coalesces', validateGameEvent(room, 'a', 'move', { kind: 'reset-propose' }, 2).noop === true);
  // tower: incremental acceptedRoomLog equals naive appendMove fold
  const events = [];
  let log = appendMove([], 'a', { type: 'init', seed: 42 }).log;
  events.push({ seq: 0, seat: 'a', type: 'move', payload: { tower: { by: 'a', ev: { type: 'init', seed: 42 } } } });
  for (let i = 0; i < 12; i++) {
    const st = replayAsync(log);
    if (st.phase !== 'build') break;
    const block = st.layers.slice(0, -1).flat()[0];
    const move = { type: 'pull', blockId: block.id, roll: 0.99, tremble: 0.1, charge: 1 };
    const out = appendMove(log, st.turn, move);
    if (!out.ok) break;
    log = out.log;
    events.push({ seq: events.length, seat: st.turn, type: 'move', payload: { tower: { by: st.turn, ev: move } } });
  }
  check('#96 incremental tower projection equals fold',
    JSON.stringify(acceptedRoomLog(events)) === JSON.stringify(log));
}

// ---- #90/#94 component source pins
{
  const tower = readFileSync(new URL('../../src/components/minigames/TowerPullAsync.svelte', import.meta.url), 'utf8');
  check('#90 either-seat verbs enabled in UI', /canVerb/.test(tower) && /disabled=\{!canVerb/.test(tower));
  const bd = readFileSync(new URL('../../src/components/BlindDrawRoom.svelte', import.meta.url), 'utf8');
  check('#94 draft keyed by round+role', /draftKey/.test(bd));
  check('#85 reveal retry clears on failure', /revealRetried = \{ \.\.\.revealRetried, \[round\]: false \}/.test(bd));
}

console.log(`\nfix300-lane-d: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
