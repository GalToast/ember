/**
 * Card swipe juice — the pure math behind bend / tilt / spring / overshoot.
 *
 * Kept DOM-free (like card-fit) so the feel is unit-testable: Card.svelte
 * owns pointer events and the rAF loop, this module owns the numbers.
 *
 * The model, in one breath: the card pivots around the grab point (pull the
 * top and it torques clockwise, pull the bottom and it barely turns), the
 * leading edge curls toward the viewer (perspective rotateY + a whisper of
 * skewY reads as paper bend), the body squashes a touch as tension builds,
 * and a sub-threshold release is a real underdamped spring — it overshoots
 * past rest and wobbles home instead of easing to a stop.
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
  /** transform-origin percentages (the pivot under the finger) */
  originX: number;
  originY: number;
}

export function dragTransform({ dx, dy, vx, grabX, grabY }: DragPose): DragTransform {
  // Torque: pulling the top edge (grabY=-1) rotates the card most; pulling
  // the bottom edge (grabY=+1) mostly slides it. Velocity adds lean, so a
  // fast flick tips further than a slow drag to the same offset.
  const torque = 0.75 - 0.35 * clamp(grabY, -1, 1);
  const rot = clamp((dx / 20 + vx * 2.8) * torque, -12, 12);
  // Bend: leading edge curls toward the viewer. Capped hard — rotating text
  // further re-rasterises the prompt under the finger (the old text glitch).
  const bendY = clamp(-dx / 22 - vx * 3.6, -13, 13);
  const bendX = clamp(dy / 42, -5, 5);
  const skew = clamp(dx / 80, -3, 3);
  // Squash & stretch: tension compresses the drag axis, stretches the other,
  // and the whole card lifts ~1% off the table while held.
  const tension = Math.min(1, Math.abs(dx) / 220);
  const scaleX = 1.012 - 0.03 * tension;
  const scaleY = 1.012 + 0.018 * tension;
  const originX = 50 + clamp(grabX, -1, 1) * 38;
  const originY = 50 + clamp(grabY, -1, 1) * 38;
  const css =
    `transform: perspective(900px) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) ` +
    `rotate(${rot.toFixed(2)}deg) rotateY(${bendY.toFixed(2)}deg) rotateX(${bendX.toFixed(2)}deg) ` +
    `skewY(${skew.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}); ` +
    `transform-origin: ${originX.toFixed(1)}% ${originY.toFixed(1)}%;`;
  return { css, rot, bendY, originX, originY };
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
