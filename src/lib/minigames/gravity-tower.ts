/**
 * Gravity Tower — pure spatial/physics tower prototype.
 * NO dice, NO text prompts. 2D rigid-body-lite for axis-aligned blocks.
 * Fred directive: actual physics and game loop, non-word-based.
 *
 * Geometry: {x, y, w, h, vx, vy, angleVa} boxes.
 * - x,y = centre position (px)
 * - w,h = dimensions (px)  
 * - vx,vy = velocity (px/s)
 * - angleVa = tilt angle in radians (CCW from horizontal)
 *
 * Physics: fixed-dt substeps, AABB collision with positional correction,
 *          friction, and angular topple via support-polygon check.
 * Deterministic: same initial state + same dt → same final state.
 */

export type BlockKind = 'light' | 'mid' | 'heavy';

export interface Block {
  id: string;
  kind: BlockKind;
  /** centre x position (px) */
  x: number;
  /** centre y position (px) */
  y: number;
  /** width (px) */
  w: number;
  /** height (px) */
  h: number;
  /** x-velocity (px/s) */
  vx: number;
  /** y-velocity (px/s) */
  vy: number;
  /** tilt angle in radians (CCW from +x) */
  angleVa: number;
  /** angular velocity rad/s */
  omega: number;
}

export interface GravityState {
  /** all blocks in the tower */
  blocks: Block[];
  /** ground y position (px) — blocks rest on or above this */
  groundY: number;
  /** gravity acceleration (px/s²) */
  gravity: number;
  /** horizontal friction coefficient (0 = none, 1 = strong) */
  friction: number;
  /** vertical restitution (0 = sticky, 1 = bouncy) */
  restitution: number;
  /** fixed timestep per substep (s) — total step = dt = substeps * dtSub */ */
  dtSub: number;
  /** number of substeps per step */ */
  substeps: number;
  /** next block id generator */ */
  nextId: number;
}

/** Create a new gravity state with given ground level and physics params. */
export function createState(opts: {
  groundY: number;
  gravity?: number;
  friction?: number;
  restitution?: number;
  dtSub?: number;
  substeps?: number;
}): GravityState {
  const groundY = opts.groundY ?? 0;
  const gravity = opts.gravity ?? 800; // px/s² — reasonable for a "light" feel
  const friction = opts.friction ?? 0.15;
  const restitution = opts.restitution ?? 0.3;
  const dtSub = opts.dtSub ?? 1 / 60; // 60 Hz fixed timestep
  const substeps = opts.substeps ?? 4; // 4 substeps per logical step → 15 Hz logical
  return {
    blocks: [],
    groundY,
    gravity,
    friction,
    restitution,
    dtSub,
    substeps,
    nextId: 1,
  };
}

/** Spawn a new block of the given kind at the top of the tower. */
export function spawnBlock(state: GravityState, kind: BlockKind): Block {
  const id = `b${state.nextId++}`;
  // Start at the top, centered above the ground with some x offset for determinism
  const w = kind === 'light' ? 60 : kind === 'mid' ? 50 : 40;
  const h = kind === 'light' ? 20 : 25;
  // Place on top of existing stack or at ground level
  const towerHeight = towerHeightFn(state);
  const x = (600 - w) / 2; // spawn centered in 600px wide arena
  const y = towerHeight + h / 2 + 10; // start slightly above the stack
  return {
    id,
    kind,
    x, y, w, h,
    vx: 0, vy: 0, angleVa: 0, omega: 0,
  };
}

/** Apply an impulse with drag to a block (pointer-release simulation). */
export function applyImpulseDrag(block: Block, impulsePx: number, angleRad: number, drag: number): void {
  const speed = impulsePx; // pixels per frame → convert to px/s via step timing
  block.vx = Math.cos(angleRad) * speed;
  block.vy = Math.sin(angleRad) * speed;
  block.omega = -sign(drag) * 2; // opposing spin from drag
}

/** Helper: sign of a number */
function sign(x: number): number { return x < 0 ? -1 : x > 0 ? 1 : 0; }

/** Compute the support span (projected x-range) for a block given its tilt. */
function supportSpan(block: Block): { min: number; max: number } {
  // For a rectangle centered at (x,y) with width w, height h, and angle a:
  // The four corners' x-projections determine the support interval.
  const { x, y: _y, w, h, angleVa: a } = block;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  // Corner offsets from centre: (±w/2, ±h/2)
  const corners = [
    { dx: w / 2, dy: h / 2 },
    { dx: -w / 2, dy: h / 2 },
    { dx: -w / 2, dy: -h / 2 },
    { dx: w / 2, dy: -h / 2 },
  ];
  const proj = corners.map(({ dx, dy }) => x + dx * ca + dy * sa); // x-projection after rotation
  return { min: Math.min(...proj), max: Math.max(...proj) };
}

/** Check if a block's COM projection is within its support span on the block below. */
function isStableOnBelow(block: Block, below: Block | null): boolean {
  if (!below) return true; // no block underneath → stable on ground
  const span = supportSpan(block);
  const belowSpan = supportSpan(below);
  // Block is stable if its projection overlaps the support span of the block below
  return span.max >= belowSpan.min && span.max <= belowSpan.max + 1e-3; // overlap check; be generous
  // Simplified: if the block's centre x is within the below block's horizontal span + half its own width
  // const blockCenter = block.x;
  // const belowLeft = below.x - below.w / 2;
  // const belowRight = below.x + below.w / 2;
  // return blockCenter >= belowLeft && blockCenter <= belowRight;
}

/** Perform one physics step with fixed-dt substeps. */
export function stepPhysics(state: GravityState, dt: number): void {
  if (state.blocks.length === 0) return;
  // Fixed timestep integration with substeps for determinism and stability
  const deltaT = dt ?? state.dtSub; // use logical dt if provided, else substep width
  const stepSize = deltaT / state.substeps; // each substep duration

  // Process all blocks through the same substeps
  for (let s = 0; s < state.substeps; s++) {
    // 1. Apply gravity and integrate velocities (Euler for determinism)
    for (const b of state.blocks) {
      // Gravity only affects vertical velocity
      b.vy += state.gravity * stepSize;
      // Apply friction to horizontal velocity (linear drag)
      const frictionFactor = 1 - state.friction * stepSize;
      b.vx *= frictionFactor;
      // Integrate position
      b.x += b.vx * stepSize;
      b.y += b.vy * stepSize;
      // Integrate angle (angular toppling approximation)
      // If COM projection outside support span → apply rotational acceleration toward fall
      const hasBelow = state.blocks.some(b2 => b2.id !== b.id && Math.abs(b2.y - b.y) < 50); // rough "below" check
      if (hasBelow && !isStableOnBelow(b, /* find block below */ null)) {
        // Topple: accelerate rotation toward falling direction based on COM position
        const span = supportSpan(b);
        // If COM (block.x) is left of support min, fall CCW; if right, fall CW
        if (b.x < span.min) {
          b.omega += -0.5 * stepSize; // rotate CCW (negative)
        } else if (b.x > span.max) {
          b.omega += 0.5 * stepSize; // rotate CW (positive)
        }
      }
      b.angleVa += b.omega * stepSize;
    }

    // 2. AABB collision detection & resolution (pairwise)
    for (let i = 0; i < state.blocks.length; i++) {
      for (let j = i + 1; j < state.blocks.length; j++) {
        const a = state.blocks[i];
        const b = state.blocks[j];
        if (aabbCollision(a, b)) {
          resolveCollision(a, b, state.friction, state.restitution);
        }
      }
    }

    // 3. Ground collision for each block
    for (const b of state.blocks) {
      // Ground: y + h/2 + (rotational offset) hits ground
      // For simplicity with small angles, check centre-y + half-height
      const effectiveH = Math.abs(Math.cos(b.angleVa)) * b.h / 2 + Math.abs(Math.sin(b.angleVa)) * b.w / 2;
      if (b.y + effectiveH / 2 > state.groundY) {
        // Push block down to ground level
        const penetration = b.y + effectiveH / 2 - state.groundY;
        b.y -= penetration;
        // Vertical velocity bounce with restitution
        b.vy = -b.vy * state.restitution;
        // Kill residual angular velocity on solid ground contact
        b.omega *= 0.5; // damp rotation
      }
    }
  }
}

/** Check AABB collision between two blocks, accounting for rotation. */
function aabbCollision(a: Block, b: Block): boolean {
  // Convert each block's AABB in its rotated frame to world AABB
  const ax = getRotatedAABB(a);
  const bx = getRotatedAABB(b);
  // Simple overlap test on x and y intervals — sufficient for small tilt angles
  return ax.min < bx.max && ax.max > bx.min && ay.min < by.max && ay.max > by.min; // placeholder — will implement properly below
}

function getRotatedAABB(b: Block): { min: number; max: number; minY: number; maxY: number } {
  const { x, y, w, h, angleVa: a } = b;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  // Four corners in local space, transformed to world
  const corners = [
    { dx: w / 2, dy: h / 2 },
    { dx: -w / 2, dy: h / 2 },
    { dx: -w / 2, dy: -h / 2 },
    { dx: w / 2, dy: -h / 2 },
  ];
  const projX = corners.map(({ dx, dy }) => x + dx * ca + dy * sa);
  const projY = corners.map(({ dx, dy }) => y + dx * sa - dy * ca); // y-rotation transform (CW positive)
  return {
    min: Math.min(...projX),
    max: Math.max(...projX),
    minY: Math.min(...projY),
    maxY: Math.max(...projY),
  };
}

/** Resolve a collision between two blocks with positional correction + friction. */
function resolveCollision(a: Block, b: Block, friction: number, restitution: number): void {
  // Translational overlap resolution (push apart along minimum translation vector)
  const overlapX = (a.w / 2 + b.w / 2) - Math.abs(a.x - b.x);
  const overlapY = (a.h / 2 + b.h / 2) - Math.abs(a.y - b.y);
  if (overlapX > 0 && overlapY > 0) {
    // Resolve by separating along the shallowest axis
    if (overlapX < overlapY) {
      // Horizontal separation
      const dir = sign(b.x - a.x);
      a.x -= overlapX / 2 * dir;
      b.x += overlapX / 2 * dir;
      // Friction: reduce horizontal velocity component
      const vDiff = a.vx - b.vx;
      a.vx -= vDiff * friction * 0.5;
      b.vx += vDiff * friction * 0.5;
    } else {
      // Vertical separation (ground-like)
      const dir = sign(b.y - a.y);
      a.y -= overlapY / 2 * dir;
      b.y += overlapY / 2 * dir;
      // Vertical velocity with restitution already applied in stepPhysics
    }
  }
}

/** Compute the tower height (y-position of the highest block tops). */
export function towerHeight(state: GravityState): number {
  if (state.blocks.length === 0) return state.groundY;
  // For each block, compute its top y in its rotated state, take the maximum
  let maxTop = state.groundY;
  for (const b of state.blocks) {
    // Rough top computation: centre y + half effective height
    const effectiveH = Math.abs(Math.cos(b.angleVa)) * b.h / 2 + Math.abs(Math.sin(b.angleVa)) * b.w / 2;
    const top = b.y + effectiveH / 2;
    if (top > maxTop) maxTop = top;
  }
  return maxTop;
}

/** Check if the tower has toppled (any block's angle exceeds threshold or is unsupported). */
export function hasToppled(state: GravityState): boolean {
  // Topple if any block has extreme angle or fails support check
  const maxAngle = Math.max(...state.blocks.map(b => Math.abs(b.angleVa)));
  if (maxAngle > 0.5) return true; // >~28 degrees → toppled
  // Check support for all non-ground blocks
  for (const b of state.blocks) {
    if (!isStableOnBelow(b, null)) return true; // no valid support → toppled
  }
  return false;
}