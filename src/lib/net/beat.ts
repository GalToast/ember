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
