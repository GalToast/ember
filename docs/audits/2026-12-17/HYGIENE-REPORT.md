# HYGIENE-REPORT — 2026-12-17 23:56Z (main-lane takeover at 00:05Z)

Original worker `docs-hygiene-sweep` was cancelled after ~9 min of research with no writes (rabbit-holed on the
counts-registry vs on-disk art count question). Main lane executed the task directly on the same branch.

## Changes
1. **Root clutter → docs/audits/2026-12-17/**: `git mv` of `CARD-SWIPE-REPORT.md`, `INK-TOKEN-REPORT.md`,
   `NET-NODE24-REPORT.md`, `TESTPORT-REPORT.md` out of the repo root (no repo code/doc references to old paths).
2. **docs/STATUS.md currency**: markers refreshed to measured truth — `status:head=0df11f5`,
   `status:as-of=2026-12-17T18:05:00-06:00`, `status:counts` = exact `docs/counts-registry.json` JSON
   (tests 60/91/14, decks 1800, artStaged 600, registry totals cards 1820 / staged 600 / corpus 195).
   "State now" block rewritten for 0df11f5 + master == gate + live bundle index-GDsFGEVx.js + 2026-12-17
   release notes + honest room-protocol limit. Historical Dec-15 block labelled historical. Stale
   "Deploy master — awaiting" row marked landed. Stale "11px floor" annotated superseded (12px).
3. Verified docs/minigames.md replacement table rows 4/5 already say SHIPPED at 0df11f5 — no change needed.

## Verification (run 2026-12-18 00:07Z)
- `node tests/status-md.test.mjs` -> **STATUS-MD TESTS PASS (14 checks)**.
- `node scripts/check-status.mjs` -> `ok head ancestry: 0df11f5 is an ancestor of origin/ci/journey-gate` + `ok counts: counts match on 4 field(s)` + `check-status: STATUS.md is truthful` (rc 0).
- `npm run counts:check` -> `counts-check: registry matches committed file` (rc 0).
- NOTE: `docs/counts-registry.json` was regenerated from disk (`npm run counts`) during this task: staged art webp 600 -> 780 (600 extreme + 180 inferno) and decks total 1800 -> 1820 (extreme 620 — content landed after the 14:33Z snapshot). Art staging is LIVE (inferno batch actively adding webps: observed 179 -> 180 -> 180 during this task), so `check-status` will legitimately report drift again within minutes; re-run `npm run counts` + refresh the `status:counts` marker when the batch settles.
