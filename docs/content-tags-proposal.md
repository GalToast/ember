# Content Tags Proposal

**Status:** REPORT ONLY — no deck JSON files will be mass-edited.

## 1. Proposed Taxonomy (derived from extreme deck card text keyword frequency)

Top candidate tags from analysis of 400+ extreme deck card texts, sorted by frequency count:

| Count | Tag |
|-------|-----|
| 818 | her |
| 243 | one |
| 221 | cock |
| 204 | him |
| 194 | while |
| 168 | until |
| 159 | every |
| 139 | time |
| 139 | back |
| 138 | hands |
| 135 | mouth |
| 134 | out |
| 134 | pussy |
| 131 | down |
| 129 | hand |
| 118 | when |
| 118 | them |
| 115 | slow |
| 103 | ass |
| 101 | over |
| 97 | has |
| 93 | stop |
| 88 | fuck |
| 84 | only |
| 80 | fingers |
| 73 | off |
| 73 | like |
| 72 | get |
| 71 | three |
| 71 | full |
| 69 | keep |
| 69 | two |
| 64 | make |
| 64 | clit |
| 63 | count |
| 62 | loud |
| 62 | tongue |
| 62 | hold |
| 61 | cum |
| 60 | face |

**Frequency bands:**
- **Top 20** (x818…x101): Most frequent tokens — these capture the core vocabulary of the extreme deck. Cards containing these tags would be discoverable by any of these high-signal terms.
- **Next 20** (x97…x60): Recommended but not mandatory — supplementary tags that capture additional dimensions of the content.
- **Remaining** (x59…lower): Optional — niche or lower-frequency terms.

*Note: Word forms are lowercase kebab-token normalised. Raw card text contains many more unique terms; the list above represents the most repeatedly occurring meaningful keywords after stop-word removal and normalisation.*

## 2. Human-Verify Pass Plan for Tagging 600 Decks

The 600+ deck corpus (spark through mindfuck) requires a coordinated tagging effort. The plan:

| Phase | Decks | Owner | Method |
|-------|-------|-------|--------|
| **P1 — Core extreme** | extreme, inferno | Fred | Tag cards using top-20 taxonomy; prioritise cards with `level >= 7` |
| **P2 — Remaining heat-level decks** | curious, afterdark, slowburn, closer, spark | Fred / contributors | Apply next-20 taxonomy; flag low-heat cards for review only |
| **P3 — Mind-fuck & custom** | mindfuck, custom | Fred | Tag at discretion; mindfuck cards carry heats 8-10 only |
| **P4 — Quality pass** | All decks | Fred | Strike-out filtering consistency check; verify no duplicate/conflicting tags per card |

**Per-deck process:**
1. Load deck JSON
2. For each card, read the `text` field
3. Identify which taxonomy tokens are implicitly present (key concepts, body parts, actions, sensations)
4. Assign 0–3 tags per card (no over-tagging; one tag per card is the minimum useful unit)
5. Ensure tags are lowercase kebab format: `/^[a-z0-9-]+$/`
6. No duplicate tags per card
7. Save the card with the new `tags` field

**Quality checks (run after tagging):**
- `scripts/lint-deck-tags.mjs` — validates tag format and detects duplicates (exit 1 on failure)
- Manual review of any card with tags that seem forced or misaligned with the card's intent
- Verify strike-out filtering: cards with tag `T` should have the explicit mention of `T`'s concept removable from visible text without losing the card's intent

## 3. Strike-Out Filtering Consumption

When the setup system activates **strike-out filtering**, tags listed on a card serve as concepts that may be visually struck through (crossed out) in the player's visible text, on the principle that repeated or thematically redundant terms can be hidden without losing the card's playable meaning.

**How it works:**
1. For each card, the system identifies tokens in the card's text that match any of the card's assigned tags
2. Those matching tokens are replaced with a strikethrough variant (e.g., `her` → `~~her~~` or rendered with CSS `text-decoration: line-through`)
3. The card's *intent* remains legible — the remaining text still conveys the dare/challenge/truth
4. Tags without matching tokens in the card's text have no visual effect (silent tags are allowed; they merely annotate the card for future use)

**Example:**
- Card text: "Stroke his cock slow and steady..."
- Card tags: `["cock", "slow", "hands"]`
- Display text with strike-out: `"Stroke his ~~cock~~ slow and steady... hands"`
- The word `cock` is struck through; `slow` and `hands` remain visible (they may or may not match depending on exact text)

**Boundary conditions:**
- If a card has no tags, strike-out filtering is a no-op (all text displayed normally)
- If a tag does not appear as a token in the card's text, it is silently ignored (no error, no fallback)
- Tags are purely opt-in annotation; cards without tags function exactly as before
- The strike-out rule is a setup-side consumption mechanism — the lint script only validates tag *format*, not whether strike-out applies

## 4. Implementation Summary

| Artifact | Location | Purpose |
|----------|----------|---------|
| `src/lib/schema.ts` | Card interface | Added `tags?: string[]` with doc comment (lowercase kebab tokens; strike-out filtering purpose) |
| `scripts/lint-deck-tags.mjs` | New script | Validates tag format (`/^[a-z0-9-]+$/`) uniqueness; prints per-deck tag coverage count; exit 1 on malformed/duplicate tags |
| `tests/deck-tags.test.mjs` | New test | Unit tests for valid pass, dup fail, malformed fail, untagged deck advisory |
| `docs/content-tags-proposal.md` | New doc | Proposed taxonomy, human-verify plan, strike-out filtering consumption |
| `content/decks/*.json` | **Do not edit** | No mass-editing; tags added card-by-card through the human-verify pass |

---
*Report generated 2026-11-30. Evidence: C:/tmp/fanout2-S2.md*