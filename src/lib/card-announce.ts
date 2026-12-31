/**
 * Card-deal announcement text (fix300 #59). Type+heat alone repeats verbatim
 * on consecutive same-kind deals and a live region never re-announces
 * identical text, so turn + soften state ride along (turn alternates on a
 * normal deal); App also clears-then-sets the region for identical repeats.
 */
export function cardAnnounceText(
  card: { type: string; level: number }, soft: boolean, backUp: boolean,
  turn: 'a' | 'b', names: { a: string; b: string },
): string {
  const n = names[turn], who = n ? `${n}’s turn.` : turn === 'a' ? 'Your turn.' : 'Their turn.';
  const kind = card.type === 'ice' ? 'warm-up' : card.type;
  if (soft || backUp) return `${soft ? 'Softer' : 'Full card'}. ${kind} card, heat ${card.level}/10. ${who}`;
  return `New ${kind} card. Heat ${card.level}/10. ${who}`;
}
