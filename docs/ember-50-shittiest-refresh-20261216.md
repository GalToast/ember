# Ember — 50 shittiest parts, refresh delta (2026-12-16, gate `221aa30`)

Delta vs `ember-50-shittiest-20261216.md` (pi-0003 @daaf0ae) and ef1b's
v3. Re-measured read-only at gate `221aa30` during the disk freeze
(164–227MB free; git-show/grep reads only, no builds). Ranked by couple
impact × evidence ÷ cost. Done-signal per row. **[corrects]** marks rows
where the earlier lists were wrong or stale.

## Closed since the last list (credit, do not re-list)

Rooms hosted + push plumbing + timeout cure (`edacfbd`/`3cc29e7`/`0f5c695`)
· D2 framing+cap (`f4d1cfa`) · night-arc A (`221aa30`, cherry-picked) ·
Tower Pull engine+UI prototypes (`0045d48`/`8eab556`) · corpus parity +
disk preflight guards · watchdog live-drill · prompt-gen (`edde4c7`) ·
counts drift gate + STATUS truth guard · diag routing across lib layers
(`bec7924` repaired `08d2dfb`, `798a07c`, `2f61120`, `6f519a2`) ·
wheel landscape fix (`08711a9`, branch so named — landed) · S23 proof
session done (ef1b #8895) · MaxQ bench verified 2.7×/2.4× (S2 #8885).

## Tier A — couples feel these

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 1 | 405/600 extreme cards glyph-only | registry 195 staged (re-counted today) | Staging waves to 600 w/ receipts (queue gen landed) |
| 2 | Push subscribe still stalls on S21/Chrome class devices | subscribe() never resolves post-permission (#8879); timeout guard landed — device re-proof pending | One-tap `TimeoutError` named OR subscription persisted, on video/frame |
| 3 | **[corrects]** Type baseline is 0/0 on gate — but 12–15 warnings ride ungated | baselines `{}` today; svelte-check 0 errors, warnings per branch measurements | Warnings at 0 via `fix/warnings-judgment` + typezero branches (both merge-clean) |
| 4 | Wheel Done orphan + dock Wishes clip (device-proven) | S23 frames #8895 | Done-grouping branch (`fix/wheel-done-orphan`) + dock recheck on UXv2 build |
| 5 | Splash-before-resume on mid-night reload | W1 #1 carried | Boot-to-setup when resumable; journey pin |
| 6 | **[Fred]** D1 category axis — branch inert 0/1800 | disposition recorded (#8863); adaptive outcome weighting is live mechanism | Fred rules axis-or-retire; sequencer deletes branch |
| 7 | Phase-2 feedstock: 305/405 unstaged lack prompts | wave-1 audit: 100/405 covered (#8911) | gen-art-prompts queue runs for remaining 305 |

## Tier B — content/art engine

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 8 | Wave-1 renders not yet queued (17/100 drafts carry coordinate debris) | prompt-gen receipt #8846 | GPU lane renders wave-1; debris cleaned in polish pass |
| 9 | 9 pseudo-text frames undated | bad-8 recovered #8822; redraw queue open | Redrawn+eye-passed or formally EXCLUDEd |
| 10 | CLIP grader measured negative (AUC≈0.5) | #8865 | VLM-judge shape decided (park-gated on pullback) or manual-eye formalized |
| 11 | Non-extreme art_spec gap (1,200 cards) | art_spec extreme-only | Schema or written text-only closure |
| 12 | Glyph-stage grade still owed | 405 art-less majority visual | Device grade receipt + collapse/keep decision |
| 13 | Template fatigue (424 shared 5-grams) | deck-text-quality ceiling | Top-10 rewritten; ceiling ratchets down |
| 14 | 383 soften-less cards | audit F5 | Authored by traffic; lint ratchet |
| 15 | Extreme register imbalance (dare 379/truth 12) | audit F7 | Balance pass receipted |
| 16 | Anima lettering rule rests on one pack | W3 #5 | One control arm before generalizing |

## Tier C — multiplayer depth

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 17 | No presence signal | Rooms design note | Here/away, pressure-free, both-phone proof |
| 18 | Realtime undecided | OPEN-DECISIONS #2 | **[Fred]** A/B recorded + built or scoped out |
| 19 | A Life numbers undecided | OPEN-DECISIONS #3 | **[Fred]** A/B recorded; surface matches |
| 20 | Room picker grammar | round-2 #7 | One question/one grid + frame |
| 21 | Store-down honesty partial | UX50 #25 | Store-down journey/frame |
| 22 | Server abuse posture (CORS *, code policy) | rooms.mjs reads; rate limit + TTL sweep landed `fa9f17f` | Ops note current; limits reviewed |
| 23 | Backup schedule exists — 7-day streak unproven | watchdog drill #8824; backup registered | 7-day streak receipt |

## Tier D — machinery

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 24 | Disk at 164–227MB free — ENOSPC corrupting lanes NOW | #8927/#8935; freeze discipline | Above 8.59GB floor sustained; writer of the 3.4GB delta named |
| 25 | 47 unmerged branches; 14 of mine merge-clean, 1 needs regen (counts) | merge-tree re-run today | Queue landed or deleted per branch; counts regenerated last |
| 26 | Coverage floor not in CI (branch ready, merge-clean) | baseline 83.1% | Both workflows run it |
| 27 | Harness result lines diverge (branch ready, merge-clean) | three formats measured | One contract landed |
| 28 | Trust gate unpinned until branch lands (branch ready) | #45 remainder | Pin on gate |
| 29 | Audio/haptics zero-ref until branch lands (branch ready) | grep 0 refs confirmed | Suites on gate |
| 30 | Source-text suite migrations partial (frame branch ready) | X3 | Behavior pins on gate; vacuous ones labeled |
| 31 | games-frame-audit harness was broken — repaired on branch, unlanded | reproduced + fixed 2026-12-16 | Repair branch landed; audit in battery or scheduled |
| 32 | Chunk budgets cap-not-target (ratchet branch ready) | measured vs caps today | Ratchet landed; CSS budget live |
| 33 | CI/deploy hand-mirrored workflows | ci.yml header | Composite actions |
| 34 | Catches: 79 sites, true bare remainder ≈8 (branch ready) | census #8873, re-counted today (79 total) | b4-component + b4-net landed; remainder commented |
| 35 | Worker mortality ~1/3 terminal (route deaths, tail -f stalls) | X/Y rounds this week | Preflight smoke mandatory; no tail -f job polls in prompts |
| 36 | Preview-port collisions (trust gate exists; gated runner hardening branch ready) | Y3 | Sweep runner landed |

## Tier E — UX debt with receipts

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 37 | Setup cluster (Start reason, consent, precedence, heat-edge delta, deckline truncate, 320×568) | UX50 #3–#10; smallview pins landed | Journey asserts @1.3 + 320×568 |
| 38 | In-night cluster (swipe teach, soften hint, diagonal scroll-vs-swipe, badge announce, reduced-motion) | UX50 #14/#17/#18/#20/#22; reduced-motion census covered-by-design (#8936) | Asserts added; diagonal matrix recorded |
| 39 | Browse: retire undo absent, depth sliver, capability inventory | round-2 #10/#11, UX50 #24 | Undo parity + inventory receipt |
| 40 | Composition voids (Life/Shoot/Custom/wheel) | round-2 #4 | Per-screen stack budgets + frames |
| 41 | Orphaned wrap controls (wheel Done fixed on branch; browse Next, custom Topic remain) | device #8895 + round-2 #5 | Wrap-balance asserts per screen |
| 42 | Disabled states lack reason lines | round-2 #9 | Reason pattern everywhere |
| 43 | Empty states uninventoried | UX50 #32 measure-first | Screenshot/assert per empty surface |
| 44 | Design tokens: 36 hexes, 20+ font sizes, 39 shadows, dim contrast unmeasured | UX50 #33–#37 | Grep counts re-measured lower; WCAG published |
| 45 | Loading-state coherence (no skeletons) | UX50 #41 | Slow-3G pass evidence |

## Tier F — strategy/product (Fred-gated, consolidated)

| # | Shit | Evidence | Done signal |
|---|---|---|---|
| 46 | Editor-only art routing unratified | evidence complete Dec-13; D2 proposal unopposed | **[Fred]** ruling recorded; losing route spend stops |
| 47 | Civitai token absent | file check today: no token | Token dropped; LoRA queue unblocks |
| 48 | Preference learning unbuilt (audio-first first per D5) | v3 #45/#46 | **[Fred]** build order by vote |
| 49 | TurboTime/H3-stills deferred levers | measured closures stand | One pre-registered test or formal park |
| 50 | Distribution beyond PWA unmeasured (install conversion) | Privacy shows state; no persistence read | Local-only install persistence + read (privacy-safe) |

## Method

Read-only at gate `221aa30` during disk freeze: git-show/grep counts
(catches 79, categories 0, outcomesTop wired, push timeout naming live),
merge-tree sweep of my 14 queued branches (13 clean, counts needs regen),
board #8872–#8938, disk 164MB at audit. No builds, no worktree writes
beyond this doc. Where v3/shittiest-20261216 rows were stale, corrected
in place above.
