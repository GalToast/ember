# Minigames: real gameplay inside Ember

Eight of the ten games in `content/games.json` are now **minigames** (`kind: "minigame"`): A Life, Cascade,
Signal, Blind Draw, Hot & Cold, Trade, Stack, and Compliment Rally — each a structured run (goal → announced acts → per-beat feedback →
named win/lose) with its own pure reducer under `src/lib/minigames/`. The other two
(`hold-thought`, `anchor` with `closingRitual: true`) are timed-instruction
prompt-games run through the `src/lib/closer.ts` stage machine (`intro → running → reveal → warm`); they have
no state to win, lose, choose, hide, or reveal. (Measured 2026-12-18.)

This document defines what a legitimate Ember minigame is, specifies three of them, and records the rails
every one of them must honour. Code lands in `src/lib/minigames/` behind the same entry point the twelve
prompt-games already use, so the hub, the pause/resume plumbing and the consent gate stay single-sourced.

## What makes it a game (the four tests)

A minigame ships only if it passes all four:

1. **A decision space.** Somewhere the player can be right or wrong, or choose between options that lead to
   different outcomes. A prompt the player cannot fail is a suggestion.
2. **Hidden information or hidden state.** Something one partner knows and the other does not, until a reveal.
   This is what makes two people talk to each other instead of to the screen.
3. **A result the game computes.** A score, a streak, a distance, a match count — something the app measures
   and shows, not something the players grade themselves.
4. **A reason to look at each other.** The best moments happen off-screen. Every spec below names its
   off-screen beat.

Text is allowed to *frame* a game; it cannot be the game. Target: no minigame is more than ~20% text by
number of interactions.

## Rails (non-negotiable, inherited from the product)

- **Consent is upstream.** A minigame may only draw cards with `level <= heatCeiling`, only from decks in play,
  and never bypasses the 18+ gate for `adult: true` decks. Games that hand out cards call the same `draw()`
  path as the main loop; they do not have their own deck logic.
- **The exits always work.** Pause, "soften", "never again" and the safe word stay available on every stage,
  exactly as they are on a card. A gesture game listens to taps but must not capture the exit affordances.
- **No losing to shame.** A "loss" must be a funny or warm outcome, never a judgement of the couple. Scores
  are framed as "how much you agreed", not "how good you are".
- **44 px floor, colour never the only signal, `prefers-reduced-motion` honoured.**
- **Resumable.** A minigame's state lives in the same reducer that already survives backgrounding; if the phone
  locks mid-game, returning lands on the same stage with its state intact.
- **One device.** Pass-the-phone is a first-class mechanic (`passthephone.journey.mjs` already exists). A game
  that needs two devices must degrade to one-device play.

## The frame: a whole life together (built as a GAME)

The minigames were pointing at something bigger: not "play a game", but **simulate a shared life** that shows
how the two of you would actually move through one. That is a game only if it has stakes and a way to lose, so
`src/lib/minigames/life.ts` ships these four mechanics:

1. **Hidden objectives, in tension.** Each partner is dealt one objective for the whole life, and the pair is
   always a conflicting pair (savings vs rest, calm vs family, warmth vs calm). Neither is told the other's.
   Agreement is never free, and the reveal at the end is the exposure: *what each of you wanted, unsaid.*
2. **A shared economy that can run out.** closeness / friction / energy / money, 0–10. Friction reaching 10 or
   closeness reaching 0 ends the life early with its own epilogue.
3. **The J-curve.** 14 chapters, ages 24 → 84, each a real decision with two options whose consequences land.
   From 66 the story can end on its own (risk rises with age, seeded so it is repeatable). Death is the end of
   a story, not a fail state.
4. **A replay with memory.** The categories you split on are the anchors: next life they come back.

The exposure is computed, never judged: alignment per category, silent chapters, never-disagreed categories,
and how the life ended. Count-based lines carry their sample size; the hidden ledger shows no resource numbers
(owner decision 2026-12-18), and the ending is a question, not a score.

**Status: shipped and tested** (`tests/life.test.mjs`: two losses, the J-curve taking lives only after 66,
objective tension across the deal, determinism, clamps, and the exposure's denominators). The surface is the
chapter card, the secret halves, and the life's record (no resource meters — see `docs/a-life-tone.md`).

## Spec 1 — Signal (cooperative deduction, hidden information)

**Groups:** closeness · **2 players, one device** · ~4 minutes · no content gate beyond the current ceiling.

The app draws a card but does **not** show it to either partner. Both get three dials to describe it:

| dial | range | labels |
|---|---|---|
| heat | 1–10 | cool → scorching |
| pace | 1–5 | slow → urgent |
| closeness | 1–5 | playful → intimate |

1. **A's turn (private).** A reads the hidden card's text and sets the three dials to describe *how it feels*.
   The phone is handed over; A's dials hide behind a "pass to B" veil.
2. **B's turn (private).** B reads the same card and sets the dials to predict what A chose.
3. **Reveal.** Both dial sets appear side by side with per-dial deltas: exact = 3, ±1 = 2, else 0. Round score
   0–9. The screen says what matched and what did not — that is the conversation.
4. **Play or skip.** The card is now shown and may be played, softened, or skipped. The score never forces a
   card; consent is upstream of the score.

Three rounds, cumulative score out of 27, with a closing line about the dial they disagree on most.

**Off-screen beat:** arguing about whether the card is "urgent" or "slow" — the card is the shared object, the
dials are the argument.

**Why it is buildable cheaply:** no canvas, no timing, no new content. It needs the pass-the-phone veil
(already exists), three sliders (the heat rail is the pattern), and a scoring function.

## Spec: Signal (supersedes Pulse as the next build)

**Groups:** closeness · **2 players, one device** · 4 minutes · pass-the-phone with a veil.

### The mechanic

The app deals a card but shows it to **neither** player. Each sets three dials to describe how the card
*feels*; then they see each other's dials and how close they were.

| dial | range | ends |
|---|---|---|
| heat | 1–10 | cool → scorching |
| pace | 1–5 | slow → urgent |
| closeness | 1–5 | playful → intimate |

### State machine (pure, `src/lib/minigames/signal.ts`)

```
intro → a-dials (private) → veil → b-dials (private) → reveal → next round | end
```

- `dealSignal(seed)` → a card id drawn **within the night's ceiling** and the anchors' categories.
- `setDial(state, dial, value)` — only the active player's turn accepts input.
- `commitDials(state)` — advances to the veil, then to the other player's turn.
- `score(round)` — per dial: exact = 3, ±1 step = 2, else 0. Round max 9. Three rounds, max 27.
- `reveal(round)` — per-dial delta, plus the one dial they disagreed on most.

### Scoring rules (asserted in the reducer test)

1. Identical dials on all three → 9.
2. Off-by-one on all three → 6 (each dial = 2).
3. Off-by-two on one dial → 0 for that dial, and the other two still count.
4. A round with no second commit does not score (silence is not a perfect match).
5. Score never exceeds 9 per round regardless of input.

### Rails

- The card is drawn through the **same ceiling path** as the main loop; no card above the ceiling is ever dealt.
- After the reveal the pair may **play, soften or skip** the card. The score never forces a card.
- The veil unmounts the other player's dials (not opacity 0) — the journey asserts absence by count.
- The closing line names the dial they disagreed on most, as a question.

### Scope actually shipped

v1 scores **prompts**, not cards. Whether a game also deals a card as its prize is decision D2; until it is
answered Signal touches no deck and no consent gate, and this document says so rather than implying integration
the code does not have.

### Why it is buildable cheaply

No canvas, no clock, no persistence: three sliders (the heat rail is the existing pattern), a veil, and a
scoring function. It is the first game that uses the deck — which is what makes D2 (do games award cards)
answerable with code instead of opinion.

## Spec 2 — Pulse (deferred)
 (physical synchrony, teamwork)

**Groups:** teamwork · **2 players, one device** · 45 seconds · content-free.

A soft beat runs. Both partners put a thumb on the screen and tap **together** on each beat.

- Every tap is timestamped against the beat and against the partner's tap.
- A live meter shows the last four taps: green when both within 80 ms of each other, amber within 160 ms.
- Score = the longest consecutive streak of green taps. Best streak is compared to a per-session best, never to
  another couple.
- At 45 s: "You found each other 14 beats in a row." The number is the result; the closeness is the doing.

**Off-screen beat:** the laughing when one of you is early every single time.

**Why it is buildable cheaply:** pointer events + a 100 ms interval; no content, no consent surface, no
persistence. It is the smallest complete minigame and the best proof of the frame.

## Spec 3 — Blind Draw (cooperative touch, hidden stroke)

**Groups:** closeness · **2 players, one device** · ~3 minutes.

1. **A draws (private).** A is given a shape word ("a heart", "a spiral", "the letter of your first initial")
   and draws it in one stroke. A's stroke is stored, not shown.
2. **B copies (blind).** B draws the same shape in one stroke, seeing only a **warmth field**: where B's finger
   is close to A's stroke, the screen warms; far away it cools. The stroke itself is never visible.
3. **Reveal.** Both strokes appear; overlap is scored as the percentage of B's path within 30 px of A's.
4. The pair may retry once — best of two. Score is a percentage, framed as "you read each other's hand".

**Off-screen beat:** hands over hands on one phone, which is the point.

**Why it is buildable:** one `<canvas>`, pointer strokes, a distance field. Risk: canvas performance on the
S23's WebView — measure before specifying effects.

## Spec: Trade (the last of the six)

**Groups:** closeness · **2 players, one device** · ~6 minutes · pass-the-phone, three rounds.

### The mechanic

Each partner is dealt three **prompts** (short situations, not cards — the deck stays out of this until D2
decides otherwise). Each ranks them 1-3 privately, in the order they would actually want to live them. Then the
rankings are revealed side by side and the pair get **60 seconds to agree** on which single prompt the round
plays.

The game is the negotiation, not the reveal. A round where both put the same prompt first is a free pick and
scores 3. A round that ends in agreement after a scramble scores 2. A round where the 60 seconds run out scores
0 and the round plays the prompt **whoever ranked it first twice** — which is a real outcome, not a punishment.

### State machine (`src/lib/minigames/trade.ts`)

```
intro → rank (A, private) → veil → rank (B, private) → negotiate (60s) → play → next round | end
```

- `dealTrade(seed)` → three distinct prompts from a pool of 24.
- `rank(state, promptId, position)` — drag or tap-to-move, one rank per prompt, first player only while private.
- `commitRank(state)` → veil → the other player's turn with a fresh order.
- `openNegotiation(state)` → both orders visible, clock starts (60 s, pausable).
- `settle(state, promptId | null)` — a pick ends the round; `null` when the clock expires.
- `scoreRound` — same top pick = 3, agreed within the clock = 2, expired = 0 plus the first-ranked-twice prompt.
- `nextRound` → after three rounds, `end` with counts (free picks / agreed / expired) and no verdict.

### Scoring rules to assert

1. Both rank the same prompt first → 3, and the clock never starts.
2. Different tops, agreed in 5 s → 2.
3. Different tops, clock expires → 0, and the round still plays a prompt (never a dead end).
4. A rank set must contain each prompt exactly once (a partial order is refused).
5. Three rounds, max 9; the closing line carries the counts and asks one question.

### Rails

- No card is dealt (D2 stays closed): the pool is prompts, so no consent surface is touched.
- The clock never forces a pick the couple did not make: expiry has its own, stated outcome.
- The private stage unmounts the other player's ordering (assert by count, as Signal and Blind Draw do).
- Exits work in every stage.

### Why it is worth building

It is the only game in the roster where the two players have to **talk to reach a decision**, and the exposure
is honest: the outcome is what they did together, not how well they guessed. It is also the cheapest of the
remaining games — no canvas, no timing skill, no content beyond a prompt pool.

## Replacing the twelve (the rule)

A placeholder is deleted **in the same commit that ships its replacement** — never before, or the games
screen goes quiet between waves. Replacement order, each a distinct mechanic so the roster never repeats
itself:

| # | game | replaces | mechanic | state |
|---|---|---|---|---|
| 1 | **Cascade** | (new) | matching taps under a shrinking clock; splits become anchors | **SHIPPED `dd181a1`** |
| 2 | **Signal** | mirror, whisper | hidden dials, pass-the-phone, prediction scoring | **SHIPPED** |
| 3 | **Blind Draw** | blind-build | blind stroke against a warmth field | **SHIPPED** |
| 4 | **Hot & Cold** | hot-cold | hidden point, proximity search, rounds | **SHIPPED** (`src/lib/minigames/hot-cold.ts`) |
| 5 | **Trade** | yes-and, hand-stack | hidden hands, rank + timed negotiation | **SHIPPED** (`src/lib/minigames/trade.ts`, 2026-12-17 restructure) |
| 6 | **Stack** | slow-dance, in-sync | alternating taps, shared tower, timing | **SHIPPED** (`src/lib/minigames/stack.ts`, `Stack.svelte`, 2026-12-18) |

That leaves the twelve placeholders reduced to zero, and seven games that each pass the four tests above.

## What Cascade proved about the frame

- A minigame renders **instead of** the prompt runner (`GameDef.kind === 'minigame'`), never inside it.
- It needs its own leave action: `CLOSER_SKIP` routes to the prompt runner's close stage, which a minigame
  bypasses — an invisible dead end. `CLOSER_LEAVE` returns straight to `returnTo`. The journey caught it.
- A game opened from the hub returns **to the hub**; a game opened from the night returns to the night.
- Persistence is `localStorage` only; the reducer stays pure and every rule is asserted in
  `tests/cascade.test.mjs` (47 assertions at 176ed19, two of which caught real bugs in the first version).

## Status

| game | state |
|---|---|
| **A Life** | **shipped** — 75 reducer assertions (`tests/life.test.mjs`) + 31 journey assertions; two veils, 14 chapters, endings, the record |
| **Cascade** | **shipped** — 47 reducer assertions + 17 journey assertions; three acts, stake (safe/bold), beat, win/lose |
| **Signal** | **shipped** — 37 reducer assertions + 17 journey assertions; 4 rounds, goal 12, narrowing hints, win/lose |
| **Blind Draw** | **shipped** — 78 reducer assertions + 28 journey assertions; 3-shape run, glimpses 3→2→1, 4-read goal, drawer-judged bands, win/lose; A's stroke absent from the DOM during copy |
| **Hot & Cold** | **shipped** — 69 reducer assertions + 51 journey assertions; shared tap pocket, 3 rounds, hider rung stake, win/lose |
| **Trade** | **shipped** — 73 reducer assertions + 20 journey assertions; 3 rounds, secret values, 3 acts with shrinking negotiation clocks (60s→45s→30s), goal 16 combined points, win/lose |
| **Stack** | **shipped** — 66 reducer assertions (`tests/stack.test.mjs`) + `tests/stack.journey.mjs`; 3 acts × 30 s (80/104/128 BPM), tower 8→12, together bonus +3, win/lose |
| **Compliment Rally** | **shipped** — 50 reducer assertions (`tests/compliment-rally.test.mjs`); 60s rally, heat 1–3, best-line reveal, win/lose; coach line wired (`COACH_LINES['compliment-rally']`, pinned by `tests/minigame-coach.test.mjs`) |
| the two prompt-games | still live (`hold-thought`, `anchor` with `closingRitual: true`); retired one per replacement above |

*Counts re-measured 2026-12-18 by running the unit suites; journey counts from the same tip.*

### A Life: content depth

`life.ts` now ships **100 events** (measured 2026-12-18, `EVENTS.length === 100`) spread across 14 chapter-slots,
so a second life no longer repeats only the first fifteen. Replay variety is still governed by how many
events are reachable per age/chapter; more stage-specific texture (a first flat, a diagnosis, a parent's
funeral, a grandchild) remains the single highest-value writing task for this mode.

### What the shipped games prove

- A minigame renders **instead of** the prompt runner (`GameDef.kind === 'minigame'`).
- It needs its own leave action: `CLOSER_SKIP` routes to a stage minigames bypass — `CLOSER_LEAVE` returns to
  the caller's `returnTo`. Caught by a journey, not by review.
- Hub → game → back to **hub**; night → game → back to **night**.
- Hidden information is enforceable in the DOM: the journey asserts the other player's objective is
  *absent* (count 0), not merely hidden.
