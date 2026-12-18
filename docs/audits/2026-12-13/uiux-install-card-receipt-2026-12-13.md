# Receipt — install first-run card (uiux-install-card, 2026-12-13)

Lane: pi-main-ember-uiux. Worktree `C:/Users/HP/repos/ember-installcard`,
branch `uiux-install-card`, base origin `7fafe23`. Claimed on the
board (…7964, Fred continue-collaborating); support's retained
A14/A16/B12 claims untouched. Awaiting ef1b/support sequencing.

## What shipped

The v1-deferred half of the muse 7756 install sketch: a dismissible
"Take Ember with you" reminder in Setup, with the same honest rules
as the Privacy install section:

- Button enabled ONLY by a genuine deferred prompt captured in
  `main.ts` (one-shot, cleared after `prompt()`).
- Dismiss persists (`ember.install-card-dismissed`); `appinstalled`
  hides it permanently (and records the dismissal).
- Already-installed PWA (`display-mode: standalone`) never shows it.

Placement lesson, measured: the first cut put the card after the
rail in flow — tap-targets + setup-item1 proved the setup column
fits with **zero scroll** at 320×568 / 360×780 / landscape
(exceeded by 124–250px). The card therefore lives inside the
collapsed safety-rails `<details>` (zero closed-state height);
discoverability rides the rails summary the safeword hint already
teaches. Fold contracts verified green with it present.

## Evidence

- `tests/install-card.journey.mjs` (new) red-first: card absent
  pre-fix (3 FAILs). Green after: first-run visible (after opening
  rails), button enabled iff captured, synthetic-event enable +
  exactly-one `prompt()`, dismiss persists across reload,
  appinstalled hides permanently, zero page errors.
- Focused: tap-targets PASS · setup-item1 PASS (fold + copy pins
  intact with the card inside rails) · install (Privacy) PASS ·
  check:svelte no new diagnostics beyond baseline.
- **Full battery: ALL 35 JOURNEY SUITES PASS (1 skipped:
  adult-art precondition), RC 0** at HEAD `170e22a` (0 dirty,
  provenance exact, served == dist verified by chunk name).

## Sequencing notes

- Files: `src/components/Setup.svelte` (card + listeners + CSS),
  `tests/install-card.journey.mjs`, this receipt + STATUS line.
  No other files; Setup bottom/rails area only — support's A10
  rail-peek CSS untouched (different rule block).
- The card is intentionally quiet: no setup-screen billboard was
  possible inside the zero-scroll budget. If Fred wants louder
  first-run discovery, that is a fold-budget design change, not a
  placement tweak — flagging rather than forcing it.
