/**
 * Payoff forfeit claims, shared by the async room games (Signal, Trade,
 * Hot & Cold).
 *
 * Each of those games has a payoff step only one seat can perform — reveal
 * the target, publish the pick, answer/end the round — and that seat is the
 * one who already knows how the round came out. Withholding it used to stall
 * the room forever: no timeout, no forfeit, the partner validator-blocked.
 *
 * The claim: once the payoff has been owed for PAYOFF_CLAIM_AFTER_MS (from
 * the store stamp of the event that made it due), the WAITING seat may claim
 * the forfeit. The round then resolves on terms that make withholding
 * strictly worse than paying off (each game defines its own), so a seat
 * that simply went away for a day loses the round instead of freezing it.
 * The store validator enforces seat + timing from event stamps; the
 * projection exposes `canClaimForfeit` so the surface can offer the button
 * only once it would be accepted.
 */
import type { GameEventType } from '../room.ts';

/** How long a payoff may be withheld before the waiting seat can claim it. */
export const PAYOFF_CLAIM_AFTER_MS = 24 * 60 * 60 * 1000;

export interface PayoffClaimSend {
  type: GameEventType;
  payload: unknown;
}

/** The claim event. Trade also publishes the claimer's pick (see trade-room). */
export function claimForfeitSend(roundIndex: number, extra: Record<string, unknown> = {}): PayoffClaimSend {
  return { type: 'move', payload: { round: roundIndex, forfeit: true, ...extra } };
}

/** True when a payoff due at `dueAt` has been withheld past the claim window. */
export function claimDue(dueAt: number | null | undefined, now: number): boolean {
  return typeof dueAt === 'number' && Number.isFinite(dueAt) && now >= dueAt + PAYOFF_CLAIM_AFTER_MS;
}

/** Mid-game restart needs both seats (fix300 #96): one proposes, the
 * partner's reset consents. Finished games reset unilaterally (Again). */
export function resetProposeSend(): PayoffClaimSend {
  return { type: 'move', payload: { kind: 'reset-propose' } };
}

/** Has the partner proposed a restart with no game move since? */
export function partnerResetProposed(
  events: readonly { seat: string; type: string; payload: unknown }[],
  seat: 'a' | 'b',
): boolean {
  const other = seat === 'a' ? 'b' : 'a';
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'reset') return false;
    const p = e.payload as { kind?: unknown } | null;
    if (e.type === 'move' && p && typeof p === 'object' && p.kind === 'reset-propose') {
      if (e.seat === other) return true;
      continue;
    }
    return false;
  }
  return false;
}
