# PRIV0 — Privacy center honesty (#40) — 2026-12-18 (salvaged from worker WIP)

Worker `priv0-privacy-center` (nvidia lightning) completed at 06:17Z without committing: its
`Privacy.svelte` edit placed a duplicate clear-all block outside the root wrapper with undefined
handlers (`armClearAll`/`clearAllLocalEmberData`/`cancelClearAll`), broke the Vite build, referenced
a dead storage listener, and it updated `scripts/color-token-baseline.json` instead of keeping tokens
clean; it wrote no journey/report. Main lane restored Privacy.svelte + baseline and implemented the
clean slice:

- `src/lib/privacy-inventory.ts`: pure `scanEmberInventory()` + `summarizeInventory()` — scans
  `ember.*` localStorage keys (excluding transient `ember.diag.probe`), maps them to 5 categories
  (night/cards/seeds, settings/preferences, rooms/identity seat tokens, counters/coach flags, other);
  returns keys/labels only, **never values**; safe in private mode.
- `src/components/Privacy.svelte`:
  - New inventory panel (`privacy-inventory`) listing category rows with key names + counts (or
    `privacy-inventory-empty` when none); refreshes on mount, storage events, import, theme clear,
    and delete-all.
  - New honest rooms copy (`privacy-rooms-copy`): when `VITE_ROOMS_URL` is configured and not
    loopback → "Rooms live on the room server… this phone stores only room codes and seat tokens;
    Export everything includes server rooms you hold a seat for, and Delete everything deletes them.";
    otherwise "No room server is configured — rooms live only on this phone. Export/Delete everything
    covers this phone only."
  - Reuses the existing two-step **Delete all data** (`privacy-delete` → `privacy-delete-confirm`
    with Keep-it focus/cancel) as the clear-all path — it already clears every `ember.*` key and
    deletes owned server rooms, preserving unrelated localStorage keys; no duplicate destructive action.
  - Existing diagnostics, export/import, themes, secure toggle, install section untouched.
- `tests/privacy-center.journey.mjs` (top-level, CI-discovered): seeds representative `ember.*` keys +
  an unrelated key; opens privacy from Setup; asserts inventory categories/keys present and values
  NOT printed; checks rooms copy honest for local/server; exports download JSON (`version:1`, ember
  keys present, unrelated key absent); asserts delete-all requires arm + Keep-it focused, clears all
  `ember.*`, preserves unrelated key, and inventory refreshes empty; zero page errors.

## Verification
Final landing verification is recorded in `docs/audits/2026-12-18/LANDING-RELEASE-12.md`
(check-types, check-svelte --strict, lint-color-tokens, build, and `tests/privacy-center.journey.mjs`
on the merged landing worktree).
