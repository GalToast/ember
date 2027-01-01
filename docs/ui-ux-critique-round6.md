# Ember UI/UX — round 6: the worst issues right now (2027-01-01)

Fresh audit on the live deployfix build served at :4301 (master a5acf27 + uncommitted
app.css/art.ts card fixes). 12 headless frames at `C:/tmp/ember-10/shots/` (r6-01…r6-12):
splash, setup @390/320/824-landscape, play first card, pause/more sheet, hub, browse,
record, privacy, finale, play landscape. Notes with per-frame evidence:
`C:/tmp/ember-10/round6-notes.md`. NOT device frames — S23 verify still owed; font-scale
1.3 not applied (small-phone and 1.3 findings will be worse on device).

Round-5 carry-over resolved this pass: r5#2 single advance path (visible copy gone),
r5#4 heat pill one line, r5#6 dock labels legible, r5#7 vibe strip fits phone width,
r5#8 histogram blocks gone, r5#9 awake/box metaphor replaced with real counts,
r5#13 hub grammar fold holds, r5#16 watermark confined to plate/header.

| # | Issue | Sev | Evidence | Fix direction |
|---|-------|-----|----------|---------------|
| 1 | Card ART renders dimmed under scrim on the money screen — r6-05's Closer art sits at ~half brightness behind the sheet; the deck's best asset reads "broken image behind dark glass". Meanwhile r6-08 Browse shows the SAME pipeline at full brightness and it's the best card in the app | P1 | `r6-05-play-first-card.png` vs `r6-08-browse.png` | Match browse treatment: art near-full brightness, scrim only behind text zones; single source of truth for art dim between Card.svelte and Browse face |
| 2 | Engineering disclosure leaks into hub copy: "If a seat can't be recovered (storage cleared, token expired)… No false promise that a seat can always be reclaimed." — README error-handling prose on the first hub screen | P1 | `r6-07-hub.png`; GamesHub.svelte two-phones panel | One short reassurance line ("Lost your seat? Start a new room — nothing else breaks."); details move to help/privacy affordance |
| 3 | Privacy WHAT'S STORED = one 15-line run-on sentence enumerating ~12 categories — least scannable surface exactly where scanning matters most | P1 | `r6-10-privacy.png` | Chunk into 4–6 plain groups (bullets/icons): identity, nights+cards, safeword+tags, wishes/keeps/record, room codes+keys, settings |
| 4 | Vibe strip truncates again at wide width: landscape 824 shows 3.5 tiles with "Inferno" sliced mid-glyph, no fade/peek; sub-captions vanish entirely (also at 320) | P1 | `r6-04-setup-824x390.png`, `r6-03-setup-320x568.png` | Extend r5#7 tile calc to all breakpoints; landscape reflow ≥5 tiles or edge-fade+peek; captions scale down, never drop |
| 5 | Deck-chip scroller (Browse) slices 4th chip "After Dark" mid-glyph with no fade/peek — the exact r5#7 pattern recurring in a sibling scroller | P2 | `r6-08-browse.png` | Same edge-fade+peek rule; audit ALL horizontal scrollers (vibe strip, deck chips, wishes) with one shared primitive |
| 6 | Landscape play card loses the art band entirely — tiny oval thumbnail on plate void; portrait shows art, landscape doesn't | P2 | `r6-12-play-landscape.png` vs r6-05 | Feed the same art into the left column at landscape; plate void is the fallback, not the default |
| 7 | "MORE ACTIONS" sheet: destructive "End the night" sits one thin divider from benign "Request" with equal weight, no scrim on the card behind, and Next/Skip/Soften stay full-color ACTIVE underneath | P2 | `r6-06-pause.png` | Red/muted destructive styling + confirm; scrim + de-press dock while sheet open |
| 8 | Finale numbers contradict: "4 CARDS · 6 REQUESTS LEFT · 6 SKIPS LEFT" then "6 request tokens unspent" for both players — 6 total vs 3+3? Plus "4 CARDS" repeated verbatim in consecutive lines | P2 | `r6-11-finale.png` | One stat line; per-player tokens labeled ("Fred 3 · Christen 3") |
| 9 | Record jargon: "no tower that night" ×2 unexplained; "14 CARDS DEEP, FURTHEST" grammar; machine-flavored "A NIGHT/A GAME" prefixes | P2 | `r6-09-record.png` | Explain or omit empty tower rows; "Deepest night: 14 cards"; drop prefix labels, keep human phrases |
| 10 | Top strip overload at landscape: Mixup + requests + turn + skips + pips + 4 icons in one band; the "✦ Christen" token marker still unexplained (r5#10 carry) | P2 | `r6-12-play-landscape.png`, r6-05 | Two-tier or grouped strip; first-deal coach mark on the token pill |
| 11 | Disabled START THE NIGHT remains the largest element on setup (all widths) — r5#5 carry, still inviting the dead tap | P2 | r6-02/03/04 | Ghost-plain smaller disabled state until both names present |
| 12 | Heat slider red stem artifact descending from knob — reads as rendering bug on the most-touched control (all widths) | P2 | r6-02/03/04 | Fix or intentionally redesign the wick motif; ambiguity fails here |
| 13 | Setup deck-line grammar: "Mixup without Slow Burn or After Dark or Curious" — triple-or reads broken (all widths; wraps worst at 320) | P2 | r6-02/03/04 | Comma list: "without Slow Burn, After Dark, or Curious" |
| 14 | Hub composition: TWO PHONES panel ~65% of viewport before GAMES; "START HERE Cascade" competes with Join/New-room as two "start" paths | P2 | `r6-07-hub.png` | Collapse second paragraph; games-first ordering or clear room-vs-solo split |
| 15 | "Spin the wheel" tile clipped mid-glyph under the "More games ↓" pill — fold crops through text instead of at a boundary | P3 | `r6-07-hub.png` | Crop at tile boundary; pill below the fold line |
| 16 | Number formatting drift: "1820 total" (setup) vs "1,820 cards" (splash); "Dec 31, 26" + lowercase "mixup" in finale chip | P3 | r6-02 vs r6-01; r6-11 | One formatter; year style per chip spec |
| 17 | Browse dock semantics: Soften/Never-again on a preview screen without live-night context — what do they mutate? | P3 | `r6-08-browse.png` | Either label the preview context or reduce to Prev/Next + open-in-night |
| 18 | Record "THE SHELF" empty-state spacing and "Add a dated note…" CTA clipped at fold — minor flow polish | P3 | `r6-09-record.png` | Fold-boundary crop; note CTA fully visible on scroll |

## Verified good this round (said plainly)
- Splash/consent gate (r6-01) is near-10/10: single primary, honest copy, clean hierarchy.
- Browse card face (r6-08) is the 10/10 target composition: art zone + type + heat + prompt.
- Finale prompts + "Say them out loud. The phone can wait — it always could." — best emotional beat in the product.
- Trust copy on record ("Counted, never graded…") and privacy hero line ("Everything stays on this phone except two-phone rooms.") are exactly right.
- Landscape dock expands to full phrases ("Play a game", "Privacy & data") — good adaptive labeling.
- Setup heat pacer explainer ("starts gentle, climbs to 6 over the first 14 cards") is strong plain-language copy.

## Method limits (stated, not hidden)
- Headless Chrome frames on the :4301 deployfix dist (master a5acf27 + uncommitted app.css/art.ts
  card-fix hunks); NOT S23 device frames; font-scale 1.3 not applied.
- Pause frame captured the more-actions sheet, not the pause overlay itself (PauseOverlay.svelte
  is untracked WIP in the tree and was not exercised).
- No fresh hub-lazy fallback shot this round (r5#1 fix held; not re-tested under throttle).
- buffy's independent S23 QA (msg 1798180798257) corroborates dock-inset + art-band findings on
  device; device-truth debt (r5#20) remains the standing gap.

## Disposition
Claimed here: critique only — no implementation landed in this pass (frames + doc + board post).
Items 1/6 (art scrim + landscape art) intersect the uncommitted app.css/art.ts card hunks already
on this tree; coordinate with the ember card lane (buffy freebuff lane holds Card*.svelte edits in
C:/tmp/ember-deployfix-wt, ported into C:/tmp/ember-uni-build-wt fb9d0cd) before touching Card faces.
