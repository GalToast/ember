# A1 — App.svelte split, slice 2 (#17) + M4 11px finding — 2026-12-18

Main-lane incremental extraction on release 11 (`673efa7`); App.svelte shrinks 1703 → 1676 lines.

## Extracted modules
- `src/lib/app-focus.ts` — `dialogFocus` Svelte action (first-focus, Tab trap, Escape close/restore)
  moved verbatim from App; App imports it for release popover + dock sheet.
- `src/lib/app-wakelock.ts` — `createWakeLockController()` (best-effort `lock()`/`unlock()`);
  App uses one controller instead of ad-hoc `wakeLock`/lockScreen/unlockScreen; existing
  `void wakeLock.lock()/unlock()` call sites preserved (claim/begin/resume/home/end).
- `src/lib/app-coach.ts` — `readEconomyCoachSeen()` / `markEconomyCoachDismissed()` (localStorage
  `ember.coach.economy.v1`, private-mode safe); App keeps reactive `coachShown` state.
- No template markup moved; behavior preserved. #17 still open for routing template / night
  orchestration / card-zone / demo seams.

## M4 finding fixed (#15 follow-up)
M4-MINIGAME-AUDITS recorded min visible font **11px** on Cascade `.act`, Signal `.meta`, HotCold
`.meta` at 320×568 & 844×390. Raised all `font-size: 11px` declarations in
`Cascade.svelte`, `Signal.svelte` and `HotCold.svelte` to **12px** (text-floor guard remains
green; no new raw colours).

## Verification (land/wave3 worktree on 673efa7)
- `check-types` PASS; `check-svelte --strict` 0 errors / 0 warnings; `lint-color-tokens` pass;
  `check-text-floor` pass; `vite build` rc0.
- preview 50902: `tests/stage-peek.journey.mjs` → **STAGE-PEEK PASS**;
  `tests/recovery.journey.mjs` → RECOVERY JOURNEY PASS; `tests/stack.journey.mjs` → STACK JOURNEY
  PASS (26 ok, 0 fail).
