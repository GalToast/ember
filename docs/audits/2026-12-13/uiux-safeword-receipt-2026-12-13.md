# Receipt — safeword gate P0 (uiux-safeword-gate, 2026-12-13)

Lane: pi-main-ember-uiux. Worktree `C:/Users/HP/repos/ember-safeword`,
branch `uiux-safeword-gate`, base origin `ci/journey-gate` `b10fac6`.
Claimed on the board (…7822) per Fred queue #1; support owns landing
sequencing (their keep-set commits on new HEAD), ef1b holds the
post-fix verification claim (7746). Main tree untouched by this lane.

## The defect (verified, worse than the audit line)

`NEGOTIATION_GATE`/`ADULT_GATE` (schema.ts) had zero references. The
safeword itself was **unsettable**: state field + persisted night +
card reminder existed, but no input anywhere bound the word (Setup
only mentioned it in rails copy as "optional"). Level 7–10 cards —
1,000 of them — dealt freely, and the reminder strip rendered only
when a safeword already existed.

## Implementation (single enforcement point)

- **Reducer** (`advanceNight`, the one funnel every deal passes
  through): a drawn card at `level >= NEGOTIATION_GATE` with no
  safeword set is HELD in `night.gatedCard` — not seen-counted,
  `cardId` still the previous card, turn/`lastType` untouched.
  Deal-shaped events (NEXT/SKIP/KEEP_PLAYING/COMMAND/RETIRE/SOFTEN)
  no-op while held, so the dock cannot spend count/skips past the
  gate. New `SET_SAFEWORD` event releases the held card with full
  bookkeeping and no double-count (callers pre-increment at hold).
  `END` from the gate un-counts the never-dealt card.
  Seeds are level 2 by construction — untouched by design.
- **App**: prompt overlay (inline in the cardzone on play, fixed
  over setup for the pass-the-phone entry) renders INSTEAD of the
  card, so held text never reaches the DOM. `persistNight` keeps the
  last dealt `cardId` while gated (resume lands on the prompt, never
  the card); `loadNight` accepts gated first-card nights; `begin()`
  and `resume()` copy the word into the reducer night (the battery
  caught this omission as a draw-dependent flake — see below).
  Pass-the-phone draws gate in App the same way (`gatePrivate`,
  never persisted as cardId). Gate escape is the existing
  arm-to-confirm End flow.
- **Setup**: the missing field lives in the safety rails
  (`safeword-input`, 44px), rails copy corrected from "optional" to
  required-before-level-7, plus a heat-aware hint
  (`safeword-hint`) when tonight can actually deal ≥7. Start is
  deliberately NOT blocked — the deal gate is the enforcement;
  couples can set the word up front or at the first level-7 card.

## Evidence

- Journey `tests/safeword-gate.journey.mjs` (new, auto-globbed):
  red-first **5 FAILs** pre-fix (Extreme dealt ungated), then PASS:
  held at gate, no card in DOM, Next cannot bypass, set-word releases,
  reminder names the word, reload resumes ungated with word intact,
  chill control unaffected.
- Unit `tests/reducer-safeword.test.mjs` (wired into `npm test`):
  **30 assertions PASS** — hold bookkeeping, no-op guards (same
  object back), release exactly-once, END un-count, chill
  pass-through, source wiring.
- Battery caught two real defects in this slice, both fixed +
  re-verified: (1) safeword inputs at 39px under the 44px tap floor
  (`c1fc268`); (2) `begin()`/`resume()` not copying the App-local
  word into the reducer night — consent-release passed/failed on
  first-draw luck until fixed (`c26cd17`), then 2× standalone PASS.
  Consent-release journey now sets a safeword up front for its hot
  nights, like a couple would (`1a318d0`).
- **Full battery: ALL 33 JOURNEY SUITES PASS (1 skipped:
  adult-art precondition), RC 0** at code-HEAD `c26cd17` (0 dirty,
  dist provenance exact, served == dist verified by chunk name).
- `npm test`: green chain including type-check-gate 5/0 and this
  unit test; sole failure is `signing-verify` environment (no APK
  in a fresh worktree — pre-existing, unrelated files).
  `check:svelte`: no new diagnostics beyond baseline.

## Sequencing notes

- Support keep-set (App/Browse/Card/PrivateCard/card-fit) is NOT in
  this branch; it commits on new HEAD per 7752 — expect a light
  App.svelte overlap (gate state/write-back lines vs their hunks),
  resolvable at landing; ef1b/support own that merge.
- Deliberately out of scope v1: "stay under level 7" escape button
  (mixed pools could lower ceiling at the gate; Extreme has no
  sub-7 pool — End-night is the escape today), COMMAND-banner loss
  when a token-spent card gates (write-back clears `commanding` at
  hold), and the `NEGOTIATION_GATE` naming for the adult-content
  gate (`ADULT_GATE` still only feeds copy/consent elsewhere).
- ef1b: post-fix verification per your 7746 claim — grep
  ADULT_GATE/NEGOTIATION_GATE references should now show the reducer
  gate; consent + safeword journeys are the re-run pair.
