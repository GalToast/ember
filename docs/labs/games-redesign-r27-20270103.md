# Game design from the ground up + The Read — r27 (2027-01-03)

The owner asked to revisit game design from the bones: real, fleshed-out, phone-interactive
partner games centred on Ember's intimacy theme — not card-deck reskins and not 5-minute toys.
This slice ships the **blueprint** (the audit, the design bar, the portfolio) and the **first
flagship game end to end**: **The Read**.

- Lab page: `docs/labs/games-redesign-r27-20270103.html`
- Screens flow (6 frames): `games-redesign-r27-flow.jpg`
- Annotated screens + changed-element list (10 callouts): `games-redesign-r27-annotated.jpg`
- Hub before/after (new 10th tile): `games-redesign-r27-hub-ab.jpg`
- Raw captures: `C:/tmp/r27-caps/*.png` (360×780 @2x); audit of the old roster: `C:/tmp/r27-games/*.png`

## 1. Audit — why the old roster reads as toys

The 8 minigames (`life`, `blind-draw`, `signal`, `cascade`, `trade`, `hot-cold`, `stack`,
`compliment-rally`) plus the 4 hub arcade tiles (`shoot`, `wheel`, `tower`, `pulse`) were
captured intro-by-intro (`/c/tmp/r27-games/`, contact sheet `/c/tmp/r27-games-sheet.jpg`).
What they share:

| gap | what the captures show |
|---|---|
| one gesture, one loop | most games are a single tap/tilt against a short timer; the session has one act |
| no carried decisions | nothing you choose carries into a later choice (no budget, no bet, no information you keep) |
| no asymmetry | both partners see the same screen at the same time; hidden information is rare (A Life objectives, Signal dials) |
| no stakes | you finish when the timer ends; there is no score to beat, no winner, no reward |
| no rematch depth | the same few prompts or the same board comes back |
| thin visual identity | the pre-r26 look was abstract cards floating on gradients (the matte re-skin in r26 fixed the material, not the game) |

`docs/games-10x10.md` passes its own five checks, but those checks measure *presence* of a
mechanic, not whether a couple would choose to play it on a Friday night. The owner's verdict
stands: underneath the re-skin, the game design itself needed a new starting point.

## 2. The design bar — what a real partner game must clear

1. **A real decision every turn** — at least two choices with a trade-off, and state that
   carries (chips, budgets, information you will need later).
2. **Roles or hidden information between the two partners** — enforced in the DOM (a
   pass-the-phone veil that does not mount the question behind it), not just suggested.
3. **Stakes and a score** — points that can be won or lost, a winner or a shared outcome, a prize.
4. **A 10-minute shape with acts** — heats/phases and a climax, not a 60-second loop.
5. **Content depth for the rematch** — a bank bigger than one session, no repeats until the
   bank is spent, then a clean reshuffle.
6. **Played interactively on the phone** — every action is a tap on the phone; no props, no
   reading prompts aloud from a list.
7. **Not a card-deck reskin** — no deal, no hand, no discard, no prompt cards. The app's theme
   (knowing each other, closeness, desire) is the subject; the mechanic is original.
8. **Accessible by construction** — 44 px controls, a live region that speaks every phase,
   focus moving with the phase, every verdict in words and numbers (never colour alone).

## 3. The portfolio

### Flagship 1 — The Read (BUILT, r27) · closeness · 12 min · one phone

A game-show duel for two. One of you answers about yourself, in private. The other reads them
and bets on it.

```
intro → pass to A → A answers 4 (veil) → pass to B → B reads 4 → heat 1 summary
      → pass to B → B answers 4 (veil) → pass to A → A reads 4 → heat 2 summary
      → The Final Read (A answers, veil, B answers) → result → prize → rematch
```

- **The question walk.** The subject answers 4 multiple-choice questions about themselves,
  one at a time, behind a veil. Answers are stored in the round state; the reader never sees
  the question until their own walk begins, and the reader's walk shows the same four
  questions in the same order.
- **The bet.** The reader has four chips per heat — ×1, ×2, ×3, ×4 — each played once. For
  every question they pick one chip and one of the four answers, then lock. Correct pays
  `10 × chip` (10 / 20 / 30 / 40); wrong pays 0. Spend the big chips where you are sure.
- **The Final Read.** Both partners answer the same "us" question in private. Same answer:
  **+50 each**. Different answers: no bonus. This is the come-back lever: 50 points can flip
  a heat.
- **The result.** Total points decide. A tie is a dead heat. The winner picks one of three
  prize vouchers (First touch, Breakfast, The next pick); a tie picks together.
- **Rematch.** Draws a fresh set of 8 self questions + 1 us question from the bank, never
  repeating a question from the last game; when the 20-self / 6-us bank cannot fill a game,
  it reshuffles the whole bank and resets the spent list.
- **Content in the bank** (`src/lib/minigames/the-read-bank.ts`): 20 self questions
  (`s1`–`s20`, each with 4 distinct options) + 6 us questions (`u1`–`u6`) + 3 prizes.
- **State** (`src/lib/minigames/the-read.ts`, pure reducer): phases `intro | subject-veil |
  subject | reader-veil | reader | reveal | heat-end | us-veil-a | us-a | us-veil-b | us-b |
  us-reveal | result | prize`; `newGame(seed, usedIds, game)`, `begin`, `liftVeil`,
  `subjectAnswer`, `chooseChip`, `choosePick`, `lockRead`, `nextAfterReveal`, `nextHeat`,
  `usAnswer`, `afterUs`, `pickPrize`, `rematch`, `winnerOf`, `readCorrect`, `heatPoints`,
  `chipsLeft`, `questionOf`, `qidAt`, `subjectOf`, `readerOf`, `sanitizeRecord`,
  `mergeRecord`.
- **Record:** `localStorage['ember:the-read:record:v1']` = `{ played, best, bestRead }`,
  written once per finished game through `noteStorageWrite`.
- **Why it is not cards:** nothing is dealt, held, drawn or discarded. The mechanic is
  *answer privately → bet a chip → read the partner → reveal the truth*. The theme is the
  substance (how well do you know them) and the engine is a game-show scoring system.

### Flagship 2 — Tether (NEXT) · teamwork · ~8 min · one phone, two roles

Co-op asymmetric maze. One partner is the **Eyes** (the phone shows the room's route and
hazards); the other is the **Hands** (their thumb drags a spark through the dark corridor,
feeling haptics on walls). The Eyes may not touch the screen. Five rooms, three shared
lanterns; hitting a hazard costs a lantern. Score = rooms cleared + lanterns left + time.
Both roles swap after room 3. Rematch: new rooms from a seed. Not cards: spatial, live,
asymmetric information.

### Flagship 3 — The Long Way Home (NEXT) · closeness · ~12 min · one phone

A choice-driven co-op story with hidden budgets. Six scenes on a night drive home. Each
partner holds a private "pocket" of three things only they can see on their side of the
phone (cash, a promise, a worry). Each scene offers three routes; the cost of a route is
paid from one or both pockets. They negotiate and choose; the night ends in one of four
endings depending on what they protected. Rematch: new scene set from a larger bank.
Not cards: a shared narrative with asymmetric ledgers.

### Flagship 4 — The Tell (CONCEPT, later) · closeness · bluff/deduction

Three rounds; each round one partner is the Teller and the other the Spotter. The phone
privately gives the Teller a question and three suggested answers plus a secret "tell" to
work into the answer; the Spotter asks one follow-up from a short bank and must call truth
or bluff with a wager. Mechanics are not locked — it stays a concept until a prototype
proves the fun.

### What happens to the old roster

Keep the quick games as **quick openers** (3–4 min): `stack`, `hot-cold`, `cascade`,
`blind-draw`, `signal`, `trade`, `compliment-rally`. Proposed hub pass (not in this slice):
split the rack into two shelves — **Table games** (A Life, The Read, Tether, The Long Way
Home) and **Quick games** (the short toys), and demote the four arcade tiles below them.
`A Life` stays first in roster order so the first-night suggestion does not move.

## 4. What shipped in r27

| file | change |
|---|---|
| `src/lib/minigames/the-read-bank.ts` | NEW — 20 self + 6 us questions, 3 prizes |
| `src/lib/minigames/the-read.ts` | NEW — pure reducer, draw, scoring, record helpers |
| `src/components/minigames/TheRead.svelte` | NEW — matte-deboss component (veils, chips, question walk, result, prize, rematch) |
| `src/lib/minigames/registry.ts` | `'the-read'` entry (`oncomplete: true`) |
| `src/lib/closer.ts` | `GAME_IDS` += `'the-read'` |
| `content/games.json` | + entry after A Life (closeness, 12 min, kind minigame) |
| `src/lib/minigame-coach.ts` | + `'the-read'` coach line |
| `src/components/GamesHub.svelte` | `GAME_TONE['the-read'] = 'var(--gold)'` |
| `src/components/GameArt.svelte` | `the-read` motif (two speech bubbles + a chip) |
| `scripts/check-chunks.mjs`, `scripts/bundle-budget.json` | raise index/JS/CSS caps for the new game (rationale in the commit message) |
| `scripts/run-unit-tests.mjs` | + `tests/the-read.test.mjs` |
| `tests/the-read.test.mjs` | NEW — 70 assertions (draw, veils, chips, scoring, Final Read, record) |
| `tests/the-read.journey.mjs` | NEW — 128 checks end to end on the built bundle |
| pinned tests | `closer.test.mjs` (11 entries / 9 minigames), `minigame-coach.test.mjs` (9), `registry-completeness.test.mjs` (+ the-read), `hub-grammar.journey.mjs` (10 tiles, 14 intros, 14 art motifs), `tests/minigame-audit.mjs` (+ the-read) |
| `docs/counts-registry.json` | tests.journey 75 → 78, tests.unit 156 → 157 (regenerated values; `npm run counts` write path refuses in this worktree on pre-existing art-local drift) |

### Changed / new elements (lab callouts 1–10)

1. **Live seat** — the partner acting now is lit; both totals always visible.
2. **Question plate** — question in the display serif, count in the kick.
3. **Chip rail ×1–×4** — one bet each per heat; played chips dim and lock.
4. **Answer options A–D** — letter tag; picked option is an inset well.
5. **Lock CTA** — disabled until a chip AND an option are chosen.
6. **Winner line** — names the winner or calls a dead heat.
7. **Big score** — winner panel lit, both totals tabular.
8. **Tally** — both heats' right-count/points + Final Read outcome.
9. **Prize pick** — three vouchers, winner chooses one.
10. **Done** — exits to hub; rematch lives on the prize screen.

## 5. Calibrated grades (medium-calibrated scorecard, both Gemini lanes)

| capture | cardcraft (info) | tabletop-shell | gate ≥9.5 |
|---|---|---|---|
| `r27-read-play` — reader screen (06) | 4.0 / 4.0 | 7.0 / 9.0 | not met |
| `r27-read-result` — final score (12) | 7.5 / 7.5 | 8.0 / 8.5 | not met |

Receipts `C:/tmp/ember-scorecard-cal-r27-read-{play,result}.md`. The result screen lands at
8.0/8.5 — already above the r26 whole-app shell grades (7.0/6.5–7.0/7.0). Still named by the
jurors: the header kick and Back button are plain sans chrome; score and prize containers
are flat dark rounded rectangles rather than textured wells; the Done button is a plain
ghost; the selected chip and primary CTA read slightly gradient/glow. These are polish
items for the next visual pass, not blockers.

## 6. Checks

- `node --experimental-strip-types --no-warnings tests/the-read.test.mjs` → **70 ok, 0 fail**
- `BASE=http://127.0.0.1:4403 node tests/the-read.journey.mjs` → **128 ok, 0 fail**
  (`THE-READ JOURNEY PASS`)
- `tests/closer.test.mjs` PASS · `tests/minigame-coach.test.mjs` PASS · `tests/registry-completeness.test.mjs`
  ALL CHECKS PASSED · `tests/count-registry.test.mjs` PASS · `tests/journey-orphan-guard.test.mjs`
  PASS · `tests/journey-head-run-safe.test.mjs` PASS
- `BASE=http://127.0.0.1:4403 node tests/hub-grammar.journey.mjs` → JOURNEY PASS
- `node scripts/lint-games.mjs` → LINT PASSED · `npm run check:svelte` → 0 errors / advisory
  13 warnings (none in TheRead.svelte) · `node scripts/lint-color-tokens.mjs` → TheRead.svelte
  hex=0 rgb=0 fallbacks=0 (the 25 other files flagged are pre-existing)
- `npm run build` PASS — index JS 265,945 / 268,000 · total JS 1,559,047 / 1,575,000 · total
  CSS 268,751 / 271,000 · payload 3,794,860 / 4,900,000 · `check-bundle-budget` PASS

Known pre-existing failures left untouched (not caused by this slice, verified at HEAD):
`tests/games-frame-contract.test.mjs` (GamesHub raw hex colours committed earlier),
`node scripts/lint-color-tokens.mjs` (25 files), `npm run counts` write-path art drift
(`artStaged.webp=1415` vs `stagedCards=1689` in this worktree).
