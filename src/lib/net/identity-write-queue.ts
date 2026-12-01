/**
 * One record, one writer at a time.
 *
 * Twice this repo shipped the same bug: two read-modify-writes against a caller's snapshot, last one wins, and the
 * field someone else just set is gone. First in SignalRoom (turn written, then the cursor block wrote back a snapshot
 * taken before it), then again in the home screen's turn sync (bb0d7c8 — "it was a lost update, not a logic bug").
 *
 * The components fixed their own pairs. That is not a fix for the class: a `refresh()` firing from both the SSE
 * listener and the window focus can still interleave two writes in any component written next week. So the ordering
 * lives here, where the invariant is "writes happen one at a time, each computed from the CURRENT record", and callers
 * only describe what they want changed.
 *
 * This module imports nothing, so the queue itself is provable in a unit test without dragging in the transport.
 */
import type { Identity } from './identity';

export type IdentityMutation = (current: Identity) => Identity;

export interface IdentityWriteQueueDeps {
  /** Read the freshest identity (from the in-memory cache when warm). */
  read: () => Promise<Identity>;
  /** Persist a new identity. Throwing here must not break later writes. */
  write: (next: Identity) => Promise<void>;
  /** Publish the new identity to whatever cache `read` consults. */
  setCache: (next: Identity) => void;
}

/**
 * Returns `mutate`, a function that applies a pure change to the latest identity, serialised against every other call.
 *
 * Two guarantees:
 *   1. writes run one at a time, in call order — no interleaved read-modify-write;
 *   2. each write sees the record as left by the previous one, so a caller holding a stale snapshot cannot resurrect
 *      a field somebody else just changed.
 *
 * Returning the same object means "nothing changed" and is not persisted.
 */
export function createIdentityWriteQueue(deps: IdentityWriteQueueDeps): (mutate: IdentityMutation) => Promise<Identity> {
  let chain: Promise<unknown> = Promise.resolve();

  return function mutate(mutation: IdentityMutation): Promise<Identity> {
    const apply = async (): Promise<Identity> => {
      const current = await deps.read();
      const next = mutation(current);
      if (next === current) return current;
      await deps.write(next);
      deps.setCache(next);
      return next;
    };
    // The chain orders writes; it does not belong to them. A failed write must not block the next one.
    const run = chain.then(apply, apply);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}
