# A1 — App.svelte split, slice 1 (#17) — 2026-12-18

Main-lane incremental extraction on top of release 10 (`c0a6ce3`); `App.svelte` remains the single
owner of routing/night state, but two self-contained seams moved out:

- `src/lib/lazy-screens.svelte.ts` — lazy secondary-screen registry (`LazyKey`, `LAZY_LOADERS`,
  reactive `lazyComp`/`lazyLoading`, `loadLazy`) extracted verbatim from App.svelte's round-4 A-slice
  block; App imports it and keeps the `$effect` that starts loads when `screen` lands on a key.
- `src/lib/app-wheel.ts` — pure wheel display helpers (`wheelPoolFor`, `wheelSegmentFor`,
  `wheelPromiseFor`) extracted from App.svelte; App wrappers feed live night/consent state and the
  reducer still owns picks.
- App.svelte shrinks by ~55 lines and drops its direct component-type import + WHEEL_SEGMENTS/
  WHEEL_PROMISE/eligibleSegments imports; all template markup untouched (extraction-safety first).

## Verification (land/wave3 worktree on c0a6ce3)
- `node scripts/check-types.mjs` PASS (0 errors/signatures/new); `node scripts/check-svelte.mjs --strict`
  0/0; `node node_modules/vite/bin/vite.js build` rc0.
- `node tests/wheel.test.mjs` → All tests passed!
- preview 4240: `tests/recovery.journey.mjs` PASS (lazy screens mount; export/clear flows) and
  `tests/stack.journey.mjs` PASS (23/0, games lazy-load path).

## Residual
- #17 remains open: screen routing template, night orchestration (`dispatch` write-back ~150 lines),
  demo mounting and the card-zone/play stage template stay in App.svelte for follow-up slices.
  This slice intentionally leaves template markup untouched to keep release-11 merge risk low.
