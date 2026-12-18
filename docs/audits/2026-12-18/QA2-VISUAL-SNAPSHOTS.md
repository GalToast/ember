# QA2 — Visual regression snapshots (#42) — 2026-12-18

Worker `qa2-visual-snapshots` (kilo auto/free) built the visual snapshot suite and 10 win32
baselines, then died at 06:21Z on a Kilo `429 no keys off cooldown` provider error before
committing/reporting. Main lane verified the artifacts locally, wrote this report and committed.

## Delivered
- `tests/visual-snapshots/compare.mjs` — sharp-based PNG pixel comparison: decodes both images to
  RGBA, counts pixels where any channel differs beyond per-channel tolerance (default 30), passes
  when differing share <= max % (default 1.0%). `--selftest` gives 4 synthetic checks.
- `tests/visual-snapshots/run.journey.mjs` — Playwright 390×844 capture of **10 key frames**:
  setup, play, pause-recap, celebration, hub (games), stack-intro, stack-run, stack-end, privacy,
  recovery. Deterministic: stubs `Math.random` via init script so draws are stable.
  - `UPDATE_VISUALS=1` regenerates baselines.
  - **Platform/CI safety:** baselines are win32-generated (Chromium/font rasterization differs across
    OS), so pixel comparison only runs on win32; on non-win32 it prints a clear
    `SKIP visual snapshots: baselines are win32-generated (platform is linux)` and exits 0. The suite
    lives under `tests/visual-snapshots/` (not top-level `tests/*.journey.mjs`), so run-journeys
    auto-discovery/orphan counts and Linux CI deploy shards are untouched.
- `tests/visual-baselines/*.png` — 10 committed baselines (3.1 MB total, under the 8 MB budget):
  setup, play, pause-recap, celebration, hub, stack-intro, stack-run, stack-end, privacy, recovery.
- (Determinism note: setup diff was 0.598% on re-run due first-paint text/CSS timing; within the 1%
  threshold; all other 9 frames diff 0.000%.)

## Verification (in qa2 worktree on 673efa7, preview 4246)
- `vite build` rc0; preview 200 serving dist `assets/index-yR5P4ZPJ.js`.
- `BASE=http://127.0.0.1:4246 node tests/visual-snapshots/run.journey.mjs` → **VISUAL SNAPSHOTS PASS
  (10 pass, 0 fail, 0 baselines created) tol=30 maxPct=1%**.
- `node tests/visual-snapshots/compare.mjs --selftest` → **COMPARE SELF-TEST PASS (4 ok, 0 fail)**.
- Preview killed by exact pid; `.visual-actual/` cleanup left out of the commit.

## Residual
- Linux CI does not compare pixels (platform skip by design); a Linux baseline set would be needed
  to gate cross-platform pixel diffs in deploy CI. Structural layout/a11y gates remain in the
  journey suites (minigame-keyboard, viewport audit, etc.).
