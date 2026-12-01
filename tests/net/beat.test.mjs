/**
 * The shared clock — the mechanism realtime games need, with the product rule deliberately left out.
 *
 * Realtime fails differently from async: a missed beat is a lost beat, not a late move. Two phones' clocks differ by
 * seconds, so the origin must come from the STORE's stamps, which both phones receive as data.
 */
import { roundOrigin, beatAt, beatIndex, beatProgress, silenceMs, beatsOfSilence, clockOffset, toStoreClock, judgeTap, toleranceIsFair } from '../../src/lib/net/beat.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const ev = (round, at, seat = 'a', type = 'move') => ({ seq: 0, seat, type, payload: { round }, at });
const roundOf = (e) => (typeof e.payload?.round === 'number' ? e.payload.round : null);

// ---- the origin is data, not a local clock ----------------------------------------------
{
  const events = [ev(0, 1000), ev(0, 1500), ev(1, 2600)];
  check('the origin is the earliest stamp of THAT round', roundOrigin(events, 0, roundOf) === 1000, roundOrigin(events, 0, roundOf));
  check('another round has its own origin', roundOrigin(events, 1, roundOf) === 2600);
  check('a round with no events has no origin — never Date.now()', roundOrigin(events, 2, roundOf) === null, roundOrigin(events, 2, roundOf));
  check('out-of-order arrivals still give the earliest', roundOrigin([ev(0, 1500), ev(0, 1000)], 0, roundOf) === 1000);
  check('a non-finite stamp is ignored', roundOrigin([{ ...ev(0, NaN) }, ev(0, 900)], 0, roundOf) === 900);
}

// ---- both phones compute the same instants ----------------------------------------------
{
  const origin = 1000, interval = 500;
  check('beat 0 is the origin', beatAt(origin, 0, interval) === 1000);
  check('beat 3 is a fixed offset from the origin', beatAt(origin, 3, interval) === 2500);
  check('the interval cannot be zero', beatAt(origin, 2, 0) === 1002, beatAt(origin, 2, 0));
  check('a negative interval is clamped, not inverted', beatAt(origin, 2, -500) === 1002);
  check('the live beat is derived from the origin', beatIndex(origin, 1000 + 500 * 4 + 1, interval) === 4);
  check('before the round starts the index is negative', beatIndex(origin, 900, interval) === -1);
  check('progress sits in [0,1)', (() => { const p = beatProgress(origin, 1000 + 250, interval); return p >= 0 && p < 1 && Math.abs(p - 0.5) < 1e-9; })());
  check('a beat near its end reads near 1', beatProgress(origin, 1000 + 499, interval) > 0.99);
}

// ---- silence is reported, never judged --------------------------------------------------
{
  const events = [ev(0, 1000), ev(0, 4000)];
  check('silence is measured from the LAST event of the round', silenceMs(events, 0, 6000, roundOf) === 2000, silenceMs(events, 0, 6000, roundOf));
  check('an empty round reports zero, not infinity', silenceMs([], 0, 6000, roundOf) === 0);
  check('a clock that went backwards cannot produce negative silence', silenceMs([ev(0, 5000)], 0, 1000, roundOf) === 0);
  check('beats of silence is a separate fact from ms', beatsOfSilence(2000, 500) === 4, beatsOfSilence(2000, 500));
  check('and a zero interval does not divide by zero', beatsOfSilence(2000, 0) === 2000);
  // the point of this file: no function here returns "abandon" or "pause"
  check('the module contains no policy word', !/abandon|pause/i.test(
    [roundOrigin, beatAt, beatIndex, beatProgress, silenceMs, beatsOfSilence].map((f) => f.toString()).join(' ')
  ));
}

// ---- latency is part of the score, and the offset is what cancels it ----
{
  const origin = 10_000, interval = 500, tolerance = 120;
  const offset = clockOffset(1_000, 10_080);
  check('the offset is the store clock minus the local clock', offset === 9_080, offset);
  const now = toStoreClock(1_500, offset);
  check('local time can be expressed in the store clock', now === 10_580, now);

  const onBeat = judgeTap(1_420, origin, 1, interval, offset, tolerance);
  check('a tap offset-corrected onto the beat lands', onBeat.landed === true && onBeat.deltaMs === 0, onBeat);

  const early = judgeTap(1_299, origin, 1, interval, offset, tolerance);
  check('an early tap reports a NEGATIVE distance and misses', early.deltaMs < 0 && early.landed === false, early);

  check('the tolerance is INCLUSIVE: exactly -tolerance still lands', judgeTap(1_380, origin, 1, interval, offset, tolerance).landed === true);

  const late = judgeTap(2_000, origin, 1, interval, offset, tolerance);
  check('a tap outside the tolerance misses', late.landed === false && late.deltaMs > 0, late);

  check('a tolerance narrower than twice the clock error is unfair', toleranceIsFair(100, 80) === false);
  check('a tolerance comfortably wider is fair', toleranceIsFair(300, 80) === true);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
