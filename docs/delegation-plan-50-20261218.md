# Delegation plan — 50 Ember improvements (2026-12-18)

Companion to `docs/improvements-50-20261218.md`. Goal: move all 50 items with the fewest merge
conflicts and the highest share of agent-doable work, without 50 parallel workers fighting over the
same files or free-lane quotas.

## Principles (learned from this repo's 2026-12-17/18 runs)

1. **Workers are good at bounded, 1–2 file slices with a stated verification command.** They stall,
   loop, or produce uncompilable code on multi-file "build the whole feature" prompts (Stack UI,
   docs sweep). Keep tickets ≤ ~3 files and ≤ ~15 min of agent work; split L items into serial tickets.
2. **Hot files are single-writer per wave.** `src/App.svelte`, `src/components/Setup.svelte`,
   `src/app.css`, `src/lib/closer.ts`, `content/games.json`, `docs/STATUS.md`, `docs/counts-registry.json`
   are merge magnets. Serialize them: one lane/wave owns each; everyone else lists them under
   **DO NOT EDIT**.
3. **Guardrails before features.** Land lint/contract tests (#13/#22/#23) before touching UI so new code
   is checked automatically; land the test runner/cleanup scripts (#44/#46/#48/#49) before fanning out.
4. **Extract before parallel polish.** Shared minigame CSS (#12) must land before minigame polish
   tickets; App split (#17/#21) before broad UI/App-touching tickets; rooms reset protocol (#1) before
   rooms UX polish.
5. **Batch tiny fixes** into one ticket per theme (6 dev-ex fixes = 1 worker, 4 guardrail tests = 1
   worker) to avoid worker boot overhead, lane cooldowns, and review churn.
6. **Every ticket ships a branch, not a push.** Main lane reviews diffstat (reject EOL-only churn/root
   reports), reruns gates, merges into the landing worktree, and batches 3–5 tickets per release
   (deploy is 7–12 min per FF).
7. **Lanes:** free router lanes for S tickets — `openrouter/nvidia/nemotron-3.5-super-vl:free`
   (daily quota reset 00:00Z), `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`,
   `nvidia/thinkingmachines/inkling-2-mini`. DeepAI = short tasks only (dies ~10 min); never long
   tickets. Concurrency cap 3–4 workers to avoid key cooldowns. Long/risky refactors (#17) = main lane
   or a multi-turn follow-up worker on one lane.
8. **Owner/device queue** is not delegated to agents: #3 prompt-game product choice, #8 first-night
   taste sign-off, #9 active #368 lane, #10 art budget for 6 decks, #29 S23 screen-reader/font-scale
   pass, #34 limits-first decision.

## Ticket map (all 50 items covered)

| Ticket | Items | Scope / files | Depends | Lane | Effort |
|---|---|---|---|---|---|
| **D0 — DevEx scripts** | #44, #46, #48, #49, #50, #45 | `scripts/*` (journey runner, disk preflight, worktree prune, worker-hygiene check, roster refresh, release-notes generator), `package.json` | none | worker | S |
| **G0 — Guardrail tests** | #13, #22, #23, #30, #43 | new tests (`text-floor`, raw-colour lint, registry completeness, live-region check), `scripts/check-*`, CI doc-drift report | none | worker | S |
| **P0 — PWA & perf baseline** | #24, #26, #27, #28 | `vite.config.ts`/build budget script, `public/manifest.webmanifest`, `public/sw.js` + offline test, Lighthouse receipt | none | worker | S |
| **C0 — Copy lint + custom deck** | #35, #36 | copy-lint test/script, `CustomDeck.svelte` polish + example/export | none | worker | S |
| **Docs0 — Docs consolidation** | #47 (+#45 in-app stanza after A1) | move dated `docs/*.md` → `docs/audits/`, index; one current STATUS | after W0 reports written | worker | M |
| **Q0 — Journey deflake** | #41 | replace fixed sleeps in 9 journey files, split slow shard, remove retry-once dependency in deploy.yml | after D0 runner | worker | M |
| **M1 — Minigame CSS extraction** | #12, #14 | shared minigame stylesheet + motion tokens/reduce test; touches all 7 minigames (single writer!) | none | worker | M |
| **M2 — Stack + awards tests** | #2, #11 | Stack test-clock win journey; enforce `AWARDS_CAP`, lock award copy, unit+journey | after M1 | worker | S/M |
| **M3 — Minigame polish** | #5, #6 | Stack feel polish + once-per-game coach line (minigame intros) | after M2 | worker | S |
| **M4 — Minigame audits** | #15, #31, #32 | landscape/320×568 audit receipts; keyboard/focus journey; flash/motion safety numbers | after M1 | worker | M |
| **M5 — Prompt games** | #3 | spec + implement/retire one of the 4 remaining prompt games | **owner answer** (#3) | design worker → MINI lane | L |
| **R1 — Room privacy UI + ops** | #37, #39 | export/delete buttons + confirm + journey; room-store prune test + ops runbook | none | worker | S |
| **R2 — In-room reset protocol** | #1 | `server/rooms.mjs`, `src/lib/net/games/*`, `*Room.svelte`, net tests: `reset` event → Again restarts same room | R1 optional | worker (one lane, serial) | M |
| **R3 — Two-phone browser journey** | #4 | new Playwright two-page room journey | after R2 | worker | M |
| **R4 — Room UX** | #7 | reconnect/expiry copy + focus resync + presence in room list + journey | after R3 | worker | M |
| **R5 — Push notifications** | #38 | finish opt-in "your move" notifications (VAPID hooks exist) or delete stub + docs | after R4 | worker | M |
| **A1 — App split + error boundary** | #17, #21 | `App.svelte` → routing/night/demo/cardzone modules; app error boundary + recovery screen | none (**hot file, single writer**) | **main lane** | L |
| **A2 — Setup split** | #18 | extract Setup sections/data | after A1 | main lane/worker | M |
| **A3 — Reducer move** | #19 (#343) | move card/private/handoff mutations into reducer | after A1 | worker follow-up | M |
| **A4 — Schema versioning** | #20 | persisted-state `version` + migration tests | after A3 | worker | M |
| **PRIV0 — Privacy center** | #40 | privacy center screen listing local/server storage, clear-all/export + journey | after A1 | worker | M |
| **PERF0 — Image loading** | #25 | lazy decode/sized variants/first-card paint measurement | after P0 | worker | M |
| **CONTENT0 — A Life depth** | #33 | grow events 60→100+ with stage texture, tone/dup lints | none | worker (writing) | M |
| **UI1 — Icon/haptic sweep** | #16 | aria-hidden decoratives, labeled icon buttons, one haptic vocabulary | after M1+A1 | worker | S |
| **UI2 — First-night flow** | #8 | curated first-night path (one gentle card + easy minigame + recap) | after A1, **owner taste OK** | worker spec → impl | M |
| **QA2 — Visual regression** | #42 | Playwright screenshot snapshots for ~12 key frames | after UI waves settle | worker | M |
| **IDENT0 — Art-less deck identity** | #10 | typographic/art direction for 6 decks (1,000 cards); art commission or intentional fallback identity | **owner/art decision** | design worker + art lane | L |
| **CARD4 — Card face v4** | #9 | continue active #368 lane; do not duplicate | existing lane | existing | L |
| **OWNER/DEVICE queue** | #29, #34, plus decisions for #3, #8, #10 | S23 VoiceOver/TalkBack + font_scale 1.3 pass; limits-first go/no-go; prompt-game choice; first-night sign-off; art budget | — | **owner** | — |

Items not listed separately are folded into the ticket rows above; all numbers 1–50 appear at least
once: 1:R2 · 2:M2 · 3:M5 · 4:R3 · 5:M3 · 6:M3 · 7:R4 · 8:UI2 · 9:CARD4 · 10:IDENT0 · 11:M2 ·
12:M1 · 13:G0 · 14:M1 · 15:M4 · 16:UI1 · 17:A1 · 18:A2 · 19:A3 · 20:A4 · 21:A1 · 22:G0 · 23:G0 ·
24:P0 · 25:PERF0 · 26:P0 · 27:P0 · 28:P0 · 29:owner · 30:G0 · 31:M4 · 32:M4 · 33:CONTENT0 ·
34:owner · 35:C0 · 36:C0 · 37:R1 · 38:R5 · 39:R1 · 40:PRIV0 · 41:Q0 · 42:QA2 · 43:G0 · 44:D0 ·
45:D0 · 46:D0 · 47:Docs0 · 48:D0 · 49:D0 · 50:D0.

## Waves & parallelism

**Wave 0 — Foundations (launch 4 workers immediately; disjoint files)**
- Parallel: `D0` (scripts only), `G0` (tests/scripts only), `P0` (public/vite/scripts), `C0`
  (CustomDeck + lint script).
- Main lane meanwhile: release 7 already live; post one concise owner-decision brief (items #3/#8/#10/
  #29/#34) on the switchboard and start `A1` (App split) only after Wave 0 merges, so the hot file is
  not touched while workers write tests against current App.
- Review + merge all four → **Release 8** (`gate → master` FF, watch deploy, live hash).

**Wave 1 — Parallel product seams (3–4 workers; disjoint file ownership)**
- Lane MINI: `M1 → M2 → M3 → M4` (serial within lane; minigame files single writer).
- Lane ROOMS: `R1 → R2 → R3 → R4 → R5` (serial; server/net/rooms).
- Lane CONTENT: `CONTENT0` (#33 A Life) — parallel, isolated `life.ts`/content/docs.
- Lane DOCS/QA: `Docs0` (#47) then `Q0` (#41) — docs + journey files.
- Main lane: start `A1` (#17+#21) once Wave 0 is merged; after A1: `A2`, `A3`, `A4`, then `PRIV0`,
  `UI1`, `UI2`, `PERF0` in order (each release batch includes finished worker tickets).

**Wave 2 — Polish, snapshots, identity**
- `M5` after owner answer; `QA2` visual snapshots once the UI seams are quiet; `IDENT0` after owner/art
  decision; `#9` continues in its own lane; `#8` after owner sign-off; `#14` tokens land with M1.
- Device/SR pass (#29) and limits-first (#34) close on owner schedule.

## Ticket contract (prompt template for every worker)

- Dedicated worktree `C:/tmp/ember-<ticket>-wt`, branch `t/<ticket>-20261218` from
  `origin/ci/journey-gate`, `node_modules` symlink, **do not push, do not touch other worktrees**.
- Files allowed: explicit list. Files forbidden: everything else, explicitly `src/App.svelte`,
  `src/components/Setup.svelte`, `src/app.css`, `src/lib/closer.ts`, `content/games.json`,
  `docs/STATUS.md`, `docs/counts-registry.json`, repo root `*.md` unless the ticket owns them.
- Deliverable: code changes + tests + `docs/audits/<date>/<TICKET>.md` (what changed, exact commands &
  measured output, residual risk); one LF-normalized commit (no whole-file CRLF churn; `git diff --stat`
  must show semantic lines only).
- Verification commands are stated in the ticket (must all pass before GOAL: MET):
  e.g. `node tests/<name>.test.mjs`, `node scripts/check-types.mjs`,
  `node scripts/check-svelte.mjs --strict` when `.svelte` touched, `node node_modules/vite/bin/vite.js build`.
- Stop rule: if blocked > 2 attempts on the same error, commit WIP + write the blocker in the report and
  end; main lane salvages (`git diff` + partial artifacts). No idle polling loops.
- Completion: workers end with `GOAL: MET` / `GOAL: NOT MET` + evidence.

## Review / merge rail (main lane)

1. Fetch every worker branch; inspect `git show --stat` (reject EOL-only churn, root reports, forbidden
   files). For `.svelte` edits, compile-check with `svelte/compiler` before trusting svelte-check.
2. Merge tickets into one landing worktree `land/wave-<n>` (new worktree per wave, not shared with
   active workers), run the full gate locally: `check-types`, `check-svelte --strict`, `lint`,
   `counts:check`, `npm test`, affected journeys with a fresh preview, `vite build`.
3. Push `ci/journey-gate` → FF `master`; post release claim + watcher job; verify live bundle hash in
   `release-done-check`-style script; post verdict + lift hold. Batch 3–5 tickets per release.
4. Update `docs/STATUS.md` markers / `docs/counts-registry.json` only in the landing branch when tests
   or art counts change (art staging moves the webp count; refresh at release time).

## Capacity & schedule estimate

| wave | workers | tickets | agent time | release |
|---|---|---|---|---|
| W0 | 4 parallel | D0, G0, P0, C0 | ~1–2 h wall in this harness (short tickets) | Release 8 |
| W1 | 3–4 parallel + main-lane A1 | MINI M1–M4, ROOMS R1–R3, CONTENT0, Docs0, Q0 | ~2–3 h | Release 9–10 |
| W1b | main lane + 2 workers | A2–A4, PRIV0, PERF0, UI1, ROOMS R4–R5 | ~2 h | Release 11 |
| W2 | owner-gated + workers | M5, UI2, QA2, IDENT0, #29, #34, #9 | ongoing | Release 12+ |

## Owner decisions to request now (one switchboard message, no blocker for W0)

1. **#3 prompt games** — for each of `hold-thought`, `compliment-rally`, `one-thing`, `anchor`: convert
   to a minigame, retire, or keep as timed prompt? (affects M5)
2. **#10 art-less decks** — commission art specs for the 6 decks, or approve a deliberate typographic
   no-art face? (affects IDENT0)
3. **#34 limits-first** — fund a first slice of content-tags/limits-first, or archive the proposal?
4. **#29 device pass** — schedule S23 session for VoiceOver/TalkBack + font_scale 1.3 across 7 minigames
   + rooms.
5. **#8 first-night flow** — approve the concept before UI2 spec.
