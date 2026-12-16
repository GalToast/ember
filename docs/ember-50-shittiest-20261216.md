# Ember — the 50 shittiest parts (2026-12-16, gate `08d2dfb`)

Delta audit vs ef1b's v3 (`docs/ember-top50-v3-20261216.md` + workers
W1–W4 in `/c/tmp/improve50-W*.md`), re-verified against the current tree
after the sequencer FF batch (`9186e05`…`a54378e`) and the lib-catches
repair (`08d2dfb`). Ranked by couple impact × evidence ÷ cost. Every row
carries a done-signal. Where v3 and the tree disagree, the tree won —
corrections are marked **[corrects v3]**.

**Landed since v3 was written (do not re-list):** vapid deploy forward,
recap-share, room-store-backup, staging-queue, safeword-focus,
fontscale-cardfix, adaptive dealing steps 1–2 (`3ac270e`/`c15823f` —
per-card *outcome* weighting, a different mechanism than D1 category
weighting), corpus-parity + disk preflight guards, lib-catches routing
(`bec7924`, syntax repaired `08d2dfb`), APK cleartext device proof
(S21, #8741). Live still serves `DY-FC0pH`; deploy `49686916615` on
`08d2dfb` was running at last read.

**[corrects v3 #19]** the type baseline is **18 errors / 8 files**, not
0/0 — `npm run check:svelte` advisory reads 18 today and
`scripts/svelte-check-baseline.json` carries them (game 6, Setup, Card,
Browse, Celebration…). Either a regression re-baselined upward or the
zero was never regenerated into the gate files. It is item 3 below.

---

## Tier A — couples feel these tonight

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 1 | 405/600 extreme cards still glyph-only | registry 195 staged; b14–b17 unpicked | Registry staged ≥600 via receipt-driven waves (staging-queue generator now on gate) |
| 2 | Web Push still dormant in prod | keys minted (#8710); deploy forward landed; server env + repo var unset; live chunk has no toggle | Toggle renders live; real ping lands on a phone |
| 3 | **[corrects v3]** Type baseline silently back at 18 | check:svelte advisory 18/0 across 8 files; baseline JSON carries them | Baseline regenerated to 0/0 with the 18 fixed in code, or a receipt naming who re-baselined and why |
| 4 | S23 proof deficit: font-scale recheck + landscape never captured on current build | lockscreen-deferred (#8709); smallview pins are headless-only | One finger session's frame set filed (splash→setup→play→hub→wheel→landscape @1.3) |
| 5 | S23 left restore-neutral (proof-night state) | v3 #3 carried; device contended every read since | End/reset receipt with a clean-state frame |
| 6 | Mid-first-night reload lands on splash, not resume | W1 #1 (round4:28) | Boot-to-setup when `loadNight()` resumable; journey pin |
| 7 | Wheel labels collide into nonsense at phone width | round-2 #1 P1, still open | 390px frame legible; geometry assert in journey |
| 8 | Hub rooms section eats the first screen at 1.3 | round-2 #22 P1 | Games reachable without scroll at 1.3 (frame) |
| 9 | Glyph stage never design-graded (majority visual) | 405 art-less cards | Grade receipt decisions implemented (collapse/recenter/size) |
| 10 | P3 safeword-RED test state lingers on device | v3 #3 | Device state neutral receipt |
| 11 | D1 weighting branch inert — 0/1800 cards have `category` | gate recount 0; adaptive dealing (landed) is per-card outcomes, not categories | **[Fred]** axis mapping lands it live, or branch deleted with reason recorded |
| 12 | D2 award copy + cadence cap still Fred's two lines | reducer comment: cap unenforced by design | **[Fred]** copy + cap constant + journey assert |

## Tier B — content engine stalls

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 13 | Prompt packs not prebuilt for all 405 unstaged | staging-queue generator landed; prompts still per-batch in /c/tmp | Pack covers 100% of queue; GPU never waits on prompts |
| 14 | Batch builder still not repo-resident (seed-art guard is partial) | OUT_CARDS overwrote twice historically; guard landed in seed-art only | One `scripts/` builder, basename assert, test |
| 15 | 9 pseudo-text frames undated (EXI-046, EXJ-015/023/027/030/037, EXK-009, EXK-013, EXJ-031) | v3 #21 | Redrawn+eye-passed or formally EXCLUDEd, registry updated |
| 16 | Level-7 art poverty at edge 8 | awake-pool coverage minority | Edge-8 coverage number published in STATUS and rising |
| 17 | Non-extreme art_spec gap (1,200 cards spec-less) | grep: art_spec extreme-only | Schema extension or written text-only closure; lint agrees |
| 18 | Template fatigue 424 shared 5-grams post-rewrite | deck-text-quality ceiling | Top-10 clusters rewritten; ceiling ratcheted down by measurement |
| 19 | 383 cards lack `soften` (mindfuck 98, closer 56) | audit F5 | Authored for highest-traffic decks; lint ceiling ratchets |
| 20 | Extreme register imbalance (dare 379 / truth 12 / topic 1) | audit F7 | Writer balance pass receipted |
| 21 | 3 decks blurb-less (inferno/extreme/mindfuck) | deck JSON keys | Blurbs shipped with grader eye |
| 22 | Anima lettering-leak rule rests on one pack (160 renders) | W3 #5 | One control arm graded before generalizing |
| 23 | Gauntlet blind matrix unscored (X/Y/Z/W/V) | v2 #34 carried | Grades recorded; Fred/grader final |

## Tier C — multiplayer is half-built

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 24 | No presence signal (by design note, unbuilt) | Rooms.svelte header: deliberately none | Here/away from store timestamps, pressure-free copy, both-phone proof |
| 25 | Realtime rounds undecided (Cascade/Pulse single-device) | OPEN-DECISIONS #2 | **[Fred]** A/B recorded; semantics built or scoped out in writing |
| 26 | A Life numbers undecided | OPEN-DECISIONS #3 | **[Fred]** A/B recorded; surface matches end-to-end |
| 27 | Room picker grammar (mid-flow, mixed grids) | round-2 #7 / v3 #34 | One question, one grid; frame + tap counts |
| 28 | Store-down honesty incomplete | UX50 #25; lastError surfaces partial | Store-down frame/journey; no silent loopback success |
| 29 | Server abuse posture: CORS `*`, no rate limit, TTL access-only prune, 4-char codes | server/rooms.mjs reads | Ops note + limits + boot sweep; funnel-facing posture written down |
| 30 | Room-store backups still not scheduled (script landed, cron not) | branch landed `3525e1e`; no schedule receipt | Scheduled job + one restore drill receipt |

## Tier D — machinery that lets shit ship

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 31 | 36 unmerged branches; 6 blob-identical delete-only; 8 conflicting | branch audit #8729, refreshed today | Queue explainable in one screen; identical set deleted |
| 32 | Coverage floor not in CI (branch `ci/coverage-floor` ready) | baseline 83.1%; no workflow step on gate | Both workflows fail on regression |
| 33 | Harness result lines diverge (branch `refactor/harness-uniform` ready) | three formats measured | One contract; board greps preserved |
| 34 | Zero-ref modules: audio/haptics suites branch-ready; ~25 more dark | grep 0 refs (audio family now covered by branch) | Per-module suites seeded by coverage dark list |
| 35 | Source-text tests: 14 suites read src as text (frame-contract migrating on branch) | W4 list | Highest-risk migrated w/ red-green proof (X3 pattern) |
| 36 | games-frame-audit harness broken pre-existing (times out at name-a on gate) | reproduced on stash baseline 2026-12-16 | Audit runs green end-to-end; geometry asserts exercised |
| 37 | CI/deploy workflow drift (hand-mirrored jobs) | ci.yml header admits it | Composite actions for shared steps |
| 38 | Chunk budgets are caps not targets; no CSS/asset budgets | 152K/1.33M/590K measured vs 200K/2.1M/700K caps | Ratcheted to measured+5%; CSS budget added |
| 39 | Rooms CI startup latency unmeasured (30s probe burn invisible) | ci.yml probe loop | Timing in CI log; <5s readiness assert |
| 40 | Preview-port collisions keep burning lanes (trust gate landed, unpinned until trust-pin branch) | 3 collisions this week | Pin landed; port constants centralized |
| 41 | Unit orphan guard flags other lanes' suites in-tree (4 today) | `--check` output 2026-12-16 | Registration lands with each branch; guard green on gate |
| 42 | Receipt SLA is discipline, not tooling | W2 #12 | Post-landing checklist in runner summary |
| 43 | Worker mortality: ~1 in 3 dispatches dies terminal (route/tail -f stalls) | X2/X3 this week + W-wave history | Preflight smoke mandatory; tail -f job-log polls banned in prompts |
| 44 | Junction hygiene: 36/67 worktrees carry junctions; wtguard landed, discipline not | #8709 receipt | Per-worktree npm ci default documented + linted |

## Tier E — UX debt with receipts

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 45 | Setup cluster: silent Start reason, consent copy, vibe/Advanced precedence, heat-edge delta wording, deck-summary truncation | UX50 #3–#8, #10 | Journey asserts @1.3 + 320×568 (smallview pins landed `067f852`) |
| 46 | In-night cluster: swipe teaching, soften hint, diagonal scroll-vs-swipe, badge announcement, reduced-motion deal/fly | UX50 #14/#17/#18/#20/#22 | Asserts added; diagonal matrix recorded |
| 47 | Browse retire has no undo (play screen has 6s undo) | round-2 #11 P1 | Undo parity + journey |
| 48 | Composition voids (Life deal, Shoot middle, Custom bottom, wheel top) | round-2 #4 | Per-screen stack centering w/ min-height budget; frames |
| 49 | Disabled states read broken (no reason lines outside Start) | round-2 #9 | Reason line pattern everywhere; journey spot-pins |
| 50 | No build identity on any surface | round-2 #20; `.build-info.json` exists, unused in UI | Version string on Privacy diagnostics; user can quote their build |

## Fred-gated (decisions, not engineering)

D2 copy+cap (#12) · D1 axis (#11) · editor-only routing (v3 #26,
unopposed, needs concurrence) · Civitai token · realtime A/B (#25) ·
A Life A/B (#26) · disk/model placement incl. FATE bench pick
(#8720/#8722, inventory classified — delete word is Fred/GPU lane's) ·
debug-APK data-wipe call for the S23 session (#4).

## Method

Gate `08d2dfb` reads (baselines, counts, catches 77/34, categories 0,
branch merge-trees), ef1b v3 + W1–W4 memos re-verified row by row
(stale rows corrected, not repeated), board #8704–#8741, FATE bench
artifacts, disk 5.7GB free at audit time (floor failing again).
