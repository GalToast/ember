# 01 — Trust and quick fixes plan

_2026-12-18 · branch `work/next-20261218` · scope: prototype leaks, stale counts/status docs, copy-rule gaps, silent-failure checks, one truth gate. Planning only; no app code changed._

**Labels:** **Verified** = checked in the working tree at HEAD `e731ff5`. **PROPOSAL** = recommendation. **UNKNOWN** = not verified. **Decision (2026-12-18):** D8 = option A (promote Tower labels cleanly) — see [07-decisions.md](07-decisions.md).

## 0. Verified drift and leaks

| # | Finding | Evidence | Impact |
|---|---|---|---|
| 1 | The hub renders prototype-labelled controls: `Tower Pull — prototype`, `Practice Tower — solo`, `Tower Pull — async`, `Gravity Tower — prototype` | `src/components/GamesHub.svelte:253-260` (buttons; comment at `:252`), veils at `:261-280`, imports at `:28-30`, open flags at `:87-90`; engines self-describe as prototype (`src/lib/minigames/tower-pull.ts:2`, `gravity-tower.ts:2`); no Tower id is on the roster (`src/lib/minigames/registry.ts:30-41`; `content/games.json` has 11 games) | User-facing build says "prototype"; `src/components/minigames/TowerPullAsync.svelte:360` shows "Prototype storage: this device only" |
| 2 | Root `README.md` says **1,400 cards across seven decks** | `README.md:9`, `README.md:150`; actual 1,820 / 8 decks (`docs/counts-registry.json`) | First doc a visitor reads is wrong |
| 3 | `docs/BLUEPRINT.md` tables say **1,400 (7 decks)** | `docs/BLUEPRINT.md:123` | Design truth doc contradicts registry |
| 4 | `docs/STATUS.md` still says "1,400 cards across 7 decks" / "1,400 cards"; header marker is `status:head=3eec1ba` while HEAD is `e731ff5`; `:52` says Stack "not implemented yet" while `:31` records its implementation at `02eefd9` | `docs/STATUS.md:7`, `:31`, `:52`, `:167`, `:199` | Contradicts its own embedded counts block (1,820/8) |
| 5 | `docs/STATUS.md` prose says art registry "staged 600" beside "Staged art: 800 webp" | `docs/STATUS.md:22-23` | 600 is only what `art.ts` resolves today (plan 02) |
| 6 | `docs/ux-copy-rules.md` does not exist | `ls docs/ux-copy-rules.md` → missing | Dead reference; live rules are `scripts/lint-copy.mjs` + `scripts/lint-decks.mjs` |
| 7 | `docs/improvements-50-20261218.md` #10 says the 6 art-less decks have zero `art_spec` fields | `docs/improvements-50-20261218.md:36-39`; all 1,820 cards have `art_spec` (extreme 620/620, `docs/counts-registry.json` `extremeArtSpec: 620`); the 6 decks (1,000 cards) lack staged frames, and 1,020 cards have none in total (plan 02) | Backlog item is stale; mark superseded by plan 02 |
| 8 | `docs/BLUEPRINT.md` A Life claims trail the shipped content | plan 05 §0; actual 14 ages / 5 stages / 100 events | Design doc misleads A Life work |
| 9 | Older notes mention `npm run bundle`; the script is absent from `package.json` | `rg '"bundle"' package.json` → none | Command lists must use verified scripts only |
| 10 | Silent catches: 104 `catch {` blocks in 36 files under `src/`; no `console.*` calls in `src/` | `rg -o 'catch\s*\{' -g '*.ts' -g '*.svelte' src` (104 matches; 36 files) | Mostly intentional graceful fallback; a few bare no-ops deserve comments or surfacing |
| 11 | `src/App.svelte` is a 1,662-line monolith | `wc -l src/App.svelte`; prior slices in `docs/audits/2026-12-18/A1-APP-SPLIT-SLICE.md`, `A1-APP-SPLIT-SLICE-2.md`, `A2-SETUP-SPLIT-V2.md` | Remaining blocks (night orchestration, games layer, pass-the-phone, naughty wheel) are next split candidates |
| 12 | Cold-load "0 cards" is not reproducible here | `src/components/Setup.svelte:179` falls back to `DECK_META[id]?.cards ?? loaded[id]?.cards.length ?? 0`; `DECK_META` and `DECK_LOADERS` cover all 8 deck ids (`src/lib/game.svelte.ts:49-88`) | Every cold-load deck has a meta count and a loader; keep the probe below as UNKNOWN |

Cold-load probe (UNKNOWN, not reproduced): add a deck id to a vibe's deck list, or a deck file without a `DECK_META`/`DECK_LOADERS` entry, and watch the Setup tile; expected today: the tile disappears or shows 0/0 because the id is not a `DeckId`.

## 1. P0 — Remove or gate prototype labels in the hub (S)

**Options considered (D8 chose A):**
- **A. Promote cleanly (D8 — the call):** keep the Tower surfaces but rename buttons to product names ("Tower Pull", "Practice Tower", "Tower Pull — async", "Gravity Tower") and remove "prototype" / "Prototype storage" strings; add `games.json`/registry entries only when a Tower game meets plan 05's registry rule. Until promoted, do not present them as roster games.
- **B. Hide behind a flag:** keep the test builds behind `import.meta.env.DEV` or a `?tower=1` query flag so the normal hub shows only roster games; journeys reach the surfaces through the flag.
- Smallest-fix note (option A, deletion variant): remove `.tower-launch` (`GamesHub.svelte:255-260`), the four veil blocks (`:261-280`), and the imports (`:28-30`); engines remain reachable via `tests/tower-pull.test.mjs`, `tests/tower-async.test.mjs`, `tests/tower-room-replay.test.mjs`, `tests/gravity-tower.test.mjs`, `tests/tower-solo.journey.mjs`, `tests/tower-async.journey.mjs`, `tests/tower-physics.journey.mjs`, `tests/tower-pull-sim.mjs`.

**Acceptance:** `rg -n -i "prototype" src/components/GamesHub.svelte src/components/minigames/TowerPullAsync.svelte` returns nothing user-visible for A; `rg -n "Tower Pull — prototype|Gravity Tower — prototype|tower-launch" src tests` returns nothing for the deletion variant; `tests/hub-grammar.journey.mjs` and the tower tests above pass; `node scripts/check-svelte.mjs --strict` passes. **Do not** delete the Tower engines or journeys as part of a copy fix.

## 2. P0 — One truth gate for counts and status (S)

The repo already has `scripts/count-registry.mjs` (`npm run counts`, `npm run counts:check`; `docs/counts-registry.json` is generated) and `scripts/check-status.mjs` (reads `status:head=` / `status:counts=` markers and checks head ancestry and counts). **PROPOSAL:** extend those existing checks rather than add a second registry:

1. Make the counts check fail when `README.md`, `docs/BLUEPRINT.md`, or `docs/STATUS.md` current-state sections state card/deck counts that differ from `docs/counts-registry.json`, or require prose counts to be links instead of hand-copied numbers.
2. Extend `check-status.mjs` (or the docs gate) to verify: the `status:head=` marker is an ancestor of `HEAD` (it currently checks `origin/ci/journey-gate`); every relative link in `README.md` and `docs/plans/` resolves; no doc points to a missing file such as `docs/ux-copy-rules.md`.
3. Fix the prose: `README.md:9,150` → 1,820 cards / eight decks; `docs/BLUEPRINT.md:123`; `docs/STATUS.md:7,52,167,199`; distinguish 800 staged from 600 resolvable (plan 02).
4. Add a status note to `docs/improvements-50-20261218.md` #10 marking it superseded by plan 02 (do not rewrite history).

**Acceptance:** `npm run counts` produces no diff; `npm run counts:check` and `node scripts/check-status.mjs` are green; a deliberate count edit in a scratch copy makes the gate fail (prove the gate bites). **Estimate:** 1 day.

## 3. P1 — Copy rules doc or remove the dangling reference (XS)

Write the minimal `docs/ux-copy-rules.md` (voice rails, banned clinical terms, counts/dates-only share rail, no compatibility percentages, pointer to `scripts/lint-copy.mjs` + `scripts/lint-decks.mjs`), or stop referencing it. **PROPOSAL:** write it — plans 03 and 06 both need a single place to point for copy and alt-text rails. **Acceptance:** file exists, is linked from docs that mention it, and has no stale counts.

## 4. P1 — Silent-failure audit (M)

- Measured baseline: 104 `catch {` blocks across 36 files under `src/` (`rg -o 'catch\s*\{' -g '*.ts' -g '*.svelte' src`), with no `console.*` calls in `src/`. Many catches are intentional best-effort (storage in private mode, optional APIs) and some already carry an explanatory comment.
- **PROPOSAL:** classify every catch: (a) intentional best-effort → add a one-line justification comment; (b) failure the user should see → surface a toast/error state; (c) failure that hides data loss (save/restore/room state) → fix or report. Then add a small check (extend lint or a script) that rejects a new `catch {` with an empty body and no comment.
- **Verification:** `npm run check`, `node scripts/check-svelte.mjs --strict`, `npm test`, plus targeted journey tests for any catch changed on a save/restore path. **Estimate:** 1–2 days. **Risk:** over-logging noise; keep the fix to comments plus the few real swallowers.

## 5. P2 — App.svelte split tail and cold-load probe (M / UNKNOWN)

- `src/App.svelte` is 1,662 lines. Prior splits are documented in `docs/audits/2026-12-18/A1-APP-SPLIT-SLICE.md`, `A1-APP-SPLIT-SLICE-2.md`, `A2-SETUP-SPLIT-V2.md`. **PROPOSAL:** after P0/P1, slice the next self-contained block (night orchestration or games layer) with journeys green before and after; do not mix a split with behaviour changes.
- Cold-load "0 cards": **UNKNOWN** — not reproduced on this tree (see §0 row 12 and the probe there). Run the probe before adding a fix; do not add speculative fallback code.

## 6. Sequencing, risks, non-goals

- **Phase 0 (0–2 days):** P0 prototype labels per D8 = A (promote cleanly); P0 truth gate + prose fixes; copy-rules doc.
- **Phase 1 (2–4 days):** silent-failure audit; link/status gate wired into the existing checks; App.svelte slice if capacity allows.
- **Risks:** renaming buttons breaks journeys if selectors change — update tests in the same change; a strict count regex can false-positive on historical sections — scope to current-state sections or allow an explicit exempt marker.
- **Non-goals:** rewriting backlog history; changing Tower game logic; adding a second counts registry; speculative cold-load code.

**Links:** `docs/counts-registry.json` · `docs/STATUS.md` · `docs/BLUEPRINT.md` · `docs/improvements-50-20261218.md` · `docs/audits/2026-12-18/C0-COPY-CUSTOM.md` · `docs/audits/2026-12-18/DOCS0-DOCS.md` · `docs/audits/2026-12-18/Q0-JOURNEY-DEFLAKE.md` · `scripts/count-registry.mjs` · `scripts/check-status.mjs` · `scripts/check-svelte.mjs` · `src/components/GamesHub.svelte` · plans 02, 05, 06
