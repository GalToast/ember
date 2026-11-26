/**
 * Art recipe → presentation mapping.
 *
 * The pipeline emits one recipe per card ({card_id, pose, camera, props, motion, anatomy,
 * heat_tokens, verified_frames}); the engine has to turn that metadata into something a band can
 * render. This module is deliberately PURE and content-free: it does not know what a pose looks like,
 * it only knows how a recipe's numbers become timing, easing and intensity, so 600 recipes share one
 * grammar instead of 600 bespoke animations.
 *
 * The owner's design principle — loops that BUILD, intensify, then HOLD on the strongest beat rather
 * than repeat flat — is expressed here as phase percentages, so every band built on this module has
 * the same shape even when the art differs.
 */
import type { HeatLevel } from './schema';

export interface ArtMotion {
  envelope: string;
  hold_beat: string;
  pace: number; // seconds per loop
}

export interface ArtAnatomy {
  openness: [number, number];
  cum: boolean;
}

export interface ArtRecipe {
  card_id: string;
  pose: string;
  camera: string;
  props?: unknown[];
  motion: ArtMotion;
  anatomy: ArtAnatomy;
  heat_tokens: { glow: number; rim: number };
  verified_frames?: string[];
}

export type ArtCssVars = Record<string, string>;

/** Known envelopes. Unknown values fall back rather than throwing: the rig may add vocabulary. */
const ENVELOPE_EASING: Record<string, string> = {
  standard: 'cubic-bezier(0.42, 0, 0.58, 1)',
  slow: 'cubic-bezier(0.33, 0, 0.67, 1)',
  deliberate: 'cubic-bezier(0.4, 0, 0.6, 1)',
  urgent: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
  rising: 'cubic-bezier(0.15, 0.85, 0.25, 1)',
  wave: 'cubic-bezier(0.45, 0.05, 0.55, 0.95)',
};

export const DEFAULT_EASING = 'cubic-bezier(0.42, 0, 0.58, 1)';

/**
 * Build → intensify → HOLD → release, as keyframe percentages. Every band consumes these, so the
 * "hold on the strongest beat" rule cannot drift per scene.
 */
export interface PhaseMap {
  build: number;
  intensify: number;
  hold: number;
  release: number;
  reset: number;
}

export const PHASES: PhaseMap = { build: 0, intensify: 38, hold: 72, release: 88, reset: 100 };

/** Hold beats name WHERE the peak lands; they shift the hold phase, not the shape. */
const HOLD_BEAT_OFFSET: Record<string, number> = {
  deepest: 0,
  greatest: 0,
  peak: 0,
  final: 2,
  last: 2,
  mid: -6,
};

export function envelopeToEasing(envelope: string): { easing: string; known: boolean } {
  const key = String(envelope ?? '').trim().toLowerCase();
  const easing = ENVELOPE_EASING[key];
  return easing ? { easing, known: true } : { easing: DEFAULT_EASING, known: false };
}

/** Phase percentages for a recipe, with the hold shifted by its named beat. */
export function phasesFor(recipe: Pick<ArtRecipe, 'motion'>): PhaseMap {
  const beat = String(recipe?.motion?.hold_beat ?? '').trim().toLowerCase();
  const offset = HOLD_BEAT_OFFSET[beat] ?? 0;
  const hold = Math.min(PHASES.release - 2, Math.max(PHASES.intensify + 2, PHASES.hold + offset));
  return { ...PHASES, hold };
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

/** The heat scale the recipe lint warns about: 0.4 + level*0.06, capped at 1. */
export function heatGlow(level: number): number {
  return +clamp01(0.4 + (Number.isFinite(level) ? level : 0) * 0.06).toFixed(2);
}

/**
 * Recipe → CSS custom properties for the band. Keys are stable so a component can rely on them.
 * Out-of-range values are CLAMPED rather than rejected here: the recipe lint is the place that fails
 * a bad recipe, and the renderer's job is to never emit NaN or a 0s animation.
 */
export function recipeToCssVars(recipe: ArtRecipe, heatLevel?: HeatLevel): ArtCssVars {
  const pace = Number(recipe?.motion?.pace);
  const duration = Number.isFinite(pace) ? Math.min(60, Math.max(1, pace)) : 7;
  const { easing } = envelopeToEasing(recipe?.motion?.envelope ?? '');
  const phases = phasesFor(recipe);
  const [a, b] = recipe?.anatomy?.openness ?? [0, 0];
  const glow = clamp01(recipe?.heat_tokens?.glow ?? heatGlow(Number(heatLevel ?? 0)));
  const rim = clamp01(recipe?.heat_tokens?.rim ?? 0.6);

  return {
    '--art-duration': `${duration}s`,
    '--art-easing': easing,
    '--art-build': `${phases.build}%`,
    '--art-intensify': `${phases.intensify}%`,
    '--art-hold': `${phases.hold}%`,
    '--art-release': `${phases.release}%`,
    '--art-glow': String(+glow.toFixed(2)),
    '--art-rim': String(+rim.toFixed(2)),
    '--art-open-a': String(+clamp01(a).toFixed(2)),
    '--art-open-b': String(+clamp01(b).toFixed(2)),
    '--art-cum': recipe?.anatomy?.cum ? '1' : '0',
  };
}

/**
 * Reduced motion keeps the HEAT (glow/rim) and drops the movement, so the card still escalates with
 * intensity without animating. Returned as a style object to merge over recipeToCssVars().
 */
export function reducedMotionVars(): ArtCssVars {
  return { '--art-duration': '0s', '--art-motion': 'none' };
}

/** Stable data attributes so CSS can select a pose/camera without a class explosion. */
export function recipeDataAttrs(recipe: ArtRecipe): Record<string, string> {
  const safe = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return { 'data-pose': safe(recipe?.pose), 'data-camera': safe(recipe?.camera) };
}
