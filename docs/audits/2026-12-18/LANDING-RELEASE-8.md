# Release 8 landing — wave 0 (G0 + D0 + P0 + C0) + art-registry merge (2026-12-18 02:35Z)

Branches merged onto origin/master 02eefd9 into `land/wave0-20261218`:
- t/g0-guardrails-20261218 (`e3ff0ef`): raw-colour + text-floor baselines/guards, registry-completeness,
  live-region allowlist, repo-root hygiene tests, deploy non-blocking `check-status`. Landing added the two
  missing npm script aliases (`check:colors`, `check:textfloor`) that the worker report claimed but its branch
  omitted; report updated.
- t/d0-devex-20261218 (`c5ef58b`): disk-guard, worker-hygiene, journey-one, release-notes, roster-refresh,
  worktree-prune, rooms `.ts` import fix. Report written here by landing (worker wrote none).
- t/p0-pwa-20261218 (`dc8b25d`): bundle budget, manifest icons/meta, SW BUILD_ASSETS precache +
  `ignoreVary`, offline journey. See P0-PWA.md for the salvaged-WIP details (broker teardown).
- t/c0-copy-custom-20261218 (`33de68e`): lint-copy rules + 18-assertion tests after main lane rewrote the
  unusable WIP; CustomDeck polish deferred to wave 1 (#36). See C0-COPY-CUSTOM.md.

## Additional landing fixes
- Merged `997b043` (art-registry regenerated from 800 staged webps) and resolved `docs/art-registry.json`
  conflict by taking the 800-staged version. Release 8 branch had accidentally clobbered the registry to
  `staged: 0` inside `ba6b305`.
- Root cause: `tests/art-registry.test.mjs` runs `scripts/build-art-registry.mjs` in the repo root; in a
  worktree without `art-local` (CI/landing) that rewrites tracked `docs/art-registry.json` to staged 0.
  Fixed the test to snapshot and restore the file on process exit; verified `node tests/art-registry.test.mjs`
  passes and leaves the tree clean. No tracked-file mutation during CI `npm test` now.
- Regenerated `docs/counts-registry.json` after the merge: tests journey=62, unit=98, net=14; art totals now
  staged=800 / corpus=195 / cards=1820.

## Verification (land branch)
- `npm test` → ALL 102 UNIT SUITES PASS in 174.0s (run before the art-registry test restore fix, on same
  code otherwise; the fix only adds snapshot/restore around the test's generator call, re-verified separately).
- `node node_modules/vite/bin/vite.js build` rc0; `stamp-sw.mjs` CACHE=ember-062216e6a4 (46 assets);
  `check-chunks.mjs` OK; `check-bundle-budget` PASS; `tests/sw-cache.test.mjs` PASS;
  `BASE=http://127.0.0.1:4219 node tests/offline.journey.mjs` → OFFLINE JOURNEY PASS.
- `check:types` PASS; `check:svelte --strict` 0/0; `npm run lint` FIT OK (1820 cards, max eff 258);
  `lint:copy` PASS (9 files); `node scripts/lint-color-tokens.mjs` pass (baselines only);
  `node scripts/check-text-floor.mjs` pass (existing 11px baselines only); `counts:check` pass.
- Guardrail tests: copy-lint 18 ok, status-md 14 checks, color-token 19/19, text-floor 13/13,
  registry-completeness pass, live-region-policy pass, repo-root-hygiene pass, room-store-backup pass.
- `check-status.mjs` updated in the STATUS commit (markers head/counts).

## Deploy correction (02:39Z)
Deploy run 50210584644 (master d84fa8a) went red in journeys shard 2: `offline-prefetch.journey.mjs`
failed `saveData context prefetches nothing` because P0's SW install precached every emitted chunk,
including deck chunks. Fix: `stamp-sw.mjs` stamps `BUILD_ASSETS` from only the `assets/...` refs in
`dist/index.html` (entry JS/CSS), keeping lazy deck/screen chunks out of install-time caching.
Re-verified locally: offline.journey PASS + offline-prefetch.journey PASS + sw-cache contract PASS.

## Deploy correction 2 (02:52Z)
Deploy run 50211261144 passed all four journey shards (offline-prefetch fix verified in CI) but failed
the deploy gate at `tests/registry-completeness.test.mjs`: three G0 tests hardcoded the worker worktree
root `C:/tmp/ember-g0-wt` (works on this box, ENOENT on the Linux CI checkout). Fixed
`tests/registry-completeness.test.mjs`, `tests/live-region-policy.test.mjs`, and
`tests/repo-root-hygiene.test.mjs` to resolve ROOT from `import.meta.url`; all three pass locally and
no `ember-g0-wt` reference remains under tests/scripts.
