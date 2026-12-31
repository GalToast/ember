/**
 * Ember state machine — typed screens, events, and state.
 *
 * Phase 1 of the refactor: extract types and initial state.
 * App.svelte keeps current logic but uses these types.
 */

import type { Card, DeckId } from './schema';
import type { Mode, NightState, Persisted } from './game.svelte';
import { DEFAULT_HEAT_CEILING, load, loadNight } from './game.svelte';
// The games layer owns its own vocabulary: closer.ts is the single source of truth for
// the game ids, the round shape and the stage names. This is a TYPE-only import, so the
// bundler erases it - the reducer's runtime never depends on the games module.
import type { GameId, CloserStage, CloserRound } from './closer';
import type { WheelSegmentId } from './wheel';

// ---- Screens (discriminated union) ----

export type Screen =
  | { type: 'setup' }
  | { type: 'splash'; firstNight: boolean }
  | { type: 'play'; card: Card; soft: boolean; landing: boolean; keepPlaying?: boolean }
  | { type: 'record' }
  | { type: 'browse' }
  | { type: 'handoff'; turn: 'a' | 'b'; ptp: boolean }
  | { type: 'private'; card: Card; turn: 'a' | 'b' }
  | { type: 'custom' }
  | { type: 'privacy' }
  | { type: 'celebrate'; cards: number; nights: number; tokens: Tokens; release: ReleaseState | null }
  // ---- games layer (2026-11-20) ----
  /** the games hub: spin the wheel, shoot, and the closeness/teamwork/togetherness suite */
  | { type: 'games' }
  /** the shoot round; its payoff is a real card dealt by the app's own card flow */
  | { type: 'shoot'; mode: ShootMode; stage: ShootStage; shotCount: number; returnTo: Screen }
  /** a closeness/teamwork/togetherness round; it never consumes a card */
  | { type: 'closer'; game: GameId; stage: CloserStage; round: CloserRound; needsReveal: boolean; returnTo: Screen; closing?: boolean }
  /** the naughty wheel: the reducer picks the segment, the spin lands it, the segment decides what happens */
  | { type: 'wheel'; stage: WheelStage; targetId: WheelSegmentId; landedId: WheelSegmentId | null; returnTo: Screen };

export type WheelStage = 'spin' | 'landed';

export type ShootMode = 'target' | 'hunt' | 'partner';
export type ShootStage = 'camera' | 'fallback' | 'card';

// ---- Events (discriminated union) ----

export type Event =
  | { type: 'START' }
  | {
      type: 'START_NIGHT';
      silent?: boolean;
      mode?: NightState['mode'];
      decks?: NightState['decks'];
      heatCeiling?: NightState['heatCeiling'];
      adultConsent?: NightState['adultConsent'];
      safeword?: NightState['safeword'];
      strikeOut?: NightState['strikeOut'];
      seeds?: NightState['seeds'];
      seen?: NightState['seen'];
      // Cascade carry: promoted-anchor love languages, read once at night
      // start by the lifecycle; boosts the first deal only.
      boost?: string[];
    }
  | { type: 'RESUME'; tokens: Tokens; turn: Turn; release: ReleaseState }
  // fix200 #63: saved cardId no longer resolves — deal a replacement into the same slot
  | { type: 'RESUME_DEAL' }
  | { type: 'NEXT' }
  | { type: 'KEEP_PLAYING' }
  | { type: 'SKIP' }
  | { type: 'SOFTEN' }
  | { type: 'RETIRE' }
  | { type: 'COMMAND' }
  | { type: 'RELEASE_GIFT' }
  | { type: 'RELEASE_SPEND' }
  | { type: 'END' }
  // audit 2026-12-22 #3: the anchor closing ritual is an optional door on the landing
  | { type: 'CLOSING_START' }
  | { type: 'HOME' }
  | { type: 'BROWSE' }
  | { type: 'BROWSE_CLOSE' }
  | { type: 'CUSTOM' }
  | { type: 'CUSTOM_CLOSE' }
  | { type: 'PTP_EXIT' }
  | { type: 'PTP_NEXT' }
  | { type: 'PTP_DONE' }
  // Undo of the last swipe: restores the snapshot taken just before NEXT/SKIP.
  | { type: 'RESTORE_SWIPE'; night: NightState; screen: Screen }
  | { type: 'SET_STAGE_MODE'; value: boolean }
  | { type: 'SET_SAFEWORD'; word: string }
  | { type: 'GATE_STAY_UNDER' }
  // abandon a PTP safeword hold without dealing (gateEnd: back to setup)
  | { type: 'GATE_ABANDON' }
  // recap slice 2: tonight's keeper = staging signal, one card, clearable
  | { type: 'KEEPER_PICK'; cardId: string }
  | { type: 'KEEPER_CLEAR' }
  // D2 coherence: a minigame reached its natural end (win/lose/none) — the
  // deck answers with ONE card via advanceNight, inside the night ceiling.
  | { type: 'GAME_AWARD' }
  // ---- games layer (2026-11-20) ----
  | { type: 'SHOOT_START'; mode: ShootMode; returnTo: Screen }
  | { type: 'SHOOT_HIT' }
  | { type: 'SHOOT_FALLBACK' }
  | { type: 'SHOOT_ROUND_END' }
  | { type: 'SHOOT_EXIT' }
  | { type: 'CLOSER_START'; game: GameId; seconds: number; needsReveal: boolean; players: 1 | 2; returnTo: Screen }
  | { type: 'CLOSER_BEGIN' }
  | { type: 'CLOSER_TICK' }
  | { type: 'CLOSER_PICK_COMFORT'; value: 'hands' | 'shoulder' | 'close' }
  | { type: 'CLOSER_TAP' }
  | { type: 'CLOSER_CLOSE' }
  | { type: 'CLOSER_SKIP' }
  | { type: 'CLOSER_LEAVE' }
  // ---- the naughty wheel ---------------------------------------------------
  | { type: 'WHEEL_START'; returnTo: Screen; segments?: WheelSegmentId[] }
  | { type: 'WHEEL_LANDED'; id: WheelSegmentId }
  | { type: 'WHEEL_ACCEPT'; types?: string[]; softenNext?: boolean }
  | { type: 'WHEEL_SKIP' }
  | { type: 'WHEEL_EXIT' };

// ---- Supporting types ----

export type Turn = 'a' | 'b';

export interface Tokens {
  a: number;
  b: number;
}

export type ReleaseState = {
  holder: Turn;
  state: 'held' | 'spent' | 'gifted';
  /** fix300 #38: changed hands at least once; a gifted release stays
   *  spendable by its new holder until it is spent. */
  gifted?: boolean;
};

// ---- Full application state ----

export interface State {
  screen: Screen;
  night: NightState;
  persisted: Persisted;
  stageMode: boolean;
}

// ---- Initial state factory ----

export function createInitialState(): State {
  const persisted = load();
  const savedNight = loadNight();

  const night: NightState = savedNight ?? {
    mode: 'mixup',
    decks: ['spark', 'closer', 'slowburn', 'afterdark', 'curious'],
    cardId: null,
    count: 0,
    skips: 6,
    seen: [],
    loveCounts: {},
    drawIndex: 0,
    lastBombIndex: -99,
    safeword: '',
    landing: false,
    tokens: { a: 3, b: 3 },
    turn: 'a',
    release: { holder: 'b', state: 'held' },
  };

  return {
    screen: { type: 'setup' },
    night,
    persisted,
    stageMode: false,
  };
}
