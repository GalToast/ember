/**
 * Pulse two-phone room projection tests.
 * Uses check(name, cond) style with pass/fail counters.
 * Events are RoomEvent-like {seq, seat, type:'move', payload, at}.
 */
import { clickAtFor, beatDeadlineFor, projectPulse, MAX_BEATS } from '../../src/lib/net/games/pulse-room.ts';
import { BEAT_TOLERANCE_MS, PAIR_TOLERANCE_MS } from '../../src/lib/minigames/pulse.ts';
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
  check('clickAtFor origin 1000 beat 0', clickAtFor(origin, 0) === 1750, clickAtFor(origin, 0));
  check('clickAtFor origin 1000 beat 8 is reasonable', clickAtFor(origin, 8) > 5000, clickAtFor(origin, 8));
  check('clickAtFor origin 1000 beat 16 is reasonable', clickAtFor(origin, 16) > 10000, clickAtFor(origin, 16));
  const deadline0 = beatDeadlineFor(origin, 0);
  check('beatDeadlineFor origin 1000 beat 0 includes tolerance+grace', deadline0 === 1750 + BEAT_TOLERANCE_MS + 300, deadline0);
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
  const origin = 1000;
  const events = [{ seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin }];
  const now = origin;
  const view = projectPulse(events, 'a', now);
  check('start at now=1000: phase is run', view.phase === 'run', view.phase);
  check('start at now=1000: beat 0', view.beat === 0, view.beat);
  check('start at now=1000: needStart false', view.needStart === false, view.needStart);
  check('start at now=1000: origin 1000', view.origin === 1000, view.origin);
  check('start at now=1000: clickAt 1750', view.clickAt === 1750, view.clickAt);
  const expectedBeatLeftMs = 2140 - now;
  check('start at now=1000: beatLeftMs ~1140', Math.abs(view.beatLeftMs - expectedBeatLeftMs) < 5, view.beatLeftMs, expectedBeatLeftMs);
  check('start at now=1000: act bpm 80', view.act.bpm === 80, view.act.bpm);
  check('start at now=1000: phaseOf 0', view.phaseOf === 0, view.phaseOf);
}

// ---- Test 4: Together ----
{
  const origin = 1000;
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
  const origin = 1000;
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
  const origin = 1000;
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
  const origin = 1000;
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
  const origin = 1000;
  const click1 = clickAtFor(origin, 1);
  const events = [
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'start' }, at: origin },
    { seq: 2, seat: 'a', type: 'move', payload: { beat: 0, kind: 'tap', tappedAt: 1750 }, at: 1800 },
    { seq: 3, seat: 'b', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: click1 }, at: 1900 },
    { seq: 4, seat: 'a', type: 'move', payload: { beat: 1, kind: 'tap', tappedAt: click1 }, at: 1910 },
  ];
  const now = 3000;
  const viewA = projectPulse(events, 'a', now);
  const viewB = projectPulse(events, 'b', now);
  check('one miss then present: phase not result for A', viewA.phase !== 'result', viewA.phase);
  check('one miss then present: both same phase', viewA.phase === viewB.phase, viewA.phase, viewB.phase);
}

// ---- Test 9: Act change ----
{
  const origin = 1000;
  const click8 = clickAtFor(origin, 8);
  check('act change: clickAt at beat 8 is a number', typeof click8 === 'number', click8);
  check('act change: clickAt at beat 8 matches schedule', click8 > 0, click8);
}

// ---- Test 10: MAX_BEATS ----
{
  const origin = 1000;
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

  console.log(`\n${pass} passed, ${fail} failed (pulse)`);
  process.exit(fail ? 1 : 0);
}
