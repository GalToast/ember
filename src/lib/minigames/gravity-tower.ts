/**
 * Gravity Tower — pure spatial/physics tower prototype.
 * NO dice, NO text prompts. 2D rigid-body-lite for axis-aligned blocks.
 * Fred directive: actual physics and game loop, non-word-based.
 *
 * Coordinates are CANVAS space: x right, y DOWN, groundY is the floor line.
 * A block rests with its bottom at groundY (centre y = groundY - h/2).
 * - x,y = centre position (px); w,h = dimensions (px)
 * - vx,vy = velocity (px/s, vy positive = falling)
 * - angleVa = tilt in radians (canvas rotate() direction)
 *
 * Physics: fixed-dt substeps, gravity, AABB stacking (a falling block lands
 * ON the block below and rests there — vy is killed on contact, never
 * accumulated through the stack), friction, and support-polygon toppling:
 * a block whose centre of mass leaves the overlap with its support tips
 * toward the unsupported side until hasToppled() ends the game.
 * Deterministic: same initial state + same dt → same final state.
 */

export type BlockKind = 'light' | 'mid' | 'heavy';

/**
 * Mass by kind (fix300 #26): mass used to be unused — heavy was just a
 * narrower mid, strictly dominated. Mass now prices the gust (accel / mass),
 * landing impact (a heavy block landing on a light one shoves it), and slide
 * friction, so heavy is the base you want and the top you fear.
 */
export const BLOCK_MASS: Record<BlockKind, number> = { light: 1, mid: 2, heavy: 4 };
export const blockMass = (kind: BlockKind): number => BLOCK_MASS[kind];

/** The run's target and budget (fix300 #26): there was no goal and no end —
 *  keyboard drops stacked to 2500px over 100 blocks without toppling. */
export const GOAL_HEIGHT = 240;
export const BLOCK_BUDGET = 16;
/** Gusts per run: the gust was a free conveyor belt, spammable forever. */
export const GUSTS_PER_RUN = 3;
export const ARENA_W = 600;

export interface Block {
  id: string;
  kind: BlockKind;
  /** centre x position (px) */
  x: number;
  /** centre y position (px, down-positive) */
  y: number;
  /** width (px) */
  w: number;
  /** height (px) */
  h: number;
  /** x-velocity (px/s) */
  vx: number;
  /** y-velocity (px/s, positive = falling) */
  vy: number;
  /** tilt angle in radians */
  angleVa: number;
  /** angular velocity rad/s */
  omega: number;
  /** settled on the ground or on another block (not falling/tipping) */
  resting: boolean;
  /** has rested on another block at some point (a stack member, not floor clutter) */
  wasStacked: boolean;
}

export interface GravityState {
  blocks: Block[];
  /** ground y position (px) — block bottoms rest at or above this */
  groundY: number;
  /** gravity acceleration (px/s²) */
  gravity: number;
  /** horizontal friction coefficient (0 = none, 1 = strong) */
  friction: number;
  /** vertical restitution (0 = sticky, 1 = bouncy) */
  restitution: number;
  /** fixed timestep per substep (s) */
  dtSub: number;
  /** number of substeps per step */
  substeps: number;
  /** next block id generator */
  nextId: number;
  /** seconds simulated — drives the high-tower sway deterministically */
  time: number;
}

export function createState(opts: {
  groundY: number;
  gravity?: number;
  friction?: number;
  restitution?: number;
  dtSub?: number;
  substeps?: number;
}): GravityState {
  return {
    blocks: [],
    groundY: opts.groundY ?? 0,
    gravity: opts.gravity ?? 800,
    friction: opts.friction ?? 0.45,
    restitution: opts.restitution ?? 0.3,
    dtSub: opts.dtSub ?? 1 / 60,
    substeps: opts.substeps ?? 4,
    nextId: 1,
    time: 0,
  };
}

/** Half-extents of the rotated block's AABB. */
function halfExtents(b: Block): { hx: number; hy: number } {
  const ca = Math.abs(Math.cos(b.angleVa));
  const sa = Math.abs(Math.sin(b.angleVa));
  return { hx: (ca * b.w + sa * b.h) / 2, hy: (ca * b.h + sa * b.w) / 2 };
}

const topOf = (b: Block) => b.y - halfExtents(b).hy;
const bottomOf = (b: Block) => b.y + halfExtents(b).hy;
const leftOf = (b: Block) => b.x - halfExtents(b).hx;
const rightOf = (b: Block) => b.x + halfExtents(b).hx;

/** Y of the highest block top (groundY when empty). */
function stackTopY(state: GravityState): number {
  let top = state.groundY;
  for (const b of state.blocks) top = Math.min(top, topOf(b));
  return top;
}

/**
 * Spawn a new block above the stack (the unaimed default drop).
 * The x is a deterministic hash offset in ±22px (fix300 #26): the old
 * three near-centre slots (±8px) let blind keyboard drops stack forever —
 * 100 drops, 2500px, never a topple. An unaimed drop now lands where it
 * lands; aiming (drag, or keyboard arrows on the ghost) is the skill.
 */
export function spawnBlock(state: GravityState, kind: BlockKind): Block {
  const n = state.nextId++;
  const w = kind === 'light' ? 60 : kind === 'mid' ? 50 : 40;
  const h = kind === 'light' ? 20 : 25;
  const hash = ((n * 2654435761) >>> 0) / 4294967296;
  const offset = Math.round((hash * 2 - 1) * 22);
  return {
    id: `b${n}`,
    kind,
    x: 300 + offset,
    y: stackTopY(state) - h / 2 - 12,
    w, h,
    vx: 0, vy: 0, angleVa: 0, omega: 0,
    resting: false,
    wasStacked: false,
  };
}


/**
 * The support under `b`: every block whose top is at b's bottom (within
 * tolerance) with real horizontal overlap. Returns the COMBINED support
 * interval [min,max] across all of them, or null. A block bridging two
 * pillars is stable with its centre over the gap between them — pricing
 * support by the single largest overlap made a bridged block tip and slide
 * off a span that was holding it on both sides.
 */
function supportFor(state: GravityState, b: Block): { below: Block; min: number; max: number } | null {
  let best: { below: Block; min: number; max: number } | null = null;
  let min = Infinity;
  let max = -Infinity;
  for (const o of state.blocks) {
    if (o === b) continue;
    if (Math.abs(topOf(o) - bottomOf(b)) > 6) continue;
    const lo = Math.max(leftOf(b), leftOf(o));
    const hi = Math.min(rightOf(b), rightOf(o));
    if (hi - lo < 4) continue;
    min = Math.min(min, lo);
    max = Math.max(max, hi);
    if (!best || hi - lo > best.max - best.min) best = { below: o, min: lo, max: hi };
  }
  return best ? { below: best.below, min, max } : null;
}

/** Perform one physics step with fixed-dt substeps. */
export function stepPhysics(state: GravityState, dt: number): void {
  if (state.blocks.length === 0) return;
  state.time = (state.time ?? 0) + (dt ?? state.dtSub);
  const stepSize = (dt ?? state.dtSub) / state.substeps;

  for (let s = 0; s < state.substeps; s++) {
    // 1. Integrate. Resting blocks stay put unless their support vanished
    //    or their centre of mass has left the support (then they tip).
    for (const b of state.blocks) {
      const onGround = bottomOf(b) >= state.groundY - 0.5;
      const support = onGround ? null : supportFor(state, b);
      if (b.resting && (onGround || support)) {
        if (support && (b.x < support.min || b.x > support.max)) {
          // COM beyond the support edge: tip toward the unsupported side.
          const dir = b.x < support.min ? -1 : 1;
          b.omega += dir * 6 * stepSize;
          b.vx += dir * 90 * stepSize;
          b.angleVa += b.omega * stepSize;
          b.x += b.vx * stepSize;
          if (Math.abs(b.angleVa) > 0.12) b.resting = false; // committed to the fall
          continue;
        }
        // High-tower sway (fix300 #26): above ~150px a resting stacked block
        // feels a slow deterministic sway, phase-shifted by height so layers
        // drift against each other. A perfectly centred tower is stable low
        // and increasingly alive high — finishing is a decision, not a
        // formality. Mass resists: heavy layers barely move.
        if (support && state.groundY - topOf(b) > 150) {
          const sway = Math.sin(state.time * 1.3 + b.y * 0.02) * 26;
          b.vx += (sway / blockMass(b.kind)) * stepSize;
        }
        // Settled, but a resting block with real horizontal velocity SLIDES:
        // friction bleeds it, it does not vanish. Zeroing vx every substep
        // made the gust decoration — it could add at most ~2.3 px/s per frame
        // against a 25 px/s un-rest threshold that was never reached.
        // Slide friction is mass-scaled: heavy keeps its momentum longer.
        if (Math.abs(b.vx) > 0.5) {
          b.x += b.vx * stepSize;
          b.vx *= Math.max(0, 1 - (state.friction * 6 * stepSize) / Math.sqrt(blockMass(b.kind)));
          if (Math.abs(b.vx) <= 0.5) b.vx = 0;
        } else {
          b.vx = 0;
        }
        b.vy = 0; b.omega = 0;
        b.angleVa *= Math.max(0, 1 - 8 * stepSize);
        if (Math.abs(b.angleVa) < 0.001) b.angleVa = 0;
        continue;
      }
      b.resting = false;
      b.vy += state.gravity * stepSize;
      b.vx *= Math.max(0, 1 - state.friction * stepSize);
      b.x += b.vx * stepSize;
      b.y += b.vy * stepSize;
      b.angleVa += b.omega * stepSize;
      b.omega *= Math.max(0, 1 - 0.6 * stepSize);
    }

    // 2. Stacking collisions: a falling block lands ON the block below.
    //    Resolve lowest pairs first so stacks settle bottom-up.
    const ordered = [...state.blocks].sort((a, b) => b.y - a.y);
    for (const b of ordered) {
      // Combined contact span across everything b is landing on: a bridging
      // block touches two supports with its centre over the gap, and must
      // not tip off the first contact it is checked against.
      let contactMin = Infinity;
      let contactMax = -Infinity;
      for (const o of state.blocks) {
        if (o === b || o.y <= b.y) continue;
        const lo = Math.max(leftOf(b), leftOf(o));
        const hi = Math.min(rightOf(b), rightOf(o));
        if (hi - lo <= 2) continue;
        const pen = bottomOf(b) - topOf(o);
        if (pen <= 0 || pen > b.h) continue;
        contactMin = Math.min(contactMin, lo);
        contactMax = Math.max(contactMax, hi);
      }
      for (const o of state.blocks) {
        if (o === b || o.y <= b.y) continue; // o must be below b
        const minX = Math.max(leftOf(b), leftOf(o));
        const maxX = Math.min(rightOf(b), rightOf(o));
        if (maxX - minX <= 2) continue;
        const pen = bottomOf(b) - topOf(o);
        if (pen <= 0 || pen > b.h) continue; // not touching, or already past
        if (b.x < contactMin || b.x > contactMax) {
          // COM beyond the contact edge: tip off the corner and fall past
          // it — never hover with velocity killed by the contact.
          const dir = b.x < minX ? -1 : 1;
          b.omega = dir * Math.max(Math.abs(b.omega), 1.6);
          b.vx = dir * Math.max(Math.abs(b.vx), 55);
          b.wasStacked = true;
          continue;
        }
        b.y -= pen;
        if (b.vy > 160) {
          b.vy = -b.vy * state.restitution * 0.4; // small bounce on a hard landing
        } else {
          // Mass landing (fix300 #26): a much heavier block landing on a
          // lighter support shoves it — heavy belongs at the base.
          if (blockMass(b.kind) >= 2 * blockMass(o.kind) && o.resting) {
            o.vx += (b.x < o.x ? -1 : 1) * 14 + b.vx * 0.5;
          }
          b.vy = 0;
          b.vx *= 1 - state.friction;
          if (Math.abs(b.vx) < 4) b.vx = 0;
          b.omega *= 0.4;
          b.resting = true;
          b.wasStacked = true;
        }
      }
    }

    // 3. Ground contact.
    for (const b of state.blocks) {
      const pen = bottomOf(b) - state.groundY;
      if (pen <= 0) continue;
      b.y -= pen;
      if (b.vy > 220) {
        b.vy = -b.vy * state.restitution;
        b.omega *= 0.5;
      } else {
        b.vy = 0;
        b.vx *= 1 - state.friction;
        if (Math.abs(b.vx) < 4) b.vx = 0;
        b.omega *= 0.4;
        if (Math.abs(b.angleVa) <= 0.5) b.resting = true;
      }
    }
  }
}

/** Tower height in px above the ground (0 when empty). */
export function towerHeight(state: GravityState): number {
  return Math.max(0, state.groundY - stackTopY(state));
}

/**
 * One frame of wind (fix300 #26). The old gust fed every block the same
 * vx — a conveyor belt that carried the whole tower sideways, spammable
 * forever. Wind now prices mass and height: accel is divided by mass,
 * scaled by how high the block sits, and blocks resting on the ground
 * (the base) barely feel it. The surface limits gusts to GUSTS_PER_RUN.
 */
export function applyGust(state: GravityState, dir: 1 | -1, dt: number, strength = 150): void {
  for (const b of state.blocks) {
    const heightFrac = Math.max(0, Math.min(1, (state.groundY - bottomOf(b)) / Math.max(1, state.groundY)));
    const baseFactor = bottomOf(b) >= state.groundY - 0.5 ? 0.15 : 0.35 + heightFrac;
    b.vx += (dir * strength * baseFactor * dt) / blockMass(b.kind);
  }
}

/**
 * Where a dragged block may be released (fix300 #26): inside the arena and
 * never below the ground line — releasing under the plank used to teleport
 * the block up onto it via ground-contact resolution.
 */
export function clampDrop(state: GravityState, kind: BlockKind, x: number, y: number): { x: number; y: number } {
  const w = kind === 'light' ? 60 : kind === 'mid' ? 50 : 40;
  const h = kind === 'light' ? 20 : 25;
  return {
    x: Math.max(w / 2, Math.min(ARENA_W - w / 2, x)),
    y: Math.max(h / 2, Math.min(state.groundY - h / 2, y)),
  };
}

/** The run is won: goal height reached, settled, standing, within budget. */
export function hasWon(state: GravityState): boolean {
  return (
    state.blocks.length > 0 &&
    state.blocks.length <= BLOCK_BUDGET &&
    towerHeight(state) >= GOAL_HEIGHT &&
    state.blocks.every((b) => b.resting) &&
    !hasToppled(state)
  );
}

/**
 * The tower has toppled when a block tips past ~28°, or a former stack
 * member ends up resting on the ground (it fell off the tower).
 */
export function hasToppled(state: GravityState): boolean {
  for (const b of state.blocks) {
    if (Math.abs(b.angleVa) > 0.5) return true;
    if (b.wasStacked && b.resting && bottomOf(b) >= state.groundY - 0.5) {
      // On the floor after being stacked — unless it IS the base with
      // another block still resting on it.
      const carries = state.blocks.some((o) => o !== b && o.resting && Math.abs(topOf(b) - bottomOf(o)) <= 6);
      if (!carries) return true;
    }
  }
  return false;
}
