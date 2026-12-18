# A1 slice — App-level error boundary + recovery screen (#21) — 2026-12-18

Main-lane slice of ticket A1 (#17/#21). Hot file `App.svelte` left untouched; the recovery root is a
new wrapper so the future #17 App split does not collide with these files.

## Delivered
- `src/AppRoot.svelte` (new mount root): wraps `<App />` in a Svelte 5 `<svelte:boundary>` whose
  `failed` snippet renders `RecoveryScreen`; also listens for uncaught `window` `error` and
  `unhandledrejection` events (filtered to real errors, ignoring resource-load events with no
  message) and renders the same recovery screen if an exception escapes an event handler.
- `src/components/RecoveryScreen.svelte` (new): styled token-only recovery surface (`role=alert`,
  labelled heading, 48px actions, 12px floor):
  - **Reload Ember** — `location.reload()`.
  - **Export my data** — downloads `ember-recovery-data.json` containing local `ember.*`
    localStorage keys (settings/night/custom cards/etc; explicit note that server rooms are NOT
    included), announces saved status via live region.
  - **Clear current night** — calls `clearNight()` (removes `ember.night`, including the current
    card) then reloads to setup; other local data is kept; copy explains exactly what it removes.
- `src/main.ts`: mounts `AppRoot` instead of `App` (same `export default app`, boot fade intact).
- `tests/recovery.journey.mjs` (new, 16 checks): boots built app, dispatches an uncaught window
  error, asserts recovery surface/heading/detail/three actions/44px targets, exports and parses the
  downloaded JSON (includes `ember.night` + sentinel, excludes unrelated keys by construction),
  verifies reload preserves data & clears recovery, then triggers again and verifies clear-night
  removes `ember.night` while keeping other data and returns to the app, zero unexpected page errors.

## Verification (in land/wave2 worktree on origin/master b54507e)
- `node scripts/check-types.mjs` → PASS (0 errors/signatures/new).
- `node scripts/check-svelte.mjs --strict` → 0 errors / 0 warnings.
- `node scripts/lint-color-tokens.mjs` → pass (no new raw colours; RecoveryScreen uses tokens only).
- `node node_modules/vite/bin/vite.js build` → rc 0.
- `BASE=http://127.0.0.1:4233 node tests/recovery.journey.mjs` → **RECOVERY JOURNEY PASS** (16 ok, 0 fail).

## Residual / not in this slice
- #17 App.svelte decomposition (1738 lines) remains open for a later main-lane slice.
- The Svelte boundary fallback path renders the same RecoveryScreen as the global-error path; the
  journey exercises the global-event path. Boundary syntax/compile is verified by `vite build` +
  `check-types`; a forced render-error seam was deliberately not added to production code.
