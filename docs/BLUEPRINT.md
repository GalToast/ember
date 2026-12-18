# Ember — the blueprint

The plan, the architecture, and the things this document refuses to gloss. Every claim marked **verified**
was checked against the code on the date given; claims marked **decision** are unresolved on purpose and say
who owns them.

---

## 1. The product in one sentence

**Ember is a night for two people: a deck of cards, a few games, and one shared life — all under a consent
model that lets either of you stop anything at any time.**

Three layers, one product:

| layer | what it is | time scale | state |
|---|---|---|---|
| **A night** | setup → draw cards → play → close | one evening | shipped, 22 journey suites |
| **Games** | self-contained mechanics played between cards | 2–15 min | 7 shipped + 4 prompts |
| **A life** | a whole shared life, one decision per chapter | 15–25 min, replayable | shipped, 51 reducer assertions |

The layers share three things and only three: **the same two players**, **the same consent gate**, and
**the same record** (what you did, not what you meant).

## 2. The thesis: exposure, not compatibility

Most couples products measure you. Ember puts a decision in front of two people who cannot see each other's
hand, then keeps the receipt. The output is not a score; it is a specific, countable sentence:

> "You split more than you agreed on family (3 of 3). You never once disagreed about money or play — 10
> chapters of it. What would it take to agree about family?"

**Verified rule** (`life.test.mjs`): every exposure line carries its sample size; there is no compatibility
percentage anywhere in the codebase, and the ending is a question.

**What would break the thesis** — and is therefore a design rail: any feature that scores the couple,
compares them to other couples, or tells them who they are instead of what they did. The game may be
competitive with itself ("beat your best chain"); it may never be comparative.

## 3. The emotional contract

A couples product that asks people to be honest about money, family and fear owes them four things — and
they apply **per layer**, because the layers do not have the same controls:

| rail | a night (cards) | games (no cards) | a life |
|---|---|---|---|
| **a way out** | pause, soften, never again, safe word, all on the card surface | **one-tap exit only** — verified: the two shipped games expose exactly one control (`onclose`) | one-tap exit |
| **no surprise content** | ceiling + 18+ gate + deck selection | nothing to surprise: no content is dealt | nothing dealt |
| **no verdicts** | n/a | score framed as a streak, compared only to your own best | counts + a question |
| **nothing kept without consent** | night state is local and clearable | Cascade stores fragments in localStorage (labelled) | **nothing stored** — the promise of memory is not implemented |

**The honest gaps, measured 2026-11-30:**

1. **Soften / never-again do not exist inside a game.** The blueprint's earlier wording lumped them in. They
   are card rails: a game with no card has nothing to soften. What a game *must* have is the exit, and both
   do. If D2 lands (games award cards), the card rails become live inside games and the shell must render
   them — that is a real piece of work, not a wording fix.
2. **No game draws a card at all**, so the consent gate is *vacuously* satisfied for games and the three
   layers never meet. That is decision D2 and the largest incoherence in the product.
3. **A Life keeps nothing**, while its own header promised a replay with memory. Either implement (D1) or
   remove the promise; it is currently the only claim in the code that the code does not keep.

## 4. Architecture

```
App.svelte ── machine.ts / reducer.ts ── screens: setup · play · games hub · closer · shoot · wheel
                                    │
                                    ├─ closer (prompt games)  ← content/games.json (kind: 'prompt')
                                    └─ minigames (kind: 'minigame')
                                          ├─ Cascade  · reducer src/lib/minigames/cascade.ts
                                          └─ A Life   · reducer src/lib/minigames/life.ts
```

**Principles**

- **Pure reducers own the rules.** `cascade.ts` and `life.ts` have no DOM, no clock, no storage. The surface
  asks; the reducer decides. Every rule is asserted in a plain-node test before a component exists.
- **One screen at a time, one owner.** A minigame renders *instead of* the prompt runner, never inside it.
  It leaves via `CLOSER_LEAVE` (its own result screen is the peak-end line) and returns to whatever opened it.
- **Content is data, mechanics are code.** Cards and prompt-games are JSON (linted). Mechanics are modules.
  A game's roster entry declares `kind`; the linter cross-checks the roster against the registry so a game
  cannot exist in one place and not the other.
- **The record is a seam, not a feature.** Fragments (Cascade) and anchors (A Life) are the same idea:
  a category that recurs is remembered and comes back.

**Known architectural debt (ordered by cost of leaving it)**

| debt | cost | fix |
|---|---|---|
| `Closer.svelte` dispatches minigames with an `{#if game === ...}` chain | every new game edits a shared component — merge conflicts with parallel lanes | a registry: `MINIGAMES: Record<GameId, Component>` |
| A Life has no persistence, though its own header promises "a replay with memory" | the promise is currently a comment, not a mechanic | persist split categories, deal them more often next life, show the carry-over |
| the hub mixes real games and timed prompts with no distinction | two different qualities under one heading; the user cannot tell effort from filler | tier the hub: **Games** (mechanics) above **Prompts** (timed instructions), delete a prompt when its replacement ships |

## 5. The two shipped games

### Cascade — the short one (2 min)

Two partners, one screen, same two options, **separate halves**. Match → chain grows. Split → chain dies, a
thread snaps. Three threads. The window shrinks with the chain (2400 ms → 900 ms, the J-curve).
**Fragments → anchors:** every split is stored as `category:choice`; a category split twice becomes an
anchor, is named on screen, and is dealt ~2× more often. **Verified:** 36 reducer assertions, 12 journey.

### A Life — the long one (20 min)

Fourteen chapters, ages 24 → 84, each decided twice and privately.

- **Hidden objectives in tension** — each partner is dealt one, from a conflicting pair (savings vs rest,
  calm vs family, warmth vs calm). Neither sees the other's. **Verified in the DOM:** the journey asserts the
  other objective is *absent* (count 0), not hidden.
- **An economy that bites** — closeness drifts −1 per chapter (maintenance, not a ratchet); energy 0 forces a
  *burnout* chapter; money 0 forces *broke*; friction 10 or closeness 0 ends the life early.
- **The J-curve** — after 66 the story can end on its own, seeded so it is repeatable.
- **The record** — years, epilogue, exposures with denominators, both objectives revealed, one question.

**Measured, not assumed:** the first play-through let energy sit at 0 for 24 years and pinned closeness at
10 — dead resources — which is why entropy and forced chapters exist. The same careless policy that sailed
to 84 now ends apart at 66, and the record says why.

## 6. Content

| content | count | authority |
|---|---|---|
| cards | 1,820 (8 decks) | JSON, linted: cap, soften, type, anatomy scoping, near-dupes, quote-sense |
| life chapters | 100 events across 5 stages (20/stage) | `life.ts`; each with two options, effects and a style |
| prompt games | 4 (`kind` absent = prompt) | `games.json`, being retired |
| real games | **7 shipped** (A Life, Blind Draw, Signal, Cascade, Trade, Hot & Cold, Stack) | roster + registry |

**The content gap, paid:** A Life now carries **100 events across 5 stages (20 per stage)** — the original spine
plus texture (a stairlift for a parent, a job that is safe and quietly unbearable, the last years). Depth is a
test, not a claim: unique ids, ≥12 per stage, two options each, effects within ±3, text under 120 characters.

## 7. Decisions this document does not make for us

| # | decision | why it matters | owner |
|---|---|---|---|
| **D1** | Do games persist across sessions, and what is shown back? | the difference between "a game you played" and "a relationship the app remembers" | Fred |
| **D2** | Do minigames **award** cards (game → prize drawn within the ceiling), or stay a parallel stream? | the only way the consent gate applies to games rather than being vacuously true; also the strongest bridge between the three layers | Fred |
| ~~D3~~ | **ANSWERED 2026-11-30 (muse):** Games above Prompts, retire one prompt per real game. **Shipped**: the hub now renders a Games tier first, then the prompts by group. | the hub could not tell effort from filler | muse |
| **D4** | Is "a whole life" the flagship (deployable as the product's promise) or a mode inside a night? | changes the store listing, the onboarding, and the first-run flow | Fred |
| **D5** | E / limits-first: 16 tags across 1,100 adult cards (6–9 h of review) | the strongest consent feature prototyped, unbuilt | Fred / muse |

**Team design input, 2026-11-30 (muse-vm; owner-flagged, not a gate vote — Fred may flip any line):**

- **D1:** persist per-category counts only, never the chosen answer. Show the couple what carries over, and let
  them inspect and clear it in one tap. Carry-over is a theme, not a verdict.
- **D2:** yes — a game may award a card drawn inside the night's ceiling. The framing is still open: muse called
  it the prize; the earlier review argued the deck should answer the shared experience and deal regardless of
  result. Do not implement D2 from one line of this note.
- **D3 (answered, shipped 2026-11-30):** Games above Prompts; retire one prompt for each real game. The hub
  now renders a **Games** tier first and the prompts beneath it by group; retirement is one-per-replacement.
- **D4 (corrected):** Ember the app promises **the night**. A Life is a game inside that night; "a whole life
  together" is the promise *inside A Life's own framing*, not the store-copy or first-run promise for Ember.
- **Q1:** counts, not scores. A named split can become a weapon in a bad week, so carry-over must be framed as
  themes, never failures, with a penalty-free fresh start.

## 8. Verification ladder

| rung | gate | current |
|---|---|---|
| 1 | reducer assertions per mechanic | Cascade 36, A Life 51 |
| 2 | journey per game, against a built bundle | Cascade 12, A Life 30 |
| 3 | all journey suites, single bundle hash before and after | **22/22 pass, `index-B1aaPiSi.js`, 356.9 s** |
| 4 | `npm test` (31 steps, APK gate last) | 30 green on Windows with an APK; 29 without |
| 5 | build provenance (`dist/.build-info.json` head + dirty) | `a4970d3 dirty=0` |
| 6 | APK contents match dist (bundle hash inside the APK) | verified `index-B1aaPiSi.js` |
| 7 | device proof on the S23 | **blocked: device is in a cast session** |

A green names its tree, its bundle hash, and its commit — otherwise it is a story.

## 9. What "12/10" means here, concretely

Not more features. Six things, in order:

1. **The three layers share one record.** A night's cards, a game's splits, and a life's chapters should end
   in one place a couple can look at together — and the record should be the thing they return to.
2. **Every game ends in a card or a choice that matters.** No game is a detour; each hands something back
   (D2).
3. **The hub is honest.** Real games, clearly; prompts, clearly; nothing filler pretending to be a game.
4. **The content is deep enough to be replayed.** 100 life events across 5 stages, 7 real games with distinct mechanics.
5. **The exposures are sentences a therapist would recognise.** Counted, specific, never a verdict.
6. **The proof is boring.** One bundle hash from reducer to APK to device, every time, on the record.

## 10. Sequencing after this document

1. Fix the three measured incoherences: registry dispatch, A Life persistence, hub tiering.
2. Build the four specified games (Signal, Blind Draw, Hot & Cold, Trade), each replacing a prompt on landing.
3. Write the life content pack (40+ chapters) — parallelizable, writing-only.
4. Close the device proof, deploy, then revisit E (limits-first) with real data from D5.
