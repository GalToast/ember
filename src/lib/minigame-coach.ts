/* eslint-env es2022 */
/** One-time per-game coach lines (first intro only, persisted per game). */
export const COACH_LINES = {
  stack: 'Tap every beat together — one thumb alone drops the tower',
  trade: 'Rank prompts in order, then agree on one within 60 seconds',
  life: 'Choose secret objectives and share decisions to build a shared life',
  signal: 'Set three dials, then pass the phone to guess their meaning',
  hotcold: 'Hide a spot, then search by warmth to find it',
  cascade: 'Tap the same choice to grow the chain — split to lose a thread',
  minddraw: 'Draw a shape, then copy it without seeing — use warmth to guide you',
  'compliment-rally': 'Write a compliment, call the rating, pass — reading them right earns a bonus',
  'the-read': 'One answers in private, one bets and guesses — save the ×4 chip for what you are sure of',
} as const;

export type CoachLineKey = keyof typeof COACH_LINES;

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const keyFor = (gameId: CoachLineKey) => `ember.coach.${gameId}.v1`;

/** Return the coach line once (marking it shown); null on repeat visits. Never throws. */
export function getCoachLine(gameId: string): string | null {
  const line = COACH_LINES[gameId as CoachLineKey];
  if (!line) return null;
  const ls = storage();
  if (!ls) return line;
  try {
    const key = keyFor(gameId as CoachLineKey);
    if (ls.getItem(key)) return null;
    ls.setItem(key, '1');
  } catch {
    /* private mode / blocked storage: show the line without persisting */
  }
  return line;
}

/** Whether the one-time coach line for this game has already been shown. */
export function hasCoachLine(gameId: string): boolean {
  const ls = storage();
  if (!ls) return false;
  try {
    return ls.getItem(keyFor(gameId as CoachLineKey)) === '1';
  } catch {
    return false;
  }
}
