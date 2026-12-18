# Stack Slice 1 — pure reducer + unit tests (2026-12-18 00:32Z)

**Branch:** `feat/stack-reducer-s1-20261218` (from gate `9c2d671`, corrected spec).
**Worker note:** first launch (`stack-reducer-s1`) died on spawn; second (`stack-reducer-s1-2`,
inkling-2-mini) wrote a broken implementation (dropped single-tap state, hung tests, self-diagnosed a
non-existent "concurrent lane") and was cancelled; main lane rewrote `stack.ts` + `tests/stack.test.mjs`
from the spec and verified.

## Files
- `src/lib/minigames/stack.ts` (228 lines) — pure reducer: `initStack`, `beginStack`, `tap`, `tick`,
  `outcome`, `closingLine`, `stackBeatTarget`; constants `STACK_ACTIONS/ACTS`, `BEAT_COUNTS = [39,51,63]`,
  start 8 / cap 12 / goal 90 000 ms. No DOM/storage/Date.now/timers.
- `tests/stack.test.mjs` (267 lines, **66 assertions**) — init/intro guards, beat counts/targets, tap
  offsets & double-tap ignore, both-tap immediate resolution, ±tolerance boundary in/out, one-in/both-out
  scoring, timeout miss, multi-beat tick, cap deltas [3,1,0], streak reset, tick dt<=0 no-op, early tap =
  miss, act rollover + penalties −1/−2/−3, tower floor 0 + immediate lose + freeze, full 90 s perfect run
  (won, 153 beats, cap 12, best streak 153), beginStack reset after end, determinism, closingLine templates.
- `scripts/run-unit-tests.mjs` — added `tests/stack.test.mjs` to `UNIT_TESTS` (orphan guard).
- `docs/stack-minigame-spec.md` — corrected beat count 40→**39** for act 1 (largest k with target < act end;
  40×750 = 30 000 = act end so not a beat) and documented immediate resolution + applied-delta semantics.

## Design decisions (edge readings)
- Second player's tap resolves the beat **immediately** (no extra tick needed); the tick path resolves beats
  whose `target + tolerance <= t`, using recorded taps if any (early/out taps count as not-in-tolerance).
- `BeatResult.delta` = **applied** tower change after clamping to [0,12] (e.g. 11→12 together = +1, at cap = 0).
- Act rollover happens in `tick` when the act's beats are exhausted and `t >= act.endMs`; a single big
  `tick` resolves across act boundaries in order and can end the run.
- Once outcome is `won`/`lost` all `tick`/`tap` calls are no-ops (state frozen).

## Verification (run 2026-12-18 00:32Z)
- `node --experimental-strip-types --no-warnings tests/stack.test.mjs` → **STACK TESTS PASS (66 ok, 0 fail)**.
- `node scripts/run-unit-tests.mjs --check` → ok, no orphan unit tests (includes stack).
- `node scripts/check-types.mjs` → see result appended below (run at commit time).

## check-types (run at commit time)
`node scripts/check-types.mjs` → rc 0: `[check-types] errors=0 signatures=0 baseline=0 new=0 fixed=0` · `PASS: no new type/svelte diagnostics.`
