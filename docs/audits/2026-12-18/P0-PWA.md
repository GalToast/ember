# P0 — PWA & perf baseline (2026-12-18 02:20Z) — salvaged after broker teardown

Worker `p0-pwa` was killed at 02:03:55Z when the external-subagents MCP broker got stdin EOF
(~10 min idle); its uncommitted WIP was preserved in `C:/tmp/ember-p0-wt` and finished/verified
by main lane.

## Delivered
- **#24 bundle budget**: `scripts/check-bundle-budget.mjs` + `scripts/bundle-budget.json`
  (`npm run check:bundle`). Measured on this build: initial index JS 183.3 kB (budget 234.4 kB),
  largest chunk `extreme-*.js` 611.2 kB (budget 644.5 kB), total JS 2049.1 kB / CSS 167.2 kB across
  22 chunks + 12 css. `--report` prints per-file detail.
- **#26 manifest**: added `id`, `description`, `display_override`, real `icon-192.png`
  (192×192) and `icon-1024.png` (1024×1024) generated from icon-512 via PowerShell
  System.Drawing; verified PNG dimensions by header read. Shortcuts omitted deliberately:
  Ember has no distinct deep-link URLs for Play/Games/Recap yet (3 shortcuts pointing at `./`
  would be fake affordances).
- **#27 offline contract**: `tests/offline.journey.mjs` (online load → SW controls → 2.5s settle
  → `ctx.setOffline(true)` → reload → app shell renders, zero page errors).
  Fixing this exposed a real SW gap: install only cached the shell, never hashed entry assets,
  so cold offline reload hung on the splash. Changes:
  - `public/sw.js`: install precaches the shell + `BUILD_ASSETS` (boot-critical entry JS/CSS), and all cache
    lookups use `{ ignoreVary: true }` (Vite preview sends `Vary: Origin`; a cached install
    fetch and a module-script request differ on Origin → cache miss → net::ERR_FAILED).
  - `scripts/stamp-sw.mjs`: now also stamps `const BUILD_ASSETS = [...]` from the `assets/...` refs in
    `dist/index.html` (entry JS/CSS only) alongside `CACHE`. sw-cache contract test still passes.
  - **Post-deploy correction (2026-12-18 02:39Z):** the first landing precached EVERY dist asset;
    that broke `tests/offline-prefetch.journey.mjs` in deploy run 50210584644 (saveData context saw deck
    chunks in Cache Storage before user intent). Restricting BUILD_ASSETS to the entry JS/CSS refs from
    index.html keeps both offline journey and offline-prefetch PASS (`BUILD_ASSETS=["assets/index-D7XIcLKh.js","assets/index-tLYAfnzF.css"]`).
- **#28 perf receipt**: Lighthouse CLI is not installed and no package installs were attempted
  (BLOCKED, recorded here); live curl timing receipt deferred.

## Verification (on branch t/p0-pwa-20261218)
- `node node_modules/vite/bin/vite.js build` → rc 0; `node scripts/stamp-sw.mjs` → CACHE=ember-062216e6a4 (46 assets);
  `node scripts/check-chunks.mjs` → chunk budgets OK.
- `npm run check:bundle` → **PASS** (measured above).
- `BASE=http://127.0.0.1:4215 node tests/offline.journey.mjs` → **OFFLINE JOURNEY PASS** (5/5).
- `node tests/sw-cache.test.mjs` → **SW CACHE CONTRACT PASS**.
- `node tests/games-frame-contract.test.mjs` → pass; manifest parses; icon192=192x192, icon1024=1024x1024.
