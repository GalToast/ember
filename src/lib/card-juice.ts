/**
 * Card swipe juice — the pure math behind bend / tilt / spring / overshoot.
 *
 * Kept DOM-free (like card-fit) so the feel is unit-testable: Card.svelte
 * owns pointer events and the rAF loop, this module owns the numbers.
 *
 * The model (v2, 2026-12-30 — Fred: "card bend when swiping not top"):
 * a rigid rotateY reads as a tilting slab, not bending paper. So the pose is
 * built from one signed `flex` value (-1..1) driven by drag distance AND
 * velocity through tanh curves — soft at first touch, saturating instead of
 * hitting a hard cap mid-gesture — and every cue derives from that one value
 * so they can never disagree:
 *   · rotateY curl (leading edge toward the viewer) + skewY paper shear
 *   · foreshortening (scaleX) + lift toward the viewer (translateZ)
 *   · a moving specular crease + leading-edge highlight / trailing shade,
 *     exposed as CSS vars for the .bend-light overlay in Card.svelte
 *   · a throw shadow that slides opposite the drag and deepens with lift
 * The card still pivots around the grab point (pull the top and it torques,
 * pull the bottom and it mostly slides), and a sub-threshold release is a
 * real underdamped spring — it overshoots past rest and wobbles home.
 * Card.svelte additionally low-passes the rendered pose toward the pointer
 * target each frame, so irregular pointer-event timing can't jitter/flicker
 * the bend, and the trailing edge visibly lags the finger like paper.
 */

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Resistance past `limit`: the drag follows at 35% so a fling reads as
 *  released tension rather than a slide. */
export function rubberBand(raw: number, limit: number): number {
  const a = Math.abs(raw);
  return a <= limit ? raw : Math.sign(raw) * (limit + (a - limit) * 0.35);
}

export interface DragPose {
  /** rubber-banded horizontal offset, px */
  dx: number;
  /** rubber-banded vertical offset, px (already damped by the caller) */
  dy: number;
  /** smoothed pointer velocity, px/ms */
  vx: number;
  /** grab point relative to card centre, -1..1 on each axis */
  grabX: number;
  grabY: number;
}

export interface DragTransform {
  css: string;
  /** in-plane rotation, deg */
  rot: number;
  /** perspective bend around the vertical axis, deg */
  bendY: number;
  /** signed flex -1..1: the single value every bend cue derives from */
  flex: number;
  /** transform-origin percentages (the pivot under the finger) */
  originX: number;
  originY: number;
}

export function dragTransform({ dx, dy, vx, grabX, grabY }: DragPose): DragTransform {
  const gx = clamp(grabX, -1, 1);
  const gy = clamp(grabY, -1, 1);
  // Flex: distance bends the paper, velocity bends it further — a fast flick
  // curls hard even at small offset, a slow drag to the same offset stays
  // flatter. tanh keeps first-touch soft and saturation smooth (no cap hit).
  const flex = clamp(Math.tanh(dx / 115) * 0.88 + Math.tanh(vx / 1.4) * 0.3, -1, 1);
  const flexAbs = Math.abs(flex);
  // Torque: pulling the top edge (grabY=-1) rotates the card most; pulling
  // the bottom edge (grabY=+1) mostly slides it.
  const torque = 0.78 - 0.34 * gy;
  const rot = clamp((Math.tanh(dx / 190) * 9.5 + vx * 2.2) * torque, -11, 11);
  // Curl: leading edge toward the viewer. 16deg at full flex, but through a
  // longer 1150px lens than v1's 900px, so the edge foreshortens without the
  // prompt text re-rasterising under the finger (the old text glitch).
  const bendY = -flex * 16;
  // Vertical curl follows the damped dy and where the card was grabbed:
  // dragging right while holding the top tips the top edge away, etc.
  const bendX = clamp(dy / 34 - gy * flexAbs * 2.4, -6, 6);
  // Paper shear: the free edge lags the held edge.
  const skew = flex * 3.2;
  // Foreshortening + lift: a bent card is narrower on screen and closer.
  const scaleX = 1.008 - 0.05 * flexAbs;
  const scaleY = 1.008 + 0.014 * flexAbs;
  const lift = flexAbs * 16; // px toward viewer (translateZ under perspective)
  // Pivot near — not exactly on — the finger: full grab-origin swung the
  // card like a door on its hinge; 30% keeps the torque, kills the swing.
  const originX = 50 + gx * 30;
  const originY = 50 + gy * 30;
  // Specular crease sits between centre and the leading edge and travels
  // with flex; the overlay gradient reads these vars (see Card.svelte).
  const crease = 50 + flex * 30;
  const css =
    `transform: perspective(1150px) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, ${lift.toFixed(1)}px) ` +
    `rotate(${rot.toFixed(2)}deg) rotateY(${bendY.toFixed(2)}deg) rotateX(${bendX.toFixed(2)}deg) ` +
    `skewY(${skew.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}); ` +
    `transform-origin: ${originX.toFixed(1)}% ${originY.toFixed(1)}%; ` +
    `--flex: ${flex.toFixed(3)}; --flex-abs: ${flexAbs.toFixed(3)}; --crease: ${crease.toFixed(1)}%; ` +
    `--shadow-x: ${(-flex * 30).toFixed(1)}px; --lift: ${lift.toFixed(1)}px;`;
  return { css, rot, bendY, flex, originX, originY };
}

/**
 * Exit pose for a committed swipe. Same transform function list, same pivot
 * and same bend vars as dragTransform, so the CSS transition interpolates
 * from the exact held pose — v1's fixed fly pose snapped the origin back to
 * centre and dropped the shading vars on release. The card arcs up, curls
 * away and shrinks a touch: thrown paper, not a sliding slab.
 */
export function flyTransform(dir: 'right' | 'left', grabX: number, grabY: number): string {
  const s = dir === 'right' ? 1 : -1;
  const originX = 50 + clamp(grabX, -1, 1) * 30;
  const originY = 50 + clamp(grabY, -1, 1) * 30;
  return (
    `transform: perspective(1150px) translate3d(${s * 135}%, -6%, 0px) ` +
    `rotate(${(s * 15).toFixed(2)}deg) rotateY(${(-s * 19).toFixed(2)}deg) rotateX(-3.00deg) ` +
    `skewY(${(s * 3.2).toFixed(2)}deg) scale(0.940, 0.985); ` +
    `transform-origin: ${originX.toFixed(1)}% ${originY.toFixed(1)}%; ` +
    `--flex: ${s.toFixed(3)}; --flex-abs: 1.000; --crease: ${(50 + s * 30).toFixed(1)}%; ` +
    `--shadow-x: ${(-s * 30).toFixed(1)}px; --lift: 16.0px; opacity: 0;`
  );
}

/**
 * Frame-rate-independent pose smoothing: move `current` toward `target`
 * with a ~42ms time constant. Pointer events arrive irregularly (and in
 * bursts on some Android WebViews); rendering the raw target made the bend
 * jitter/flicker. The lag is also the paper feel — the body trails the
 * finger, then catches up and settles with no overshoot of its own.
 */
export function smoothToward(current: number, target: number, dtSeconds: number): number {
  const dt = clamp(dtSeconds, 0, 0.1);
  const k = 1 - Math.exp(-dt / 0.042);
  const next = current + (target - current) * k;
  return Math.abs(target - next) < 0.05 ? target : next;
}

/* ---- spring-back -------------------------------------------------------
 * Underdamped (zeta ~= 0.5): released off-centre it crosses rest, overshoots
 * to the other side, and wobbles home in ~450ms. Semi-implicit Euler at rAF
 * rate is stable for these constants; dt is clamped so a backgrounded tab
 * can't take one giant step and explode. */
export const SPRING_K = 180; // stiffness, 1/s^2
export const SPRING_C = 13.5; // damping, 1/s  (2*sqrt(k) ~= 26.8 => zeta 0.5)

export interface SpringState {
  x: number; // px from rest
  v: number; // px/s
}

export function springStep(s: SpringState, dtSeconds: number): SpringState {
  const dt = clamp(dtSeconds, 0, 1 / 30);
  const a = -SPRING_K * s.x - SPRING_C * s.v;
  const v = s.v + a * dt;
  return { x: s.x + v * dt, v };
}

export const springSettled = (s: SpringState) => Math.abs(s.x) < 0.4 && Math.abs(s.v) < 14;
