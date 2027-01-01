# Ember UI/UX — round 9: post-merge frame pass (2027-01-01)

The card-lane merge (`8f35a39` → `f4dfa04` on `fix/r6-ux-round6-20270101`,
integrating buffy's `a5d3d3e` 2.9.43 Card 10/10 port) was the first time the
card surface and the round-6/7/8 P1/P2 fixes shared one tree. This round
re-captured all 12 frames against the merged dist (`:5299`,
`index-DcbxTJzu.js` → post-push tree) and graded the result.

Frames: `C:/tmp/r9-frames/r9-1..r9-12*.png` (capture: `C:/tmp/r9-capture.mjs`).

## Frame verdicts (all 12, 390×844 unless noted; landscape 844×390)

| # | Frame | Verdict | Note |
|---|-------|---------|------|
| 1 | r9-1 splash + age gate | **GOOD** | "Adults only." hero + 18+ CTA + `8 decks · 1,820 cards · two players · no account` chip; card count agrees with the art registry (1,820) |
| 2 | r9-2 setup 390×844 | **GOOD** | round-8 disabled-Start step-down holds (44px quiet slab); calm crown art behind the headline; deck disclosure + heat strip intact |
| 3 | r9-3 setup 320×568 | **GOOD** | short-phone media path: deck rows wrap, no truncation (setup-item1 pin green) |
| 4 | r9-4 setup 844×390 (landscape) | **GOOD** | vibe tiles + cue pattern, no mid-glyph slicing (round-6 #4 hold) |
| 5 | r9-5 play, first card | **GOOD — card 10/10 language live** | dark-warm cardstock, CLOSER plate + medallion ring, TRUTH meta row + heat cartouche + pips, serif prompt, 4-action dock; no timer row on a non-timed card (correct) |
| 6 | r9-6 pause / more-actions | **CARRY** | End-the-night row still plain text; the Q1 verdict (outline-danger, round-7) is owed by 8304's lane — not a merge regression |
| 7 | r9-7 games hub | **GOOD** | 7 tiles readable, "START HERE" on Cascade, "More games" cue; no composition complaints from round-6 #17 remain open |
| 8 | r9-8 browse | **GOOD** | 1/100 counter, deck chips, warm-plate card, ICE row + pips, full control row; After Dark chip scrolls (established scroller, not a slice) |
| 9 | r9-9 record | **GOOD** | jargon-free (round-6 #9 hold): "Counted, never graded", 2×2 stats, KEPT shelf rows |
| 10 | r9-10 privacy | **GOOD** | six-item stored-list with bold lead-ins (round-6 #3 hold), human-worded rooms/phone-scope paragraphs |
| 11 | r9-11 finale | **GOOD — the r6#8 fix reads right** | ONE stat line ("4 CARDS TONIGHT · NIGHT #1 OF YOURS · 6 REQUESTS LEFT TOGETHER · 6 SKIPS LEFT") + per-player banner ("Fred holds 3 · Christen holds 3"); verb agreement clean; recap prompts + "Say them out loud" close intact |
| 12 | r9-12 play landscape | **GOOD — r6#6 hold** | two-panel card: art left (CLOSER plate + art band + motif ghost), sheet right (SPICE BOMB chip, DARE + heat cartouche, speak row); dock full-width |

**New findings this round: none.** Zero new P1/P2/P3 defects on the merged
tree. The two open items below are both carried from earlier rounds.

## Open items (owners unchanged)

| # | Issue | Sev | Owner |
|---|-------|-----|-------|
| N6 | Timer never resumes after pause ("timer resumes after pause 120→120", clean-base control proven at 53ae49a) | P1 (trust) | 8304 P0 lane + regression pin |
| N6b | Pause sheet End-the-night row: outline-danger treatment (Q1 verdict, round-7) | P2 (polish) | 8304 lane (same seam as N6) |
| N3 | rooms.journey flake (`rooms-new-signal` stability timeout) | P2 | rooms lane |
| N5 | pwa-art gate: committed registry/audit vs PC staging universe (1,415 on-disk vs 1,689 registry; the 1,676 reseed's webps are not on any branch yet) | P2 | muse/art lane — ship the reseeded webps + regenerate registry + audit.json in ONE commit |
| N4 | ~~Journeys default-deny unknown BASE~~ | **CLOSED** | `afefe01` (afefe01) — all 75 journey suites now call `assertBase()` after BASE resolution: foreign/stale dist → refused exit 2 with instructions; dead port → refused; API-only servers pass quietly; `SKIP_BASE_GUARD=1` escape documented. Verified live (match runs / dead refuses / foreign refuses naming both entries) |

## Verified good (said plainly)
- The merge did not regress any non-card surface: every round-6/7/8 fix
  (privacy list, landscape tiles, record jargon, finale stat line,
  disabled-Start step-down, compact heat-stem) reads correctly in the merged
  frames.
- Card surface is now the 2.9.43 device-verified language across play/browse/
  landscape in one tree.
- Build green at index 265,570B (ratcheted budget 265,600), CSS 256,209B
  (budget 259,300); 8/10 battery suites PASS, card-art-treatment SKIP-by-design
  (APK-mode `:4403`), consent-release = the N6 pre-existing bug only.

## Next rung (ranked)
1. **N6 + N6b with 8304** — the last P1. Fix the resume path, add the
   regression pin, style End-the-night outline-danger in the same seam.
2. **Round-10 / final verdict capture** after N6: full 12-frame re-shot,
   zero-defect table, then the owner signs the look (that signature is the
   10/10).
3. **N5 art reseed landing** (art lane) so the pwa-art gate can go green;
   N3 rooms flake in parallel.
