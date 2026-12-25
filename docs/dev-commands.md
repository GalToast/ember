# Dev Commands

## Build

- `npm run build` — runs `prebuild` (`scripts/disk-guard.mjs`) → `node node_modules/vite/bin/vite.js build` → `postbuild` (`stamp-sw` → `preview.mjs --record` → `check-chunks`).
- The scripts invoke Vite through `node node_modules/vite/bin/vite.js` instead of bare `vite`, because `node_modules/.bin` can be missing on a detached worktree whose `node_modules` is a symlink to the shared repo. The old form failed with `'vite' is not recognized`. Behavior on Linux/CI is the same.

## Build APK

- `npm run build:apk` — runs `node node_modules/vite/bin/vite.js build --mode apk` (alias `@art-manifest` → `art.apk.ts`), then `postbuild:apk` (same chain as `build`: `stamp-sw` → `preview.mjs --record` → `check-chunks --apk`). The `--apk` flag uses `APK_BUDGETS`: the entry chunk carries the staged-art manifest, ratcheted 2026-12-25 to index 340,000 B / total JS 1,700,000 B (measured 338,390 B / 1,603,311 B at 1,415 staged webp); PWA budgets: index 204,000 B / total JS 1,550,000 B, CSS 206,000 B. It overwrites `dist/` with the APK variant, stamped and recorded like the PWA build.
- npm does not run `postbuild` for `build:apk`; `postbuild:apk` exists for that reason. Run `npm run build` afterward to restore the PWA variant before preview, `tests/sw-cache.test.mjs`, or any journey.

## Wrapper: journey-head-run-safe
- `scripts/journey-head-run-safe.sh REPO [COMMAND ...]` — branch-neutral wrapper that does not checkout branches, build, start/stop a preview, kill processes, or delete files.
  - Requires REPO argument; rc=2 if missing
  - Exits rc=2 if repo dir missing
  - Exits rc=2 if default runner would be used and BASE_URL is set without BASE (stderr mentions BASE)
  - Redirects output to JOURNEY_LOG when set
  - Prints `journey command rc=N` and exits with N
  - Reads `BASE` (not `BASE_URL`); `run-journeys.mjs` reads `BASE`, not `BASE_URL`
  - No checkout, build, preview, kill, or delete operations
## Dev / Preview

- `npm run dev` — `node node_modules/vite/bin/vite.js dev --host 127.0.0.1`
- `npm run preview` — `node node_modules/vite/bin/vite.js preview --host 127.0.0.1`
- `.bin` is not relied on for any of these; Vite is invoked explicitly through `node`.
