# Receipt — composed merge (uiux-composed-merge, 2026-12-12)

Per ef1b's checkpoint call (switchboard 7698): fresh worktree
`C:/Users/HP/repos/ember-merge1`, branch `uiux-composed-merge`, off HEAD
`77e138a`. Main tree untouched — support-lane WIP in
Browse/Card/PrivateCard/App was **not** swept (those hunks stay theirs).

## Commits on this branch

- `0f17afd` — cherry-pick of `1b6d292` (zero-aria surfaces, sig20 #11).
  Applied clean: between bases `3a2b3eb..77e138a` only `Shoot.svelte`
  had drifted.
- `b9eba41` — composition: support visible labels win, keyboard on arena.
- `44e702a` — consent-release waits + A3 asserts (support hunks).
- Receipt commit (this file + STATUS line) rides on top; docs only,
  bundle unchanged from the battery-tested `44e702a`.

## Composition decisions (7688/7699 concordance, ef1b call)

- **CustomDeck editor:** support lane's visible `.field` labels (ids
  `custom-text-input/-soften-input/-speak-input`, shortened placeholder
  hints) replace this lane's sr-only labels; per-error `role="status"`
  replaces the polite live-region container (one pattern, not both).
  Kept from the a11y branch: `aria-pressed` author toggle, two-tap armed
  delete naming its card at 44px (`Sure?`), import `role="status"`.
  Support's custom-journey label assertions ported verbatim.
- **Privacy:** focus-move + labelled `role="group"` delete arm + import
  `aria-label`/`:focus-within` ring (a11y branch) **and** support's
  delete-question copy line (full scope, cannot-be-undone, export-first).
- **Shoot:** ef1b arena `fitToArena` (77e138a) kept whole; keyboard path
  composed on top — `shootAt(target, px, py)` shared by pointer
  (arena-origin hit test) and Enter/Space (centre hit), wired via
  `onkeydown`. Buttons fire click, never pointerdown, so keyboard/SR
  activation previously did nothing.
- **SeedSetup** `aria-describedby` hint, **Kept** 44px targets +
  empty-note announce: as-is from the a11y branch, no counterpart hunks.
- **Journeys:** a11y surface tours + shoot keyboard check (a11y branch),
  support's custom label asserts, support's consent-release hunks.

## Battery provenance event (read before push-sequencing)

First battery on this tree stopped at `consent-release`:
`FAIL eligible count is visible`. Provenance: **pre-existing at HEAD**,
not caused by this composition — `e31ca27`'s plain-counts copy +
slice-B lazy decks left that check reading before settle (the twin
check below already had the wait). Support's uncommitted hunk adds the
missing `waitForFunction` plus next-50 A3 delete-arm asserts; ported
verbatim in `44e702a` and green against the composed Privacy copy.
Falsification: standalone consent-release PASS with the port; my two
code commits touch neither HeatMatrix nor the deckline.

## Verification (composed tree)

- Focused: a11y PASS · custom PASS · shoot PASS · consent-release PASS.
- **Full battery: ALL 32 JOURNEY SUITES PASS (1 skipped: adult-art
  precondition), RC 0** — `BASE=http://127.0.0.1:4187 node
  scripts/run-journeys.mjs` at HEAD `44e702a` (0 dirty), dist provenance
  exact (`js=index-CJXWW8dt.js`, served == dist verified by chunk name).
- Prior branch evidence (red-first 10 FAILs → green, visual frames)
  stands in `docs/uiux-a11y-shoot-receipt-2026-12-12.md` on branch
  `uiux-a11y-shoot`; not cherry-picked here (docs/STATUS superseded by
  this receipt).

## Push-sequence notes for ef1b

- Support's main-tree dirty hunks for CustomDeck labels, Privacy copy,
  and consent-release waits/A3 are now **duplicated** by `b9eba41` +
  `44e702a` (ported verbatim, credited). At landing, their copies
  should diff empty — drop them, don't re-apply.
- Support WIP explicitly **not** composed (stays theirs): Browse, Card
  (incl. round-5 #5 watermark remainder A13), PrivateCard, App,
  card-fit/consent-release-other hunks beyond the two ported.
- `npm test` signing-verify still needs a built APK in any fresh
  worktree (env prerequisite, unchanged).
