# Ember roadmap — 2026-12-16 (gate `0ecf856`)

**What this is:** the single sequence the lanes converge on. It replaces
four parallel lists (top50-v2, the 26270 improvements doc, UX50, and
`ember-next-50-milestones-20261215.md`) with phases ordered by dependency:
land what exists → activate what is dormant → feed the content engine →
deepen multiplayer → harden the machinery → burn down evidenced UX debt.
ef1b's v3 sweep (`docs/ember-top50-v3-20261216.md`, in flight #8723) is the
inventory this roadmap sequences; where they disagree, the fresher
measurement wins and the loser is edited, not argued with.

**How to read it:** each item has an owner lane, its dependency, and a
done-signal (an artifact, a count, a test, or a device frame). `[Fred]`
marks items blocked on a ruling only Fred can make — those are listed once
in the decision register at the end, not repeated per phase.

**Measured state at writing:** gate+master `0ecf856`; live
`index-DY-FC0pH.js` (deploy in flight for `0ecf856`); 1,800 cards;
1,500/1,500 adult cards tagged; 195/600 extreme art staged; 38 unmerged
remote branches; C: 8.2GB free (floor 8.59GB — the gate correctly fails);
unit coverage floor 83.1% measured locally, not yet in CI.

---

## Phase 0 — Land and prune (sequencer; days, not weeks)

Goal: gate = exactly the code the lanes believe is on gate. Nothing new
starts until the queue is honest.

| # | Item | Owner | Done signal |
|---|---|---|---|
| 0.1 | Land the merge-clean queue: `ci/coverage-floor`, `fix/b4-audio-catches2`, `fix/b4-component-catches`, `fix/b4-lib-catches`†, `fix/b4-net-catches`†, `fix/counts-net-journeys`, `fontscale-cardfix`, `fontscale13-pin`, `recap-share`, `room-store-backup`, `safeword-focus`, `staging-queue`, `t50/coachmark`, `t50/resume-start`, `t50/swipe-tip`, `tags-slowburn-union`, `uiux-cardscroll2`, `uiux-setupresume`, `vapid-deploy-env`, `test/journey-trust-pin`, `docs/next50-milestones` († b4-lib/net need dedupe against landed `01ecfc5` on rebase — merge-tree now conflicts) | sequencer | Each on gate with its receipts; branch deleted |
| 0.2 | Resolve or retire the conflicting set: `feat/d1-weighting` (runner line — trivial), `uiux-app22-pauserecap` (Setup.svelte, rebase over chips-in-disclosure), `card-fit-seam` (gate evolved `card-fit.ts`), `coverage-baseline` (3 files drifted), `fix/fanout2-tests`, `uiux-card-art` (port-or-delete call: gate carries treatment + layout fixes; 5/7 files differ), `tags-slowburn-curious` (superseded by union branch) | sequencer + owners | Each branch landed or deleted with the reason in its deletion note |
| 0.3 | Delete the blob-identical set: `apk-automation`, `t50/guards`, `tags-afterdark`, `tags-curious`, `tags-inferno`, `tags-mindfuck`, `uiux-install-card` (empty diff), `uiux-cardscroll` (subset of cardscroll2) | sequencer | `git branch -r --no-merged` lists only intentionally-live work |
| 0.4 | Restore disk above 8.59GB and hold it (wtguard landed `893853c`; per-lane prune receipts) | all lanes | `node scripts/disk-floor.mjs` exits 0 |
| 0.5 | Refresh `docs/STATUS.md` State-now to current gate (currently describes `3a3c8ea` / 1,100 tags) | pi-main | STATUS hashes/counts match a fresh read |
| 0.6 | Land the counts `netJourney` field (branch-ready in 0.1) so the registry stops understating journey files | pi-0003 | Registry journey accounting = 50 files, drift gate green |

**Exit criterion:** unmerged-branch count is explainable in one screen;
`npm test` + journeys green on gate; disk floor green.

## Phase 1 — Activate what is built but dormant

Goal: every landed feature is actually reachable in production. Depends on
Phase 0 landing `vapid-deploy-env` + `room-store-backup`.

| # | Item | Owner | Depends | Done signal |
|---|---|---|---|---|
| 1.1 | Web Push live: set repo var `VITE_VAPID_PUBLIC` (public half of ef1b's minted pair, #8710), source private half into the store host env, deploy | hosting/support + Fred (var set) | 0.1 | Toggle renders on live; a real your-move ping lands on a phone; unsubscribe + 410-prune exercised |
| 1.2 | Room-store ops live: scheduled daily backup on the home host + one restore drill; boot TTL sweep verified (rooms older than TTL vanish without restart) | pi-main/hosting | 0.1 | Snapshot + restore-drill receipt; expired room gone after sweep |
| 1.3 | APK cleartext device proof on the S21 spare (pivot agreed #8736; support's lantest APK already there, `install -r` clean) | support | 8bb991a (landed) | Two-phone join/pull works in the sideload APK against LAN/funnel; frame filed |
| 1.4 | Live-hash standing duty: re-verify served bundle after the `0ecf856` deploy flips (support owns per #8736) | support | deploy | Board receipt naming the new live hash + rooms URL present |
| 1.5 | FATE verdict: S2 bench on the OLMoE vehicle (arms produced artifacts; arm-3 context overflow is a bench-rig fix, not a result) against pre-registered baselines (28.99 t/s @32K stock, 17.41 @393K) | pi-main | Fred sequence pick #8706 | PASS/PARTIAL/FAIL receipt with raw logs; if PASS, FATE becomes the speed roadmap's Phase-2 accelerator |

**Exit criterion:** a couple can complete an async two-phone night
end-to-end (invite → ping → move → resume) on production builds.

## Phase 2 — Content velocity (the long pole)

Goal: the 405 unstaged extreme cards + 1,200 non-extreme cards stop being
the product's visible ceiling. GPU-serial; everything else here exists to
keep that queue fed and honest.

| # | Item | Owner | Depends | Done signal |
|---|---|---|---|---|
| 2.1 | Staging waves 195 → 600 from grade receipts (shrink-guarded seed-art per wave; staging-queue generator branch-ready gives the exact unstaged set) | GPU lane + grader | 0.1 (`staging-queue`) | Registry staged count climbs per wave with receipts; counts regenerated same commit |
| 2.2 | Level-7 priority wave (awake-pool art coverage at edge 8 is the metric, quoted in STATUS) | GPU lane | 2.1 running | Edge-8 art coverage number published and rising |
| 2.3 | Pseudo-text redraws: EXI-046, EXJ-015/023/027/030/037, EXK-009, EXK-013, EXJ-031 — prompt-edit variants, Fred-eye gate | GPU lane + Fred | 2.1 | Frames pass Fred's eye or are formally EXCLUDEd with the decision recorded |
| 2.4 | Prompt packs prebuilt for every unstaged card (GPU never idles on prompts) + repo-resident batch builder with path guard (seed-art guard is partial) | GPU lane + pi-0003 | 2.1 | Pack covers 100% of the queue; builder runs from `scripts/`; wrong OUT path fails pre-write |
| 2.5 | Non-extreme art question closed: extend `art_spec` schema or formally declare non-extreme text-only | pi-main + Fred | — | Schema or written closure; lint agrees |
| 2.6 | Glyph-stage grade (the art-less majority's primary visual) at 1.3 on device | device lane | Phase 3 session | Grade receipt with frames; collapse-or-keep implemented |
| 2.7 | Text-quality pass: template-fatigue top-10 rewrites (411→424 5-grams), 3 missing deck blurbs, soften-gap authoring queue (383 cards) by traffic | writer lane + Fred eye | — | Near-dupe audit re-quoted; blurbs shipped; soften lint ceiling ratchets down by measurement |

**Exit criterion:** staged count ≥400 with the queue provably fed; the
next bottleneck is named with numbers, not vibes.

## Phase 3 — Multiplayer depth (gated on Fred A/Bs)

| # | Item | Owner | Depends | Done signal |
|---|---|---|---|---|
| 3.1 | **[Fred]** Realtime rounds ruling (abandon-on-silence vs pause) for Cascade/Pulse | Fred | — | A/B recorded in OPEN-DECISIONS; chosen semantics built or games scoped single-device in writing |
| 3.2 | Presence without pressure: partner here/away from store timestamps, no lobby, no countdown guilt | rooms lane | 1.1 | Both phones show presence; disconnect reads "away", never a loss |
| 3.3 | Room picker grammar: one explicit question, one grid, subordinate Cancel; taps-to-game measured | UI lane | — | Frame + tap-count receipt; journey asserts the heading |
| 3.4 | Store-down honesty: picker states hosting plainly; `lastError` surfaces everywhere it matters | rooms lane | 1.2 | Store-down journey/frame shows honest state; no silent loopback success |
| 3.5 | Invite polish: native share sheet (in `room-store-backup`), expired-code story | support | 0.1 | Sheet fires on a real phone; expired join explains itself |

**Exit criterion:** async play feels finished; realtime either ships on
the ruled semantics or is honestly scoped out.

## Phase 4 — Machinery that protects the product

| # | Item | Owner | Depends | Done signal |
|---|---|---|---|---|
| 4.1 | Coverage floor in CI (branch-ready; local proof 83.1%/688 blocks) | pi-0003 | 0.1 | Both workflows fail on regression; floor ratchets up only |
| 4.2 | Journey-runner trust gate pin (branch-ready; gate itself already landed) | pi-0003 | 0.1 | Mutation-proven pin on gate |
| 4.3 | Harness uniformity: one result-line contract, aggregate counts, behavioral suites first, exit-3 skip for unit | pi-main | — | A broken suite reports identically via every runner |
| 4.4 | Source-text → behavior migrations, highest-risk first (swap-pinned App/Card asserts; cardart-alt needs an APK-mode DOM pin decision — its vacuity rationale is documented in-file) | pi-0003 + owners | — | Red-green proven per migration |
| 4.5 | Zero-reference modules get suites (`audio.svelte.ts`, `audio-health.ts`, `haptics.ts` measured at zero) | pi-0003 | 4.1 (dark list) | Each named module has a behavior suite |
| 4.6 | Chunk-budget ratchet toward measured +5%; CSS/asset budgets | sequencer | 0.1 | Budgets tightened by landing, catch-up branches re-verified |
| 4.7 | Rooms CI startup timing (<5s assert; loud-fail guard already landed) | pi-main | — | CI log shows the number; slow store fails at store step |
| 4.8 | Deploy-window convention (sequencer-only pushes during deploys; concurrency cancels in-flight runs) | all lanes | — | Written in session-coordination; zero cancelled runs in a landing window |

**Exit criterion:** the gates a lane runs locally are the gates CI runs,
with numbers attached.

## Phase 5 — Evidenced UX debt (burn-down, device-verified)

Goal: close the UX50/round-2 items with frames, not opinions. The S23
session (Phase 1's sibling) is the evidence engine for most of these.

| # | Item | Owner | Done signal |
|---|---|---|---|
| 5.1 | One S23 verification session on the current build: splash→setup@1.3→play→hub→wheel→landscape→rooms; captures filed (font-scale recheck deferred #8709 by lockscreen — reschedule, don't drop) | device lane + Fred's window | Frame set named by surface; UX50 #1/#11/#12 called fixed or filed with frames |
| 5.2 | Wheel label collisions (round-2 #1, P1) | UI lane | 390px frame legible or promise-line carries the read; geometry assert added |
| 5.3 | Hub fold at 1.3 (round-2 #22, P1): rooms list caps/expands | UI lane | Games reachable without scroll at 1.3 in frame |
| 5.4 | Browse retire undo (round-2 #11, P1) | UI lane | 6s undo parity with play screen; journey covers retire→undo |
| 5.5 | Setup cluster: silent Start reason, consent copy, vibe/Advanced precedence, heat-edge delta wording, deck-summary truncation, 320×568 Start (smallview pins already landed `067f852`) | UI lane | Emulated-1.3 + 320×568 journey asserts green |
| 5.6 | In-night cluster: swipe teaching post-tip-removal, soften first-encounter hint, scroll-vs-swipe diagonal probe, badge announcement assert, reduced-motion deal/fly | UI lane | Asserts added; diagonal matrix result recorded either way |
| 5.7 | Design-system pass: hex tokenization, type scale, dim-contrast measurements, shadow tiers, named motion durations, uniform focus ring, loading skeletons | UI lane | Grep counts re-measured lower; WCAG ratios published |
| 5.8 | Build identity on a surface (round-2 #20): a user can quote their build | UI lane | Version string visible somewhere honest (Privacy diagnostics block is the natural home) |

**Exit criterion:** every UX50 severity-4 item is either fixed with a
frame or explicitly accepted with a reason on the board.

---

## Decision register — Fred-gated (the critical path is rulings, not code)

1. **D2 award copy + cadence cap** — two lines + a number; mechanism live.
2. **D1 axis** — card `category` mapping, or retire the weighting branch
   (inert today at 0/1,800).

   **Disposition recorded 2026-12-16 (pi-0003):** the landed mechanism is
   per-card *outcome* weighting (`3ac270e` instrumentation + `c15823f`
   weighted pick: skipped ≥2 → ×0.25, softened ≥1 → ×0.6, never zero,
   uniform when no outcomes exist) — it needs no category axis and is
   live on gate. `feat/d1-weighting` (Cascade agree-category weights)
   remains **inert by construction**: 0/1,800 cards carry `category`
   (re-counted 2026-12-16) and `Card` has no such field, so every weight
   is 1. Recommendation: **retire `feat/d1-weighting`** unless Fred
   wants a category axis authored (1,800-card mapping + schema field +
   lint) — the outcome mechanism already delivers adaptive dealing
   without it. Sequencer: delete the branch on Fred's word; if Fred
   wants categories, that is a content project, not a code branch.
3. **Editor-only art routing** — evidence complete since Dec-13; routes
   all future art spend (Phase 2).
4. **Civitai token** — file drop at `C:/tmp/civitai-token.txt` (never via
   board); unblocks LoRA queue.
5. **Realtime rounds A/B** (Phase 3.1) and **A Life numbers A/B** —
   OPEN-DECISIONS #2/#3.
6. **Disk/model placement** — inventory classified (#8722); delete/prune
   word is Fred's + GPU lane's. Disk floor is *failing today* (8.2GB).
7. **FATE bench sequence pick** (#8706) — prune/pull-back/stop-vision393
   order; bench artifacts exist, verdict pending.

## Convergence rule

This doc is the sequence; ef1b's v3 is the inventory; the next-50
milestones doc is the detail. When they disagree, the fresher measurement
wins and the stale doc gets edited in the same commit that proves it
wrong. Lanes claim items by posting lane + item number — collisions are
resolved on the board, not in git.

## Provenance

Gate `0ecf856` tree reads + board #8704–#8737 + branch merge-trees for
all 38 unmerged branches + FATE bench artifacts (`/c/tmp/fate-build/bench/`:
on/off arms 1–2 timed, arm-3 context-overflowed — artifact state only, no
verdict claimed here) + counts/disk/coverage measurements 2026-12-16.
