# Card-swipe (round-5 #2) — resolution report

Branch: `fix/card-swipe-hint-20261217` (base origin/ci/journey-gate 12dfcb3)
Date: 2026-12-17 · Verified on the built bundle (vite build + `vite preview` on 4197)

## Verdict on Ember critique round-5 #2

**Satisfied already at HEAD by the landed fix, with leftovers cleaned up here.**
The round-5 #2 recommendation ("One forward path: button primary, swipe reserved for long-card
scroll; delete or first-night-gate the swipe tip") was closed by commit 774369f (2026-12-15,
"remove first-night swipe tip; dock buttons are the only advance affordance"), which deleted the
static printed tip markup. Verified independently in-tree before touching anything:

- **Static printed swipe copy is gone.** No `swipe back` / `swipe for next` / `swipe to …` text
  remains in `src/`. Grep of `src/` + `tests/` + `docs/` finds only unrelated swipe mentions
  (gesture comments, long-card scroll region `.textscroll`, `App.svelte` dock comment).
- The card renders the transient **during-drag** `.swipe-hint` (NEXT/SKIP pill) only while
  `dragging && |dx| >= 36px`, `aria-hidden="true"` — `src/components/Card.svelte` (`:322`,
  derived `hint` at ~`:158`). The dock (Next/Skip) remains the only advance path; the gesture
  still works and its thresholds/dock are unchanged.
- `tests/a11y.journey.mjs` asserts the `.swipe-hint` is AT-hidden
  (`check('swipe hint is AT-hidden…', cardA11y.hintsHidden, …)`) and passes.
- `tests/a11y.journey.mjs` + `tests/tap-targets.journey.mjs` + `tests/card-fit.journey.mjs` +
  `tests/keyboard-flow.journey.mjs` all PASS on the preview bundle.

What was still wrong: the landed fix was incomplete — `firstNight` was left declared in Card.svelte
and passed by App.svelte but **never read**, and it left dead CSS/comment/const from the deleted
tip:

- `src/components/Card.svelte:25` (comment + `firstNight = false`), `:45` (`firstNight?: boolean;`)
- `src/App.svelte:1166` (`firstNight={persisted.nights.length === 0}` pass-through)
- `src/components/Card.svelte:13-15` (`coarsePointer` const + its UI-audit comment — only used by the
  deleted tip markup)
- `src/components/Card.svelte` dead `.swipe-tip` CSS (landscape grid-column selector, `display:none`,
  base rule)

## What I changed (smallest behavior-preserving change)

Chose option (b) — the dead prop was leftover from the landed fix, not a live teaching gate — over
re-introducing a first-night gate (which would change behavior for subsequent nights and contradict
the landed decision):

- `src/components/Card.svelte`: removed the dead `firstNight` prop (declaration, type, App pass-through
  in `src/App.svelte:1166`), the dead `coarsePointer` const + its now-stale UI-audit comment, and the
  three dead `.swipe-tip` CSS rules.
- `src/App.svelte:1166`: dropped `firstNight={persisted.nights.length === 0}` from the CardView call.
- `src/App.svelte:1150` keeps using `persisted.nights.length === 0` for the economy-strip guard — unaffected.
- No swipe gesture thresholds (`THRESHOLD = 96`, hint `36px`, fly 190ms), no dock buttons/copy, no
  `.swipe-hint` behavior — unchanged.
- Remaining `firstNight` references are unrelated: `Celebration.svelte` (local derived) and
  `lib/machine.ts` / `lib/reducer.ts` (splash screen state) — deliberately not touched.

## Commands + results

- `node node_modules/vite/bin/vite.js build` → **rc=0** (✓ built in 4.20s; chunks listed, one
  pre-existing >500 kB warning for `extreme` — unrelated)
- Preview: `nohup node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4197`
  (pid 33272, exact-pid kill after; port 4197 free afterwards; `preview.log` removed)
- `BASE=http://127.0.0.1:4197 node tests/a11y.journey.mjs` → **PASS** (rc=0; incl. "swipe hint is
  AT-hidden — 0 hint(s)", "card region is a labelled group", "zero page errors")
- `BASE=http://127.0.0.1:4197 timeout 100 node tests/tap-targets.journey.mjs` → **PASS** (rc=0;
  360×780 + 780×360, zero console/page errors)
- `BASE=http://127.0.0.1:4197 timeout 100 node tests/card-fit.journey.mjs` → **PASS** (rc=0;
  no-clip gaps 0px, ring timer, watermark, zero console/page errors)
- `BASE=http://127.0.0.1:4197 timeout 100 node tests/keyboard-flow.journey.mjs` → **PASS** (rc=0;
  14 ok, 0 FAIL)

## Residual risks

- Device truth still owed: headless Chrome cannot verify the dark-room gesture feel; S23 physical
  pass for the swipe affordance remains open (noted in round-5 method limits).
- The during-drag NEXT/SKIP hint is intentionally kept (transient drag feedback, aria-hidden) — if a
  future pass wants it gated to first nights, that is a deliberate product call, not a cleanup.
- The app-wide `firstNight` grep above is limited to `src/`; other lanes' unrelated docs may still
  mention the word (splash, shelf badge) — verified they are distinct concepts.
