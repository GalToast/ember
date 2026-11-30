/**
 * Ember closeness / teamwork / togetherness game suite — plain TypeScript, rune-free.
 * Importable by `node --experimental-strip-types`. All logic is pure; no $state/$derived.
 *
 * SINGLE SOURCE OF TRUTH: content/games.json.
 *
 * The registry below is DERIVED from that file at import time. It used to be a SECOND
 * hand-maintained copy of the same twelve games with different field names
 * (`introLine`/`warmLine` against the JSON's `intro`/`warm`) — which is exactly how a
 * game ends up with one name in the hub and a different warm line on the close screen.
 * One roster, one file, one set of names.
 *
 * The only hand-maintained thing left is GAME_IDS: the app's vocabulary of game ids.
 * It is checked against the JSON on import, so a content edit that the code has not
 * heard about fails loudly (in CI via lint-games) instead of drifting.
 */

import type { Turn } from './machine';
import gamesJson from '../../content/games.json' with { type: 'json' };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The app's vocabulary of game ids. Must cover every id in content/games.json. */
export const GAME_IDS = [
  'life',
  'trade',
  'signal',
  'blind-draw',
  'cascade',
  'hold-thought',
  'mirror',
  'compliment-rally',
  'one-thing',
  'yes-and',
  'blind-build',
  'hot-cold',
  'in-sync',
  'slow-dance',
  'hand-stack',
  'whisper',
  'anchor',
] as const;

/** Game identifier — must match an entry in content/games.json. */
export type GameId = (typeof GAME_IDS)[number];

/** Which beat of the game the screen is on. Each game only uses the stages it needs. */
export type CloserStage =
  | 'intro' // framing line + "Begin" (and for touch games, the comfort pick)
  | 'run' // the mechanic is live (timer/beat running)
  | 'reveal' // post-mechanic payoff
  | 'close'; // the warm peak-end line + the way back

/** Ephemeral per-round state. NOT persisted (a mid-round reload just re-deals). */
export interface CloserRound {
  secondsLeft: number; // countdown for 'run'
  secondsTotal: number; // the nominal duration (for the progress ring)
  turn: Turn; // whose beat it is (for alternating games)
  rally: number; // tally for compliment-rally / any counter game
  comfort?: 'hands' | 'shoulder' | 'close'; // only set by anchor, ephemeral
  result?: string; // reveal text (blind-build "the original", whisper "heard")
  players: 1 | 2; // how many devices the game needs
}

export interface GamePrompt {
  /** seconds elapsed when this prompt appears */
  at: number;
  text: string;
}

/** Everything the UI needs to render a game. Mirrors content/games.json exactly. */
export interface GameDef {
  id: GameId;
  name: string;
  group: 'closeness' | 'teamwork' | 'togetherness';
  players: 1 | 2;
  seconds: number;
  intro: string;
  warm: string;
  touch: boolean;
  needsReveal: boolean;
  prompts: GamePrompt[];
  suggests: string[];
  /** 'prompt' (default) is a timed instruction set; 'minigame' has its own mechanic and component. */
  kind?: 'prompt' | 'minigame';
}

// ---------------------------------------------------------------------------
// The registry — derived from content/games.json
// ---------------------------------------------------------------------------

const rawGames = ((gamesJson as { games?: unknown }).games ?? []) as Array<
  Omit<GameDef, 'prompts' | 'suggests'> & { prompts?: GamePrompt[]; suggests?: string[] }
>;

const jsonGames: GameDef[] = rawGames.map((g) => ({
  ...g,
  prompts: g.prompts ?? [],
  suggests: g.suggests ?? [],
}));

// FAIL LOUD, not silent drift: content the code has never heard of is a content bug,
// and the message says exactly what to fix.
const unknownIds = jsonGames
  .map((g) => g.id)
  .filter((id) => !(GAME_IDS as readonly string[]).includes(id));
if (unknownIds.length > 0) {
  throw new Error(
    `content/games.json has games the app has no vocabulary for: ${unknownIds.join(', ')}. ` +
      `Add the id(s) to GAME_IDS in src/lib/closer.ts.`,
  );
}

/** Every game, keyed by id. */
export const GAMES = Object.fromEntries(jsonGames.map((g) => [g.id, g])) as Record<GameId, GameDef>;

/** Every game, in content order. */
export const GAME_LIST: GameDef[] = jsonGames;

// ---------------------------------------------------------------------------
// Core pure functions
// ---------------------------------------------------------------------------

/** Fresh ephemeral round state for a given game. */
export function makeRound(
  game: GameId,
  opts?: { seconds?: number; turn?: Turn; players?: 1 | 2 },
): CloserRound {
  const def = GAMES[game];
  const seconds = opts?.seconds ?? def.seconds;
  return {
    secondsLeft: seconds,
    secondsTotal: seconds,
    turn: opts?.turn ?? 'a',
    rally: 0,
    players: opts?.players ?? def.players,
  };
}

/** The prompt line for the current moment of the round, or null. */
export function runPrompt(game: GameId, round: CloserRound): string | null {
  const def = GAMES[game];
  if (!def.prompts?.length) return null;
  const elapsed = round.secondsTotal - round.secondsLeft;
  const prompt = def.prompts.find((p) => p.at === elapsed);
  return prompt ? prompt.text : null;
}

/**
 * Advance the countdown by one second. PURE: the round is copied, never mutated.
 * Returns { round, stage? } where stage is the next CloserStage if the countdown just
 * hit 0 (reveal for needsReveal games, close otherwise).
 */
export function tick(game: GameId, round: CloserRound): { round: CloserRound; stage?: 'reveal' | 'close' } {
  const def = GAMES[game];
  const secondsLeft = Math.max(0, round.secondsLeft - 1);
  const next: CloserRound = { ...round, secondsLeft };
  if (secondsLeft === 0) {
    return { round: next, stage: def.needsReveal ? 'reveal' : 'close' };
  }
  return { round: next };
}

/** Build the reveal text for reveal-staged games (pure; no device I/O). */
export function revealText(game: GameId, round: CloserRound): string {
  switch (game) {
    case 'blind-build':
      return round.result || 'Look what you made together.';
    case 'in-sync':
      return round.result || 'Close enough to count as one.';
    case 'whisper':
      return round.result || 'You both heard something lovely.';
    default:
      return GAMES[game].warm;
  }
}

/** The warm line to show at close (peak-end). */
export function warmLine(game: GameId): string {
  return GAMES[game].warm;
}

/** Pick up to `count` games that fit the phone count. If twoDevice is false,
 *  only return games with players === 1. */
export function pickGames(count: number, twoDevice: boolean): GameId[] {
  const available = twoDevice ? GAME_LIST : GAME_LIST.filter((g) => g.players === 1);
  return available.slice(0, count).map((g) => g.id);
}

// ---------------------------------------------------------------------------
// Type guard — used by machine.ts to detect closer screens
// ---------------------------------------------------------------------------

export function isCloserScreen(
  screen: unknown,
): screen is { type: 'closer'; game: GameId; stage: CloserStage; round: CloserRound } {
  return (screen as { type: string }).type === 'closer';
}
