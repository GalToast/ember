// Tower Pull move-log replay – two-phone sync via ordered events
// Events: init{seed}, pull{blockId,roll,?tremble}, steady{by}, pause, resume, redeal{seed}
// applyEvent(state, ev) delegates to the tower-pull engine; replay(events) -> state

import {
  initialTower,
  TowerState,
  pull,
  steady,
  resumeBuild,
  TowerBlock } from './tower-pull';

// ---------------------------------------------------------------------------
// Event shapes
// ---------------------------------------------------------------------------

export interface InitEvent {
  type: 'init';
  seed: number;
}

export interface PullEvent {
  type: 'pull';
  blockId: string;
  roll: number;
  /** optional tremble amplitude for future v3 tremor effect */
  tremble?: number;
}

export interface SteadyEvent {
  type: 'steady';
}

export interface PauseEvent {
  type: 'pause';
}

export interface ResumeEvent {
  type: 'resume';
}

export interface RedealEvent {
  type: 'redeal';
  seed: number;
}

// Union of all tower-room events
export type TowerRoomEvent =
  | InitEvent
  | PullEvent
  | SteadyEvent
  | PauseEvent
  | ResumeEvent
  | RedealEvent;

// ---------------------------------------------------------------------------
// Reducer: applyEvent(state, ev) -> new state
// ---------------------------------------------------------------------------

export function applyEvent(state: TowerState, ev: TowerRoomEvent): TowerState {
  switch (ev.type) {
    case 'init':
      return initialTower(
        // seed->deterministic block deck; we use a simple mulberry32-derived deck
        buildDeckFromSeed(ev.seed)
      );

    case 'pull':
      // rng is a single-value generator () => ev.roll as described in the spec
      const rng = () => ev.roll;
      return pull(state, ev.blockId, rng);

    case 'steady':
      return steady(state, ev.type); // steady uses turn from state

    case 'pause':
      return {
        ...state,
        phase: 'repair',
        wobble: 0.2, // frozen wobble
      };

    case 'resume':
      return resumeBuild(state);

    case 'redeal':
      return initialTower(buildDeckFromSeed(ev.seed));

    default:
      // TypeScript will catch exhaustiveness, but runtime safety
      return state;
  }
}

// ---------------------------------------------------------------------------
// Replay: given an array of events, produce the final state starting from empty
// ---------------------------------------------------------------------------

export function replay(events: TowerRoomEvent[]): TowerState {
  let state: TowerState = {
    phase: 'build',
    turn: 'a',
    tokens: { a: 3, b: 3 },
    layers: [],
    summitAt: 24,
    placements: 0,
    wobble: 0,
  };

  for (const ev of events) {
    state = applyEvent(state, ev);
  }
  return state;
}

// ---------------------------------------------------------------------------
// Helper: build a deterministic block deck from a seed
// ---------------------------------------------------------------------------

function buildDeckFromSeed(seed: number): TowerBlock[] {
  // Mulberry32 PRNG from tower-pull, used deterministically here
  const rng = mulberry32(seed);

  // 54 blocks with heat∈[1,10] and weight∈[1,3]
  const blocks: TowerBlock[] = [];
  for (let i = 0; i < 54; i++) {
    const heat = Math.floor(rng() * 10) + 1; // 1-10
    const weight = Math.floor(rng() * 3) + 1; // 1-3
    const id = `b${seed}-${i}`;
    blocks.push({ id, heat, weight });
  }
  return blocks;
}

// mulberry32 port from tower-pull (re‑exported for deterministic deck generation)
export function mulberry32(seed: number): () => number {
  let t = seed + 0x6D2B79F5;
  return () => {
    t = Math.imul(t ^ (t >>> 16), 0x85EBCA6B);
    t = Math.imul(t ^ (t >>> 13), 0x27D5EB21);
    t = t ^ t >>> 15;
    return (t ^ (t >>> 7) ^ t >>> 15) >>> 0 / 0x100000000;
  };
}