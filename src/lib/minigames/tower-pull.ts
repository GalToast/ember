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
 * Summit = N points (the strip rebuilt clean); each successful pull adds
 * blockValue * charge (integer, min 1) to `placements`, so the goal is
 * points, not pull count. The hold is a wager: chargeFor(heldMs) prices the
 * released hold (min-hold = minimum charge, max-hold = the cap) and the
 * best heat-aware policy holds short on hot blocks. tests/tower-pull-sim.mjs
 * Monte Carlo lands median end at moves 14–24.
 */

export interface TowerBlock {
  id: string;
  /** card heat 1–10 — doubles as block position risk (heavier pull) */
  heat: number;
  weight: number;
}

export type TowerPhase = 'build' | 'repair' | 'fallen' | 'summit' | 'exhausted';

export interface TowerState {
  /** layers bottom→top; each layer has 0..3 blocks (top may be partial) */
  layers: TowerBlock[][];
  /** 0..1 accumulated instability; decays on successful placements */
  wobble: number;
  /** whose pull it is ('a' | 'b') */
  turn: 'a' | 'b';
  /** steadying tokens per player (spend = ASK partner to steady) */
  tokens: { a: number; b: number };
  /** points needed to reach summit (the goal is points) */
  summitAt: number;
  /** points banked: each successful pull adds blockValue * charge (clamped at summitAt) */
  placements: number;
  /** pulls allowed in the run (MAX_MOVES); at the limit without summit the run is exhausted */
  maxMoves: number;
  /** tuning version this session replays under (async log integrity) */
  constsV: number;
  /** seat whose next pull is eased (post-pull admit landed) */
  easedNext: 'a' | 'b' | null;
  phase: TowerPhase;
  /** blocks scattered by the latest collapse (the fall-pile review beat); restacked on resumeBuild */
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
  /** tremble multiplier: effectiveRisk = risk * (trembleBase + trembleScale*tremble), tremble in [0,1].
   *  (v3 values kept for reference; the live curve is TUNING_VERSIONS[current] — v5: 0.4x..2.75x.) */
  trembleBase: 0.1,
  trembleScale: 6,
  /** steady-token COOL use: reduce a block's heat by this much (min 1) */
  coolAmount: 2,
  /** successful placement settles wobble by this much (min 0) */
  settle: 0.12,
  /** placement adds wobble proportional to source height + heat */
  pullWobble: 0.04,
  /** points needed for the summit (v3: points = blockValue x charge, median session 14–24 moves) */
  summitAt: 60,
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
  trembleBase: number;
  trembleScale: number;
  /** v4+: load risk — pulling low in the tower is the dangerous pull (it
   * carries everything above it). Absent in v1-v3, which priced height. */
  bottomLoad?: number;
}
export const TUNING_CURRENT_VERSION = 7;
export const TUNING_VERSIONS: Record<number, RiskTuning> = {
  1: { baseRisk: 0.012, heightGrowth: 1.2, heatFactor: 0.9, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 24, trembleBase: 0.4, trembleScale: 1.2 },
  2: { baseRisk: 0.012, heightGrowth: 1.5, heatFactor: 0.9, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 20, trembleBase: 0.4, trembleScale: 1.2 },
  /** v3 (2026-12-23): points goal + hold-as-wager (hold tremble is priced 0.1x..6.1x; 8-point collapse bite) */
  3: { baseRisk: 0.012, heightGrowth: 1.2, heatFactor: 0.9, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 60, trembleBase: 0.1, trembleScale: 6 },
  /** v4 (2026-12-30): bottom-load risk. Always pulling the bottom layer used
   * to summit ~always: lowest depth risk, a value bonus, and wobble pinned
   * near zero. The bottom now carries the load — riskiest pull, most wobble —
   * and its value bonus is the compensation, not a freebie. */
  4: { baseRisk: 0.012, heightGrowth: 1.2, heatFactor: 0.9, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 60, trembleBase: 0.1, trembleScale: 6, bottomLoad: 3.5 },
  /** v5 (2026-12-30): hottest-block + minimum-hold summited 98.4% of 3,000
   * sims — heat past the value tier (7) cost almost nothing and a minimum
   * hold was nearly risk-free (tremble multiplier ~1x), so the greediest
   * pull was also the safest route to the points. Heat and base risk now
   * bite, and the tremble curve is flatter (0.4x steady .. 2.75x shaking)
   * so a long hold is a wager, not suicide. Sim (3,000 seeds, heatSpread
   * decks): hottest+min-hold 98.4% -> 71.5% summit, heat-aware holds 83.3%
   * at median 23 moves. */
  5: { baseRisk: 0.026, heightGrowth: 1.2, heatFactor: 1.7, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 60, trembleBase: 0.4, trembleScale: 2.35, bottomLoad: 3.5 },
  /** v6 (fix300 #25): max-hold dominated — safest block + 1500ms hold summited
   *  76.7% vs 0.7% at 250ms, and value+min-hold summited ~89%, so the wager
   *  was free at both ends. Charge now caps at 1.8 (chargeFor), the tremble
   *  floor rises (0.8x..2.8x — a minimum hold is no longer near-risk-free),
   *  summitAt drops to 44 to keep the session length, and a collapse loses
   *  COLLAPSE_LOSS x charge (pull(), gated on constsV>=6 so old logs replay
   *  bit-exact). Sim (600 seeds, heatSpread decks): safest+max-hold under
   *  heat-adaptive holds — see
   *  tests/games-degenerate-300.test.mjs for the asserted bands. */
  6: { baseRisk: 0.022, heightGrowth: 1.2, heatFactor: 1.7, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 44, trembleBase: 0.8, trembleScale: 2.0, bottomLoad: 3.5 },
  /** v7 (overflow): admit is priced. Same risk curve as v6; the version
   *  bump exists so admit() can charge a token in new runs while old
   *  async logs replay their free admits bit-exact. */
  7: { baseRisk: 0.022, heightGrowth: 1.2, heatFactor: 1.7, wobbleInheritance: 1.0, hollowFactor: 1.2, summitAt: 44, trembleBase: 0.8, trembleScale: 2.0, bottomLoad: 3.5 },
};
export function riskTuning(state: Pick<TowerState, 'constsV'>): RiskTuning {
  return TUNING_VERSIONS[state.constsV] ?? TUNING_VERSIONS[TUNING_CURRENT_VERSION];
}

// ---------------------------------------------------------------------------
// Block value + hold charge (the wager): points are the goal
// ---------------------------------------------------------------------------

/** Minimum hold before a pull commits (release under this = free abort). */
export const MIN_HOLD_MS = 250;
/** Hold-length cap: charge saturates at CHARGE_MAX (reached at 1500ms).
 *  v6 lowered it 2.5 -> 1.8 (fix300 #25): at 2.5 a max hold on the safest
 *  block banked 3 points a pull at near-minimum risk. Old logs recorded
 *  charges up to 2.5; pull() caps by constsV so they replay unchanged. */
export const CHARGE_MAX = 1.8;
export const CHARGE_MAX_LEGACY = 2.5;
/** Charge for a hold of `heldMs`: ≥1, monotone, capped at CHARGE_MAX (1500ms). */
export function chargeFor(heldMs: number): number {
  if (!Number.isFinite(heldMs) || heldMs < 0) return 1;
  return Math.min(CHARGE_MAX, Math.round((1 + heldMs / 1875) * 20) / 20);
}

/** Drag free window: elapsed drag time past this adds to the drag peak tremor. */
export const DRAG_FREE_MS = 1500;
/** Points lost from the banked total when the tower collapses (floor 0). */
export const COLLAPSE_LOSS = 6;
/** Pre-v6 collapse bite, kept for replay of old logs. */
export const COLLAPSE_LOSS_LEGACY = 8;
/** Pulls allowed in the run. At the limit without the summit the run ends 'exhausted' (warm loss). */
export const MAX_MOVES = 30;

/**
 * Block value — the prize of pulling it (a small integer, visible to the
 * player). layerCount is kept for call-shape parity (the spec signature);
 * the formula keys on the layer position (bottom layer = layer 0) and heat.
 */
export function blockValue(block: TowerBlock, layerIdx: number, layerCount: number): number {
  void layerCount;
  return 1 + (block.heat >= 4 ? 1 : 0) + (block.heat >= 7 ? 1 : 0) + (layerIdx === 0 ? 1 : 0);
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

/**
 * The heat spread for a fresh deck: heats 1..10 across n blocks, SHUFFLED by
 * seed. The local surface used to assign heat by deck position, so heat was
 * sorted by layer — cool blocks at the bottom, hot at the top — and the
 * bottom layer was simultaneously the safest, coolest and bonus-valued pull.
 */
export function heatSpread(seed: number, n = 54): number[] {
  const rng = mulberry32(seed);
  const heats = Array.from({ length: n }, (_, i) => 1 + Math.floor((i / Math.max(1, n - 1)) * 9.99));
  for (let i = heats.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [heats[i], heats[j]] = [heats[j], heats[i]];
  }
  return heats;
}

export function initialTower(blocks: TowerBlock[], summitAt?: number, constsV: number = TUNING_CURRENT_VERSION, maxMoves: number = MAX_MOVES): TowerState {
  const tp = TUNING_VERSIONS[constsV] ?? TUNING_VERSIONS[TUNING_CURRENT_VERSION];
  const layers: TowerBlock[][] = [];
  for (let i = 0; i < blocks.length; i += 3) layers.push(blocks.slice(i, i + 3));
  return {
    layers,
    wobble: 0,
    turn: 'a',
    tokens: { a: 2, b: 2 },
    summitAt: summitAt ?? tp.summitAt,
    maxMoves,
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
  const depth = tp.bottomLoad
    ? 1 + tp.bottomLoad * (1 - layerIdx / Math.max(1, state.layers.length - 1))
    : 1 + 0.5 * (layerIdx / Math.max(1, state.layers.length));
  return Math.min(0.95, tp.baseRisk * heightFactor * heatFactor * inherit * hollow * depth);
}

export type PullOutcome =
  | { ok: true; state: TowerState }
  | { ok: false; reason: 'no-such-block' | 'wrong-phase' | 'top-layer'; state: TowerState }
  | { ok: 'collapsed'; state: TowerState };

/**
 * Attempt to extract `blockId` and place it on top (fills the top row, else
 * opens a new row). rng() supplies the collapse roll.
 * `charge` is the wager (hold length); default 1 keeps every old caller/replay
 * compatible. A successful pull banks max(1, round(blockValue * charge))
 * points. On collapse the top layers scatter into the fall pile — lower
 * structure stands — and the game enters the repair beat (phase 'fallen').
 */
/** Risk after the player's tremble input (hold wager):
 *  the multiplier runs trembleBase..trembleBase+trembleScale under the state's tuning version. */
export function effectiveRisk(state: TowerState, block: TowerBlock, layerIdx: number, tremble: number): number {
  const t = Math.min(1, Math.max(0, tremble));
  const tp = riskTuning(state);
  return Math.min(0.95, pullRisk(state, block, layerIdx) * (tp.trembleBase + tp.trembleScale * t));
}

export function pull(state: TowerState, blockId: string, rng: () => number, tremble = 0.5, charge = 1): PullOutcome {
  if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', state };
  let found: { layer: number; idx: number; block: TowerBlock } | null = null;
  state.layers.forEach((layer, li) => {
    const idx = layer.findIndex((b) => b.id === blockId);
    if (idx >= 0) found = { layer: li, idx, block: layer[idx] };
  });
  if (!found) return { ok: false, reason: 'no-such-block', state };
  const f = found as { layer: number; idx: number; block: TowerBlock };
  // House rule, enforced in the ENGINE (not just the UI's legalPulls paint):
  // the top layer is never pullable. Pulling it and re-placing it on top
  // banked points risk-free — a farm in async and a hole in crafted logs.
  if (f.layer === state.layers.length - 1) return { ok: false, reason: 'top-layer', state };
  const eased = state.easedNext === state.turn;
  const effTremble = eased ? tremble * 0.85 : tremble;
  const risk = effectiveRisk(state, f.block, f.layer, effTremble);
  // the wager: charge (hold length) prices this pull's points. The cap is
  // versioned: pre-v6 logs recorded charges to 2.5 and replay bit-exact.
  const ch = Math.min(state.constsV >= 6 ? CHARGE_MAX : CHARGE_MAX_LEGACY, Math.max(1, charge));
  const layerCount = state.layers.length;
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
        // v6: the wager cuts both ways — a max-charge collapse loses
        // proportionally more banked points than a minimum-hold one.
        placements: Math.max(0, state.placements - (state.constsV >= 6 ? Math.round(COLLAPSE_LOSS * ch) : COLLAPSE_LOSS_LEGACY)),
        phase: state.moves + 1 >= state.maxMoves ? 'exhausted' : 'fallen',
        moves: state.moves + 1,
      },
    };
  }
  const topLayer = layers[layers.length - 1];
  if (topLayer && topLayer.length < 3) topLayer.push(f.block);
  else layers.push([f.block]);
  // points: the pull banks max(1, round(blockValue * charge)) points; the
  // counter clamps at summitAt, so the goal is points (summit check >=).
  const value = blockValue(f.block, f.layer, layerCount);
  const gain = Math.max(1, Math.round(value * ch));
  const placements = Math.min(state.summitAt, state.placements + gain);
  // v4+: wobble scales with the load above the pull (bottom = most), not
  // with height — a bottom pull used to leave wobble pinned at zero.
  const loadLayers = state.constsV >= 4 ? Math.max(1, layerCount - f.layer) / 3 : f.layer + 1;
  const wobble = Math.max(0, state.wobble - TUNING.settle + TUNING.pullWobble * loadLayers * (f.block.heat / 10));
  return {
    ok: true,
    state: {
      ...state,
      easedNext: eased ? null : state.easedNext,
      layers,
      wobble: Math.min(1, wobble),
      turn: state.turn === 'a' ? 'b' : 'a',
      placements,
      phase: placements >= state.summitAt ? 'summit' : state.moves + 1 >= state.maxMoves ? 'exhausted' : 'build',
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
 *  runs steadier (tremble x0.85 inside pull()). Build phase only.
 *
 *  PRICED (overflow, v7+): admit was free and repeatable after every
 *  pull, so the eased pull was simply always on. It now spends one of
 *  the admitter's steady tokens — naming the shake is a real verb with
 *  a real cost, competing with steady/cool for the same tokens. Pre-v7
 *  states keep the free admit so old async logs replay unchanged. */
export function admit(state: TowerState, by: 'a' | 'b'): TowerState {
  if (state.phase !== 'build') return state;
  if (state.constsV >= 7) {
    if (state.tokens[by] <= 0) return state;
    return {
      ...state,
      tokens: { ...state.tokens, [by]: state.tokens[by] - 1 },
      easedNext: by === 'a' ? 'b' : 'a',
    };
  }
  return { ...state, easedNext: by === 'a' ? 'b' : 'a' };
}

/**
 * Does a solo journal entry steady the pull? Naming the tension is the
 * drill, so the entry must actually name something: at least three
 * distinct words. Overflow: any non-empty text steadied (0.7x tremble),
 * including "x" — and the partner prompt was prefilled into the box, so
 * the bonus applied with no typing at all.
 */
export function journalSteadies(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{M}']+/gu) ?? [];
  return new Set(words).size >= 3;
}

export function steady(state: TowerState, by: 'a' | 'b'): TowerState {
  if (state.tokens[by] <= 0 || state.phase === 'summit' || state.phase === 'exhausted') return state;
  return {
    ...state,
    tokens: { ...state.tokens, [by]: state.tokens[by] - 1 },
    wobble: Math.max(0, state.wobble * 0.4),
  };
}

/** Safeword pause: freeze to the repair beat, never a fail — and never a
 * free Steady: wobble is preserved exactly, so pause/resume cannot be
 * cycled to bleed instability the tokens are priced to remove. */
export function safewordPause(state: TowerState): TowerState {
  if (state.phase === 'summit' || state.phase === 'exhausted') return state;
  return { ...state, phase: 'repair' };
}

/**
 * Minimum tremble a pull with this charge on a block of this heat can
 * honestly report. The surface's tremble drift over the hold that earns
 * the charge is ~(0.1 + heat*0.055)/s; the floor is 80% of that drift
 * (sim: forged max-charge/hottest summit 99.9% under the old flat floor,
 * ~45% under this one). The store stamps max(reported, floor), so a forged
 * max-charge/zero-tremble pull is priced like the long hold it claims to
 * be (fix300 #16: the old flat 0.12*(charge-1) floor let max charge
 * summit ~always). Hold length is versioned with chargeFor (fix300 #25):
 * pre-v6 charge c meant ~(c-1)s held (cap 2.5); v6 charge c means
 * ~(c-1)*1.875s (cap 1.8) — both saturate at the same 1.5s hold.
 */
export function trembleFloor(charge: number, heat: number, constsV: number = TUNING_CURRENT_VERSION): number {
  const c = Math.max(1, Number.isFinite(charge) ? charge : 1);
  const heldSec = constsV >= 6
    ? (Math.min(CHARGE_MAX, c) - 1) * 1.875
    : Math.min(CHARGE_MAX_LEGACY, c) - 1;
  const h = Math.min(10, Math.max(1, Number.isFinite(heat) ? heat : 5));
  return Math.min(0.85, Math.max(0.12 * heldSec, heldSec * (0.1 + h * 0.055) * 0.8));
}

/**
 * Resume from a safeword pause or rebuild after a collapse.
 *
 * The fallen pile is RESTACKED, never discarded: fallen blocks fill the top
 * row first, then open new rows of three, exactly as a successful pull
 * places its block. Discarding them (the old behaviour) shrank the tower by
 * ~7 blocks per collapse until only the top layer stood, legalPulls was
 * empty, and phase 'build' deadlocked forever — no pull could advance
 * `moves` toward exhaustion. Restacking conserves every block, so a real
 * deck always has legal pulls after a rebuild. The one degenerate remainder
 * (restack leaves a single layer, i.e. a ≤3-block tower) ends 'exhausted'
 * instead of returning to a build phase with no legal move.
 * Scoring is untouched: placements/moves/wobble carry over as they were —
 * the collapse already took its COLLAPSE_LOSS bite in pull().
 */
export function resumeBuild(state: TowerState): TowerState {
  if (state.phase !== 'repair' && state.phase !== 'fallen') return state;
  const layers = state.layers.filter((l) => l.length > 0).map((l) => l.slice());
  for (const block of state.fallen) {
    const top = layers[layers.length - 1];
    if (top && top.length < 3) top.push(block);
    else layers.push([block]);
  }
  const rebuilt: TowerState = { ...state, layers, fallen: [] };
  return { ...rebuilt, phase: legalPulls(rebuilt).length ? 'build' : 'exhausted' };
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
