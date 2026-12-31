# Content tags: what "say what's out" would actually need

A decision document, not a plan I have started. It exists because the strongest setup idea we prototyped —
**E, "what are we skipping?"** — is not a UI change. This records what it costs, so the call can be made on
evidence instead of on enthusiasm.

## The idea, in one line

Instead of choosing what you *want*, you strike out what's **off tonight** ("being watched", "power play",
"mess"), and the night is everything that remains. Consent becomes the first interaction instead of the last
checkbox.

It is the most on-theme idea of the six we tried, because the product's promise is *"stop whenever you want"*.

## Why the current schema cannot do it

`Card` carries `id, deck, type, level, text, speak, timebox, soften, together, bomb, love`. Those are enough to
filter by **intensity** (`level`), **format** (`type`), and **affection style** (`love`) — and the heat matrix
already turns those into a control. None of them can answer *"does this card involve being watched?"*.

So E needs one new axis: a per-card **tag set**.

## What that costs — the honest arithmetic

| | |
|---|---|
| cards to tag | **1,400** (spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200, extreme 600) |
| cards that would need a *human* decision | the **four `adult: true` decks = 1,100 cards** (curious 150, afterdark 150, inferno 200, extreme 600) |
| cards that could be rule-derived | the **three non-adult decks = 300 cards** (spark, closer, slowburn): they contain none of the risky categories by design, which is itself checkable |
| realistic human rate | ~20–30 s per card to read and tick 3–6 tags → **6–9 hours** for the adult decks, once |

*(These numbers were wrong in the first version of this document — it said "950 adult / 450 gentle", which
would have skipped 300 adult cards. Corrected 2026-11-30 by reading `adult:` off each deck file rather than
adding up from memory.)*
| ongoing cost | every new card needs tags before it can ship; the linter can enforce that |

**A model may propose tags, but it must not be the authority.** The failure that matters is asymmetric: a
false *positive* ("this card involves X" when it doesn't) hides a good card; a false *negative* ("no tag")
shows a card the couple excluded. For a consent feature the dangerous direction is the second one, and that is
exactly the direction a cheap classifier fails in.

## Proposed taxonomy — deliberately small

Sixteen tags, plain words, no euphemism. Grouped so a person can scan the list in one screen:

**Bodies** · toys · hands/mouth only · penetration · oral · anal
**Dynamics** · power play · being watched · watching · blindfold · restraint
**Exposure** · underwear on · photos or video · outside the bedroom
**Talk** · dirty talk · role-play · teasing/denial

Two rules that matter more than the list:

1. **Tags describe content, not preference.** "Anal" is a tag; "likes anal" is not a thing this system knows
   or stores.
2. **No tag is a judgement.** A tag existing does not imply the card is extreme; `afterdark` cards can carry
   `toys` at level 4.

## How it would work end to end

1. `Tag` union in `schema.ts`, `tags?: Tag[]` on `Card`, plus `TAGS` metadata (label, group).
2. The linter requires **at least one tag on every card in an adult deck**, and rejects unknown tags. That
   makes coverage a build property, not a spreadsheet.
3. Setup gains a third control group — the sixteen as 44 px chips, grouped, under the heat rail. The matrix
   already proves the pattern: a compact strip plus a disclosure for the long tail.
4. `draw()` filters by exclusion, exactly as it filters by `ceiling` today.
5. The deck linter's `soften` rule extends: a soften variant must not carry a tag its parent does not.

## What I would want decided before building

- **Is 16 tags the right size?** Fewer (8) is easier to fill in and blunter; more (24) is precise and will
  never be fully populated. I would start at 16 and treat additions as a content release.
- **Does an exclusion override the deck choice, or warn?** If someone excludes `anal` and picks `inferno`, the
  deck they chose may become nearly empty — the honest UI is the matrix saying "0 cards in reach at these
  limits", which is exactly what it is built to show.
- **Who writes the 1,100 tag decisions?** That is Fred or muse, not a lane: it is a content judgement about his
  own cards.

## Status (2026-12-15)

**Landed — schema + data:**
- `Card.tags?: string[]` in `src/lib/schema.ts`; `scripts/lint-deck-tags.mjs` validates both the legacy
  deck-level array and per-card tags (array shape, kebab token, dup-free, membership in the 16-tag
  vocabulary, and partial-coverage FAIL); `tests/deck-tags.test.mjs` = 20 checks.
- **All 1,500 adult cards across the 5 adult decks are tagged** with the 16-token vocabulary:
  extreme 600 (847c2ce / 4caf6dd / f7aedc5) · afterdark 150 (110a8cd) · curious 150 (853305b) ·
  inferno 200 (3a3c8ea) · mindfuck 400 (e4ffda4; the 16 trigger-conditioning cards are power-play
  [+ dirty-talk on the spoken-word ones]). Slowburn is now 100/100 tagged too (merged in cbb0189,
  2026-12-20); spark and closer (200 cards) stay untagged: the vocabulary is sexual-content, so a
  rule-derived `gentle` token would be a vocabulary release (team call). Because the default Mixup
  pool includes slowburn, the strike-out block now renders for the default pool; the untagged-pool
  check uses Chill (spark + closer).
- **draw consumer (landed)**: `TAG_VOCAB` + `sanitizeExcludedTags` + `NightState.strikeOut` in
  `src/lib/game.svelte.ts` — draw() hard-excludes a card carrying any excluded tag (08ca83d);
  Setup strike-out chips (16 tag chips, shown only when the pool is tagged) 5644312; strike-out
  journey pin (hide-on-untagged, toggle persists through ember.night + resume).
- `docs/content-tags-draft-merged-20261215.json` is the review draft only — **not** authoritative for
  extreme (gate's extreme deck holds the filled + unioned set; the draft's extreme section is stale).

**Update (2026-12-30, 100-bug audit #4/#5/#6/#100):** penetration tagging completed
for every verified vaginal/anal-entry card (68 added, incl. the 14 audit-listed);
`hands-mouth-only` no longer co-occurs with penetration/anal/toys (51 removed — the
act tags win, strike-out excludes on them); `photos-video` corrected both ways and
spark is now covered (3 photos-video + 97 explicit `tags: []` reviewed-none, which
lint-deck-tags counts as covered, distinct from a missing field). Lint guards:
tag coherence + soften-escalation (penetration in soften absent from parent
text/tags) in lint-decks, coherence in lint-deck-tags. Ordinary oral stays
`oral`-only; the two listed face-fuck cards carry `penetration`.

**Update (2026-12-30, fix300 #6-8/#61-70):** third-party/public-act and
hand-on-throat cards rewritten private (friends/neighbors/produce-aisle/window
exposure; hand moves to chest/hip/shoulder-blades), oral strike misses retagged
(EXB-005/020/027/049, EXC-007/043, EXL-015 + signal sweep), dirty-talk/
power-play/teasing-denial/watching clear misses retagged, `underwear-on`
restricted to through/over-underwear or fully-clothed acts (socks/stockings/
shirt removed), `hands-mouth-only` removed from object-stimulus cards
(wax/ice/spoon/towel). All of it is pinned by `scripts/lib/content-gates.mjs`,
shared by lint-decks, apply-reviews (whole-card recheck; a rewrite introducing
a new act signal must carry explicit `rewrite.tags`/`rewrite.level`) and
backfill-card-metadata.

**Still owed:**
- Optional: a `gentle` / `non-sexual` token for the non-adult decks (vocabulary release, team call). Closer remains untagged (advisory).

**Lint:** per-card validation as above. Decks with zero tagged cards are advisory only; partial
coverage (some cards tagged, some not) fails. Deck-level `tags` behaviour unchanged.

The prototype that motivated it is `C:/tmp/ember-setup-v3.html` (variant E), and its honest caveat is
printed on the prototype itself.
