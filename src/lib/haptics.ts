// Ember haptics — thin guard around navigator.vibrate.
// No-op when the Vibration API is missing (desktop, restricted WebViews).
// Vocabulary (pattern ms -> meaning):
//   deal   : 10ms  — card dealt in
//   next   : 12ms  — card flies toward next
//   skip   :  8ms  — card flies toward skip
//   bomb   : 10+10ms — spice bomb dealt
//   landed : 18ms  — wheel lands on its segment
//   tap    :  6ms  — light minigame tap (Stack beat taps)
//   vibe   :  setup vibe pick, felt intensity follows the vibe's heat —
//            chill 6ms, mixup 8ms, heat 12ms, deep vibes a double pulse
//   start  :  14+14ms double — the night begins

export const HAPTIC_MS = {
  deal: 10,
  next: 12,
  skip: 8,
  bomb: 10,
  bombGap: 18,
  landed: 18,
  tap: 6,
  vibeChill: 6,
  vibeMixup: 8,
  vibeHeat: 12,
  vibeDeep: 12,
  vibeDeepGap: 26,
  start: 14,
  startGap: 30,
} as const;
//
// Rule: vibrate() honors the same mute switch as audio — the shared
// in-memory switch in mute.ts (100-bug #97), not a fresh localStorage read
// that could disagree with audio after a failed persist. mute.ts is
// rune-free, so this module stays importable by strip-types tests.
import { sharedMuted } from './mute.ts';

function vibrate(ms: number) {
  if (typeof navigator === 'undefined' || !navigator.vibrate) return;
  try {
    if (sharedMuted()) return;
    navigator.vibrate(ms);
  } catch { /* best effort — haptics are never critical */ }
}

export const haptics = {
  /** fired when a fresh card is dealt in (card-art treatment: the draw lands) */
  deal: () => vibrate(HAPTIC_MS.deal),
  /** fired when a card flies out toward "next" */
  next: () => vibrate(HAPTIC_MS.next),
  /** fired when a card flies out toward "skip" */
  skip: () => vibrate(HAPTIC_MS.skip),
  /** double 10ms pulse when a fresh spice bomb is dealt */
  bomb: () => {
    vibrate(HAPTIC_MS.bomb);
    setTimeout(() => vibrate(HAPTIC_MS.bomb), HAPTIC_MS.bombGap);
  },
  /** fired when the wheel lands on its segment (fired when the wheel lands on its segment) */
  landed: () => vibrate(HAPTIC_MS.landed),
  /** light minigame tap (Stack beat taps) */
  tap: () => vibrate(HAPTIC_MS.tap),
  /** setup vibe pick — the thumb feels the temperature it chose */
  vibe: (id: string) => {
    if (id === 'chill') vibrate(HAPTIC_MS.vibeChill);
    else if (id === 'heat') vibrate(HAPTIC_MS.vibeHeat);
    else if (id === 'inferno' || id === 'extreme' || id === 'mindfuck') {
      vibrate(HAPTIC_MS.vibeDeep);
      setTimeout(() => vibrate(HAPTIC_MS.vibeDeep), HAPTIC_MS.vibeDeepGap);
    } else vibrate(HAPTIC_MS.vibeMixup);
  },
  /** the night begins — a heartbeat double */
  start: () => {
    vibrate(HAPTIC_MS.start);
    setTimeout(() => vibrate(HAPTIC_MS.start), HAPTIC_MS.startGap);
  },
};