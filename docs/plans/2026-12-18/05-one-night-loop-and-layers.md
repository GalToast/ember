# 05 — One-night loop and layers (tonight)

Replaces the earlier draft of this file, which cited scripts/functions that do not exist (`test-stack-game.sh`, `test-night-loop.sh`, `drawCard()`, `promptGame()`, `lifeRecap()`, `confirmIntensity()`, `selectDeck()`, `generateShareText()` — none found under `src/`, `scripts/`, `tests/`, `content/`) and mis-stated shipped state (hub tiering, Trade expiry, Hot & Cold hider agency, Pulse rhythm, A Life tone — all landed; see §7). Every claim below was re-verified against `work/next-20261218`; unknowns are marked.

**Decision (2026-12-18):** D5 = retire `one-thing` in the same commit that lands `anchor` as the closing ritual at END (keep the touch comfort pick), convert `compliment-rally` to a minigame, keep `hold-thought`; D6 = first-night card at the couple's own ceiling + Cascade as the first minigame + finale — see [07-decisions.md](07-decisions.md).

## 1. Tonight spine

**Flow as built:** open → `splash`/`setup` → `play` (card) → optional `games` hub → `closer` (minigame or prompt runner) → back to `play`/`setup` → `END` → `celebrate` (finale recap) → `record` (Kept). Screen union `src/App.svelte:215`; typed screens/events `src/lib/machine.ts:20-38,48-94`.

- **Mode select** is on Setup, not the hub: four vibe tiles own the order, deck pills demoted to an "Advanced" disclosure (`src/components/Setup.svelte:190-193`; `MODES` `src/lib/game.svelte.ts:9-12`). A saved night surfaces as ONE resume pill row (`src/components/setup/SetupHeader.svelte:42-47`) — "continue" is already the home tier.
- **Draw/deal** is one function: `draw()` `src/lib/game.svelte.ts:446` — heat ceiling (`:453`, default 6 at `:7`), strike-out tags (`:454`), seen/recent/retired filters, bomb pacing, love-language balancing, type-run cap, then adaptive weighted pick (`:505-508`). Wheel and award paths reuse it (`src/lib/reducer.ts:391-403`: "no parallel draw logic to bypass").
- **Hub tiering is shipped, not missing:** D3 (answered 2026-11-30, `docs/BLUEPRINT.md:138` region; debt row `:92`) landed as two tiers — "Games" = `kind === 'minigame'` (`src/components/GamesHub.svelte:54,207,219`), prompts beneath by group (`:229-233`), rooms on top (`:187`). The hub is "a corridor, not a destination" (`src/App.svelte:238-242`): games opened from `play` return to the card, from `setup` to setup (`returnTo` via `CLOSER_START`, `src/lib/machine.ts:87`; `gamesReturnTo()` `src/App.svelte:241`).
- **Fragmentation that remains:** (a) two prototype buttons leak into the hub — Tower Pull / Gravity Tower (`src/components/GamesHub.svelte:253-259`; plan 01 owns this); (b) the recap exists in three places — pause overlay (`src/App.svelte:400-406`), finale (`src/components/Celebration.svelte:141-152`), Kept record (`src/components/Kept.svelte`) — with no shared template; (c) Pulse has no roster entry or single-device surface (§2), so `src/components/Rooms.svelte:378-385` and `content/games.json` disagree.

**Smallest cohesive flow (goal):** Setup (resume-or-start) → play → games door inside play → game → back → END → ONE finale recap that can share → record. No new screens; wire what exists. Prerequisite: the finale must know what the game did (§3, §8) — today a minigame completion only reaches the night as a D2 award card.

## 2. Card-drawing games: real vs prompt-only

`content/games.json` holds **11 games**: 7 `kind: "minigame"` (life `:5`, blind-draw `:19`, signal `:33`, cascade `:47`, trade `:61`, hot-cold `:132`, stack `:146`) and 4 prompt-only (hold-thought `:75`, compliment-rally `:97`, one-thing `:119`, anchor `:160`). The roster derives from the JSON at import and fails loud on drift (`src/lib/closer.ts:26-38,88-100`); dispatch is the registry (`src/lib/minigames/registry.ts:30-38`), rendered instead of the prompt runner (`src/components/Closer.svelte:85-89`).

| game | kind | reducer | draws a card? |
|---|---|---|---|
| A Life | minigame | `src/lib/minigames/life.ts` | only via D2 award — **not wired** (no `oncomplete`, `Life.svelte:23`) |
| Cascade | minigame | `cascade.ts` | **yes** — fires `oncomplete` at result (`Cascade.svelte:90-97`) |
| Signal / Blind Draw / Hot & Cold / Trade / Stack | minigame | `signal.ts` / `blind-draw.ts` / `hot-cold.ts` / `trade.ts` / `stack.ts` | **no** — none declares `oncomplete` (e.g. `Stack.svelte:16`, props `onclose` only) |
| hold-thought, compliment-rally, one-thing, anchor | prompt | none (timed instructions via `closer.ts` stage machine) | no |
| Pulse | **not on roster** | `src/lib/minigames/pulse.ts` (244 lines, tested) | n/a — `PulseRoom.svelte` room overlay only (`GamesHub.svelte:295-296`) |

**D2 (games award cards) is half-landed.** Reducer side is real: `GAME_AWARD` deals through the same `advanceNight` path, capped at 2 awards/night (`src/lib/reducer.ts:389-404`, cap `:399`), stamps `lastAwardCardId`; the card shows "The deck answers your game — one card, on the house." (`src/components/CardMeta.svelte:43-44`; `awardsDealt` `src/lib/game.svelte.ts:198-202`). Tests: `tests/d2-award.test.mjs` (in `UNIT_TESTS`, `scripts/run-unit-tests.mjs:50`), `tests/coherence.journey.mjs:96-103` (award navigates to play, inside ceiling). **Component side is Cascade-only** — the other six minigames never call `oncomplete`, so finishing Stack/Trade/etc. deals nothing. Biggest spine gap (improvements #11, `docs/improvements-50-20261218.md:40`). Note `docs/BLUEPRINT.md:58-59` ("no game draws a card at all") is stale here; the award path exists.

**Plug-in to the spine:** hub → `CLOSER_START` with `returnTo` (`src/App.svelte:1228`) → result → `oncomplete` → `GAME_AWARD` (only if the night is live, `drawIndex > 0`, `src/lib/reducer.ts:397`) → `CLOSER_LEAVE` returns to the caller (`src/lib/reducer.ts:571-578`). Prompt games instead walk `intro → run → (reveal) → close` (`src/lib/closer.ts:44-50`, tick `:146-158`).

**Acceptance criteria for "a game plugs into the spine":** (1) reducer + `tests/<id>.test.mjs` + journey exist (registry contract, `tests/registry-completeness.test.mjs:1-15`); (2) `oncomplete` fires once at natural end, never on exit (`registry.ts:24-27`); (3) award obeys ceiling + 2/night cap (extend `tests/d2-award.test.mjs` per game); (4) exits work in every stage (`docs/minigames.md` rails, `:30-46`).

## 3. A Life wiring

**Current state (verified):** 100 events across 5 stages × 20 (measured from `src/lib/minigames/life.ts:67` `EVENTS`; `docs/STATUS.md` wave-1 note "A Life 100 events (20/stage)" — `docs/minigames.md:279` still says 60, stale). Hidden objectives in tension, economy, J-curve, exposures per `docs/minigames.md` "The frame"; the journey asserts the other objective is absent from the DOM (`tests/life.journey.mjs`). **Tone split decided and implemented:** owner chose "(a) a story you happen to be spending" 2026-12-18 — meters removed from `Life.svelte`, objectives in words, count-based exposures keep counts (`docs/a-life-tone.md:49-60`; `docs/OPEN-DECISIONS.md` §3; `docs/STATUS.md:84`); hidden ledger journey-asserted (`tests/life.journey.mjs`).

**Dead ends to fix:**

1. **A Life never reaches the shared record.** `keep()` supports kind `'life'` (`src/App.svelte:453-463`; `src/lib/record/book.ts:16`) but **no call site passes `'life'`** (grep: zero hits). The generic closer `onleave` writes a `'game'` entry with `counts: { rounds: rally }` (`src/App.svelte:1272`) — and `rally` is prompt-runner state, always 0 for minigames (`src/lib/closer.ts:131`), so a finished A Life lands in the book as "A Life — 0 rounds". Fix: fire `keep('life', …)` with chapter count + carried categories at the life record (`src/components/minigames/Life.svelte:171-176`), journey pattern `tests/book-writers.journey.mjs`.
2. **No D2 award from A Life** (§2 table). Awarding it a card inside the ceiling is the strongest layer bridge, but the cap (2/night) and "counts, not verdicts" rail (`docs/BLUEPRINT.md` Q1 note) must hold.
3. **Carry-over is counts-only and local** — `ember:life:carry` (`src/components/minigames/Life.svelte:25-64`), merged from `carryFrom()` (`life.ts:1134`), categories split ≥2× come back weighted ×2 (`life.ts:1153,1183`). This satisfies D1's "counts, never the answer" guidance (`docs/BLUEPRINT.md` D1 note) — keep it; do not persist choices.

**Connection without dead ends:** hub → A Life → record shows exposures + carry line → finale recap can cite "a life was played tonight" via the book entry from fix 1. Exit: a journey proves a finished life appears in `ember.book` kind `life`; award journey proves the card obeys the ceiling.

## 4. Adaptive dealing (G3)

**Already shipped (G3 steps 1+2; `docs/audits/2026-12-16/long-term-goals-20261216.md:27-33`: "instrumentation + consumer, inert until data accrues"):**

- **Instrumentation:** SKIP → `noteOutcome(…, 'skipped')` (`src/lib/reducer.ts:284`); SOFTEN → `'softened'` (`:318`); per-card outcomes on `night.outcomes`, cap 400 oldest-evicted (`src/lib/game.svelte.ts:212,363`); contract test `tests/adaptive-outcomes.test.mjs`.
- **Consumer:** `cardWeight()` — skipped ≥2× → ×0.25, softened ≥1× → ×0.6, **never zero** so a weighted-out card can't starve a small pool (`src/lib/game.svelte.ts:437-444`); weighted pick in `draw()` (`:503-508`). Per-night top outcomes persist into the nights log (`computeOutcomesTop` `game.svelte.ts:391`; `NightLog.outcomesTop` `:144`; written at END `src/lib/reducer.ts:171-183`).

**Remaining rule set (buildable, local-only):**

- **Deck-selection weights (new):** read past `nights[].outcomesTop` (already persisted) to damp decks with recurring skip clusters; same never-zero floor; pure `deckWeight(deckId, nightsLog)` beside `cardWeight`.
- **Session state:** stays in `night.outcomes` + `persisted.nights` — both localStorage (`ember.night`, `game.svelte.ts:126`). No new keys, no server, no central read "by design (privacy)" (`long-term-goals-20261216.md` G3 review note).
- **Consent/intensity/variety constraints (existing, must not be bypassed):** heat ceiling (`game.svelte.ts:453`), strike-out tags (`:454`; chips `src/components/Setup.svelte:119,403`; limits-first taxonomy cost in `docs/content-tags.md`, still a decision doc), safeword gate for level ≥7 (`docs/STATUS.md` 2026-12-13 note; `Setup.svelte:106` `NEGOTIATION_GATE`), seen/recent memory, bomb pacing, type-run cap.
- **Testable algorithm outline:** (1) given a nights log with 3+ nights, a deck whose cards were skipped ≥2× per night gets weight < 1 and never 0; (2) empty log → uniform weights, `draw()` distribution unchanged (property test over seeds); (3) ceiling/strike filters apply before weights, so an adapted pick can never exceed the edge; (4) OUTCOMES_CAP eviction still bounds memory. Unit pattern: esbuild-bundle `reducer.ts`/`game.svelte.ts` like `tests/adaptive-outcomes.test.mjs`.

## 5. Recaps

**Contents today:** pause overlay "tonight so far" — heat arc, honest counters, kept-cards row (`src/App.svelte:400-406`; pinned by `tests/recap.journey.mjs`); finale — cards / requests left / skips left, tonight's keeper, counted outcome sentences (`src/components/Celebration.svelte:141-152`, testids `finale-recap-stats`/`finale-keeper`/`finale-outcomes`); math pure in `src/lib/recap.ts` (`recapStats:61`, `keptRow:87`, `formatOutcomesSentences:106`). Per-seat split is honestly `null` until the night record keeps a history (`recap.ts:52-58`) — do not fabricate one.

**Persistence:** `ember.book` (BOOK_CAP 2000, `src/lib/record/book.ts:27-35`), `ember.counters` (`src/lib/instrument/session-counters.ts:30`), nights log in persisted state (`src/lib/reducer.ts:171-196`). Kept reads book+counters defensively — corrupt value shows an empty record, never an error (`src/components/Kept.svelte:14-19`).

**Share tie-in:** Kept's "Share your record" → `buildRecapLines()` → `renderRecapPng()` (1080×1350 story card) → `shareRecapPng()` (native sheet, else download; deliberate cancel is final) (`src/lib/record/recap.ts:22,42,110-120`; `Kept.svelte:70-81`), with an aggregate share counter (`Kept.svelte:75-79`, G2 observation). Celebration also has export-history-to-text (`Celebration.svelte:237`). **Gap:** the finale has no share button — the template exists only on the record screen. Wiring finale → `buildRecapLines` is a small slice; keep one template.

**No-leak / accessibility rails:** counts and dates only — "No scores, no percentages, no comparisons — the recap can never be used to grade a couple" (`src/lib/record/recap.ts:4-8`); footer "Counted, never graded" (`:36`); exposures carry sample sizes, the ending is a question (`docs/BLUEPRINT.md` thesis); A Life's hidden ledger shows no resource numbers (`docs/a-life-tone.md`). Share text must never include card text above the ceiling or another player's private picks. Live-region rules per `tests/live-region-policy.test.mjs`; 12px type floor per `scripts/check-text-floor.mjs`.

## 6. The four prompt-games — disposition

Status verified: all four still live as timed instructions (`docs/minigames.md:272`; entries `content/games.json:75-173`), rendered in the prompts tier under the shipped Games tier (`src/components/GamesHub.svelte:229-233`). Repo rule: "a placeholder is deleted in the same commit that ships its replacement — never before" (`docs/minigames.md`, "Replacing the twelve"); improvements #3 (`docs/improvements-50-20261218.md:15`) asks for a decision per game. The four tests a minigame must pass: `docs/minigames.md:14-24`.

| game | today | disposition | why |
|---|---|---|---|
| **one-thing** | 90 s timer, `prompts: []` (`games.json:119-131`), no counter, no mechanic | **Retire first** | Fails 3 of the 4 minigame tests (no decision space, no hidden state, no computed result); tiered hub makes removal safe — hub doesn't go quiet (7 minigames + Shoot/Wheel remain) |
| **anchor** | 75 s, `touch: true`, comfort pick hands/shoulder/close (`games.json:160-173`; `CloserRound.comfort` `closer.ts:56`; `CLOSER_PICK_COMFORT` `machine.ts:90`) | **Convert to the night's closing ritual, not a hub game** | Real decision (comfort pick) but belongs at END before the finale — gives the spine a peak-end beat (`docs/BLUEPRINT.md:79`) |
| **compliment-rally** | 60 s, rally counter wired (`closer.ts:131`; tap UI `Closer.svelte:148`), "add a detail" structure | **Convert to a minigame** (tally + best-line reveal; `warm` already templates `{best line}`, `games.json:103`) | Counter exists; needs hidden info + computed result to pass the four tests |
| **hold-thought** | 45 s staring contest, 2 timed prompts (`games.json:75-95`) | **Keep as a prompt** | The timer IS the mechanic; converting adds nothing. Stays honest under tiered hub (D3) |

Sequencing (D5): retire one-thing only together with the anchor-ritual change landing the closing beat, so hub and finale don't both go quiet at once. Decided: one-thing retired, anchor → closing ritual at END, compliment-rally → minigame (tally + best-line reveal, heat allowed under ceiling), hold-thought stays.

## 7. Novelty levers (verified status first)

The four "prerequisite game fixes" are **already shipped** — verified, so this plan does not re-schedule them:

- **Trade expiry cost:** landed — expiry plays the fallback but `scored: null`, "neither of you takes its value" (`src/lib/minigames/trade.ts:270-276`; asserted `tests/trade.test.mjs:211`).
- **Hot & Cold hider agency:** landed — "THE HIDER'S DECISION (the fix for 'the hider is furniture')", hider picks a rung stake before hiding (`src/lib/minigames/hot-cold.ts:18-23`; `tests/hot-cold.test.mjs:200-203`).
- **Pulse rhythm decision:** landed — push window opens at a 3-streak, push doubles the next together's gain (`src/lib/minigames/pulse.ts:63-69,134,188`; `tests/pulse.test.mjs:145`).
- **Cascade asymmetric stakes:** partially — safe/bold stakes shipped (`src/lib/minigames/cascade.ts:21-28`), but true asymmetry "is *impossible* on one screen" and is answered by the two-phone room (`docs/multiplayer.md:83`; `src/lib/net/games/cascade-room.ts`, `docs/realtime-games.md`). Remaining work is discovery, not mechanics.

**Real novelty levers, tied to measured gaps:**

1. **Finish D2 award wiring for all 7 minigames** (§2) — every finished game hands back a card; the "three layers share one record/loop" lever (`docs/BLUEPRINT.md` §9 items 1-2). This IS the prerequisite fix.
2. **A Life → book → recap** (§3 fixes 1-2) — the long game currently leaves no trace in the shared record.
3. **Pulse single-device surface + roster entry** — reducer, tests, two-phone journey exist; only `PulseRoom.svelte` and `Rooms.svelte:384` expose it (`content/games.json` has no pulse id; `src/lib/closer.ts:26-38` GAME_IDS omits it). Either add a one-device surface + roster row (and `TWO_PHONE_SURFACES`/`GAME_IDS` updates) or state in the hub that Pulse is rooms-only.
4. **Finale share** (§5) — one template, two surfaces (finale + Kept); G2's "recap shares leave the app" done-signal (`long-term-goals-20261216.md:19-25`).
5. **First-night guided flow** (improvements #8, `docs/improvements-50-20261218.md:29`) — new couple lands on 11 games with no suggested path; a curated "one gentle card + one easy minigame + recap" uses only existing pieces (draw, Closer, finale).

## 8. Priority, sequence, dependencies, exit criteria

| # | item | pri | depends on | exit criterion |
|---|---|---|---|---|
| 1 | `oncomplete` for the 6 unwired minigames + per-game award assertions | P0 | none | each game's journey completes → `awardsDealt` increments ≤2, card ≤ ceiling; `tests/d2-award.test.mjs` extended; `npm test` green |
| 2 | A Life book entry (`keep('life')`) + finale cites it | P0 | none | `book-writers`-style journey: finished life in `ember.book` kind `life` |
| 3 | Retire one-thing; anchor → closing ritual at END | P1 | 1 | `games.json` 10 entries; `lint:games` + `registry-completeness` green; journey covers the ritual |
| 4 | Finale share via existing recap template | P1 | 2 | `recap-share.journey.mjs` extended to finale; no-leak rules re-asserted |
| 5 | G3 deck weights + property tests | P1 | none (outcomes accrue) | unit suite: never-zero, ceiling-first, uniform-with-empty-log |
| 6 | compliment-rally → minigame conversion | P2 | 1 | four tests at `docs/minigames.md:14-24`; replaces the prompt in the same commit |
| 7 | Pulse single-device decision (surface or honest label) | P2 | none | roster/Rooms/hub agree; journey if built |

**Dependencies:** 1 before 6 (conversion reuses the award pattern); 2 before 4 (finale cites the book); anything touching `GamesHub.svelte` coordinates with the plan-01 prototype-leak fix (single-writer rule, `docs/plans/2026-12-18/README.md`).

**Test plan — real repo scripts only** (the old draft's `test-stack-game.sh` / `test-night-loop.sh` do not exist):

- `npm test` — unit chain via `scripts/run-unit-tests.mjs` (includes `d2-award`, `adaptive-outcomes`, `registry-completeness`, `closer`, `recap`, `book`).
- `npm run lint` — `lint:decks` + `lint:games` (`scripts/lint-games.mjs` cross-checks roster vs registry) + `lint:fit`. `npm run check` — `scripts/check-types.mjs` baseline gate.
- Journeys (need preview; `scripts/run-journeys.mjs` with `--only=`/`--shard=`/`--check`, or `npm run journey -- <name>` via `scripts/journey-one.mjs`): `coherence` (award), `hub-grammar`, `recap`, `recap-share`, `record`, `book-writers`, `life`, `cascade`, `stack`, `trade`, `hot-cold`, `passthephone`, `two-phone-rooms`.
- `npm run test:rooms` + `npm run qa:rooms` (`scripts/rooms-qa.mjs`) if Pulse/rooms touched. `node scripts/check-status.mjs` + `npm run counts` after any state change (drift guard).

**Risks:** (1) award farming — cap is 2/night (`reducer.ts:399`), keep it when wiring six more callers; (2) `App.svelte` is 1,662 lines, a merge-conflict magnet (roadmap phase 2.1, `docs/audits/2026-12-16/roadmap-20261216.md`) — prefer reducer-side changes and journeys over new App state; (3) persisted-shape drift — new night fields need tolerance for old nights (`tests/fresh-night-reducer.test.mjs` pattern; improvements #20); (4) localStorage quota — book cap doctrine (`book.ts:27-35`) must not be bypassed by recap features.

**Non-goals:** no new screens or modes; no server/room changes; no compatibility scoring or comparative features (`docs/BLUEPRINT.md` thesis rail); no persistence of A Life *choices* (counts only, D1); no re-opening the answered tone decision (`docs/a-life-tone.md:49`); no backend for G3 — local data only.

**Links:** `docs/BLUEPRINT.md` (layers, D1-D5, rails) · `docs/STATUS.md` (measured state) · `docs/minigames.md` (four tests, rails, status) · `docs/a-life-tone.md` + `docs/OPEN-DECISIONS.md` (decisions, answered 2026-12-18) · `docs/audits/2026-12-16/long-term-goals-20261216.md` (G2/G3) · `docs/audits/2026-12-16/roadmap-20261216.md` (phases) · `docs/improvements-50-20261218.md` (#3, #8, #11, #20, #23, #33) · `docs/games-critique-external.md` (fix list, largely shipped) · `docs/realtime-games.md` + `docs/multiplayer.md` (Pulse/Cascade two-phone) · `docs/content-tags.md` (limits-first cost) · `docs/plans/2026-12-18/README.md` (sequence, single-writer rules).
