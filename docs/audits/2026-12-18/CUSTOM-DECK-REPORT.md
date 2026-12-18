# Custom deck polish — #36 (2026-12-18)

Worker `custom-deck-polish` (nvidia inkling-2-small) thought for ~12 min without editing; canceled.
Relaunched as `custom-deck-polish-2` (openrouter super-vl) which produced the `CustomDeck.svelte` edits
(`useExample`, inline error semantics/aria, export naming) then ran out of time on slow free-queue turns
before touching the journey; main lane canceled, finished the journey assertions and verified.

## Changes (`src/components/CustomDeck.svelte`)
- **Try an example** ghost button (`data-testid="custom-example"`, type=button, 44px min height):
  fills text/soften/speak with a short in-voice example card and revalidates — becomes savable
  immediately.
- **Inline validation**: error rows are now `<p class="err" role="alert" aria-live="polite" id="custom-err-N">`
  (previously `role="status"` divs) and the invalid text/soften fields get `aria-describedby` pointing
  at those error ids while errors exist. Empty text disables Save and shows `write the card` inline.
- **Export polish**: button label `Export my cards`, download filename `ember-custom-deck.json`.
- Existing testids, labels, arm-to-confirm delete/discard, and save flow unchanged.

## Tests (`tests/custom.journey.mjs`)
- Updated the role assertion from `status` to `alert` (matches the new inline error semantics).
- Added flow 5b: click `write-dare` → click `custom-example` → asserts text/soften/speak all filled;
  example passes validation (Save enabled); clear text → inline error appears, `.err[role="alert"]`
  exists and `aria-describedby` resolves to it, Save disabled. All prior assertions kept.

## Verification
- `node scripts/check-types.mjs` PASS; `node scripts/check-svelte.mjs --strict` 0/0;
  `node node_modules/vite/bin/vite.js build` rc0;
  `BASE=http://127.0.0.1:4227 node tests/custom.journey.mjs` → **CUSTOM JOURNEY PASS** (0 fail,
  includes the new example/validation assertions).
