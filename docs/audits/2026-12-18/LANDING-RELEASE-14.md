# Release 14 landing — wave 6 (2026-12-18)

Base: origin/master `26871d4` (release 13). Landing branch `land/wave6-20261218`.

## Landed
- **R5 #38 Web Push decision** (`4c49367`): keeps the complete opt-in push path rather than removing it.
  Documents VAPID/dependency requirements and logs a one-time warning when `web-push` is unavailable.
  `tests/rooms-push.test.mjs` now has **16 checks**, including a Windows-`file://` loader-forced missing-module
  boot that exercises the warning through a real subscriber notification. R5 was finalized on the main lane
  after the replacement worker stalled in test review.
- **#343 fresh-night initialization** (`cdfb55e`): `START_NIGHT` accepts an optional fresh-night payload and
  `silent` flag. Reset and the first deal are atomic in one reducer transition; no-payload callers keep legacy
  behavior. `App.begin()` dispatches the payload instead of assigning night fields directly. New
  `tests/fresh-night-reducer.test.mjs` has **47 assertions** and is registered in the unit chain.

## Verification on land/wave6
- Types, Svelte strict (0/0), colour lint, text-floor, build, SW/chunk/bundle checks: PASS.
- R5: `ROOMS PUSH PASS (16 checks)` in both the worker worktree and landing.
- Reducer: fresh-night **47 assertions PASS**; command **20/20**, resume **14/14**, safeword **40/40**,
  release **PASS**, machine parity **PASS**.
- Journeys: tokens **PASS**, consent-release **PASS** (longer bounded run), resume-consent **PASS**.
- Counts: **journeys 68, unit 102, net 15**, with **106 listed unit suites**.
- Final normal build SW stamp: `CACHE=ember-44920081d8`.
- Full unit chain: **ALL 106 UNIT SUITES PASS in 66.0s** on the final landing build. Final landing journeys also pass: tokens **PASS**, rooms **48/0**, install-card **PASS**.
