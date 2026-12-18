# M3 — Stack feel polish (#5) + once-per-game coach line (#6) — 2026-12-18

Worker `m3-stack-coach` (nvidia lightning) produced 12 uncommitted files then ended (status completed,
exit 0) at 04:44:22 without a commit or report. Main lane salvaged, reviewed, fixed and verified the slice
(all worker edits were inside the allowed scope; two small supporting fixes in `src/lib/haptics.ts`).

## Delivered
### #5 Stack feel polish (`src/components/minigames/Stack.svelte`, `src/lib/haptics.ts`)
- **Beat cue:** real `data-testid="stack-beat-cue"` ring element inside the run view whose `data-beat-p`
  / `--beat-p` (0..1) is derived from `stack.t` vs `stackBeatTarget(actIndex, beatIndex)` over the act's
  beat interval; opacity/scale track the target; `prefers-reduced-motion: reduce` disables transform
  (`transform: none; opacity: 0.5`). (Worker had only dead CSS, no markup/state — fixed.)
- **Tiered feedback:** `feedbackTier` = `perfect` (both in tolerance) / `together` (+1 one in) / `miss`
  (neither) / `neutral` (before first beat), emitted as a class on the `role=status aria-live=polite`
  feedback line; text `perfect +N` / `+N` / `miss -N`.
- **Haptics:** added `haptics.tap()` (6ms, documented in the vocabulary list) and wired both A/B tap
  buttons to it (worker reused `haptics.deal()`; corrected to a tap). No haptic spam.
- **Closing line:** existing `closingLine(stack)` already names tower height + best together streak
  (`The tower stood 12 high — best together streak 153.`); kept intact for M2's win contract.
- `stack.ts` untouched after salvage (worker's unused local `timeToNextBeat` helper removed); reducer
  remains pure.

### #6 One-time coach line for all 7 games
- `src/lib/minigame-coach.ts`: `COACH_LINES` map (stack, trade, life, signal, hotcold, cascade,
  minddraw), `getCoachLine()` (returns copy once per game, marks `ember.coach.<game>.v1`, safe when
  localStorage missing/blocked), `hasCoachLine()` (never throws).
- `src/components/minigames/CoachLine.svelte`: visible 12.5px tokens-only pill rendered only when
  `getCoachLine(gameId)` returns a line (derived on the reactive prop, no Svelte warning; no aria-live
  region so no live-region allowlist change needed; SR-readable as normal intro text).
- Integrated in all 7 intros: Stack, Trade, Life, Signal, HotCold, Cascade, BlindDraw
  (`minddraw`); existing testids/copy untouched.
- Worker's original helper read `localStorage` outside try/catch and imported `@jest/globals` in a
  Node test that could not run; main lane rewrote helper + plain-Node test.

## Verification (m3 worktree, build + preview 4241)
- `node --experimental-strip-types --no-warnings tests/minigame-coach.test.mjs` → **MINIGAME-COACH TESTS
  PASS (10 ok, 0 fail)** (first-visit copy/marks seen, one-time null, per-game independence, unknown
  game, absent/throwing localStorage).
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0 errors / 0 warnings;
  `node scripts/lint-color-tokens.mjs` no new raw colours; `vite build` rc0.
- `BASE=http://127.0.0.1:4241 node tests/stack.journey.mjs` → **STACK JOURNEY PASS (26 ok, 0 fail)**
  incl. first-time coach line, tiered feedback class, beat cue phase, and all M2 win/loss checks.
