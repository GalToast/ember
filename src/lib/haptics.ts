// Ember haptics — thin guard around navigator.vibrate.
// No-op when the Vibration API is missing (desktop, restricted WebViews).
// Vocabulary (pattern ms -> meaning):
//   deal   : 10ms  — card dealt in
//   next   : 12ms  — card flies toward next
//   skip   :  8ms  — card flies toward skip
//   bomb   : 10+10ms — spice bomb dealt
//   landed : 18ms  — wheel lands on its segment
//   tap    :  6ms  — light minigame tap (Stack beat taps)
//
// Rule: vibrate() honors the same mute switch as audio (ember.muted), read
// directly so this module stays rune-free for esbuild-bundled tests.

function vibrate(ms: number) {
  if (typeof navigator === 'undefined' || !navigator.vibrate) return;
  try {
    if (localStorage.getItem('ember.muted') === '1') return;
    navigator.vibrate(ms);
  } catch { /* best effort — haptics are never critical */ }
}

export const haptics = {
  /** fired when a fresh card is dealt in (card-art treatment: the draw lands) */
  deal: () => vibrate(10),
  /** fired when a card flies out toward "next" */
  next: () => vibrate(12),
  /** fired when a card flies out toward "skip" */
  skip: () => vibrate(8),
  /** double 10ms pulse when a fresh spice bomb is dealt */
  bomb: () => {
    vibrate(10);
    setTimeout(() => vibrate(10), 18);
  },
  /** fired when the wheel lands on its segment (fired when the wheel lands on its segment) */
  landed: () => vibrate(18),
  /** light minigame tap (Stack beat taps) */
  tap: () => vibrate(6),
};