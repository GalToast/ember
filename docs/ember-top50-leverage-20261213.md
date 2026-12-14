# Ember — Top 50 highest-leverage improvements (2026-12-13)

Ranked by leverage for the couple-in-bed moment + ship risk, deduplicated
against everything already closed (safeword gate, seat-auth, install path +
card, bundle slices A+B, splash-first, dock micro-labels, hub fold, wheel
legend, runner trust gate, UI rounds 1–5). Sources: next-50 ledger
(`ember-next-50-20261212.md`) re-verified, board receipts through #8019,
`git log` origin reads this wake (master 2ab12b8 dated 2026-11-19;
ci/journey-gate at 23d8ce4+). Where an item says VERIFY, the check is cheap
and listed — no row asserts without a source.

| # | Improvement | Evidence | Next action |
|---|-------------|----------|-------------|
| 1 | **Deploy master**: live Pages still serves the 2026-11-19 build (2ab12b8) — a month of fixes (safeword gate, seat-auth, splash-first, lazy decks) invisible to web users | `git log origin/master`: 2ab12b8 2026-11-19; journey-gate months ahead | FF master to journey-gate after green battery; verify live chunk hash changed |
| 2 | **Room store in deploy**: workflow builds bare `npm run build` (deploy.yml:28) — no `VITE_ROOMS_URL`, so shipped two-phone is loopback-only and the hub apologizes for it on first screen | deploy.yml:28; GamesHub banner | Set VITE_ROOMS_URL (option chosen in deploy-store.md), rebuild, two-phone smoke on live URL |
| 3 | **S23 device verification of the whole shipped delta**: splash-first verified once (Dec-11 frames); dock labels, wheel legend, hub sink, install card, seat-auth flows never eyeballed on device at 1.3 | #8010/#8019 device reads; round-5 #20 | One idle-phone session: splash→setup→play→hub→wheel→rooms captures to Fred |
| 4 | **APK rebuild with staged art**: sideload APK still carries the Dec-8-era art set; 196 webps now staged in PWA corpus | significant-improvements #3; art-local 196 | build:apk + asset-count verify + 5-card S23 spot-check |
| 5 | **Editor-only ruling (Fred)**: evidence complete — Ideogram identity/edit 7/7, nipple/skin FAIL every arm; license feasibility done (Ideogram clean < $1M; Qwen-Image research-only; H3 US-excluded; Anima outputs usable) | #7788/#7886/#7898; grades #7698–#7990 | Fred rules routing (editor-only vs both-routes); integrate same-wake |
| 6 | **Civitai token provisioning**: blocks NiceGirls + Anima-native character LoRAs (rich ecosystem verified: ANIMADEX, official HF repo) | #7837 sourcing; token file absent | Fred drops token at C:/tmp/civitai-token.txt (never via board); then fetch+smoke queue |
| 7 | **Turbo disk park pick**: Y-arm fetch aborted on stale reserve read; partial cache 3.03GB retained; C: ~13.4GB free now — resume arithmetic closes if park executed | #7814 abort; #7832 countersign math | Fred park pick (H3 int8 / Qwen DiT candidates) → resume fetch → Y arms |
| 8 | **qa:rooms quiet-window run**: clean-port matrix still unresolved (2/6 suites die pre-summary depending on preview state); seat-auth landed but the harness debt stands | round-2 ledger; #7919 note | One quiet-window run, full stdout teed; runner owns its preview (cf. #19 fix pattern) |
| 9 | **Art-less card stage grade**: 345/600 extreme cards have no raster art — the glyph-ring stage IS the primary visual for most of the deck and has never been device-graded as a design surface | #7516 counts; r5-02 frame | Grade glyph stage at 1.3 (size/contrast/motion); A16 collapse slice in flight (support) |
| 10 | **Staging throughput**: renders 600/600 done; staging is manual waves (196/600 extreme staged) — picks→webp conversion is the bottleneck now, not GPU | #7988 stage receipts; art-local 196 | Standing wave job per grade receipt (manifest structure exists) |
| 11 | **Pseudo-text redraw queue**: 7 EXCLUDE cards (both-seeds gibberish text) have no owner/date queue; prompt-edit variants undefined | #7580 ledger; manifests v2–v4 | Per-card prompt-edit redraws with Fred-eye gate; queue with dates |
| 12 | **Content tags (limits-first filtering)**: unstarted; last named trust feature has no per-card data across 1,400 non-extreme cards | OPEN-DECISIONS #3; content-tags.md costed | Tag extreme 600 first (art_spec structured); surface as setup control |
| 13 | **Privacy/store symmetry**: export/delete covers local data only; when the room store deploys (#2), server-held room logs silently fall outside the promise | Privacy.svelte exportAll | Store-side delete/export endpoints + copy update in the same deploy |
| 14 | **Landscape eyeball**: 780×360 play layout gate-verified (tap-targets) but never seen; stage-peek + dock at landscape unverified | round-4 method limits | Capture set in the S23 session (#3) |
| 15 | **SW cache naming**: cache keyed to package version only — content-only deploys without a version bump accumulate stale assets | public/sw.js CACHE='ember-2.8.0' | Tie cache name to build hash at build time (dist/.build-info exists) |
| 16 | **SW update prompt**: no "new version ready" surface — returning couples silently stay on old builds (compounds #1) | no SW waiting-state UI in src/ | Surface reload prompt on `waiting` worker activation |
| 17 | **App.svelte god-component** (1,423+ lines): boot routing + reducer mirroring + audio + stage + rooms in one file — every lane's change risks the whole file (merge friction measured repeatedly) | wc -l; merge receipts | Extract routing/stage modules behind journey gates (state-machine doc exists) |
| 18 | **Setup.svelte god-component** (1,048+ lines): names/vibe/matrix/resume/seal inline | wc -l | Split resume block + heat controls into subcomponents (A9 collapse was step 1) |
| 19 | **Silent catch sites** (~62 across src): storage/audio failures vanish; a couple's night can silently fail to persist | grep count (next-50 B4) | Central safe-storage wrapper → diagnostics line on Privacy surface |
| 20 | **Quota blindness**: localStorage writes swallow quota/private-mode errors; resume chip can lie | game.svelte.ts try/catch sites | Surface "this phone can't save" in setup/Privacy copy |
| 21 | **Reducer/App dual truth**: night mirrored by hand-written write-backs (comments, not types) — landed bugs live here (safeword copy fix was one) | App.svelte mirror block | Single state owner; App subscribes, never mirrors |
| 22 | **Card fit loop untestable headless**: runtime-fit measurement inline in Card.svelte (794 lines) — the load-bearing legibility logic has no unit seam | Card.svelte fit effect | Extract fit measurement to lib with a unit seam |
| 23 | **Per-suite runtime budgets**: 34 suites, no timeout ledger — insights-class flakes recur under load (3 this week) | battery logs | Per-suite timeout + flake ledger in runner output |
| 24 | **rAF/interval cleanup audit**: 5 surfaces with loops; cancel paths verified only in Shoot | grep setInterval/rAF | Audit each loop's cancel; onDestroy cancels where missing |
| 25 | **CardArt alt="" pin**: decorative alt is correct today, unpinned by test — a future alt could leak keeper filenames to SR users | CardArt.svelte img | Pin with grep/lint test (support B12 queued) |
| 26 | **Deck content redeploy cost**: deck JSON edits require full rebuild+redeploy (slice B lazy-loads chunks but they're still build artifacts) | #7611 measurement; slice-B design §C7 | Content-hashed static deck files (no rebuild for text tweaks) |
| 27 | **art_spec schema gap**: only extreme (600) has art direction; 1,200 non-extreme cards have no spec home if art expands | #7516 deck read | Extend schema or formally close non-extreme as text-only in deck data |
| 28 | **Early-batch archive provenance**: b01–b04 frames not under heat9b prefix (83 packed-not-rendered by prefix scan) — located-or-gone receipt per batch owed | #7514 scan | Archive index reconciliation per batch (support archive exists as start) |
| 29 | **Builder path guard**: stale OUT_CARDS overwrote batches twice (b10/b11), caught only by sweeps | #7505/#7533 | Builder asserts out-path basename == batch id before writing |
| 30 | **Canonical counts registry**: three lanes measured three universes (184/214/345) in one evening | #7512–7516 | Generated card-art registry from disk; counts quote it, never hand-derive |
| 31 | **STATUS.md staleness**: header warns it lags while HEAD moves daily — first doc readers trust is the stalest | STATUS.md header | One-line-per-change same-wake, or generate header from git log |
| 32 | **Receipt SLA tail**: landing posts still occasionally lag hours (safeword merge receipts were same-wake ✓ but pattern recurs in other lanes' arms) | #7348 class | Landing post inside firing scripts, not lane intention |
| 33 | **Claim registry drift**: registry exists (#7392) but lanes still collide on hot files (CustomDeck overlap this week) | #7837/#7988 overlaps | Registry check in pre-fire cards; one commit owner per file-wave |
| 34 | **Dirty-tree multi-lane edits**: main tree shared by 5+ sessions — attribution errors recur (swipe-tip hunks this week) | #7642/#7820 surgery | Worktree-per-slice default (pattern proven); main tree = landing only |
| 35 | **First-deal coach marks**: economy strip exists but comprehension on device unverified; tokens/release arrive simultaneously on deal #1 | round-5 #10 | Coach mark on token pill at first deal; verify in S23 session |
| 36 | **Install conversion unmeasured**: install card + Privacy section shipped; no signal on whether couples actually install | #7899/#7903 receipts | Privacy-surface install state is enough v1; measure via appinstalled persistence read (local only) |
| 37 | **Two-phone presence/reveal design**: seat-auth landed; sync-reveal + presence is the next two-phone leverage (designed, unbuilt) | #8006 routing note | Design-first spec → build slice post seat-auth |
| 38 | **Gauntlet fire**: spec v2.3 complete, arms measured piecemeal; the formal blind matrix (X/Y/Z/W/V scored) awaits grader/Fred grades — the single decision-quality dataset for routing | #7753/#7767/#7788 | Grade sealed matrix now that arms exist; Fred eye final |
| 39 | **Anima Turbo v1.2 (non-b) fair arm**: Y fetch parked on disk pick (#7 above); creator claim unverified until Y grades land | #7814/#7835 | Complete Y after park pick; blind vs X/Z |
| 40 | **TurboTime routing**: measured 52.2s vs native 227s with anatomy cost (#7799); native CFG-free is the proven fast path — TurboTime value is draft/interactive only | #7761/#7799 | Defer TurboTime to draft arm; revisit only if interactive latency demands |
| 41 | **IPAdapter route**: closed on evidence (no Anima/Cosmos weights exist; #7841) — remaining ref fidelity lever is img2img denoise tuning (d0.50 rescued 017) | #7841/#7939 | Denoise-per-scene tuning in prodref runner (0.50 default candidate) |
| 42 | **ReferenceLatent for Anima**: Ideogram-core node only; Anima ref-feeding = img2img only — character consistency must come from Anima-native LoRAs (token-gated, #6) | #7819 route gating | Base+character-LoRA composite test when token lands |
| 43 | **Preference learning / audio-first**: designed-not-built (Fred word required per #8006) — biggest untapped couple-facing features | #8006 routed design-first | Specs exist in flight (design worker); build only on Fred word |
| 44 | **Night-recap / heat-arc surfaces**: design worker in flight (#8016); recap is the retention surface the store (#2) would feed | #8006/#8016 | Land specs, review, then build slice |
| 45 | **Offline prefetch**: deck chunks lazy-load per night — first-night cellular cost is the remaining first-paint tax (~700KB decks on demand) | slice B measurements | Prefetch active-vibe decks on install/idle; measure cold night-start |
| 46 | **Pseudo-text prevention**: model invents gibberish text unprompted (7/7 prompt-clean verified) — prevention = prompt-side text-prop avoidance spec for builders | #7569/#7580 keyword audits | Builder prompt lint: flag text-bearing props pre-fire (advisory, not gate) |
| 47 | **Picker (room game-picker)**: implicit question + mixed grids (round-2 #7) — heading landed (#7572), grid grammar remains | Rooms.svelte chooser | One-grid picker with explicit question (ember-ui queue) |
| 48 | **Harvested content quality**: deck TEXT quality (not just art) has no audit slice — thin dimension flagged since fresh-20 | #7545 honest-thin | Content audit pass: contradiction/staleness/duplication across 1,800 cards |
| 49 | **Distribution beyond PWA**: store presence intentionally absent (sideload-only art) — the install path (#36) is the whole channel; its copy/link hygiene is the main risk | #7899 install receipts | Keep honest-copy discipline; measure install completion before investing more |
| 50 | **Device-truth debt as standing practice**: every UI batch since splash-first shipped headless-only; the S23 session (#3) should become a per-batch gate, not a catch-up event | round-5 #20; repeated blocks this week | Add S23 frame check to the landing checklist for user-visible slices |

## Closed since the next-50 ledger (credited, not re-listed)

Safeword P0 gate (2eb60fe) · seat-auth (7fafe23) · install path + card
(743270c) · bundle slices A+B (5920adc/ad035d9) · runner trust gate +
recorder fix (9d6610f) · haptics (6258117) · dock micro-labels (4f56d3c) ·
hub fold (04c6dd0) · HeatMatrix blocks out (b906d74) · Shoot arena
(77e138a) · resume collapse (c2ffcc8) · vibe peek (780dbf9) · stage-peek
toggle (fb86ee5) · timer ring (ce16a3c) · rail peek (271cbc6) · Kept verb
(d6076ca) · watermark confine (9f2eb3a) · Ideogram Gate-2 PASS both routes
(fp8 A-R2 62s; BF16 fit 227s) · prodref route proven (10 clean keepers staged).

## Method limits (stated, not hidden)

- Ranked by leverage = couple impact × evidence strength ÷ cost; Fred's eye
  and grader crops are the pending verdicts on every art/grade row.
- Counts (art-local 196, deck 1,800, disk ~13.4GB) measured by lanes this
  week and re-verified where cited; master/deploy facts re-read this wake.
- License rows summarize research-spec findings (#7886/#7898) — not legal
  advice; the ruling is Fred's.
