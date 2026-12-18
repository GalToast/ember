# UI1 — icon accessibility + haptic vocabulary (#16) — 2026-12-18

Main-lane implementation after two worker route failures (NVIDIA key cooldown, then Mistral 429 with
no file changes). The icon audit found no missing accessible names: `Icon.svelte` already renders its
root SVG with `aria-hidden="true"`, and icon buttons have labels or visible text. The actual gap was
`App.svelte` using raw `haptic(10)` / `haptic(14)` instead of the shared vocabulary.

## Delivered
- `src/lib/haptics.ts`: exported `HAPTIC_MS` as the single duration vocabulary (`deal`, `next`,
  `skip`, `bomb`, `bombGap`, `landed`, `tap`) and used it in every named method.
- `src/App.svelte`: `next()` now calls `haptics.next()` and `skip()` calls `haptics.skip()`; removed
  the raw `haptic` import from `audio.svelte`.
- `src/lib/audio.svelte.ts`: removed the duplicate raw `haptic(ms)` export; haptics now have one
  owner and mute behavior remains guarded by `ember.muted`.
- `tests/icon-haptics.test.mjs`: 14 checks covering the duration map, callable methods, decorative
  Icon default, App named calls, raw API removal, a real scan of App + all component Svelte files for
  unnamed icon buttons, and mocked vibration durations.

## Verification
- `node --experimental-strip-types --no-warnings tests/icon-haptics.test.mjs` → **14 ok, 0 fail**.
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0 errors / 0 warnings;
  `lint-color-tokens` and `check-text-floor` PASS; `vite build` rc0.
- `tests/audio-catches.test.mjs` PASS.
- Preview 4250: Stack **26/0**, Trade **50/0**, Blind Draw **39/0**, Wheel **ALL JOURNEY TESTS PASS**.
  One wheel attempt hit a transient browser target crash; the immediate rerun passed every check.

## Residual
- The unit-chain registration for `tests/icon-haptics.test.mjs` is added by the landing branch, not
  this feature branch. App's raw haptic calls are now removed; no icon markup changes were needed.
