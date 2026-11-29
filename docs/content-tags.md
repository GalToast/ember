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

## Status

**Not started.** No schema change, no tags on any card. The prototype that motivated it is
`C:/tmp/ember-setup-v3.html` (variant E), and its honest caveat is printed on the prototype itself.

The only honest cheap version: tag the **four adult decks** (1,100 cards, 6–9 hours) and give the three
non-adult decks a single rule-derived `gentle` tag. There is no version that skips `curious` or `afterdark`,
tempting as it is — they are `adult: true`, so an exclusion has to be able to reach them. My first draft
proposed tagging only inferno + extreme, which would have shipped 300 adult cards with no category tags at
all: a consent hole, in the one direction that matters.
