# Release 13 landing — wave 5 (2026-12-18)

Base: origin/master `ecc1ab9` (release 12). Landing branch `land/wave5-20261218`.

## Landed
- **UI1 #16** (`4e0df66`, main lane after two failed worker routes): `HAPTIC_MS` is the single
  duration vocabulary; App uses `haptics.next()` / `haptics.skip()`; duplicate raw audio haptic API
  removed. `tests/icon-haptics.test.mjs` adds 14 checks over the real Svelte sources and mocked
  vibration. The icon audit found no missing accessible names; no unnecessary icon markup changed.
- **R4 Blind Draw reconnect proof** (`4f9d613`): BlindDrawRoom already had the R4 honest-resync and
  ended-room behavior, so no source changes were needed. Adds `tests/blind-draw-reconnect.journey.mjs`
  and report; independently verified **21/0**, with existing Blind Draw **39/0**.
- **A2 #18 Setup split v2** (`36a8ccd`, main-lane completion of preserved WIP): combined
  `SetupHeader.svelte` extracts header, contract strip, resume/fresh controls, and names with their
  scoped styles; shared `Names` type added; unused duplicate components removed. Setup is 1032 lines,
  with zero Svelte warnings after exact unused-rule removal.

## Landing chores
- Registered `tests/icon-haptics.test.mjs` in the unit chain; counts are **journeys 68, unit 101,
  net 15**, with 105 listed unit suites.
- Added `src/components/setup/SetupHeader.svelte` to the live-region allowlist because it carries
  forward Setup's existing name-limit `role="status"` notice; policy test passes.
- Final normal build SW stamp: `CACHE=ember-cd9b6526a9`; chunk/bundle/SW checks pass.

## Verification
- Types, Svelte strict (0/0), colour lint, text-floor, build, SW/chunk/bundle checks: PASS.
- UI1: icon-haptics 14/0; Stack 26/0, Trade 50/0, Blind Draw 39/0, Wheel PASS, audio-catches PASS.
- R4 Blind Draw reconnect: 21/0; existing Blind Draw 39/0. The first deploy shard exposed a browser `page.evaluate(fetch)` failure and a local-only 8898 default; the journey now uses Node fetch for the store DELETE and defaults to CI’s 8891 store (local verification uses an explicit 8898 override), re-verified **21/0** in the landing.
- A2: consent-release PASS (longer bounded run), install-card PASS, rooms 48/0, reporting PASS,
  resume-consent PASS; final landing install-card PASS.
- Full unit chain: **ALL 105 UNIT SUITES PASS in 96.3s** on the final landing build.
