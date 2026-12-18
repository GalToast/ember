# Release 12 landing — wave 4 (2026-12-18)

Base: origin/master `673efa7` (release 11). Landing branch `land/wave4c-20261218`.

## Landed
- **PRIV0 — #40 privacy center** (`19a089e`, main-lane salvage after an incomplete worker commit):
  `src/lib/privacy-inventory.ts` lists present `ember.*` keys by category without values;
  `Privacy.svelte` shows the inventory, honest loopback-vs-server room copy, and reuses the existing
  two-step Delete all data action as clear-all. New top-level `tests/privacy-center.journey.mjs`.
- **R4 — #7 room reconnect/expiry UX** (`7c784df`, salvaged after worker stdout cap): honest offline
  status, focus/online resync cue, ended-room panel and stale-local-entry removal, friendly unknown
  code copy. New `tests/rooms-reconnect.journey.mjs`; no debug scripts retained.
- **QA2 — #42 visual snapshots** (`8cd64f5`, salvaged after Kilo 429): sharp pixel comparison,
  10 win32 baselines (3.1 MB), `UPDATE_VISUALS=1`, explicit non-win32 SKIP with exit 0 so Linux CI
  remains safe. Suite stays under `tests/visual-snapshots/` and does not alter journey discovery.
- **Main-lane A1 slice 2 (#17)** (`8e25d40`): extracted `app-focus.ts`, `app-wakelock.ts`, and
  `app-coach.ts`; App.svelte is now 1676 lines. Template behavior preserved.
- **M4 follow-up (#15)**: raised Cascade/Signal/HotCold remaining 11px meta labels to 12px
  (`16495ec`).

## Deferred
- **A2 — #18 Setup.svelte split**: not landed. The worker produced unused components; the attempted
  integration was reverted after 122 unused-CSS warnings. See `A2-SETUP-SPLIT.md` for the exact
  reason and a safer next-slice plan.

## Verification on land/wave4c
- `check-types` PASS; `check-svelte --strict` 0 errors / 0 warnings; `lint-color-tokens` PASS;
  `check-text-floor` PASS (R4's new 11.5px declarations raised to 12px; Privacy's extra `{#each}`
  false-positive colour count removed instead of raising the baseline).
- `count-registry.mjs --write` + `--check`: decks 1820 · art 800 · **journeys 67 · unit 100 · net 15**.
- `vite build` rc0; `stamp-sw` CACHE=`ember-a4bba95273`; `check-chunks` OK;
  `check-bundle-budget` PASS; `sw-cache`/`chunk-budget`/`games-frame-contract` PASS.
- Journeys on the landing: privacy-center PASS; rooms-reconnect PASS (21/0); rooms PASS (48/0);
  recovery PASS; stack PASS (26/0); offline PASS; minigame-keyboard PASS (91/0);
  two-phone-rooms PASS (26/0 with isolated store + env build).
- Full unit chain: **ALL 104 UNIT SUITES PASS in 54.8s** on the final landing build.
- Final SW stamp after the rooms env build: `CACHE=ember-7cd0ce07ba`; `sw-cache` contract PASS. The normal-build stamp was `ember-a4bba95273`; the env build is the artifact used for the room journeys.
