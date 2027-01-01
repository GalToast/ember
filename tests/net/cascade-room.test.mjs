/**
 * Cascade two-phone projection: rounds, deadlines, beats, and abandon on silence.
 * Pure tests over the room event log; no transport, no timers.
 */
import { codeSeed, openSend, tapSend, revealSend, revealDue, validateCascadeEvent, projectCascade, retryDelayMs } from '../../src/lib/net/games/cascade-room.ts';
import { GOAL_CHAIN, START_THREAD, initRun, nextEvent, windowMs } from '../../src/lib/minigames/cascade.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const open = (seq, seat, round, at) => ({ seq, seat, type: 'move', payload: { round, kind: 'open' }, at });
const tap = (seq, seat, round, choice, tappedAt, at) => ({ seq, seat, type: 'move', payload: { round, kind: 'tap', choice, tappedAt }, at });
const eventAt = (seed, r) => nextEvent({ ...initRun(), played: r }, seed, []);

const seed = codeSeed('TEST');
const ev0 = eventAt(seed, 0);

// ---- seed and empty log ---------------------------------------------------------------
check('codeSeed is case-insensitive', codeSeed('ab12') === codeSeed('AB12'));
check('different codes give different seeds', codeSeed('AB12') !== codeSeed('AB13'));
let v = projectCascade([], 'a', 0, seed);
check('empty log is open', v.phase === 'open', v.phase);
check('empty log needs an open', v.needOpen === true);
check('empty log is round 0', v.round === 0, v.round);
check('empty log starts at full threads', v.thread === START_THREAD, v.thread);
check('openSend posts a move', openSend(2).type === 'move' && openSend(2).payload.round === 2);
check('tapSend carries choice and store time', tapSend(1, 1, 999).payload.choice === 1 && tapSend(1, 1, 999).payload.tappedAt === 999);

// ---- round origin is the earliest store stamp -----------------------------------------
const dupOpens = [open(1, 'a', 0, 1000), open(2, 'b', 0, 950)];
v = projectCascade(dupOpens, 'a', 1100, seed);
check('origin is first open by seq across duplicate opens', v.origin === 1000, v.origin);
check('origin exists so no open is needed', v.needOpen === false);
check('round is open for play', v.phase === 'run', v.phase);
check('deadline is origin plus the act window', v.deadline === 1000 + windowMs(0), v.deadline);
const deadline0 = 1000 + windowMs(0);

// ---- tap validity ---------------------------------------------------------------------
let vEarly = projectCascade([open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 950 - 121, 1000)], 'a', 1500, seed);
check('a tap before the early margin is ignored', vEarly.myTap === null, vEarly.myTap);
let vLate = projectCascade([open(1, 'a', 0, 1000), tap(2, 'b', 0, 0, 1000 + windowMs(0) + 1, 1050)], 'b', 1500, seed);
check('a tap after the deadline is ignored', vLate.myTap === null, vLate.myTap);
let vSlow = projectCascade([open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 1050, 1000 + windowMs(0) + 501)], 'a', 1500, seed);
check('a tap arriving past the arrival grace is ignored', vSlow.myTap === null, vSlow.myTap);
let vBad = projectCascade([open(1, 'a', 0, 1000), tap(2, 'a', 0, 5, 1050, 1060)], 'a', 1500, seed);
check('a tap with a bad choice is ignored', vBad.myTap === null, vBad.myTap);

// ---- partner choice stays hidden during the run ---------------------------------------
const aTap = [open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 1100, 1110)];
const vaRun = projectCascade(aTap, 'a', 1400, seed);
const vbRun = projectCascade(aTap, 'b', 1400, seed);
check('A sees its own tap', vaRun.myTap === 0, vaRun.myTap);
check('A waits on the partner without seeing a choice', vaRun.partnerTapped === false && vaRun.lastBeat === null);
check('B sees the partner tapped but not what they chose', vbRun.partnerTapped === true && vbRun.myTap === null && vbRun.lastBeat === null, { p: vbRun.partnerTapped, m: vbRun.myTap });
check('both seats agree on origin and deadline', vaRun.origin === vbRun.origin && vaRun.deadline === vbRun.deadline);

// ---- matched safe or bold -------------------------------------------------------------
const both0 = [open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 1100, 1110), tap(3, 'b', 0, 0, 1150, 1160)];
let vMatch = projectCascade(both0, 'a', 1160, seed);
check('both taps resolve into the beat phase', vMatch.phase === 'beat', vMatch.phase);
check('beat says matched', vMatch.lastBeat?.matched === true && vMatch.lastBeat?.reason === 'matched', vMatch.lastBeat);
check('beat reveals both choices', vMatch.lastBeat?.a === 0 && vMatch.lastBeat?.b === 0);
const bold0 = ev0.stakes[0] === 'bold';
check('safe match adds one to the chain', bold0 || vMatch.chain === 1, vMatch.chain);
check('bold match adds two to the chain', !bold0 || vMatch.chain === 2, vMatch.chain);
check('bold match restores a thread only when there is room', bold0 ? vMatch.thread >= START_THREAD - 0 : vMatch.thread === START_THREAD, vMatch.thread);
check("beat lasts until resolution plus BEAT_MS", vMatch.beatLeftMs === 900 - (1160 - 1150), vMatch.beatLeftMs);
let vNext = projectCascade(both0, 'a', 1160 + 900, seed);
check('after the beat the next round opens', vNext.phase === 'open' && vNext.round === 1 && vNext.needOpen === true, { p: vNext.phase, r: vNext.round });
check('chain carries into the next round', vNext.chain === vMatch.chain, vNext.chain);

// ---- split and silence -----------------------------------------------------------------
const split = [open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 1100, 1110), tap(3, 'b', 0, 1, 1120, 1130)];
let vSplit = projectCascade(split, 'a', 1200, seed);
check('different choices split the round', vSplit.lastBeat?.reason === 'split' && vSplit.lastBeat?.matched === false);
check('a split halves the chain and costs a thread', vSplit.chain === 0 && vSplit.thread === START_THREAD - 1, { c: vSplit.chain, t: vSplit.thread });
check('a split records a divergence', vSplit.divergences.includes(`${ev0.category}:0`), vSplit.divergences);
check('the split is counted per category', vSplit.split[ev0.category] === 1);

const silent = [open(1, 'a', 0, 1000)];
let vSilent = projectCascade(silent, "a", 1000 + windowMs(0), seed);
check('nobody tapped resolves at the deadline', vSilent.phase === 'beat' && vSilent.lastBeat?.reason === 'silence', vSilent.lastBeat);
check('silence has no choices on the beat', vSilent.lastBeat?.a === null && vSilent.lastBeat?.b === null);
check('silence halves the chain and costs a thread', vSilent.chain === 0 && vSilent.thread === START_THREAD - 1);
check('silence is not yet an abandon after one round', vSilent.abandoned === false);

// ---- abandon after two consecutive missed rounds ---------------------------------------
const ev1 = eventAt(seed, 1);
const ev2 = eventAt(seed, 2);
const c0 = ev0.stakes[0] === 'bold' ? 2 : 1;
const t0 = ev0.stakes[0] === 'bold' ? START_THREAD : START_THREAD;
const history = [
  open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 1100, 1110), tap(3, 'b', 0, 0, 1150, 1160),
  open(4, 'a', 1, 8000), tap(5, 'a', 1, 0, 8100, 8110),
  open(6, 'a', 2, 16000), tap(7, 'a', 2, 0, 16100, 16110),
];
// round 1 deadline is 8000 + windowMs(c0); round 2 deadline is 16000 + windowMs(0) after thread loss
const nowAbandon = 40000;
const vAb = projectCascade(history, 'a', nowAbandon, seed);
const vAbB = projectCascade(history, 'b', nowAbandon, seed);
check('missing two rounds while partner tapped abandons', vAb.abandoned === true && vAb.phase === 'result', { a: vAb.abandoned, p: vAb.phase });
check('the absent seat is B', vAb.absent === 'b', vAb.absent);
check('both phones agree on the abandon', vAbB.abandoned === true && vAbB.absent === 'b');
check('abandoning round outcome is not applied (thread)', vAb.thread === START_THREAD - 1, { thread: vAb.thread, expected: START_THREAD - 1 });
check('abandoning round outcome is not applied (played)', vAb.played === 2, vAb.played);
check('abandoning round clears lastBeat', vAb.lastBeat === null, vAb.lastBeat);
check('a missing B on round 1 still resolves that round (chain halved)', vAb.chain === Math.floor(c0 / 2) && vAb.played >= 2, { c: vAb.chain, p: vAb.played });
check('round 1 and 2 events exist for both seats', ev1.id !== ev2.id);

// one miss alone does not end
const missOnce = [
  open(1, 'a', 0, 1000), tap(2, 'a', 0, 0, 1100, 1110),
  open(3, 'a', 1, 8000), tap(4, 'a', 1, 0, 8100, 8110), tap(5, 'b', 1, 0, 8120, 8130),
  open(6, 'a', 2, 16000), tap(7, 'b', 2, 0, 16100, 16110),
];
const vOne = projectCascade(missOnce, 'a', 40000, seed);
check('a tap on the next round resets the miss streak', vOne.abandoned === false, { abandoned: vOne.abandoned, phase: vOne.phase });

// ---- secret taps: choice never on the partner's wire before reveal -------------------
check('tapSend is a secret, not a public move', tapSend(0, 0, 1100).type === 'secret');
const secretTap = (seq, seat, round, choice, tappedAt, at) => ({ seq, seat, type: 'secret', payload: { round, kind: 'tap', choice, tappedAt }, at });
const redactedTap = (seq, seat, at) => ({ seq, seat, type: 'secret', payload: '[hidden]', at });
const reveal = (seq, seat, round, choice, tappedAt, at) => ({ seq, seat, type: 'reveal', payload: { seat, round, kind: 'tap', choice, tappedAt }, at });
// B's phone: A's tap arrives redacted
const bViewLog = [open(1, 'a', 0, 1000), redactedTap(2, 'a', 1110)];
let vB = projectCascade(bViewLog, 'b', 1400, seed);
check('partner secret tap shows tapped, choice hidden', vB.partnerTapped === true && vB.lastBeat === null && vB.phase === 'run', vB);
// store validation over the full log
const fullLog = [open(1, 'a', 0, 1000), secretTap(2, 'a', 0, 0, 1100, 1110)];
check('public move tap is refused by the store', validateCascadeEvent(fullLog, tap(3, 'b', 0, 0, 1150, 1160), seed) === false);
check('secret tap is accepted by the store', validateCascadeEvent(fullLog, secretTap(3, 'b', 0, 0, 1150, 1160), seed) === true);
check('early reveal (partner not committed, before deadline) is refused',
  validateCascadeEvent(fullLog, reveal(3, 'a', 0, 0, 1100, 1200), seed) === false);
const bothCommitted = [...fullLog, secretTap(3, 'b', 0, 0, 1150, 1160)];
check('reveal not matching the committed secret is refused',
  validateCascadeEvent(bothCommitted, reveal(4, 'a', 0, 1, 1100, 1200), seed) === false);
check('bound reveal after both committed is accepted',
  validateCascadeEvent(bothCommitted, reveal(4, 'a', 0, 0, 1100, 1200), seed) === true);
check('revealDue fires only once both committed',
  revealDue(fullLog, 'a', 1200, seed) === null && revealDue(bothCommitted, 'a', 1200, seed)?.type === 'reveal');
// both revealed resolves; unrevealed past grace counts as silence
const bothRevealed = [...bothCommitted, reveal(4, 'a', 0, 0, 1100, 1200), reveal(5, 'b', 0, 0, 1150, 1210)];
let vRev = projectCascade(bothRevealed, 'b', 1300, seed);
check('both reveals resolve the beat', vRev.phase === 'beat' && vRev.lastBeat?.matched === true, vRev.lastBeat);
let vGrace = projectCascade(bothCommitted, 'a', 1000 + windowMs(0) + 100, seed);
check('committed but unrevealed stays in run during reveal grace', vGrace.phase === 'run', vGrace.phase);
let vExpired = projectCascade(bothCommitted, 'a', 1000 + windowMs(0) + 2600, seed);
check('never-revealed taps count as silence after grace', vExpired.lastBeat?.reason === 'silence' && vExpired.lastBeat?.a === null, vExpired.lastBeat);

check('goal chain is 10 (fix300 #21)', GOAL_CHAIN === 10);
check('thread start is 3', t0 === 3);

// ---- #45: tap-never-reveal counts as absence, not presence ---------------------------
{
  // A taps and reveals every round; B commits a secret tap but never reveals.
  const withhold = [
    open(1, 'a', 0, 1000), secretTap(2, 'a', 0, 0, 1100, 1110), secretTap(3, 'b', 0, 0, 1150, 1160),
    reveal(4, 'a', 0, 0, 1100, 1200),
    open(5, 'a', 1, 8000), secretTap(6, 'a', 1, 0, 8100, 8110), secretTap(7, 'b', 1, 1, 8150, 8160),
    reveal(8, 'a', 1, 0, 8100, 8200),
  ];
  const vW = projectCascade(withhold, 'a', 40000, seed);
  check('#45 withholding the reveal twice abandons', vW.abandoned === true && vW.phase === 'result', { a: vW.abandoned, p: vW.phase });
  check('#45 the withholder is the absent seat', vW.absent === 'b', vW.absent);
  check('#45 both phones agree', projectCascade(withhold, 'b', 40000, seed).absent === 'b');
  // one withheld round alone does not abandon yet
  const once = withhold.slice(0, 4);
  const vOnce = projectCascade(once, 'a', 1000 + windowMs(0) + 2600 + 900, seed);
  check('#45 one withheld reveal is silence, not yet abandon',
    vOnce.abandoned === false && vOnce.lastBeat?.reason === 'silence', { a: vOnce.abandoned, b: vOnce.lastBeat });
}


// ---- fix200 #32/#39: auto-open race backoff + reset (Again) projection -----------------
{
  check('#32 retry delay grows and caps', retryDelayMs(0) === 1000 && retryDelayMs(1) === 2000 && retryDelayMs(3) === 8000 && retryDelayMs(99) === 15000,
    [retryDelayMs(0), retryDelayMs(1), retryDelayMs(3), retryDelayMs(99)]);
  // the race premise: partner's open landed, my identical auto-open is refused
  const landed = [open(1, 'b', 0, 1000)];
  check('#32 losing auto-open is refused by the validator',
    validateCascadeEvent(landed, open(2, 'a', 0, 1010), seed) === false);
  check('#32 after the pull the board no longer needs an open',
    projectCascade(landed, 'a', 1020, seed).needOpen === false);
  const resetLog = [open(1, 'a', 0, 1000), { seq: 2, seat: 'b', type: 'reset', payload: {}, at: 2000 }];
  const vr = projectCascade(resetLog, 'a', 2100, seed);
  check('#39 reset projects a fresh run needing round 0 open', vr.phase === 'open' && vr.round === 0 && vr.needOpen === true && vr.chain === 0, vr);
}


// ---- fix300 #21 mirrored in rooms: always-bold blind stalls under goal ----
{
  const log = [];
  let seq = 1;
  for (let r = 0; r < 6; r++) {
    const at = 1000 + r * 8000;
    const boldSide = eventAt(seed, r).stakes[0] === 'bold' ? 0 : 1;
    log.push(open(seq++, 'a', r, at));
    log.push(tap(seq++, 'a', r, boldSide, at + 100, at + 110));
    log.push(tap(seq++, 'b', r, boldSide, at + 150, at + 160));
  }
  const vBold = projectCascade(log, 'a', 1000 + 5 * 8000 + 1000, seed);
  check('#21 always-bold room play stalls under the goal (stake pricing)', vBold.chain === 4 && vBold.chain < GOAL_CHAIN, vBold.chain);
}

console.log(`\n${pass} passed, ${fail} failed (cascade)`);
process.exit(fail ? 1 : 0);
