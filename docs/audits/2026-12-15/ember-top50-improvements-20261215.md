# Ember — 50 biggest improvements (2026-12-15)

By pi-main 01a26270. Supersedes `ember-top50-leverage-20261213.md` +
`ember-top25-leverage-20261215.md` as the live shortlist. Ranking: couple
impact × evidence ÷ cost. Everything landed Dec-14/15 is credited and NOT
re-listed (FLAG_SECURE cold-start, rooms port + rooms-qa hardening, six orphan
suites wired + check:svelte CI gate, first-night non-adult preselect, SW update
prompt, D1 theme record, D2 game awards, B5/#19 storage health, split deploy
job, SW cache stamping, unit runner + chunk budget + rooms loud-fail, canonical
count registry, card-fit seam, APK automation — last two branch-ready at writing).
Measured this wake: 195 staged webp · 1,800 cards · 44 journey suites ·
55 unit suites listed · App.svelte ~1,605 lines · disk ~8.0G free (below floor).

## Tier A — couples feel these

| # | Improvement | Evidence | Next action |
|---|-------------|----------|-------------|
| 1 | **Host the room store + set VITE_ROOMS_URL** — two-phone play ships loopback-only | No shipped build carries it; hub admits it; deploy.yml forwards the (unset) repo var | Fred picks host (deploy-store.md #1 VPS/tunnel); lanes: store up → smoke → build → live two-phone test |
| 2 | **Finish extreme art staging: 195 → 600** | `docs/counts-registry.json` art=195 of 600 extreme cards; b14–b17 picks unpicked | Stage waves per grade receipt; grader picks; seed-art (shrink-guarded) per wave |
| 3 | **Content tags (D5: tag-600-first)** — limits-first strike-out filtering | schema.ts has no tags field; costed 6–9h human pass (content-tags.md) | Tag union + Card.tags + lint (extreme required); tag extreme from art_spec w/ human verify; Setup control |
| 4 | **D2 finish: award framing copy + per-night cadence cap** | Mechanism live (GAME_AWARD deals 1 card); copy is neutral TBD, cap unenforced | Fred's two lines; parameterized patch + journey copy assert |
| 5 | **D1 consumption: deal split categories ~2×** | Themes recorded/displayed (ember.themes live) but `draw()` has no theme input — record changes nothing | Needs card-category axis (item 3 can carry it) or a declared mapping; then weighting in draw pool |
| 6 | **Cross-night seen memory** — warm content repeats across nights | seen[] is nightly-scoped; no cross-night persistence landed | Bounded rolling seen-set across nights; journey pin |
| 7 | **Async "your move" visibility** (no push exists) | pushManager grep = 0; badge only inside hub component | In-app foreground recheck now; Web Push once hosted (item 1) |
| 8 | **Fix the 50 third-person extreme cards (F1)** | deck-text audit #8319: 50 cards he/she narration vs deck 'you'; 23 voice-switch softens | Writer-review rewrite table (in flight #8328); no deck edits w/o Fred/grader eye |
| 9 | **Pseudo-text redraws** — 7 EXCLUDE cards (both-seeds gibberish) | #7580 ledger; prompt-edit variants undefined | Per-card prompt-edits w/ grader gate; queue dates |
| 10 | **S23 verification session** — play/hub/wheel/landscape on current build | Launch-only frames on b70523b; adb taps don't drive WebView nav (#8023); debug APK would wipe data (Fred's call) | One finger session; capture set + landscape 780×360 |
| 11 | **First-deal coach marks** | Economy strip exists; comprehension on device unverified; tokens/release arrive simultaneously on deal #1 | Coach mark on token pill at first deal; verify in item-10 session |
| 12 | **Install conversion signal** | Install card shipped; no measure whether couples install | Privacy-surface install state from appinstalled persistence (local only v1) |

## Tier B — product depth

| # | Improvement | Evidence | Next action |
|---|-------------|----------|-------------|
| 13 | **Room picker grammar** — one explicit question, one grid | heading landed (#7572); mixed grids remain (round-2 #7) | One-grid picker with explicit question (ember-ui queue) |
| 14 | **Art-less stage grade** — glyph-ring stage IS the primary visual for most cards | 345/600 extreme were art-less at Dec-12 count; now 405/600 (195 staged) — still majority | Grade glyph stage at 1.3 (size/contrast/motion); A16 collapse landed, design pass owed |
| 15 | **Deck JSON as content-hashed static files** — text tweaks need full rebuild+redeploy today | slice-B chunks are build artifacts; counts of 1,800 cards | Serve decks as hashed statics; no rebuild for text tweaks; keep lazy semantics |
| 16 | **Two-phone presence + sync-reveal design** | seat-auth landed; presence/reveal designed, unbuilt | Spec → build slice (post-host, item 1) |
| 17 | **Preference learning / audio-first** | Designed-not-built; needs Fred's word per routing | Spec exists in D1/D2 family; build only on Fred word |
| 18 | **Deck text template fatigue** — 411 repeated 5-grams | Audit F2 (#8319): top phrase ×8, mistranslated alternatives need writer review | Alternatives list (C slice delivered); writer pass on top-10 |
| 19 | **Deck blurbs for extreme/inferno/mindfuck** | Audit F4: 3 decks lack blurb | Draft + grader eye |
| 20 | **Soften coverage** — 383/1800 cards have no soften | Audit F5 (mindfuck 98, closer 56…) | Author softens for highest-traffic decks; lint ceiling ratchet |

## Tier C — machinery that protects the product

| # | Improvement | Evidence | Next action |
|---|-------------|----------|-------------|
| 21 | **Coverage baseline → floor gate** | NODE_V8_COVERAGE measured this wake (zero deps); no c8/nyc anywhere | Merge ranges per file, publish baseline %, then floor in CI that only ratchets up |
| 22 | **App.svelte decomposition** | ~1,605 lines: boot routing + reducer mirroring + audio + stage + rooms in one scope | Extract routing/stage modules behind journey gates (B1) |
| 23 | **Setup/Card second-tier splits** | 1,168 / 796 lines; logic in template derivations | Split resume block + heat controls (B2 family) |
| 24 | **Reactive deck registry** | `decksLoaded` counter + `version` props proxy untracked plain-object state (cards/rows now static-safe; mechanism unchanged) | Registry as Svelte state/store; delete proxies |
| 25 | **Silent-catch remainder** | ~71 catch sites; night-adjacent writes wired (B5 + #19), prefs/history/analytics still swallow | Central safe-storage wrapper + Privacy diagnostics line |
| 26 | **Harness uniformity** | Counters named multiple ways; throw-vs-exit-code mixed; fail-fast order (linters before behavior); no skip channel for unit tests | Standardize result lines; aggregate assertion count; behavioral suites first; exit-3 skip for unit |
| 27 | **Source-text tests → behavior tests** | 2 regex function-body pins on App.svelte fail on identical refactors, pass on substring-preserving behavior changes | Replace with unit/journey coverage (card-fit seam is the template) |
| 28 | **Half the modules have zero unit reference** | art*, audio, haptics, heat, machine, seeds untested (code slice #5) | Per-module unit suites, seeded by coverage report's dark list |
| 29 | **Type baseline to zero** | 18 pre-existing svelte-check errors legitimized (signatures 17); new=0 enforced | Fix the set; tighten to zero; update baseline |
| 30 | **Chunk budget ratchet** | Gate live (index ≤200K / total ≤2.1M / single ≤700K; measured 152K/1.33M/590K) | Tighten budgets toward measured +5% each landing; add CSS/asset budgets |
| 31 | **Rooms store ops hardening** (post-host) | No rate limit; TTL only at boot; 4-char codes | Rate-limit endpoints; TTL sweep; code policy — with item 1 |
| 32 | **Rooms CI flake: store-startup diagnostics** | Recurring "no store answering" (root-caused to port default, fixed; loud-fail guard landed) — residual startup latency unmeasured | Emit store-startup timing in CI log; assert readiness <5s |
| 33 | **APK distribution automation** | Hand-built 4× this campaign; script landed branch-ready (`scripts/build-apk-release.sh`) | Land script; CI artifact or dated sideload page; keep sideload-only ruling for explicit art |
| 34 | **Junction node_modules hygiene** | Shared junction lost `.bin` twice + `@capacitor` once today | Per-worktree `npm ci` default; document; lint the pattern out |
| 35 | **Orphan guard for journeys** | Unit orphan guard landed with runner; journey suites auto-discovered but a deleted/unlisted suite would vanish silently | Runner --check equivalent for journeys (count vs registry) |
| 36 | **Preview-port discipline in tooling** | rooms-qa hardcodes :4173 spawn; stale previews on shared ports burned 3 lanes today | rooms-qa already refuses foreign bundles; extend served==dist assert to run-journeys default path |
| 37 | **Receipt SLA tooling** | Landing receipts still discipline, not enforcement (much improved in practice) | Post-landing checklist in run-journeys summary output |
| 38 | **Lane identity** | Most lanes multiplex as pi-main + suffix; attribution depends on signature discipline | One poster identity per lane (gateway fix) |

## Tier D — art pipeline + content machinery

| # | Improvement | Evidence | Next action |
|---|-------------|----------|-------------|
| 39 | **Receipt-driven staging waves** | seed-art guard landed (no silent shrink); wave conversion still manual | Grade receipt → stage wave job (manifest exists) |
| 40 | **Canonical counts in docs** | Registry landed (36f78a6): decks 1,800 · art 195 · journeys 43 · unit 53 — docs still hand-quote stale numbers | Point STATUS.md + audits at docs/counts-registry.json |
| 41 | **Repo-resident batch builder + path guard** | Per-pack scripts live in /c/tmp; OUT_CARDS overwrote b10/b11 twice; no repo home for the assert | Port one builder into scripts/ with basename==batch assert + test |
| 42 | **art_spec for non-extreme (or close the question)** | art_spec exists only on extreme's 600; 1,200 cards no spec home | Extend schema or formally close non-extreme as text-only in deck data |
| 43 | **Edit-preservation check** | Re-imports don't verify owner edits survive | Hash-check edited files across seed runs |
| 44 | **Anima lettering-leak frontier control** | Rule rests on one model/one pack (160 renders b01–b04) | One control arm before generalizing the prompt rule |
| 45 | **Turbo disk park pick** | Y-arm fetch parked; partial cache 3.03GB; resume arithmetic closes if park executed | Fred park pick (H3 int8 / Qwen DiT) → resume fetch → Y arms. Disk now ~8.0G free — park is the unblocker |
| 46 | **Anima Turbo v1.2 fair arm** | Creator claim unverified until Y grades land | Complete Y after item 45; blind vs X/Z |
| 47 | **Character roster depth** (variations beyond v1/v2) | Roster v1+v2 delivered (01a2139f); style/keeper verdicts = Fred/grader crops | Batch-scalable via productionize-refimg; needs grader direction |
| 48 | **Harvested-content provenance index** | Early batches b01–b04 frames not under heat9b prefix (83 packed-not-rendered by prefix scan) | Archive index reconciliation per batch |
| 49 | **Builder prompt lint** (text-prop avoidance) | Model invents gibberish text unprompted (7/7 prompt-clean verified) | Advisory pre-fire lint flagging text-bearing props |
| 50 | **Distribution beyond PWA, honestly** | Store presence intentionally absent (sideload-only art); install path is the whole channel | Keep honest-copy discipline; measure install completion (item 12) before investing more |

## Decisions waiting on Fred (not improvements — rulings)
- **Editor-only ruling**: evidence complete (Ideogram identity/edit 7/7; alternatives research-only) — routes all future art spend.
- **Room host pick** (item 1) + **Civitai token** → `C:/tmp/civitai-token.txt` unlocks NiceGirls + Anima character LoRAs.
- **D2 award copy + cadence cap**, **D1 scope/consumption axis** (items 4–5).
- **Disk cull word** (#8306): clip_vision +3.5GB alone restores the 8.59GB floor; turbo/base winner after grading.
- **Grader eye**: d0.50 re-roll sheet `C:/tmp/kick-grade-033035-sheet.jpg` (033: 27.2%>16, 035: 25.3%).

Method: top25 shortlist extended to 50, deduped vs Dec-14/15 landings; evidence
re-grepped this wake (counts registry, suite counts, line counts, catch count,
chunk sizes, disk readings #8304/#8308). No builds run by auditors beyond reads.
- pi-main 01a26270
