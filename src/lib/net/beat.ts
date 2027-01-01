/**
 * The clock two phones agree on.
 *
 * Realtime games (Cascade, Pulse) fail differently from the async ones: a missed beat is not a late move, it is a
 * lost beat. Two phones' `Date.now()` differ by seconds, so scheduling from the local clock would drift apart exactly
 * where the game is decided.
 *
 * The fix is not a new protocol — the store already stamps every event with its own `at`. A round's origin is the
 * earliest stamp in that round, which both phones receive as data. So:
 *
 *   origin      = min(at) over the round's events      (same number on both phones, by construction)
 *   scheduled   = origin + n * interval                (both phones compute the same instant)
 *
 * This module is the mechanism only. Whether a round ABANDONS on silence or PAUSES is a product rule
 * (`docs/realtime-games.md`) and is deliberately not decided here — `silenceMs()` reports, it does not judge.
 *
 * Pure: no DOM, no clock of its own, no transport.
 */
import type { RoomEvent } from './room';

/** Every event the room accepted carries `at`, stamped by the store. */
export interface TimedEvent extends RoomEvent {
  at: number;
}

/**
 * The origin of a round: the earliest store stamp among its events.
 *
 * `roundOf` extracts the round index from an opaque payload, because payloads belong to the games. Returns null when
 * the round has no events yet — a round with no origin has not started, and pretending it has (e.g. falling back to
 * `Date.now()`) is how two phones end up a second apart.
 */
export function roundOrigin(
  events: TimedEvent[],
  round: number,
  roundOf: (e: TimedEvent) => number | null,
): number | null {
  let origin: number | null = null;
  for (const e of events) {
    if (roundOf(e) !== round) continue;
    if (!Number.isFinite(e.at)) continue;
    if (origin === null || e.at < origin) origin = e.at;
  }
  return origin;
}

/**
 * When beat `n` of a round lands, as a timestamp both phones can compute.
 *
 * Offsets are from the origin, never from "now": a phone that joins late still schedules the same instants, so a
 * reconnecting player can tell whether a beat has already passed instead of guessing.
 */
export function beatAt(origin: number, n: number, intervalMs: number): number {
  return origin + n * Math.max(1, intervalMs);
}

/** Which beat is live at a given instant. Negative means the round has not started. */
export function beatIndex(origin: number, now: number, intervalMs: number): number {
  return Math.floor((now - origin) / Math.max(1, intervalMs));
}

/**
 * How far into the current beat we are, 0..1. A beat that is 0.98 through is about to end — the difference between a
 * player who can still act and one who cannot.
 */
export function beatProgress(origin: number, now: number, intervalMs: number): number {
  const span = Math.max(1, intervalMs);
  const into = (now - origin) % span;
  return into / span;
}

/**
 * Silence since the last event of a round, in ms, plus how many beats that silence spans.
 *
 * Reports only. `stale` is deliberately a plain threshold the caller passes in: the product rule decides whether
 * silence abandons a round or pauses it, and this function must not smuggle that choice in.
 */
export function silenceMs(
  events: TimedEvent[],
  round: number,
  now: number,
  roundOf: (e: TimedEvent) => number | null,
): number {
  let last: number | null = null;
  for (const e of events) {
    if (roundOf(e) !== round) continue;
    if (!Number.isFinite(e.at)) continue;
    if (last === null || e.at > last) last = e.at;
  }
  if (last === null) return 0;
  return Math.max(0, now - last);
}

/**
 * The number of beats a silence spans, given the interval. Separate from `silenceMs` so the caller can decide what to
 * do with it — a two-beat silence and a twenty-beat silence are the same fact with different remedies.
 */
export function beatsOfSilence(ms: number, intervalMs: number): number {
  return Math.floor(ms / Math.max(1, intervalMs));
}

/**
 * LATENCY IS PART OF THE SCORE, and that is the realtime problem nobody has solved yet.
 *
 * A tap is stamped by the STORE when it arrives, not by the hand that made it. So a player on a slower leg of wifi is
 * scored against the store's receipt time, and the game quietly measures the network instead of the pair. Two players
 * two meters apart on the same router can differ by 40-80 ms; a rhythm game whose tolerance is 120 ms is then decided
 * partly by the router.
 *
 * The fix is an offset, measured once per session, so a phone can report *store-clock* time for a tap it timed locally:
 *
 *   send at localSend  ->  store answers with its own stamp at storeAt
 *   offset ≈ storeAt - localSend        (one-way guess; the error is the network leg)
 *
 * A round-trip probe does better — it bounds the error by the two legs separately — but it needs the store to echo a
 * client timestamp, which the protocol does not carry yet. Until it does, this function is honest about being a
 * one-way estimate and callers should treat ±RTT/2 as the error band.
 */
export function clockOffset(localSendAt: number, storeAt: number): number {
  if (!Number.isFinite(localSendAt) || !Number.isFinite(storeAt)) return 0;
  return storeAt - localSendAt;
}

/** Local time expressed in the store's clock, so a tap can be compared with a beat origin. */
export function toStoreClock(localAt: number, offset: number): number {
  return localAt + offset;
}

/**
 * Whether a tap landed on a beat, given the tolerance both players agreed to.
 *
 * Returns the signed distance in ms (negative = early) and whether it counts. Reporting the distance rather than a
 * boolean is deliberate: "you were 30 ms early" is feedback a couple can act on, and it is the only way to tell a
 * mis-timed pair from a broken connection.
 */
export function judgeTap(localAt: number, origin: number, n: number, intervalMs: number, offset: number, toleranceMs: number):
  { deltaMs: number; landed: boolean } {
  const at = toStoreClock(localAt, offset);
  const deltaMs = at - beatAt(origin, n, intervalMs);
  return { deltaMs, landed: Math.abs(deltaMs) <= Math.max(0, toleranceMs) };
}

/** A note the realtime games must show: the tolerance must exceed the measured clock error, or the game is a network test. */
export function toleranceIsFair(toleranceMs: number, measuredErrorMs: number): boolean {
  return toleranceMs > measuredErrorMs * 2;
}

/**
 * One clock probe sample: when the phone sent, when the store stamped its reply, and when the phone heard back.
 */
export interface ClockSample {
  clientAt: number;
  storeAt: number;
  receivedAt: number;
}

/**
 * Pick the best clock offset from several round-trip probe samples.
 *
 * A probe replies with the store's clock at the instant it answered, echoing the client's local send time.
 * Assuming the request and the reply legs take the same time, the store stamped at the midpoint of the
 * round trip, so `offset = storeAt - (clientAt + receivedAt) / 2`. The shortest round trip bounds the
 * error tightest, so that sample wins. No usable sample means zero offset.
 */
export function probeOffset(samples: ClockSample[]): number {
  const usable: { rtt: number; offset: number }[] = [];
  for (const s of samples) {
    if (!Number.isFinite(s.clientAt) || !Number.isFinite(s.storeAt) || !Number.isFinite(s.receivedAt)) continue;
    const rtt = s.receivedAt - s.clientAt;
    // A reply received before it was sent (clock step / crafted sample)
    // clamped to rtt 0 and WON, installing a wild offset (998049ms seen).
    // A multi-second round trip bounds nothing either.
    if (rtt < 0 || rtt > 30_000) continue;
    usable.push({ rtt, offset: s.storeAt - (s.clientAt + s.receivedAt) / 2 });
  }
  if (!usable.length) return 0;
  // One wild sample with the tightest rtt used to beat consistent ones.
  // With 3+ samples, only offsets near the median may win.
  let pool = usable;
  if (usable.length >= 3) {
    const sorted = [...usable].sort((a, b) => a.offset - b.offset);
    const median = sorted[Math.floor(sorted.length / 2)].offset;
    const near = usable.filter((u) => Math.abs(u.offset - median) <= 1000);
    if (near.length) pool = near;
  }
  return pool.reduce((best, u) => (u.rtt < best.rtt ? u : best)).offset;
}
