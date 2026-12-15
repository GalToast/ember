# Ember — deck TEXT quality audit (top-25 #8)

_2026-12-15 · pi-main session 01a261b3 · claim #8317 · base origin/ci/journey-gate 83a46af (decks identical to c84e9ae)_

Scope: `content/decks/*.json` — 1,800 cards across 8 decks. **Read-only audit; no content edits, no code edits.**
Method: Python scans over the JSON + a seeded random sample (seed 20261215, n=28) read card-by-card + targeted reads of flagged sets.
The prose had never been audited (all gates are art-side: `lint-decks` checks schema/caps).

## Verdict in one line

The 1,800-card prose corpus is in good shape — **zero duplicates, zero near-duplicates, zero mojibake, zero empty text, zero placeholders** — the real findings are **voice consistency** (50 extreme cards narrate in third person `he/she` while the deck addresses `you` elsewhere, 23 of them switching voice again in their soften), and **measurable template fatigue** (411 repeated 5-grams). No data rot; prose quality in the random sample was genuinely strong.

## Corpus + hygiene checks (measured)

| Check | Result |
|---|---|
| Cards | **1,800** — afterdark 150 · closer 100 · curious 150 · extreme 600 · inferno 200 · mindfuck 400 · slowburn 100 · spark 100 |
| Card ids | 1,800 / 1,800 unique |
| Exact duplicate texts (normalized) | **0** |
| Near-duplicate pairs (4-gram shingle Jaccard ≥ 0.45) | **0** |
| Mojibake / U+FFFD / doubled words | **0 / 0 / 0** (one regex hit `tell you you're done` is correct grammar) |
| Non-ASCII inventory (text+soften) | U+2014 em dash ×616 · U+2026 ellipsis ×2 · é ×2 — all legitimate |
| Whitespace anomalies (lead/trail/double space) | 0 |
| Empty or whitespace-only text | 0 (min 43 chars · median 179 · max 258) |
| Placeholders (lorem/TODO/TBD/XXX) | 0 |
| ALL CAPS cards | 0 |
| Bare endings (no terminal punctuation or closing quote) | 0 |
| Empty `soften` strings | 0 (absent on 383 cards — see F5) |

Field presence: `id/deck/type/level/text` 1800 (100%) · `soften` 1417 (79%) · `love` 800 · `timebox` 357 · `speak` 343 (341 distinct, 2 duplicated — F3) · `bomb` 323 · `together` 138 · `art_spec` 600 (extreme only).

Per-deck type / level profile:

| deck | n | top type | levels | adult | blurb |
|---|---|---|---|---|---|
| afterdark | 150 | dare 86 (57%) | 4–6 | ✓ | ✓ |
| closer | 100 | truth 30 (30%) | 2–3 | – | ✓ |
| curious | 150 | dare 86 (57%) | 2–6 | ✓ | ✓ |
| extreme | 600 | dare 379 (63%) · challenge 208 (35%) · truth 12 · topic 1 | 7–10 | ✓ | **none** |
| inferno | 200 | dare 112 (56%) | 4–9 | ✓ | **none** |
| mindfuck | 400 | dare 159 (40%) | 8–10 | ✓ | **none** |
| slowburn | 100 | dare 47 (47%) | 3–4 | – | ✓ |
| spark | 100 | dare 35 (35%) | 1–2 | – | ✓ |

## Findings

### F1 — third-person narration inside the `extreme` deck — the one real defect class

> **Correction (2026-12-15, fix-plan pass): 43, not 50.** A close read of all 50 flagged cards shows **7 are false positives** of the regex (imperative second-person cards whose subordinate clause matched `(he|she)\s+<verb>` — e.g. EXA-005 "make her say exactly what **she wants**"): `extreme-EXA-005`, `extreme-EXA-018`, `extreme-EXC-014`, `extreme-EXC-023`, `extreme-EXH-002`, `extreme-EXH-012`, `extreme-EXH-018`. The real defect class is **43 extreme cards**. Per-card second-person rewrites: `docs/deck-text-voice-fix-plan-20261215.md`. The lint detector is a review prompt (ceiling ≤50), not a verdict.

50 extreme cards are flagged by the third-person heuristic (subject `he`/`she` + no `you`, 43 of them genuinely third-person) while the rest of the deck is second-person instruction.

- `extreme-EXA-029`: "Every position change tonight needs her permission first. **He asks, she approves** or doesn't. Change without asking and she climbs off…"
- `extreme-EXA-030`: "There's a cum tax and **she collects** at the edge: every time **he gets** close, he names one thing he'll do for her tomorrow…"
- `extreme-EXC-030`: "**Her wrists go in his hands**, crossed above her head, and **he fucks her** in a slow grind…"

By prefix: EXA 17 · EXB 1 · EXC 9 · EXE 2 · EXH 10 · EXI 6 · EXJ 1 · EXL 4 (sum 50).
**In 23 of the 50 the `soften` block switches voice back to `you`** — so one card reads as narration about two other people, then as an instruction to you:
- EXA-029 soften: "**Ask their permission** before each position change tonight…"
- EXC-030 soften: "**Hold her wrists** crossed loosely above her head and fuck her in a slow grind…"

Options: (a) normalize the 50 cards to second person; or (b) accept third-person as an intentional register and align their `soften` to it. Needs writer + Fred eye either way.

### F2 — template fatigue (411 repeated 5-grams; 488 extra occurrences)
Distinct 5-word sequences recurring across cards (≥2 cards) — top clusters:

| runs | phrase | cards (sample) |
|---|---|---|
| 8 | while your partner fucks you | mindfuck-067/074/083/163 |
| 7 | in front of the mirror | extreme-EXA-018 · EXD-010 · EXF-027 · EXH-011 |
| 6 | the head of his cock | extreme-EXA-038 · EXA-040 · EXB-011 · EXE-008 |
| 5 | the edge of the bed | extreme-EXB-039 · EXC-018 · EXG-006 · EXG-035 |
| 5 | she has to keep her | extreme-EXB-042 · EXH-034 · EXL-013 · EXL-016 |
| 4 | talk about the difference between | closer-070 · curious-028/062 · slowburn-098 |
| 4 | what it does to you | curious-034/128 · inferno-012/045 |
| 4 | you fuck her from behind | extreme-EXC-011/019 · EXE-041 · EXJ-042 |
| 4 | your partner keeps fucking you | mindfuck-072/165/169/308 |
| 4 | for a full minute while | extreme-EXE-016/042 · EXJ-034 · EXL-013 |

Opening-word fatigue: "describe the" ×26 · "tell them" ×23 · "duel of" ×23 · "what is" ×22 · "talk about" ×21 · "what's the" ×17 · "confess the" ×15 · "name the" ×13 · "fuck her" ×12.
Not a correctness defect — a variety pass for the writer; report-only.

### F3 — duplicated `speak` values (2 pairs)
- "While you do, tell them the moment this week you were proudest of them." ×2
- "I've been wanting to do this without rushing." ×2

### F4 — 3 of 8 decks have no `blurb` field
`extreme`, `inferno`, `mindfuck` lack a `blurb` (the other five have one). If a blurb is shown anywhere for those decks it is blank by data, not by choice.

### F5 — `soften` coverage: 383 / 1,800 cards (21%) have no soften
afterdark 39 · closer 56 · curious 40 · extreme 13 · inferno 53 · mindfuck 98 · slowburn 37 · spark 47.
May be intended (not every card needs one) — recorded for the consistency pass.

### F6 — 18 cards whose `soften` is longer than the card text
E.g. `afterdark-022` (80→83), `afterdark-103` (74→90), `closer-013` (43→58). The soften is meant to be the lighter/short option; a longer "soften" has to work harder to read as a safety valve.

### F7 — extreme's register balance
dare 379 (63%) · challenge 208 (35%) · truth 12 (2%) · topic 1. The `truth` register (vulnerable answering) is nearly absent in the most-played deck.

## What passed the read (seeded sample, n=28)

Random sample across all decks read end-to-end: every card was coherent, specific, in the moment; no typos surfaced; soften blocks genuinely de-escalate (shorter, permission-first). Spot examples: `spark-026` ("Lean over and whisper one genuine compliment like it's a secret." → soften "Say one nice thing out loud in a normal voice."), `closer-041`, `inferno-051`, `mindfuck-351`.

## Lint candidates (mechanical, NOT yet added)

1. exact-duplicate + near-duplicate (4-gram Jaccard ≥ .45) — currently 0 (would have caught the class)
2. mojibake / U+FFFD / whitespace / empty / placeholder / ALL CAPS / bare ending — currently 0
3. **third-person check**: text with subject `he|she <verb>` and no `you|your` → review list (currently 50)
4. **voice-switch check**: flag when the flagged set's soften switches to `you` (currently 23)
5. repeated 5-gram frequency report (currently 411 shared)
6. duplicate `speak` values (2)
7. `soften` longer than text (18)

## Reproduce

```python
import json, glob
decks = {json.load(open(f, encoding='utf-8'))['id']: json.load(open(f, encoding='utf-8')) for f in sorted(glob.glob('content/decks/*.json'))}
cards = [(dk, c) for dk, d in decks.items() for c in d['cards']]
# counts: len(cards)=1800; ids unique; normalized text dupes=0;
# third-person set: re.search(r'\b(he|she)\s+(is|asks|...)\b', text) and not re.search(r'\b(you|your)\b', text)
```

_No content was changed by this audit. Findings are recommendations for writer/Fred review._
