// Tower Pull move-log replay – two-phone sync via ordered events
// Events: init{seed}, pull{blockId,roll,?tremble,?charge}, steady{by}, pause, resume, redeal{seed}
// applyEvent(state, ev) delegates to the tower-pull engine; replay(events) -> state

import {
  initialTower,
  pull,
  steady,
  coolBlock,
  admit,
  resumeBuild,
  mulberry32,
  type TowerState,
  type TowerBlock } from './tower-pull.ts';

export { mulberry32 };

// ---------------------------------------------------------------------------
// Event shapes
// ---------------------------------------------------------------------------

export interface InitEvent {
  type: 'init';
  seed: number;
  /** tuning version the session replays under (absent = current at deal time) */
  constsV?: number;
}

export interface PullEvent {
  type: 'pull';
  blockId: string;
  roll: number;
  /** optional tremble amplitude for future v3 tremor effect */
  tremble?: number;
  /** optional charge (hold-length wager); absent = charge 1 (legacy logs) */
  charge?: number;
}

export interface SteadyEvent {
  type: 'steady';
  /** actor who spends the token (turn player asking, or partner steadying) */
  by: 'a' | 'b';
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

export interface AdmitEvent {
  type: 'admit';
  /** the puller admitting their shake (eases partner's next pull) */
  by: 'a' | 'b';
}

export interface CoolEvent {
  type: 'cool';
  blockId: string;
  /** who spends the token (either seat may cool prep) */
  by: 'a' | 'b';
}

// Union of all tower-room events
export type TowerRoomEvent =
  | InitEvent
  | PullEvent
  | SteadyEvent
  | PauseEvent
  | ResumeEvent
  | RedealEvent
  | CoolEvent
  | AdmitEvent;

// ---------------------------------------------------------------------------
// Reducer: applyEvent(state, ev) -> new state
// ---------------------------------------------------------------------------

export function applyEvent(state: TowerState, ev: TowerRoomEvent): TowerState {
  switch (ev.type) {
    case 'init':
      return initialTower(
        // seed->deterministic block deck; we use a simple mulberry32-derived deck
        buildDeckFromSeed(ev.seed), undefined, ev.constsV
      );

    case 'pull':
      // rng is a single-value generator () => ev.roll as described in the spec
      const rng = () => ev.roll;
      // charge absent (legacy logs) = 1, so old replays are unchanged
      return pull(state, ev.blockId, rng, ev.tremble ?? 0.5, ev.charge ?? 1).state;

    case 'steady':
      return steady(state, ev.by); // actor spends own token (schema fix: was turn-implicit)

    case 'pause':
      // build only: a crafted pause must not resurrect a finished tower
      // into 'repair' (appendMove gates this too; replay defends itself)
      if (state.phase !== 'build') return state;
      // Wobble preserved exactly: setting it to a fixed 0.2 made
      // pause/resume a free Steady (either seat, no token) whenever the
      // tower was shakier than that (fix300 #14).
      return { ...state, phase: 'repair' };

    case 'resume':
      return resumeBuild(state);

    case 'redeal':
      // Terminal only, and the session's tuning survives the redeal: a
      // unilateral mid-build redeal erased the run in progress, and
      // initialTower's default silently reset constsV to current (a v2
      // session replaying at summit 20 jumped to the 60-point tuning).
      if (state.phase !== 'summit' && state.phase !== 'exhausted') return state;
      return initialTower(buildDeckFromSeed(ev.seed), undefined, state.constsV);

    case 'cool':
      return coolBlock(state, ev.blockId, ev.by);

    case 'admit':
      return admit(state, ev.by);

    default:
      // TypeScript will catch exhaustiveness, but runtime safety
      return state;
  }
}

// ---------------------------------------------------------------------------
// Replay: given an array of events, produce the final state starting from empty
// ---------------------------------------------------------------------------

export function replay(events: TowerRoomEvent[]): TowerState {
  let state: TowerState = initialTower([]); // complete seed shape; init event installs the real deck

  for (const ev of events) {
    state = applyEvent(state, ev);
  }
  return state;
}

// ---------------------------------------------------------------------------
// Helper: build a deterministic block deck from a seed
// ---------------------------------------------------------------------------

export function buildDeckFromSeed(seed: number): TowerBlock[] {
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

// mulberry32 is the engine's own (imported above, re-exported): ONE deck
// algorithm across hot-seat, rooms, and async surfaces — no local port.