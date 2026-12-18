# Release 11 landing — wave 3 (2026-12-18 05:0xZ)

Base: origin/master `c0a6ce3` (release 10). Branch `land/wave3-20261218`.
Worker note: the first wave-3 launch (04:14Z) was killed by the C: disk-full event (5 MB free) —
all four workers died within ~30 s with 0-byte metadata and no files. After freeing completed
landing/wave worktrees (15 GB free) all four were relaunched at 04:26Z (owner tag `wave3-0414b`).
A later preview-run mix-up served another worktree's dist (background `cd && … &` subshell); rerun
with an isolated ephemeral port + explicit `--strictPort` + env-matched build verified R3 locally.

## Tickets landed
- **A1 slice 1 — #17 App.svelte split** (`9a90709`): main lane extracted `src/lib/lazy-screens.svelte.ts`
  (lazy screen registry/state/loadLazy) and `src/lib/app-wheel.ts` (pure `wheelPoolFor`/
  `wheelSegmentFor`/`wheelPromiseFor`); App.svelte 1738 → 1703 lines, template untouched; report
  `A1-APP-SPLIT-SLICE.md`. Verified check-types/svelte/build + wheel unit + recovery & stack journeys.
- **PERF0 — #25 art image loading** (`40c8978`): fullscreen `art-stage-img` now `loading="lazy"
  decoding="async"` (grid art already lazy/async; `alt="" aria-hidden="true"` retained); new
  `tests/art-loading.test.mjs` (13 checks, added to unit chain), local measurement script
  `scripts/measure-first-card.mjs` + report `PERF0-ART-LOADING.md`: first-card visible 4517ms clean
  boot, FCP 268ms, layout-shift 0, no image resources in PWA build (A4 keeper art is APK-only);
  single webp/card resolution documented honestly as pipeline limitation.
- **R3 — #4 two-phone browser journey** (`2677a98`): top-level auto-discovered
  `tests/two-phone-rooms.journey.mjs` (two browser contexts over real room store + VITE_ROOMS_URL):
  A creates Trade room via hub, B joins by code, all 3 rounds to verdict/goal on both phones,
  Again resets same room code to fresh round on both (R2 reset), Back returns both to hub, zero
  errors. Report `R3-TWO-PHONE-JOURNEY.md`. Verified locally with isolated store 8897 + env build:
  **TWO PHONE ROOMS JOURNEY PASS (26 ok, 0 fail)**; no src changes needed.
- **M3 — #5 Stack feel polish + #6 once-per-game coach line** (`b8dbb75`, main-lane salvage after
  worker ended without committing): real `stack-beat-cue` ring tied to `stackBeatTarget`/`stack.t`
  (data-beat-p 0..1, reduced-motion static), tiered feedback classes `perfect/together/miss/neutral`
  + text, `haptics.tap()` 6ms wired to both tap buttons (added to haptics vocabulary), closing line
  kept for M2 contract; `minigame-coach.ts` safe one-time localStorage helper +
  `CoachLine.svelte` tokens-only pill integrated in all 7 minigame intros; plain-Node
  `tests/minigame-coach.test.mjs` 10/10; `tests/stack.journey.mjs` 26/0 including coach line, tier
  class, beat cue + all M2 win/loss checks. Report `M3-STACK-COACH.md`.
- **M4 — #15/#31/#32 minigame audits (tests/docs only)** (`43f5475`): new top-level
  `tests/minigame-keyboard.journey.mjs` keyboard/focus audit across all 7 games — **91 ok, 0 fail, 0 page
  errors, 0 console errors**; standalone `tests/minigame-audit.mjs` captures 320×568 + 844×390
  viewport screenshots/receipts and motion safety (no overflow; min font 11px on Cascade/Signal/
  HotCold meta labels recorded; 3–4 running decorative animations default motion → 0 under reduced
  motion); report `M4-MINIGAME-AUDITS.md`. No src edits (findings listed for follow-up).

## Landing chores
- `scripts/run-unit-tests.mjs`: added `tests/art-loading.test.mjs` and
  `[...STRIP, 'tests/minigame-coach.test.mjs']`; orphan check 104 listed.
- `node scripts/count-registry.mjs --write`: decks 1820 · art 800 · journeys **65** · unit **100** ·
  net **15** (includes recovery/M2/M4/R3 journeys + art-loading/coach tests).

## Verification on land/wave3 (line)
- `check-types` PASS; `check-svelte --strict` 0/0; `npm run lint` FIT OK; `lint:copy` PASS;
  `lint-color-tokens` pass (no new raw colours); `check-text-floor` pass; guardrail tests
  (live-region-policy, registry-completeness, repo-root-hygiene, status-md) pass.
- Build rc0; `stamp-sw` CACHE=`ember-0a50f80f74` (46 assets); `check-chunks` OK;
  `check-bundle-budget` PASS; `sw-cache` PASS; `chunk-budget` 8/8; `games-frame-contract` pass.
- Unit: `tests/art-loading.test.mjs` PASS; `tests/minigame-coach.test.mjs` PASS (10); wheel unit PASS.
- Journeys: recovery PASS, stack PASS (26/0), offline PASS, wheel PASS, minigame-keyboard PASS (91/0; renamed from minigame-a11y to avoid the `--only=a11y` filter contract collision in journey-runner-filter.test.mjs),
  two-phone-rooms PASS (26/0 with env build + store).
- `npm test` → **ALL 104 UNIT SUITES PASS in 224.1s** on the merged landing build (after stamping dist/sw.js post env-build; one earlier run hit a Windows Node/libuv assertion in tower-async-core under the 05:xx load average ~30, single-suite rerun passed 8/8, and the full chain then passed clean).
- Landing cleanup: killed two orphaned `tests/stack.test.mjs` processes (pids 4720/2896, dead Pi bash parents from ~00:24Z, ~4.4 CPU-hours each) reported on the switchboard; posted + acked the switchboard load-hog/census messages.
- Also merged `docs/improvements-50-20261218` + `docs/delegation-plan-50-20261218.md`? (already landed in release 10) and renamed `tests/minigame-keyboard.journey.mjs` from minigame-a11y to fix the `--only=a11y` filter contract.
