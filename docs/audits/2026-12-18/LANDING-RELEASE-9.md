# Release 9 landing — wave 1 (2026-12-18 ~02:56Z)

Branches merged on top of origin/master `ada7916` into `land/wave1-20261218`:
- t/alife-content-20261218 (`ea76c1b`, worker completed): A Life +40 events (EVENTS 60 -> 100,
  20/stage, new unique ids, stage-specific textures), `tests/life.test.mjs` assertions; report
  `ALIFE-CONTENT-REPORT.md`. Main lane re-ran life test 78/78 + check-types + build.
- t/m1-minigame-css-20261218 (`18efb16`, worker completed): shared `minigame-shared.css`
  (mg-shell/top/exit/meta/panel/primary/ghost/actions) imported once in app.css, exact-duplicate
  scoped rules removed across the 7 minigame components where canonical values matched, motion
  tokens + reduced-motion overrides; report `M1-MINIGAME-CSS.md`. Verified trade 50/0,
  blind-draw 39/0, stack 15/0, frame contract pass.
- t/r1-room-privacy-ops-20261218 (`8992235`, worker stalled after Rooms.svelte edits; salvaged by
  main lane): per-room Export/Delete (two-step Keep it/Confirm, token-auth REST, 404 treated gone,
  loopback Forget local room), inline statuses/notice a11y; `docs/rooms-store-ops.md` runbook;
  report `R1-ROOMS-PRIVACY.md`. Verified rooms journey 48/0, privacy 15, hardening 7, ttl-sweep 7,
  backup pass, types/svelte/build.
- t/custom-deck-polish-20261218 (`629916c`, first worker stalled; second slow-queue worker produced
  CustomDeck edits, main lane finished journey + report): Try an example fill, inline role=alert
  errors + aria-describedby, export label/filename polish; `CUSTOM-DECK-REPORT.md`. Verified
  custom journey PASS incl. 7 new checks.
- Main-lane landing chores (`ef87ec8`): total-JS chunk budget 2.1MB -> 2.2MB (+40 A Life events
  ≈ +60KB; tripwire updated in scripts/check-chunks.mjs + tests/chunk-budget.test.mjs); fixed
  remaining G0 CLI scripts (`lint-color-tokens.mjs`, `check-text-floor.mjs`) that still hardcoded
  the worker worktree path `C:/tmp/ember-g0-wt` to resolve from import.meta.url.

## Verification on land/wave1-20261218 (after merging origin/master ada7916)
- `check-types` PASS; `check:svelte --strict` 0/0; `npm run lint` FIT OK; `lint:copy` PASS;
  `lint-color-tokens` + `check-text-floor` run from repo root and pass; `counts:check` matches.
- Build rc0; `stamp-sw` CACHE=ember-e5f1903dc9; `check-chunks` OK (2.2MB budget);
  `check-bundle-budget` PASS; `sw-cache` PASS; `chunk-budget` 8/8; `games-frame-contract` pass.
- Unit/guardrail: life 78/78, registry-completeness pass, live-region-policy pass,
  repo-root-hygiene pass, status-md 14 checks.
- Journeys on preview 4228: offline PASS, offline-prefetch PASS, trade PASS (50 ok), blind-draw
  PASS (39 ok), stack PASS (15 ok), custom PASS, rooms PASS (48 ok).
- Note: wave-0 deploy run 50212627276 (master ada7916) was still running its deploy gate when this
  branch was pushed; its journey shards all passed. Release 9 push queues behind it (concurrency
  group cancel-in-progress false).

## Worker/keeper note
Wave-1 workers ran 4-way across nvidia/kilo/openrouter lanes; external-subagents broker survived
(no idle teardown) because main lane polled/canceled every <8 min. Slow free-queue workers
(inkling-small, openrouter super-vl) spent 10-12 min on first output; cancel + salvage from the
worktree was the reliable path (unchanged dirty files survived cancellation).
