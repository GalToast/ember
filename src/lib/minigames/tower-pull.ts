/**
 * Tower Pull — Jenga-core engine prototype (Jenga redesign GD-B, 2026-12-16).
 *
 * Pure, seeded, transport-agnostic: same move log replayed on both phones
 * (rooms sync) or hot-seated on one (pass-and-play parity by construction).
 * The verb is EXTRACTION UNDER TREMble: pick a block, pull it against a
 * rising risk curve, place it on top. Collapse is information, not failure —
 * the rebuild phase is a designed beat (alternating placements, no blame).
 *
 * Geometry (Jenga-faithful): the tower starts whole (rows of 3). Pulls hollow
 * out lower rows; placed blocks fill the top row, opening a new row when full.
 * Risk compounds from FOUR sources: height of the pull layer, block heat,
 * inherited wobble from the previous move, and hollow fraction below.
 * Summit = N successful placements (the strip rebuilt clean), tuned by
 * tests/tower-pull-sim.mjs Monte Carlo to land median end at moves 14–24.
 */

export interface TowerBlock {
  id: string;
  /** card heat 1–10 — doubles as block position risk (heavier pull) */
  heat: number;
  weight: number;
}

export type TowerPhase = 'build' | 'repair' | 'fallen' | 'summit';

export interface TowerState {
  /** layers bottom→top; each layer has 0..3 blocks (top may be partial) */
  layers: TowerBlock[][];
  /** 0..1 accumulated instability; decays on successful placements */
  wobble: number;
  /** whose pull it is ('a' | 'b') */
  turn: 'a' | 'b';
  /** steadying tokens per player (spend = ASK partner to steady) */
  tokens: { a: number; b: number };
  /** successful placements needed for summit */
  summitAt: number;
  placements: number;
  /** tuning version this session replays under (async log integrity) */
  constsV: number;
  /** seat whose next pull is eased (post-pull admit landed) */
  easedNext: 'a' | 'b' | null;
  phase: TowerPhase;
  /** blocks lost in the latest collapse (the fall-pile review beat) */
  fallen: TowerBlock[];
  moves: number;
}

export const TUNING = {
  /** base collapse chance for a bottom-layer, heat-1 pull at zero wobble/hollow */
  baseRisk: 0.012,
  /** risk multiplier growth across the session (placements/summitAt) */
  heightGrowth: 1.2,
  /** heat contribution: risk *= 0.6 + heatFactor * (heat/10) */
  heatFactor: 0.9,
  /** a shaky previous move raises THIS pull's risk (wobble inheritance) */
  wobbleInheritance: 1.0,
  /** hollowed-out lower structure multiplies risk by (1 + hollowFactor*hollow) */
  hollowFactor: 1.2,
  /** tremble multiplier: effectiveRisk = risk * (trembleBase + trembleScale*tremble), tremble in [0,1] (0.5 = neutral 1.0x) */
  trembleBase: 0.4,
  trembleScale: 1.2,
  /** steady-token COOL use: reduce a block's heat by this much (min 1) */
  coolAmount: 2,
  /** successful placement settles wobble by this much (min 0) */
  settle: 0.12,
  /** placement adds wobble proportional to source height + heat */
  pullWobble: 0.04,
  /** successful pulls to summit (session length target 14–24 moves) */
  summitAt: 24,
} as const;

/**
 * Versioned risk tuning (async replay integrity): a move log replays under
 * the constants in force when it was dealt, so retuning never rewrites
 * history. v1 = shipped constants; v2 = GD middle path (sim-validated
 * 2026-12-16: median 18, early 14.5%, summit 40.7%) — defined, NOT defaulted
 * (playtest decides). Non-risk feel constants stay in TUNING above.
 */
export interface RiskTuning {
  baseRisk: number;
  heightGrowth: number;
  heatFactor: number;
  wobbleInheritance: number;
  hollowFactor: number;
  summitAt: number;
}
export const TUNING_CURRENT_VERSION = 1;
export const TUNING_VERSIONS: Record<number, RiskTuning> = {
  1: { baseRisk: 0.012, heightGrowth: 1.2, heatFactor: 0.9, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 24 },
  2: { baseRisk: 0.012, heightGrowth: 1.5, heatFactor: 0.9, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 20 },
};
export function riskTuning(state: Pick<TowerState, 'constsV'>): RiskTuning {
  return TUNING_VERSIONS[state.constsV] ?? TUNING_VERSIONS[TUNING_CURRENT_VERSION];
}

/** Deterministic PRNG (mulberry32) — same seed+choices = same session. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function initialTower(blocks: TowerBlock[], summitAt?: number, constsV: number = TUNING_CURRENT_VERSION): TowerState {
  const tp = TUNING_VERSIONS[constsV] ?? TUNING_VERSIONS[TUNING_CURRENT_VERSION];
  const layers: TowerBlock[][] = [];
  for (let i = 0; i < blocks.length; i += 3) layers.push(blocks.slice(i, i + 3));
  return {
    layers,
    wobble: 0,
    turn: 'a',
    tokens: { a: 2, b: 2 },
    summitAt: summitAt ?? tp.summitAt,
    constsV,
    easedNext: null,
    placements: 0,
    phase: 'build',
    fallen: [],
    moves: 0,
  };
}

/** Fraction of empty slots in all layers below the top complete row. */
export function hollowFraction(state: TowerState): number {
  const below = state.layers.slice(0, -1);
  if (!below.length) return 0;
  const empty = below.reduce((n, l) => n + (3 - l.length), 0);
  return empty / (3 * below.length);
}

/** Collapse chance for pulling `block` from `layerIdx` given current state. */
export function pullRisk(state: TowerState, block: TowerBlock, layerIdx: number): number {
  const progress = Math.min(1, state.placements / Math.max(1, state.summitAt));
  const tp = riskTuning(state);
  const heightFactor = 1 + tp.heightGrowth * progress;
  const heatFactor = 0.6 + tp.heatFactor * (block.heat / 10);
  const inherit = 1 + tp.wobbleInheritance * state.wobble;
  const hollow = 1 + tp.hollowFactor * hollowFraction(state);
  const depth = 1 + 0.5 * (layerIdx / Math.max(1, state.layers.length));
  return Math.min(0.95, tp.baseRisk * heightFactor * heatFactor * inherit * hollow * depth);
}

export type PullOutcome =
  | { ok: true; state: TowerState }
  | { ok: false; reason: 'no-such-block' | 'wrong-phase'; state: TowerState }
  | { ok: 'collapsed'; state: TowerState };

/**
 * Attempt to extract `blockId` and place it on top (fills the top row, else
 * opens a new row). rng() supplies the collapse roll. On collapse the top
 * layers scatter into the fall pile — lower structure stands — and the game
 * enters the repair beat (phase 'fallen').
 */
/** Risk after the player's tremble input (sustained-extraction patch, §9):
 *  tremble 0 (rock steady) cuts risk to 40%, 0.5 is neutral, 1.0 (shaking apart) raises it 1.6x. */
export function effectiveRisk(state: TowerState, block: TowerBlock, layerIdx: number, tremble: number): number {
  const t = Math.min(1, Math.max(0, tremble));
  return Math.min(0.95, pullRisk(state, block, layerIdx) * (TUNING.trembleBase + TUNING.trembleScale * t));
}

export function pull(state: TowerState, blockId: string, rng: () => number, tremble = 0.5): PullOutcome {
  if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', state };
  let found: { layer: number; idx: number; block: TowerBlock } | null = null;
  state.layers.forEach((layer, li) => {
    const idx = layer.findIndex((b) => b.id === blockId);
    if (idx >= 0) found = { layer: li, idx, block: layer[idx] };
  });
  if (!found) return { ok: false, reason: 'no-such-block', state };
  const f = found as { layer: number; idx: number; block: TowerBlock };
  const eased = state.easedNext === state.turn;
  const effTremble = eased ? tremble * 0.85 : tremble;
  const risk = effectiveRisk(state, f.block, f.layer, effTremble);
  const layers = state.layers.map((l) => l.filter((b) => b.id !== blockId)).filter((l) => l.length > 0);
  if (rng() < risk) {
    const fallen: TowerBlock[] = [f.block];
    while (layers.length > 1 && fallen.length < 7) {
      const top = layers.pop();
      if (top) fallen.push(...top);
    }
    return {
      ok: 'collapsed',
      state: {
        ...state,
        easedNext: eased ? null : state.easedNext,
        layers: layers.length ? layers : [[f.block]],
        fallen,
        wobble: 0.3,
        phase: 'fallen',
        moves: state.moves + 1,
      },
    };
  }
  const topLayer = layers[layers.length - 1];
  if (topLayer && topLayer.length < 3) topLayer.push(f.block);
  else layers.push([f.block]);
  const placements = state.placements + 1;
  const wobble = Math.max(0, state.wobble - TUNING.settle + TUNING.pullWobble * (f.layer + 1) * (f.block.heat / 10));
  return {
    ok: true,
    state: {
      ...state,
      easedNext: eased ? null : state.easedNext,
      layers,
      wobble: Math.min(1, wobble),
      turn: state.turn === 'a' ? 'b' : 'a',
      placements,
      phase: placements >= state.summitAt ? 'summit' : 'build',
      moves: state.moves + 1,
    },
  };
}

/** Spend a token to COOL a block before pulling it (heat −coolAmount, min 1):
 *  the negotiable-load verb — soften the load instead of enduring it. Either
 *  player may cool on their own turn prep; the token is the spender's. */
export function coolBlock(state: TowerState, blockId: string, by: 'a' | 'b'): TowerState {
  if (state.phase !== 'build' || state.tokens[by] <= 0) return state;
  let cooled = false;
  const layers = state.layers.map((layer) =>
    layer.map((b) => {
      if (b.id !== blockId || b.heat <= 1) return b;
      cooled = true;
      return { ...b, heat: Math.max(1, b.heat - TUNING.coolAmount) };
    }),
  );
  if (!cooled) return state;
  return { ...state, layers, tokens: { ...state.tokens, [by]: state.tokens[by] - 1 } };
}

/** Spend a token to steady the tower (the ASK): wobble decays hard. */
/** Priced abort (GD verdict #2): bailing mid-extraction (release before the
 *  commit threshold) nicks the tower's steadiness — cowardice has a small
 *  price, never a punishment. Local-play only (async logs real moves; an
 *  abort there is not an event). */
export function scrapeAbort(state: TowerState): TowerState {
  if (state.phase !== 'build') return state;
  return { ...state, wobble: Math.min(1, state.wobble + 0.05) };
}

/** Post-pull admit: the puller names their shake; the partner's next pull
 *  runs steadier (tremble x0.85 inside pull()). Build phase only. */
export function admit(state: TowerState, by: 'a' | 'b'): TowerState {
  if (state.phase !== 'build') return state;
  return { ...state, easedNext: by === 'a' ? 'b' : 'a' };
}

export function steady(state: TowerState, by: 'a' | 'b'): TowerState {
  if (state.tokens[by] <= 0 || state.phase === 'summit') return state;
  return {
    ...state,
    tokens: { ...state.tokens, [by]: state.tokens[by] - 1 },
    wobble: Math.max(0, state.wobble * 0.4),
  };
}

/** Safeword pause: freeze to the repair beat at mid-wobble, never a fail. */
export function safewordPause(state: TowerState): TowerState {
  if (state.phase === 'summit') return state;
  return { ...state, phase: 'repair', wobble: 0.2 };
}

/** Resume from a safeword pause or knock the fallen pile back into play. */
export function resumeBuild(state: TowerState): TowerState {
  if (state.phase !== 'repair' && state.phase !== 'fallen') return state;
  return { ...state, phase: 'build', fallen: [] };
}

/** Legal pull targets: every block not in the top layer (house rule). */
export function legalPulls(state: TowerState): { blockId: string; layer: number }[] {
  const out: { blockId: string; layer: number }[] = [];
  state.layers.forEach((layer, li) => {
    if (li === state.layers.length - 1) return;
    for (const b of layer) out.push({ blockId: b.id, layer: li });
  });
  return out;
}
