# REDUCER — fresh-night initialization (#343) — 2026-12-18

Main-lane implementation after repeated worker analysis stalls and NVIDIA route cooling. The pass-the-phone flow was already migrated; this slice finishes the remaining fresh-night reset in `App.begin()`.

## Design
- `START_NIGHT` now accepts an optional fresh-night payload (`mode`, `decks`, `heatCeiling`, `adultConsent`, `safeword`, `seeds`, `seen`) and a `silent` flag.
- With a payload, the reducer performs fresh-night reset and, unless `silent`, the first deal in **one atomic transition**. With `silent: true`, it resets without dealing and leaves the screen unchanged.
- No-payload `START_NIGHT` callers retain the legacy count+1/advance behavior. Existing count, skips, cardId, landing, and other night fields are not reset unless the current `App.begin()` reset them; this slice deliberately preserves those semantics.
- `App.begin()` now computes seed/seen payloads and dispatches one `START_NIGHT` event instead of assigning night fields directly. Local UI resets (`ptp`, `privateCard`, `gatePrivate`, gate word/arm state) and audio/wake-lock side effects remain in App.

## Verification
- New `tests/fresh-night-reducer.test.mjs`: **47 assertions PASS**, covering legacy callers, silent reset, atomic fresh deal, seed cloning, payload seen handling, and preservation of count/skips/cardId/landing plus source-state immutability.
- Existing reducer suites: command **20/20**, resume **14/14**, safeword **40/40**, release **PASS**, machine parity **PASS**.
- `check-types` PASS; `check-svelte --strict` 0 errors / 0 warnings; colour and text-floor lint PASS; `vite build` rc0.
- Journeys: tokens **PASS**, consent-release **PASS** (longer bounded run), resume-consent **PASS**.

## Residual
- This completes the fresh-night initialization slice only. Other App/night mutation seams and the broader #17 routing split remain for later slices.
