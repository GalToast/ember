# C0 — copy lint + custom deck polish (2026-12-18 02:24Z)

Worker `c0-copy-custom` was killed at 02:03:55Z by the external-subagents broker teardown; its
uncommitted WIP (`scripts/lint-copy.mjs`, `tests/copy-lint.test.mjs`, `package.json`, unit-chain
line) was preserved in `C:/tmp/ember-c0-wt`. Review found the WIP lint unusable: it flagged 1,645
violations on the current corpus (a straight-quote rule that every existing card apostrophe trips,
component template scanning, and double-space false positives) and its unit test errored. Main lane
rewrote the linter + tests.

## Delivered (#35 copy lint)
- `scripts/lint-copy.mjs` + `npm run lint:copy`: pure `checkCopyString()` over rules
  `no-placeholder-markers` (TBD/TODO/XXX/lorem ipsum), `no-empty-fields`, `no-control-chars`,
  `whitespace-hygiene` (double/edge whitespace). Scans copy fields only:
  `content/games.json` (`intro`, `warm`, `prompts[].text`) + `content/decks/*.json`
  (`text`, `soften`, `speak`) — `art_spec` image prompts are excluded (not copy).
  Run: **`lint-copy: PASS — 9 files, 0 violations`**.
- `tests/copy-lint.test.mjs`: 18 assertions (pure rules pass/fail, field extraction incl. art_spec
  exclusion, live corpus 9 files / zero violations). Added to `scripts/run-unit-tests.mjs`
  `UNIT_TESTS` (orphan check: ok, 97 listed).
- Note: straight apostrophes are the corpus convention today, so the draft "curly quotes only" rule
  was dropped rather than mass-rewriting 1,800 cards.

## Deferred to follow-up (#36 custom deck polish)
The worker had not started `CustomDeck.svelte` changes: inline validation messages + example-fill +
share/export of a custom deck remain **OPEN** for a dedicated ticket (dispatched separately).
