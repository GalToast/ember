# Ember UI/UX — round 5: the 20 shittiest issues right now (2026-12-12)

Fresh audit after round-4 fixes shipped (splash-first, hub sink, wheel legend,
economy strip, dock micro-labels, contract strip, bundle slices A+B, runner trust).
Method: headless-Chrome frames at 360×780 (`C:/tmp/r5-shots/` r5-01 setup-fresh,
r5-02 play-first-card, r5-04 hub, r5-05 setup-resume-collapsed) on the current
build + code reads at cited lines. NOT device frames — S23 verify still owed
(phone asleep at ef1b's checks, #7621). Items already claimed/in-flight by other
lanes are flagged, not re-claimed. Ranked worst-first for the couple-in-bed moment.

| # | Issue | Sev | Evidence | Fix direction |
|---|-------|-----|----------|---------------|
| 1 | Lazy GamesHub chunk shows a bare centered "Loading..." on a void screen — the hub's first impression on any slow load is an unbranded spinner-less void (r5-04 caught mid-import). Slice A made secondary screens lazy; the fallback is empty. **STATUS: FIXED** (ef1b 6976dab: ember ring spinner + 'Warming up…' on all 11 lazy branches; browse+setup-item1 PASS) | P1→done | `r5-04-hub.png` (pre-fix frame); App lazy branches | Closed by ef1b; keep fallback branded on any new lazy screen |
| 2 | Two advance paths still argue on the play card: printed "swipe back to skip" (Card.svelte:355) + dock Next + dock Skip — swipe-back-to-skip remains the most gesture-loaded control in the dark (round-4 #6 OPEN; ef1b copy change sits uncommitted in support lane's Card hunks per #7642) | P1 | `r5-02-play-first-card.png`; Card.svelte:355 | One forward path: button primary, swipe reserved for long-card scroll; delete or first-night-gate the swipe tip |
| 3 | Art-less cards still open on an empty stage: glyph ring floats over a bare top-third while 345/600 extreme cards have no raster art at all — the "visual deck" is mostly text-on-void | P1 | `r5-02` (glyph-only art zone); count #7516 (345 neither) | Art zone collapses/recenters text when no art (round-4 #5 remainder); keep rendering pipeline fed (batches done 600/600 — staging waves are the lever now) |
| 4 | Heat header still illegible at deal: "Heat / 5 of / 10" wraps into a narrow 3-line stack beside CHALLENGE with dot scale unreadable. **STATUS: implemented in tree, uncommitted** (support lane #7651: .lvl → clamp(12px,1.8vmin,15px)/700/full-ink + testid, dots aria-hidden on Card/Browse/PrivateCard; card-fit+browse PASS) | P1→impl-pending-commit | `r5-02-play-first-card.png` (pre-fix frame); Card.svelte header | Owner/ember commit call lands it; re-shoot frame after |
| 5 | Resumed-night setup: disclosure works, but the disabled Start button remains the largest, reddest element on screen — bigger than Resume — inviting the wrong tap; bottom half of the screen is void | P2 | `r5-05-setup-resume-collapsed.png` (own #8 fix, self-critique) | When collapsed, de-emphasize Start (ghost/disabled-plain) or hide go-row until disclosure opens (consent-renewal case excepted); center the resume block vertically |
| 6 | Bottom tab bar overflows invisibly: "Wi…" (Wishes) clipped at the right edge on setup frames, no fade/peek — same pattern as vibe strip (#10, owner lane in flight) | P2 | `r5-01`, `r5-05` bottom rows | Edge fade mask + peek, or shorter labels; audit every horizontal scroller for the affordance |
| 7 | Vibe strip 4th tile sliced mid-letter at the edge with no fade/peek (Inferno unreadable) — couples can conclude 3 vibes exist. **STATUS: FIXED post-capture** (owner lane #7644, commit 780dbf9: tile calc (100%-38px)/3 → peek4 21px measured @320/360/393, vibe-strip journey green) — listed for closure tracking | P2→done | `r5-01-setup-fresh.png` (pre-fix frame); Setup.svelte .modes | Closed by owner lane; keep the spec as regression |
| 8 | Heat-matrix histogram blocks still read as detached grey bars floating left of the rail (round-4 #9 partial: bars shrunk/faded #7572, blocks remain) | P2 | `r5-01-setup-fresh.png` (grey blocks under slider) | Histogram becomes the rail's filled track or blocks removed (round-4 direction unchanged) |
| 9 | "600 awake tonight · 1800 in the box" deck-line microcopy is cryptic on first frame — awake/box metaphor unexplained to a cold couple | P2 | `r5-01-setup-fresh.png` deckline | Plain words: "600 cards in tonight's decks · 1,800 total" or drop the second number |
| 10 | Economy strip wording ("3 request tokens each · release is a one-time pass") is present but unexplained nouns (tokens/release/skips pips) still arrive simultaneously on deal #1 — strip landed (#7572) but first-card comprehension is unverified on device | P2 | `r5-02-play-first-card.png` top strip | Device-verify comprehension at 1.3; consider first-deal coach mark on the token pill itself |
| 11 | Stale-preview trust hazard recurs in the wild: two digest runs this week passed suites against a bundle the preview wasn't serving (runner now hard-fails default base #7627 ✓, but explicit-BASE warn-only path remains a footgun) | P2 | journeys-bundle3/sliceB logs (!! serving old chunk); #7627 fix | Default-deny everywhere: warn-only only behind an explicit --allow-stale flag with loud banner |
| 12 | Stage-peek discoverability never device-verified (#17 carried): chrome fades to 0.22, restore is press-and-hold peek — a couple in the dark may never find it; test spec exists untracked (tests/stage-peek.journey.mjs) | P2 | App.svelte stageMode/peekChrome; #7621 phone-asleep block | S23 verify when phone free; first-entry hint visibility measured, not assumed |
| 13 | Hub grammar persists under the fixes: single-tile sections (CAMERA / LET CHANCE CHOOSE) still spend a screen-third each above the GAMES grid (round-4 #11 remainder after blurb fix #7642). **STATUS: FIXED pre-audit** (fold landed in 883be3e hub batch; verified this wake — heads are Games/Closeness/Togetherness only, shoot/wheel tiles in Games section; regression spec tests/hub-grammar.journey.mjs added by 01a26270) | P2→done | GamesHub.svelte at HEAD; probe read this wake | Closed; spec guards the fold |
| 14 | Shoot/Custom composition voids (round-4 #15 remainder): Life centered (#7642 ✓) but Shoot middle-empty and Custom under-button void unverified at current HEAD | P2 | Round-2 captures; layouts at HEAD | Per-screen stack centering with min-height budget; verify at 1.3 like Life |
| 15 | Browse header/chips: title truncation fixed (#7572) but deck-chip row + header chrome still competes with first card — re-verify at 360px (r5 browse capture missed; locator drift) | P3 | #7572 shipped surface; no current frame | Fresh browse frame at 360×780; chips one scroller row if still wrapping |
| 16 | Watermark still sits behind body text on art-less cards (faint glyph ring overlaps prompt zone) | P3 | `r5-02-play-first-card.png` (ring behind text) | Confine watermark to header/edge zone (round-4 #5 remainder) |
| 17 | Timer ring (0:59) is the largest saturated element on the play card — urgency chrome outweighs the prompt it times | P3 | `r5-02-play-first-card.png` | Shrink/desaturate ring; prompt is the primary, clock secondary |
| 18 | Resume-collapsed screen's bottom tab bar duplicates paths already disclosed above (Play/Browse/Pass…) — chrome repetition on a decision screen | P3 | `r5-05-setup-resume-collapsed.png` bottom row | Hide secondary nav when resume decision pending? (design call — measure tap paths) |
| 19 | Deck-count copy ("5 of 8 on") in the collapsed decks disclosure is jargon at first frame — "on" refers to a toggle state the couple hasn't met | P3 | `r5-01-setup-fresh.png` decks line | Plain label: "Decks ▾" with count only after opening |
| 20 | S23 device-truth debt compounds: splash-first re-shoot (round-4 batch), stage-peek (#17), dock labels, wheel legend — none device-verified since the fixes landed; headless frames are systematically prettier than thumbs in the dark | P2 | #7542 (one batch verified); #7572/#7577/#7624 fixes unverified on device | One S23 session: splash→setup→play→wheel→hub at 1.3, frames to Fred; clear the whole owed list in one sitting |

## Verified good this round (said plainly)
- Resume collapse works as designed on frame (r5-05): single primary path, disclosure labeled, consent row intact.
- Dock micro-labels read at phone width (r5-02 bottom row).
- Economy strip present on first card (r5-02) — comprehension unverified (#10 above), presence confirmed.
- Setup first frame: teach line, player labels, vibe strip, contract strip, reason line all present; Start visible without scroll.

## Method limits (stated, not hidden)
- Headless Chrome 360×780 @2x, current dirty-tree build (HEAD + lanes' WIP) — not S23.
  Font-scale 1.3 not applied in this capture (device-scale only); overflow findings
  at 1.3 will be worse, not better.
- Browse frame missed (locator drift after lazy chunks); hub frame caught the lazy
  fallback mid-load — real but timing-dependent evidence.
- Items claimed/in-flight by other lanes (#16 support, #10 owner, #11/#15 ef1b)
  listed for tracking; this audit claims none of them.
