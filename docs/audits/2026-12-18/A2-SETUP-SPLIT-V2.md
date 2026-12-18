# A2 — Setup.split v2 (#18) — 2026-12-18

Main-lane completion after the first worker produced unused components and the v2 worker stalled in
style analysis. The preserved WIP was committed as `df6676a`, then finished deterministically.

## Delivered
- `src/components/setup/SetupHeader.svelte`: a cohesive extraction of the Setup header, contract
  strip, resume/fresh controls, and names section, including their scoped styles and reduced-motion
  behavior. It owns `freshArmed` locally and receives `names`, `resumeLabel`, `showFreshForm`,
  `onResume`, and `onRestart` from Setup.
- `src/lib/setup-data.ts`: shared `Names` type used by Setup and the extracted component.
- `src/components/Setup.svelte`: now uses `SetupHeader`; the extracted markup and corresponding
  scoped styles were removed. Unused duplicate `Header.svelte` and `Names.svelte` files were deleted.
- Historical raw `rgba(...)` literals inside comments were removed so the raw-colour guard measures
  actual styles, not comment text. No product copy, testids, or flows were changed.

## Verification
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0 errors / 0 warnings;
  `lint-color-tokens` and `check-text-floor` PASS; `vite build` rc0.
- Journeys on the final build: consent-release **PASS** (longer bounded run after an initial short
  timeout), install-card **PASS**, rooms **48/0**, reporting **PASS**, resume-consent **PASS**.
- The earlier 122-warning integration was reverted; this slice finishes with zero warnings by
  removing the extracted rules and selector-list entries with PostCSS.

## Residual
- This is one cohesive extraction, not a full Setup decomposition. Vibe picker, matrix, safety rails,
  install card, and secondary entries remain in Setup for a later slice.
