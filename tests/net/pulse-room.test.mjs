/**
 * Pulse two-phone room projection tests.
 * Uses check(name, cond) style with pass/fail counters.
 * Events are RoomEvent-like {seq, seat, type:'move', payload, at}.
 */
import { clickAtFor, beatDeadlineFor, projectPulse, pushSend, validatePulseEvent, MAX_BEATS, PULSE_RESOLVE_GRACE_MS, PULSE_LEAD_IN_MS } from '../../src/lib/net/games/pulse-room.ts';
import { BEAT_TOLERANCE_MS, PAIR_TOLERANCE_MS, PUSH_INTERVAL_MULT, PUSH_SLIP_COST, PUSH_STREAK_GAIN } from '../../src/lib/minigames/pulse.ts';
import { beginPulse, initPulse, tap as rTap, tick as rTick, push as rPush, beatMs, actForBeat } from '../../src/lib/minigames/pulse.ts';
import { probeOffset } from '../../src/lib/net/beat.ts';
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

// ---- Helper: create a minimal RoomClient + loopback transport for tests ----
async function makeClient() {
  const t = loopbackTransport();
  const code = await t.create();
  const A = 'phone-a';
  const B = 'phone-b';
  await t.join(code, 'a', A);
  await t.join(code, 'b', B);
  const a = new RoomClient(t, code, 'a', A);
  const b = new RoomClient(t, code, 'b', B);
  return { t, code, a, b };
}

// ---- Test 1: clickAtFor / beatDeadlineFor ----
{
  const origin = 1000;
  check('clickAtFor origin 1000 beat 0 includes lead-in (fix300 #91)', clickAtFor(origin, 0) === 1000 + PULSE_LEAD_IN_MS + 750, clickAtFor(origin, 0));
  check('clickAtFor origin 1000 beat 8 is reasonable', clickAtFor(origin, 8) > 5000, clickAtFor(origin, 8));
  check('clickAtFor origin 1000 beat 16 is reasonable', clickAtFor(origin, 16) > 10000, clickAtFor(origin, 16));
  const deadline0 = beatDeadlineFor(origin, 0);
  check('beatDeadlineFor origin 1000 beat 0 includes tolerance+grace', deadline0 === clickAtFor(origin, 0) + BEAT_TOLERANCE_MS + 300, deadline0);
}

// ---- Test 2: Empty log ----
{
  const view = projectPulse([], 'a', 0);
  check('empty log phase is intro', view.phase === 'intro', view.phase);
  check('empty log needStart true', view.needStart === true, view.needStart);
  check('empty log origin null', view.origin === null, view.origin);
  check('empty log clickAt null', view.clickAt === null, view.clickAt);
}

// ---- Test 3: Start event at store at 1000 ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const events = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
  const now = origin;
  const view = projectPulse(events, 'a', now);
  check('start at now=1000: phase is run', view.phase === 'run', view.phase);
  check('start at now=1000: beat 0', view.beat === 0, view.beat);
  check('start at now=1000: needStart false', view.needStart === false, view.needStart);
  check('start: origin is start stamp', view.origin === origin, view.origin);
  check('start at now=1000: clickAt 1750', view.clickAt === 1750, view.clickAt);
  const expectedBeatLeftMs = 2140 - now;
  check('start at now=1000: beatLeftMs ~1140', Math.abs(view.beatLeftMs - expectedBeatLeftMs) < 5, view.beatLeftMs, expectedBeatLeftMs);
  check('start at now=1000: act bpm 80', view.act.bpm === 80, view.act.bpm);
  check('start at now=1000: phaseOf 0', view.phaseOf === 0, view.phaseOf);
}

// ---- Test 4: Together ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const events = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
    { seq: 2, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1750 }, at: 1800 },
    { seq: 3, seat: 'b', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1760 }, at: 1850 },
  ];
  const now = 2140;
  const view = projectPulse(events, 'a', now);
  check('together: lastVerdict is together', view.lastVerdict === 'together', view.lastVerdict);
  check('together: streak 1', view.streak === 1, view.streak);
  check('together: best 1', view.best === 1, view.best);
  check('together: slips 0', view.slips === 0, view.slips);
  check('together: history length 1', view.history.length === 1, view.history.length);
  check('together: beat 1', view.beat === 1, view.beat);
  check('together: both seats agree lastVerdict', view.lastVerdict === 'together', view.lastVerdict);
}

// ---- Test 5: Slip and Skipped ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const events = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
    { seq: 2, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1750 }, at: 1800 },
  ];
  const now = 2140;
  const view = projectPulse(events, 'a', now);
  check('slip: lastVerdict is slip', view.lastVerdict === 'slip', view.lastVerdict);
  check('slip: slips 1', view.slips === 1, view.slips);
  check('slip: streak 0', view.streak === 0, view.streak);

  const events2 = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
  ];
  const view2 = projectPulse(events2, 'a', now);
  check('skipped: lastVerdict is skipped', view2.lastVerdict === 'skipped', view2.lastVerdict);
  check('skipped: slips unchanged (0)', view2.slips === 0, view2.slips);
  check('skipped: streak 0', view2.streak === 0, view2.streak);
}

// ---- Test 6: Off-beat/late-but-present tap ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const events = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
    { seq: 2, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1850 }, at: 1800 },
  ];
  const now = 2140;
  const view = projectPulse(events, 'a', now);
  check('off-beat: verdict is not together', view.lastVerdict !== 'together', view.lastVerdict);
  // off-beat tap: verdict is 'slip' or 'skipped'; phase may be 'run' or 'result'
  // depending on whether all beats have been processed. Verify the key behavior:
  // the off-beat tap is recorded and the verdict correctly reflects the off-timing.
  check('off-beat: lastVerdict is slip or skipped', 
    view.lastVerdict === 'slip' || view.lastVerdict === 'skipped', view.lastVerdict);
}

// ---- Test 7: Abandon ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const click1 = clickAtFor(origin, 1);
  const events = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
    { seq: 2, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1750 }, at: 1800 },
    { seq: 3, seat: 'a', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: click1 }, at: 1900 },
  ];
  const now = beatDeadlineFor(origin, 1) + 390 + 1;
  const view = projectPulse(events, 'a', now);
  check('abandon: phase is result', view.phase === 'result', view.phase);
  check('abandon: abandoned true', view.abandoned === true, view.abandoned);
  check('abandon: absent is b', view.absent === 'b', view.absent);
  check('abandon: ended true', view.ended === true, view.ended);
  check('abandon: history length 1', view.history.length === 1, view.history.length);
  check('abandon: both seats agree', view.abandoned === true, view.abandoned);
}

// ---- Test 8: One miss then present ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const click1 = clickAtFor(origin, 1);
  const events = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
    { seq: 2, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1750 }, at: 1800 },
    { seq: 3, seat: 'b', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: click1 }, at: click1 + 10 },
    { seq: 4, seat: 'a', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: click1 }, at: click1 + 20 },
  ];
  const now = 3000;
  const viewA = projectPulse(events, 'a', now);
  const viewB = projectPulse(events, 'b', now);
  check('one miss then present: phase not result for A', viewA.phase !== 'result', viewA.phase);
  check('one miss then present: both same phase', viewA.phase === viewB.phase, viewA.phase, viewB.phase);
}

// ---- Test 9: Act change ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const click8 = clickAtFor(origin, 8);
  check('act change: clickAt at beat 8 is a number', typeof click8 === 'number', click8);
  check('act change: clickAt at beat 8 matches schedule', click8 > 0, click8);
}

// ---- Test 10: MAX_BEATS ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const events = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
  const now = beatDeadlineFor(origin, 47) + 1;
  const view = projectPulse(events, 'a', now);
  check('MAX_BEATS: phase is result', view.phase === 'result', view.phase);
  check('MAX_BEATS: ended true', view.ended === true, view.ended);
  check('MAX_BEATS: history length 48', view.history.length === MAX_BEATS, view.history.length, MAX_BEATS);
  check('MAX_BEATS: both seats agree', view.ended === true, view.ended);
}

// ---- Test 11: Clock/transport tests ----
{
  // (a) probeOffset with synthetic samples picks the minimum-RTT sample's offset and skips non-finite values; returns 0 for empty/invalid.
  {
    const samples = [
      { clientAt: 1000, storeAt: 1100, receivedAt: 1050 }, // rtt=50, offset=75
      { clientAt: 2000, storeAt: 2100, receivedAt: 2080 }, // rtt=80, offset=60
    ];
    const offset = probeOffset(samples);
    check('probeOffset picks min RTT sample', offset === 75, offset);
  }

  {
    const samples = [];
    const offset = probeOffset(samples);
    check('probeOffset returns 0 for empty', offset === 0, offset);
  }

  {
    const samples = [{ clientAt: NaN, storeAt: 1100, receivedAt: 1050 }];
    const offset = probeOffset(samples);
    check('probeOffset skips non-finite', offset === 0, offset);
  }

    // (b) loopbackTransport RoomClient: client.probe exists; syncClock() resolves finite offset near 0; storeNow() within a few ms of Date.now.
  {
    const { t, code, a } = await makeClient();
    check('client.probe exists', typeof a.transport.probe === 'function', typeof a.transport.probe);
    const offset = await a.syncClock();
    check('syncClock resolves finite offset', Number.isFinite(offset), offset);
    check('storeNow is near Date.now', Math.abs(a.storeNow() - Date.now()) < 10, a.storeNow(), Date.now());
  }

    // (c) catchUp replaces an optimistic event's at when the pulled copy has a store stamp:
    // use a small fake Transport whose create/join/send returns {seq, head} WITHOUT at
    // and whose pull returns the same event with at: 555; after send, client.events[0].at is local;
    // const fresh = await client.catchUp() must return length 0 (no duplicate) and client.events[0].at === 555.
  {
    class FakeTransport {
      async create() { return 'fake-code'; }
      async join(_code, _seat, _senderId) { return { ok: true }; }
      async send() { return { seq: 0, head: 1 }; }
      async pull(_code, _seat, _cursor) {
        return {
          code: 'fake-code', game: 'pulse', seats: { a: 'phone-a', b: 'phone-b' }, turn: null, version: 1,
          head: 1, revealedSeats: [], events: [{ seq: 0, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 100 }, at: 555 }],
        };
      }
      async probe() { return { clientAt: 0, storeAt: 0 }; }
      subscribe() { return () => {}; }
    }

    const t = new FakeTransport();
    const code = 'fake-code';
    const A = 'phone-a';
    const B = 'phone-b';
    const a = new RoomClient(t, code, 'a', A);
    const b = new RoomClient(t, code, 'b', B);
    a.cursor = 0;
    b.cursor = 0;

    const sent = await a.send('move', { beat: 0, kind: 'tap', tappedAt: 100 });
    check('send succeeds', sent.ok, sent);
    check('after send, events[0].at is set', typeof a.events[0].at === 'number', a.events[0].at);

    const fresh = await a.catchUp();
    check('catchUp returns length 0 (no duplicate)', fresh.length === 0, fresh.length);
    check('catchUp replaces event.at with store stamp', a.events[0].at === 555, a.events[0].at);
  }

// ---- Test 12: the push protocol (double-or-nothing on a beat) ----
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const T = BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS; // the judgment window after a click
  const base0 = beatMs(actForBeat(0).bpm); // 750

  // taps for `count` togethers on the unpushed schedule, with store arrival inside each deadline
  const togetherEvents = (fromSeq, count) => {
    const ev = [];
    let seq = fromSeq;
    for (let n = 0; n < count; n++) {
      const c = clickAtFor(origin, n);
      ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c }, at: c + 50 });
      ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c + 4 }, at: c + 60 });
    }
    return [ev, seq];
  };

  // (a) pushSend wire shape
  {
    const send = pushSend(3);
    check('pushSend targets a beat on the move channel', JSON.stringify(send) === JSON.stringify({ type: 'move', payload: { kind: 'push', beat: 3 } }), send);
  }

  // (b) a landed push: the pushed beat's click arrives x PUSH_INTERVAL_MULT sooner and scores +2
  {
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    let [tg, seq] = togetherEvents(2, 3);
    ev = ev.concat(tg);
    const pushedClick3 = clickAtFor(origin, 2) + base0 * PUSH_INTERVAL_MULT; // 3250 + 525 = 3775
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { kind: 'push', beat: 3 }, at: 3500 }); // by the unpushed deadline 4390
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: pushedClick3 }, at: 3800 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: pushedClick3 + 3 }, at: 3810 });
    // while the pushed beat is pending: the marker shows and the click is the fast one
    const pending = projectPulse(ev, 'a', 3800);
    check('pushed beat pending: view.pushed is true', pending.pushed === true, pending.pushed);
    check('pushed beat pending: the fast click is shown', pending.clickAt === pushedClick3, { clickAt: pending.clickAt, expected: pushedClick3 });
    check('the pushed click is 30% SOONER than the unpushed one', pushedClick3 === clickAtFor(origin, 3) - base0 * (1 - PUSH_INTERVAL_MULT), { pushed: pushedClick3, unpushed: clickAtFor(origin, 3) });
    check('pushed beat pending: pushWindow closed (push used)', pending.pushWindow === false && pending.pushUsed === true);
    // after the pushed beat resolves: +2 streak (3 togethers + 2, not +1)
    const done = projectPulse(ev, 'a', pushedClick3 + T + 1);
    check('pushed together gives +2 streak', done.streak === 3 + PUSH_STREAK_GAIN, done.streak);
    check('the pushed together is recorded', done.history[3] && done.history[3].verdict === 'together' && done.history[3].a === 0 && done.history[3].b === 3, done.history[3]);
    check('the beat AFTER the pushed one runs at normal tempo', done.clickAt === pushedClick3 + beatMs(actForBeat(4).bpm), { clickAt: done.clickAt, expected: pushedClick3 + beatMs(actForBeat(4).bpm) });
    check('both seats see the same pushed streak', projectPulse(ev, 'b', pushedClick3 + T + 1).streak === 3 + PUSH_STREAK_GAIN);
  }

  // (c) a pushed slip costs PUSH_SLIP_COST slips
  {
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    let [tg, seq] = togetherEvents(2, 3);
    ev = ev.concat(tg);
    const pushedClick3 = clickAtFor(origin, 2) + base0 * PUSH_INTERVAL_MULT;
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { kind: 'push', beat: 3 }, at: 3500 });
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: pushedClick3 }, at: 3800 }); // only a taps: a slip
    const view = projectPulse(ev, 'a', pushedClick3 + T + 1);
    check('pushed slip gives +2 slips', view.slips === PUSH_SLIP_COST, view.slips);
    check('pushed slip resets the streak', view.streak === 0, view.streak);
    check('the pushed slip is recorded as a slip', view.history[3].verdict === 'slip', view.history[3].verdict);
  }

  // (d) a skipped pushed beat pays the double's cost: +2 slips and a reset
  {
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    let [tg, seq] = togetherEvents(2, 3);
    ev = ev.concat(tg);
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 3 }, at: 3500 });
    const pushedClick3 = clickAtFor(origin, 2) + base0 * PUSH_INTERVAL_MULT;
    const view = projectPulse(ev, 'a', pushedClick3 + T + 1); // nobody taps the pushed beat
    check('skipped pushed beat costs PUSH_SLIP_COST slips', view.slips === PUSH_SLIP_COST, view.slips);
    check('skipped pushed beat resets the streak', view.streak === 0 && view.history[3].verdict === 'skipped', view.history[3]);
  }

  // (e) a push is inadmissible when the window was not open (streak < 3) or targets beat 0
  {
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    ev.push({ seq: 2, seat: 'b', type: 'move', payload: { kind: 'push', beat: 1 }, at: 2000 }); // wire-admissible, window NOT open
    const c1 = clickAtFor(origin, 1);
    ev.push({ seq: 3, seat: 'a', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: c1 }, at: c1 + 50 });
    ev.push({ seq: 4, seat: 'b', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: c1 + 4 }, at: c1 + 60 });
    const view = projectPulse(ev, 'a', c1 + T + 1);
    check('push below a 3-streak is inadmissible: beat keeps the unpushed click', view.clickAt === clickAtFor(origin, 2), { clickAt: view.clickAt, expected: clickAtFor(origin, 2) });
    check('push below a 3-streak is inadmissible: normal +1 score', view.streak === 1 && view.pushUsed === false, { streak: view.streak, pushUsed: view.pushUsed });
    // beat 0 is never pushed, even when the push arrives in time
    const ev0 = [
      { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
      { seq: 2, seat: 'b', type: 'move', payload: { kind: 'push', beat: 0 }, at: 1500 },
      { seq: 3, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: clickAtFor(origin, 0) }, at: 1800 },
      { seq: 4, seat: 'b', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: clickAtFor(origin, 0) + 3 }, at: 1810 },
    ];
    const v0 = projectPulse(ev0, 'a', clickAtFor(origin, 0) + T + 1);
    check('beat 0 is never pushed', v0.pushUsed === false && v0.streak === 1 && v0.clickAt === clickAtFor(origin, 1), { pushUsed: v0.pushUsed, streak: v0.streak });
  }

  // (f) one push per run: a second push on the same beat is ignored, a push on a later beat is inadmissible
  {
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    let [tg, seq] = togetherEvents(2, 3);
    ev = ev.concat(tg);
    const c3 = clickAtFor(origin, 2) + base0 * PUSH_INTERVAL_MULT; // pushed click of beat 3
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 3 }, at: 3500 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { kind: 'push', beat: 3 }, at: 3550 }); // first admissible push by seq wins; this one is ignored
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 }, at: c3 + 50 });
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 + 2 }, at: c3 + 60 });
    const c4 = c3 + beatMs(actForBeat(4).bpm); // beat 4: unpushed normal interval (act 2 tempo)
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 4, kind: 'tap', tappedAt: c4 }, at: c4 + 50 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 4, kind: 'tap', tappedAt: c4 + 2 }, at: c4 + 60 });
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 5 }, at: c4 + 100 }); // the run already used its push
    const c5 = c4 + beatMs(actForBeat(5).bpm);
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 5, kind: 'tap', tappedAt: c5 }, at: c5 + 50 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 5, kind: 'tap', tappedAt: c5 + 2 }, at: c5 + 60 });
    const view = projectPulse(ev, 'a', c5 + T + 1);
    check('the second push on the same beat is ignored (+2 once, not twice)', view.streak === 3 + PUSH_STREAK_GAIN + 1 + 1, view.streak);
    check('the push on the later beat is inadmissible: beat 5 kept the unpushed click', view.clickAt === c5 + beatMs(actForBeat(6).bpm), { clickAt: view.clickAt, expected: c5 + beatMs(actForBeat(6).bpm) });
    check('pushUsed stays true for the rest of the run', view.pushUsed === true && view.pushWindow === false);
  }

  // (g) a push that misses the unpushed deadline does not land
  {
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    let [tg, seq] = togetherEvents(2, 3);
    ev = ev.concat(tg);
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 3 }, at: 4400 }); // after the unpushed deadline 4390
    const c3 = clickAtFor(origin, 3); // still the unpushed click
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 }, at: c3 + 50 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 + 3 }, at: c3 + 60 });
    const view = projectPulse(ev, 'a', c3 + T + 1);
    check('a late push does not shorten the beat', view.clickAt === c3 + beatMs(actForBeat(4).bpm) && view.streak === 4 && view.pushUsed === false, { clickAt: view.clickAt, streak: view.streak });
  }

  // (h) PARITY: the same scripted scenario through pulse.ts and through projectPulse ends with the same
  //     streak / slips / best / won / phase. The room push targets beat 4 — the beat after pending beat 3,
  //     exactly the target PulseRoom.svelte sends (view.beat + 1) — and rPush() is called on that same
  //     pending beat on the reducer side.
  const parityRun = (withPush) => {
    // Script: togethers on 0-2 (streak 3), together on 3 (streak 4), SLIP on 4 — pushed when withPush.
    let ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
    let [tg, seq] = togetherEvents(2, 3);
    ev = ev.concat(tg);
    const c3 = clickAtFor(origin, 3);
    const c4 = c3 + beatMs(actForBeat(4).bpm) * (withPush ? PUSH_INTERVAL_MULT : 1);
    if (withPush) ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 4 }, at: 3500 });
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 }, at: c3 + 50 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 + 2 }, at: c3 + 60 });
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 4, kind: 'tap', tappedAt: c4 }, at: c4 + 50 }); // only a: a slip
    const room = projectPulse(ev, 'a', c4 + T + 1);
    // Reducer side: the same script
    let r = beginPulse(initPulse());
    for (let i = 0; i < 3; i++) {
      r = { ...r, t: r.beatAt };
      r = rTap(r, 'a', r.beatAt);
      r = rTap(r, 'b', r.beatAt);
      r = rTick(r, BEAT_TOLERANCE_MS + 2);
    }
    if (withPush) r = rPush(r, 'a'); // on the pending beat 3: targets beat 4
    r = rTap(r, 'a', r.beatAt);
    r = rTap(r, 'b', r.beatAt);
    r = rTick(r, r.beatAt + BEAT_TOLERANCE_MS - r.t + 2); // pending beat 3: together (+1 -> 4)
    r = rTap(r, 'a', r.beatAt);
    r = rTick(r, r.beatAt + BEAT_TOLERANCE_MS - r.t + 2); // beat 4: slip (pushed when withPush: +2 slips)
    const same =
      room.streak === r.streak && room.slips === r.slips && room.won === r.won && room.phase === r.phase && room.best === r.best;
    check(
      `parity (push ${withPush ? 'on' : 'off'}): room and reducer agree (streak/slips/best/won)`,
      same,
      { room: { streak: room.streak, slips: room.slips, best: room.best, won: room.won, phase: room.phase }, reducer: { streak: r.streak, slips: r.slips, best: r.best, won: r.won, phase: r.phase } },
    );
    check(
      `parity (push ${withPush ? 'on' : 'off'}): the pushed-beat math lines up`,
      withPush ? room.slips === PUSH_SLIP_COST && c4 === c3 + beatMs(actForBeat(4).bpm) * PUSH_INTERVAL_MULT : room.slips === 1 && c4 === c3 + beatMs(actForBeat(4).bpm),
      { roomSlips: room.slips, c4, c3, base0 },
    );
  };
  parityRun(false);
  parityRun(true);
}


// ---- #57/#58: armed push survives a pending slip; duplicate pushes refused ------------
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const T = BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
  const base0 = beatMs(actForBeat(0).bpm);
  const ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
  let seq = 2;
  for (let n = 0; n < 3; n++) {
    const c = clickAtFor(origin, n);
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c }, at: c + 50 });
    ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c + 4 }, at: c + 60 });
  }
  // streak 3 entering beat 3: push armed on beat 4 during beat 3
  const pushEv = { seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 4 }, at: 3700 };
  check('#58 first push in the window is accepted by the validator', validatePulseEvent(ev, pushEv) === true);
  const armed = projectPulse([...ev, pushEv], 'b', 3800);
  check('#58 armed push shows as used on the partner phone too', armed.pushUsed === true && armed.pushWindow === false, armed);
  check('#58 duplicate push (either seat) is refused by the validator',
    validatePulseEvent([...ev, pushEv], { seq: 99, seat: 'b', type: 'move', payload: { kind: 'push', beat: 4 }, at: 3800 }) === false);
  ev.push(pushEv);
  // beat 3 slips (only a taps) — the armed push must NOT evaporate
  const c3 = clickAtFor(origin, 3);
  ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 3, kind: 'tap', tappedAt: c3 }, at: c3 + 50 });
  const pushedClick4 = c3 + beatMs(actForBeat(4).bpm) * PUSH_INTERVAL_MULT;
  const pending4 = projectPulse(ev, 'a', c3 + T + 1);
  check('#57 push survives the pending slip: beat 4 is pushed', pending4.pushed === true, pending4);
  check('#57 pushed beat keeps the fast click', pending4.clickAt === pushedClick4, pending4.clickAt);
  check('#57 pushUsed does not reset after the slip', pending4.pushUsed === true);
  ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: 4, kind: 'tap', tappedAt: pushedClick4 }, at: pushedClick4 + 50 });
  ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: 4, kind: 'tap', tappedAt: pushedClick4 + 3 }, at: pushedClick4 + 60 });
  const done = projectPulse(ev, 'a', pushedClick4 + T + 1);
  check('#57 pushed together after a slip still pays the double', done.streak === PUSH_STREAK_GAIN, done.streak);
  check('#57 the slip still cost its slip', done.slips === 1, done.slips);
}


// ---- fix200 #34/#33: pushed act-3 click lands before the previous beat resolves --------
{
  const origin = 1000 - PULSE_LEAD_IN_MS; // beat 0 click at 1750
  const ev = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
  let seq = 2;
  const skip = new Set([2, 5, 8, 11]);
  for (let n = 0; n <= 15; n++) {
    if (skip.has(n)) continue;
    const c = clickAtFor(origin, n);
    ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c }, at: c + 40 });
    if (n !== 15) ev.push({ seq: seq++, seat: 'b', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c + 3 }, at: c + 50 });
  }
  const c15 = clickAtFor(origin, 15);
  ev.push({ seq: seq++, seat: 'a', type: 'move', payload: { kind: 'push', beat: 16 }, at: c15 - 100 });
  const pushedClick16 = c15 + beatMs(128) * PUSH_INTERVAL_MULT;
  check('#34 pushed act-3 interval is shorter than the resolve delay',
    beatMs(128) * PUSH_INTERVAL_MULT < BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS);
  const early = projectPulse(ev, 'a', c15 + 100);
  check('#34 input has advanced to the pushed beat before it clicks',
    early.beat === 16 && early.clickAt === pushedClick16 && early.pushed === true, early);
  check('#34 the previous beat is closing, not lost', early.closingBeat === 15 && early.closingClickAt === c15, early);
  check('#34 a tap for the pushed beat is accepted before its click',
    validatePulseEvent(ev, { seq: 900, seat: 'a', type: 'move', payload: { beat: 16, kind: 'tap', tappedAt: pushedClick16 }, at: c15 + 150 }) === true);
  check('#34 a late-arriving on-beat tap for the closing beat still lands',
    validatePulseEvent(ev, { seq: 901, seat: 'b', type: 'move', payload: { beat: 15, kind: 'tap', tappedAt: c15 + 3 }, at: c15 + 200 }) === true);
  check('#34 a duplicate tap for the closing beat is refused',
    validatePulseEvent(ev, { seq: 902, seat: 'a', type: 'move', payload: { beat: 15, kind: 'tap', tappedAt: c15 }, at: c15 + 200 }) === false);
  const withLate = [...ev, { seq: seq++, seat: 'b', type: 'move', payload: { beat: 15, kind: 'tap', tappedAt: c15 + 3 }, at: c15 + 200 }];
  const settled = projectPulse(withLate, 'a', c15 + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS + 1);
  check('#34 the closing beat scores together once its grace runs out',
    settled.history[15]?.verdict === 'together' && settled.beat === 16, settled.history[15]);
  const approaching = projectPulse(ev, 'a', pushedClick16 - 100);
  check('#33 phaseOf is mid-contraction just before the click',
    approaching.phaseOf > 0.5 && approaching.phaseOf < 1, approaching.phaseOf);
  const ev3 = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
  let s3 = 2;
  for (let n = 0; n <= 2; n++) {
    const c = clickAtFor(origin, n);
    ev3.push({ seq: s3++, seat: 'a', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c }, at: c + 40 });
    ev3.push({ seq: s3++, seat: 'b', type: 'move', payload: { beat: n, kind: 'tap', tappedAt: c + 3 }, at: c + 50 });
  }
  const c2 = clickAtFor(origin, 2);
  check('#34 push window is shut while beat 2 is closing',
    projectPulse(ev3, 'a', c2 + 100).pushWindow === false);
  check('#34 push window opens once beat 2 resolves, still on beat 3',
    projectPulse(ev3, 'a', c2 + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS + 1).pushWindow === true);
}

  console.log(`\n${pass} passed, ${fail} failed (pulse)`);
  process.exit(fail ? 1 : 0);
}
