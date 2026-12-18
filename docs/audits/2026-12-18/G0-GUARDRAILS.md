# G0 Guardrails — 2026-12-18

**Ticket:** G0 (guardrail tests/scripts)  
**Branch:** t/g0-guardrails-20261218  
**Status:** Complete  

---

## Deliverables Summary

### 1. #22 Raw-colour guard

- **Script:** `scripts/lint-color-tokens.mjs`
- **Baseline:** `scripts/color-token-baseline.json`
- **NPM script:** `check:colors` → `node scripts/lint-color-tokens.mjs` (added by main lane in landing commit; worker attack branch omitted it)
- **Scans:** `src/**/*.svelte` for raw hex `#RRGGBB`/`#RGB` and raw `rgb()/rgba()` literals NOT inside `var(...)`/token definitions
- **Behavior:** Default run exits 0 when no file exceeds its baseline. Fails (exit 1) when any file's raw-colour count EXCEEDS baseline (new raw colours detected).
- **Baseline generation:** `node scripts/lint-color-tokens.mjs --write-baseline`
- **Test:** `tests/color-token-lint.test.mjs` — 19 synthetic string tests via pure `parseColour` function (pass tokens-only, fail raw hex/rgba). ✅ 19/19 passed.

### 2. #13 Text floor guard

- **Script:** `scripts/check-text-floor.mjs`
- **Baseline:** `scripts/text-floor-baseline.json`
- **NPM script:** `check:textfloor` → `node scripts/check-text-floor.mjs` (added by main lane in landing commit; worker branch omitted it)
- **Scans:** `<style>` blocks in `src/components/minigames/*.svelte`, `src/components/*Room.svelte`, `src/components/GamesHub.svelte` for `font-size:\s*([0-9.]+)px` declarations below 12px
- **Behavior:** Default run exits 0 when no new sub-12px declarations. Fails (exit 1) when a file has a sub-12px declaration NOT in its baseline.
- **Baseline generation:** `node scripts/check-text-floor.mjs --write-baseline`
- **Test:** `tests/text-floor.test.mjs` — 13 synthetic CSS string tests via pure `findSub12px` function. ✅ 13/13 passed.

### 3. #23 Registry completeness

- **Test:** `tests/registry-completeness.test.mjs` — static text parsing, no `.svelte` imports
- **Verifies:**
  - All 7 minigame ids (life, blind-draw, signal, cascade, trade, hot-cold, stack) are mapped in `registry.ts`
  - Referenced reducer file paths exist on disk
  - At least one test file exists per minigame (`<id>.test.mjs` or `<id>.journey.mjs`)
  - No registry entry exists for an id NOT in `games.json` minigames
  - All 7 minigames have both `.test.mjs` and `.journey.mjs`
- **Result:** ✅ ALL CHECKS PASSED on current tree.

### 4. #30 Live-region policy

- **Test:** `tests/live-region-policy.test.mjs`
- **Policy:** One polite region per screen. The allowlist is derived from the current tree — files with `role="status"` or `aria-live="polite"` are known-good. New additions must update this test to add the file to the allowlist.
- **Allowlist:** 22 files currently have known-good polite region usage
- **Behavior:** Scans all `src/components/**/*.svelte` for `role="status"`/`aria-live="polite"`; asserts only allowlist files have them. Reports per-file counts in test log.
- **Result:** ✅ PASS — all 22 files with polite regions are in the allowlist.

### 5. #43 CI doc-truth + root hygiene

- **Test:** `tests/repo-root-hygiene.test.mjs` — asserts repo root `*.md` files are subset of [README.md, CONTENT-GUIDE.md, CRITIQUES.md, DISPATCH.md]
- **Result:** ✅ PASS — no unexpected root `.md` files
- **Deploy workflow:** `.github/workflows/deploy.yml` — added non-blocking warning line in `deploy` job gates step after `npm run counts:check`:
  ```
  node scripts/check-status.mjs || echo "::warning::docs/STATUS.md drift (non-blocking; live art staging moves counts)"
  ```

---

## UNIT_TESTS Updated

Added 5 new test entries to `scripts/run-unit-tests.mjs`:
- `[...STRIP, 'tests/color-token-lint.test.mjs']`
- `[...STRIP, 'tests/text-floor.test.mjs']`
- `[...STRIP, 'tests/registry-completeness.test.mjs']`
- `[...STRIP, 'tests/live-region-policy.test.mjs']`
- `[...STRIP, 'tests/repo-root-hygiene.test.mjs']`

**Orphan check:** ✅ `node scripts/run-unit-tests.mjs --check` says "no orphan unit tests (101 listed)"

---

## Limitations

- Colour lint: does not scan `src/app.css` inline blocks; only `.svelte` files under `src/`
- Text floor: only detects `font-size: <number>px` declarations; `clamp()`, `em`, `rem` units are not matched
- Registry: static text parsing only — does not type-check reducer modules
- Live region: allowlist must be manually updated when new files need polite regions
- Root hygiene: only checks top-level `.md` files, not subdirectories

---

## Commands & Results

| Deliverable | Script/Test | Command | Result |
|-------------|-------------|---------|--------|
| #22 | `lint-color-tokens.mjs` | `node scripts/lint-color-tokens.mjs` | exit 0 |
| #22 | baseline | `node scripts/lint-color-tokens.mjs --write-baseline` | written |
| #22 | test | `node --experimental-strip-types --no-warnings tests/color-token-lint.test.mjs` | 19/19 passed |
| #13 | `check-text-floor.mjs` | `node scripts/check-text-floor.mjs` | exit 0 |
| #13 | baseline | `node scripts/check-text-floor.mjs --write-baseline` | written |
| #13 | test | `node --experimental-strip-types --no-warnings tests/text-floor.test.mjs` | 13/13 passed |
| #23 | test | `node --experimental-strip-types --no-warnings tests/registry-completeness.test.mjs` | ALL checks passed |
| #30 | test | `node --experimental-strip-types --no-warnings tests/live-region-policy.test.mjs` | PASS |
| #43 | test | `node --experimental-strip-types --no-warnings tests/repo-root-hygiene.test.mjs` | PASS |

---

## Commit

All files committed on branch `t/g0-guardrails-20261218` via plain git commit (LF new files, small diffstat).