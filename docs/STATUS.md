# Status — where this repo actually is

**Read this before trusting any board message about this repo.** Three different HEADs were quoted on the
switchboard within one hour on 2026-11-29, all of them true when posted and two of them stale by the time
they were read. A message decays; this file is regenerated from measured facts and guarded against drift.

<!-- status:head=4a9d0df -->
<!-- status:as-of=2026-12-22T16:04:31Z -->
<!-- status:counts={"generatedFrom":"scripts/count-registry.mjs","decks":{"total":1820,"byDeck":{"afterdark":{"cards":150,"adult":true},"closer":{"cards":100,"adult":false},"curious":{"cards":150,"adult":true},"extreme":{"cards":620,"adult":true},"inferno":{"cards":200,"adult":true},"mindfuck":{"cards":400,"adult":true},"slowburn":{"cards":100,"adult":false},"spark":{"cards":100,"adult":false}},"extremeArtSpec":620},"artStaged":{"present":true,"webp":1137,"byPrefix":{"EXA":50,"EXB":50,"EXC":50,"EXD":50,"EXE":50,"EXF":50,"EXG":50,"EXH":50,"EXI":50,"EXJ":50,"EXK":50,"EXL":50,"afterdark":141,"closer":96,"inferno":200,"spark":100},"registry":{"source":"docs/art-registry.json (scripts/build-art-registry.mjs)","generatedFrom":{"commit":"66d1200","corpusSrc":"C:/tmp/ember-art-full-recovery"},"totals":{"cards":1820,"staged":1137,"resolvable":1137,"corpus":1137,"stagedNotInDecks":[],"corpusNotInDecks":[]},"stagedCards":1137}},"tests":{"journey":74,"unit":125,"net":18,"netJourney":10}} -->

## State now — 2026-12-27 (measured, `540229a`)

- `9cbf746` #480 back-guard landed (cherry-picked clean onto cb37616): Android BACK pauses a live night via Capacitor backButton guard (no exit) + Setup DECK_META deckSummary type-fix + AGP pin 8.13.2. Gates: check 0 errors, 129/129 unit suites, pre-push unit-list+diff-check ok; deploy-on-push. Device hardware BACK walk still owed (install policy: versionCode 2902 vs debug 2800 / sig mismatch).

- `origin/master` `44efe4f` + `540229a`: physical-tabletop 11/10 shell composed with cardcraft-10 (zero conflicts). Matte cardstock tokens (`--paper`, `--stock-deep`, `--stock-ink`), no `backdrop-filter` in shell surfaces, matte press-mark CTAs, square hardware icon tabs, matte dock rail, "Made for <a> & <b>" keepsake dedication on the age gate.
- Cards: **1,820 across 8 decks** (spark 100, closer 100, slowburn 100, afterdark 150, curious 150, inferno 200, extreme 620, mindfuck 400).
- Gates at `540229a`: `npm run build` + chunk budgets PASS (index 209,367/209,400 B, CSS 212,511/213,600 B) · `npm test` 129/129 · `npm run check` 0 errors / 0 new · `npm run lint` PASS · `check:svelte` 0/0 · all journeys PASS.
- Honest jury result: probe-verified `strict` on unmodified live captures is **5.0–5.5/10** (app chrome + AI art remain the ceiling); `cardcraft` on the same play capture is **5.5–7.0/10**. The `strict` rubric penalizes functional controls, so it is directional critique, not a ship gate.
- Two-phone store (`server/rooms.mjs`) is privacy-hardened and QA-green but `VITE_ROOMS_URL` is still unset in the live deploy — hosting remains the top product-level open item (`docs/OPEN-DECISIONS.md`).
- Dated snapshots below are history; where they disagree with this section, this section wins.

## State now — 2026-12-19 (measured at `4f87971`, 19:35Z; fanout-20261219-5 receipt added 20:05Z)

- **Working tree HEAD `4f87971`** — `master` is **ahead 15 / behind 0** vs origin/master at that commit (18 after `d375f54` + this STATUS commit; origin/master
  `7cb33bf` "fix(pause): player-facing keeper copy, played-card stats, wrapping kept chips" is MERGED via
  merge commit `fa7c50e`); unpushed local commits: `6e78a50` (journey diagnostic: print game ids on the life
  prompt-order failure), `4b7f1d2`, `4465b81`, `1370b88`, merge `f48bb20`, `fcf82e5`, `2d7046d`, `ca43248`,
  `f3629f4`, `422784f`, `932f129`, `f003221` (STATUS refresh + `tests/first-night.journey.mjs`), merge
  `fa7c50e`, `b86a661` (STATUS full journey-sweep receipt + round-2 peer review), `4f87971` (fresh-build + rooms receipts), `d375f54` (disk reclaim + preview audit + push-probe receipts), this STATUS commit (fanout-5 dist rebuild + art suites + push-probe run). Tracked tree clean after this pass (only untracked files); untracked only (`current-rooms-full.log`,
  `current-seat-auth.log`, `run-viewport-matrix.mjs`, `tmp/`). **Merged in from origin/master:**
  at `f48bb20`:
  `7c4a4de` pulse journey treats HTTP >=400 as an error; `68aa039` + `9038890` rooms close SSE
  streams/connections on shutdown; `0b5e859` svelte gate counts checked files from machine output and
  fails on zero files; at `fa7c50e`, `7cb33bf` PauseOverlay copy + `tests/recap.journey.mjs` merged cleanly.
  **Landed locally since the previous snapshot:** `4b7f1d2` unclamps hub tile intros
  (`.chip-intro` drops line-clamp / `-webkit-box` / `overflow:hidden`; a contract check in
  `tests/games-frame-contract.test.mjs` forbids re-clamping — passes, `tmp/fanout-20261219-2/contract.log`);
  `4465b81` repairs `tests/games-frame-audit.mjs` — audit **FIT OK** at 360x780 and 1280x720, hub roster 9
  games, 0 console errors (`tmp/fanout-20261219/audit2/audit.log`); `1370b88` vite scripts via
  `node node_modules/vite/bin/vite.js` + `postbuild:apk` + `docs/dev-commands.md`; `fcf82e5` pins unclamped
  hub intros and the 9-tile roster at mobile+desktop; `2d7046d` previous STATUS refresh; `ca43248` D1 layout
  lab (`docs/labs/gameshub-intro-layout-20261219.md` + `.html`); `f3629f4` D10 build-time `art_spec` strip
  (`stripArtSpecPlugin`); `422784f` + `932f129` D9/D10/D1 receipts in `docs/OPEN-DECISIONS.md`.
- **D10 stripped-build receipt (round 2, isolated preview `tmp/fanout-20261219-3/dist-artstrip`, `:4897` + `:4898`,
  both stopped 18:13Z; shared `dist/` untouched):** hub first load = 4 resources — `index-DXyCMtym.js` 197,607 B raw /
  70,092 B gzip, `index-Cu9lzCaN.css` 15,810 B encoded, Outfit + Fraunces woff2 68,912 B encoded — 154,814 B
  encoded / 156,014 B transfer, no deck chunk, 0 errors (baseline `f48bb20`: 154,812 B encoded). Total JS
  2,159,280 → 1,291,473 raw; largest chunk 625,891 → 312,118 (extreme deck, −40% JS); all budgets pass with
  margin — index 197,607/200,000, total 1,291,473/2,200,000, largest 312,118/700,000.
  `scripts/measure-first-card.mjs` (390×844): first card visible 4,849 ms, FCP 384 ms, CLS 0, 0 errors
  (baseline 11,196 ms — single runs, not a controlled perf comparison). Deck journeys on the stripped
  preview: 6 pass (`closer`, `deck-contract`, `custom`, `tower-solo`, `blind-draw`, `safeword-rails`),
  `card-art-treatment` skipped (exit 3, APK-only precondition); with smoke + `hub-grammar` = 8 green
  (`tmp/fanout-20261219-3/round2-journeys/`). **`manualChunks` evaluated and NOT adopted:** Rollup already
  lazy-splits 22 dynamic entry points (8 decks + page/game chunks), so the hub fetches one JS chunk and no
  deck chunk; revisit a vendor split only if index headroom (2,393 B) becomes a blocker.
- **D1 viewport matrix (7 viewports, `tmp/fanout-20261219-3/d1-viewport-results.json` +
  `d1-viewport-evidence.md`):** 0 clamp violations, no horizontal overflow, 0 console/page errors at
  360×780, 390×844, 768×1024, 1024×768, 1280×720, 1440×900, 1920×1080; 2/2/4/5/5/5/5 columns; tile intro
  width 114 px at ≥1024 (lab predicted ≈116 px for option A), 129 px at 360, 144 px at 390. All 7 PNGs
  reviewed in round 2; layout pick (A/B/C) remains the owner's (lab recommends B). Round-2 report:
  `tmp/fanout-20261219-3/round2-report.md`.
- **Full journey sweep on the stripped preview (2026-12-19 17:34–18:11Z; 70 suites across two isolated previews
  `:4897` batch A / `:4898` batch B, both stopped 18:13Z; shared `dist/` untouched; reports
  `tmp/fanout-20261219-3/journeys-a.md` + `journeys-b.md`):** 61 PASS, 2 expected SKIP (`adult-art`,
  `card-art-treatment` — exit 3, need the :4402/:4403 builds), 7 explained non-regressions, 0 unexplained
  failures. **Closed by the fanout-20261219-4 receipts below.** Precondition-gated (need a build with `VITE_ROOMS_URL` + live store): `blind-draw-reconnect`,
  `rooms-reconnect`, `tower-rooms`, `two-phone-rooms`. Artifact-only: `offline` failed only because the temp
  preview copy shipped the unstamped `sw.js` template (`BUILD_ASSETS = []`); after re-stamping it
  (`ember-b87be5142e`) `offline` PASSES solo (`journeys-a/offline-restamped.log`). `recap` fails only because
  the preview bundle (built 09:50 local) predates merge `fa7c50e` (11:36) that brought `7cb33bf` (player-facing
  keeper copy). `sw-update` patches `dist/sw.js` while the preview serves `dist-artstrip/sw.js`, so no new worker
  is served; shared `dist/sw.js` restored intact (stamp hash verified). The first batch-B run
  (`journeys-b/_run.sh`) omitted `export BASE` and ran against the pre-existing `:4173` old preview — superseded
  by `journeys-b/round2/`.
- **Fresh-build + rooms receipts (2026-12-19 18:39–18:40Z; fanout-20261219-4; isolated previews `:4899` +
  `:4900`, both stopped 18:41Z; shared `dist/` untouched; reports `tmp/fanout-20261219-4/fresh-build.md` +
  `rooms-suites.md`):** fresh HEAD build into `tmp/fanout-20261219-4/pwroot/dist` (JS `index-CmwOzAS9.js`, SW
  restamped `ember-a84c2c4a32` in that copy only) → `offline`, `recap` (30 ok), `sw-update` (11 ok) PASS.
  Rooms build (`VITE_ROOMS_URL=http://127.0.0.1:8891`, JS `index-C5cBAwt8.js`) → `blind-draw-reconnect`
  (21 ok, 0 fail), `rooms-reconnect` (21 ok, 0 fail), `tower-rooms`, `two-phone-rooms` (26 ok, 0 fail) PASS.
  All 7 suites rc=0; the 7 sweep non-regressions/preconditions are closed. Owner decision briefs (D1/S21/TV/push)
  in `tmp/fanout-20261219-4/decision-briefs.md`; disk audit `tmp/fanout-20261219-4/disk-audit.md`.
- **Fanout-20261219-5 receipts (2026-12-19 19:55–20:05Z; shared `dist/` rebuilt; isolated previews `:4402`/`:4403` stopped 20:03Z; reports `tmp/fanout-20261219-5/dist-rebuild.md`, `art-suites.md`, `push-probe-run.md`):**
  `node scripts/disk-guard.mjs --check` OK at 19:55:58Z (8.83 GiB free, floor 8 GiB) → `npm run build` in
  `ember-work` rc=0 (19:56:01–19:56:47Z); `dist/.build-info.json` now head `d375f54`, built 2026-12-19T19:56:47Z,
  JS `index-CmwOzAS9.js`, CSS `index-wE7Y7gO3.css`; `dist/index.html` references `index-CmwOzAS9.js`; budgets OK —
  index 197,562/200,000, total JS 1,291,428/2,200,000, largest `extreme-CYg9__qB.js` 312,118/700,000 (dirty 12 =
  untracked only; no tracked file changed by the build). Isolated APK build
  `vite build --mode apk --outDir tmp/fanout-20261219-5/apk-dist --emptyOutDir` rc=0 (9.97 s; shared `dist/`
  untouched) after seeding `art-local/EXA-001.webp` (20,276 B, one real frame). Art journeys on those previews:
  `adult-art` PASS rc=0 (needs no staged art — procedural AdultMotion band); `card-art-treatment` PASS rc=0 twice
  after a test-wait fix (`tests/card-art-treatment.journey.mjs`: wait helper treated `!img.naturalWidth` as the
  no-art leg, but art images became `loading="lazy" decoding="async"` in `40c8978`; probe showed
  `EXA-001-Dpg3OLTC.webp` HTTP 200 512×384 in ~100–300 ms; only the wait predicate changed, assertions unchanged;
  512×384 art, box 1.33 vs natural 1.33, `--tilt-y=9.2deg`). Push probe on 3 attached adb devices (`77aeb8a8`,
  `R5CW903N34B`, `adb-RFCW6046DDY-T9ArOq…`) → FAIL rc=1 on all 3 (tag `ember-R7DQ` absent); room store 149 rooms,
  only `R7DQ` has a subscription (seat a: 1, seat b: 0; mtime Dec 15 22:53, stale).
- **Round-2 peer review (adversarial, non-self; `tmp/fanout-20261219-3/peer-review-round2.md`):** A–D CONFIRMED
  with independent recomputation (first load 4 resources / 154,814 B encoded / 156,014 B transfer; budgets
  1,291,473 total / 197,607 index / 312,118 largest; D1 matrix 7 viewports; `manualChunks` not adopted);
  E PARTIAL — two stale `docs/OPEN-DECISIONS.md` lines (D6 "uncommitted", D9 old counts) fixed this pass
  (D9 now 73 of 81 import `tests/lib/splash.mjs`, 74 use `stepThroughSplash`).
- **D6 first-night journey receipt (`tests/first-night.journey.mjs`, new — 390×844, `/?nodemo&staticDev=1`):**
  `FIRST-NIGHT JOURNEY PASS (29 ok, 0 fail)` run 2026-12-19 ~17:25Z against the stripped preview
  (`tmp/fanout-20261219-3/dist-artstrip`, `BASE=http://127.0.0.1:4897`; log
  `tmp/fanout-20261219-3/first-night.log`): splash → both name fields → default setup has no adult deck /
  no consent chip → Mixup brings adult decks + consent chip and Start stays disabled → consent → Start →
  dock (one night persisted, ceiling 6, string cardId) → first deal lands on the own-ceiling card
  (level 6) → hub 9 `games-game-*` tiles with exactly one "Start here" badge on Cascade and Cascade the
  only first-pick tile → Cascade intro → Begin → run with 0 external requests → exit returns straight to
  the night (hub closed) → END → closing ritual → Celebration logs 1 night in `ember.v1`, clears
  `ember.night` → "Keep going" starts a live night → hub badges nothing → hub closes back to night →
  0 console/page errors.
- **Disk reclaim + preview audit + push probe receipts (2026-12-19 19:20–19:35Z; fanout-20261219-4; owner-approved
  reclaim, manifest-first deletes; receipt `tmp/fanout-20261219-4/reclaim/disk-reclaim.md`):** batch 2 deleted
  with full sha256 manifests `C:/tmp/inst-test` (417.4 MiB, 2541 files) and `C:/tmp/sentinel-test` (337.7 MiB,
  2 files), plus orphan dirs `ember-land4c-wt` (12 MiB) + `w1check-wt` (7 MiB; only their `node_modules`
  symlinks removed after the shared target was verified intact, then `rmdir`), and registered clean worktree
  `apkauto2-wt` (11 MiB; `git worktree remove`, detached `815d3b2` still resolves in the object store) —
  ~785 MiB. Held (not deleted): `ember-games-ux2-wt` (live preview `:4991`), anima output 1.8 GB + models
  25.9 GB (pending lane confirm + manifest), MRT2 fallback (`mrt2-onnx-conv` + `mrt2-models-pack-rebuild.zip`,
  until MRT3 passes acceptance), `qwen-candidates`, `semx-repo.bundle`, dirty trees, dirs written <24 h ago;
  candidates for owner confirm listed in `disk-reclaim.md`. C: 12.32 GiB free at 19:31Z (`disk-guard --check`
  rc=0). `:4174` PID 8512 and `:4183` PID 14816 stale previews (404, empty roots) STOPPED later in
  fanout-20261219-5 (exact PIDs, command lines verified); `:4173` PID 23528 kept. Preview audit `tmp/fanout-20261219-4/preview-ownership.md` (read-only): `:4173` PID 23528 started
  12/17 22:11 serves `/c/Users/HP/repos/ember/dist` (`index-CjjBVNPM.js`, byte-identical index.html/sw.js) —
  KEEP; `:4174` PID 8512 (`C:/tmp/fw-tower-counters`, empty) and `:4183` PID 14816 (`C:/tmp/fw-a11y`, empty)
  started 12/16 and return 404 — stopped in fanout-20261219-5 (exact PIDs). Push delivery probe
  `tmp/fanout-20261219-4/push-probe.md` + `probe-push.mjs` (read-only adb `dumpsys notification`, tag
  `ember-<ROOM_CODE>`; `node --check` rc=0, no-args usage rc=2) — run in fanout-20261219-5 on 3 devices, FAIL on all 3 (see the fanout-20261219-5 bullet).
- **Live site:** latest completed deploy is run `50430047186` on origin/master `6e9ac40` (pushed
  2026-12-19T02:11Z, success, `gh run list`); `node scripts/verify-live.mjs --expect-rooms
  laptop-2qk2tqap.tail044567.ts.net` → `VERIFY-LIVE PASS` re-run this pass against the current live
  (index 200, rooms URL baked, GamesHub chunk `GamesHub-DZQuQz2u.js` fetchable, VAPID key baked).
  Previous deploy run `50411504807` on `0c8eb76` also completed success. Local `master` is ahead 15 and (18 after `d375f54` + this STATUS commit)
  unpushed, so none of `6e78a50..d375f54` is deployed yet.
- **Hosted room store (D4 cutover done):** `C:/Users/HP/ember-rooms-live` now runs current `ember-work` code
  (`server/rooms.mjs`, `src/lib/net/room.ts`, minimal `node_modules` with `web-push`); canonical data dir
  `C:/Users/HP/ember-rooms-data` holds 141 room JSON at this pass (139 at the 02:20Z cutover measurement —
  the store is live and rooms keep arriving; backup `backups/20261218-pre-reconcile/`); listener
  `127.0.0.1:8891` (PID 48616, re-verified LISTENING this pass; startup log read
  `[rooms] listening ... rooms=139` at the 02:20Z measurement); `deploy/rooms-smoke.mjs` →
  `STORE SMOKE PASS`; subscribe probe with full body → `401 seat token required`; funnel still proxies
  `127.0.0.1:8891`. S21 always-on cutover still waits on the phone hostname.
- **Disk:** **12.32 GiB free of 476 GB (97% used; `node scripts/disk-guard.mjs --check` rc=0 at 19:31Z:
  "disk-guard: OK — 12.32 GiB free on C:\ (floor 8 GiB, via statfs)")** — up from 5.22 GiB at 18:45Z and
  1.27 GiB at 18:13Z after the owner-approved reclaim batch (receipt
  `tmp/fanout-20261219-4/reclaim/disk-reclaim.md`; free space is volatile — the hourly floor log swings
  1.49–9.0 GiB); 8.83 GiB at 19:55:58Z before the fanout-5 build (`disk-guard` OK), 7.76 GiB at 20:04Z
  (`disk-guard` LOW — below the 8 GiB floor; volatile, no build running). **Shared `dist/` was rebuilt in
  fanout-20261219-5** (`npm run build` rc=0 at 19:56:47Z, `disk-guard` OK 8.83 GiB; `.build-info.json` head
  `d375f54`, JS `index-CmwOzAS9.js`; details in the fanout-20261219-5 bullet above; before it `dist/` was
  stale: head `f48bb20`, `index-WT8nUdgs.js`). Isolated builds for the fanout-20261219-4 receipts went to
  `tmp/fanout-20261219-4/pwroot/dist` + `pwroot-rooms/dist` and were served on `:4899` + `:4900` (both
  stopped 18:41Z). The fanout-20261219-5 APK build went to `tmp/fanout-20261219-5/apk-dist` (previews
  `:4402`/`:4403`, both stopped 20:03Z), so shared `dist/` is the plain PWA build. `npm run build:apk` has
  **no** prebuild guard (no `prebuild:apk` script; it runs `postbuild:apk`; it overwrites `dist/` with the
  APK variant — restore with `npm run build`).
- **Hub roster: 9 `games-game-*` tiles by design.** `content/games.json` has 10 entries; the hub renders
  the 8 `kind: "minigame"` tiles plus the Hold That Thought roster row (`GamesHub.svelte` filters
  `kind !== 'minigame' && !closingRitual`), and excludes `anchor` ("The Anchor", `closingRitual: true`) —
  the closing ritual surfaces through the end-of-night flow, not the hub. Not a defect; the audit counts
  the same 9 (`tmp/fanout-20261219/audit2/audit.log`).
- **Blockers / open:** (1) **Disk headroom recovered but volatile** — 12.32 GiB free vs the 8 GiB floor at
  19:31Z (`node scripts/disk-guard.mjs --check` rc=0; was 5.22 GiB at 18:45Z); a plain `npm run build` can
  run again, but re-check free space before any build (hourly log swings 1.49–9.0 GiB). (2) **TV end-to-end
  receipt is UNKNOWN** — screen-cast + fullscreen stage on a TV has no receipt; the D7 TV line ships only if
  it lands. (3) Real-device push delivery not tested — read-only probe run on 3 attached
  devices 2026-12-19, tag `ember-R7DQ` absent on all 3 (`tmp/fanout-20261219-5/push-probe-run.md`); needs a
  subscribed phone on a live room + fresh partner move. (5) Staged art: `art-local/` holds 1137 webp (EXA–EXL 600, afterdark 141, closer 96, inferno 200, spark 100) in
  `ember-work` and in the main worktree `C:/Users/HP/repos/ember` as of 2026-12-21 — the 800 webp restored
  2026-12-19 (fanout-6, from the 800-PNG candidate set `C:/tmp/anima-lora-800`, a generated candidate
  dataset, not proven official source art — `C:/tmp/reviews/fanout-ember-20261219/art-source-depth5.md`)
  plus the 100 `spark-*` files completed the 900 staged set; `counts` and `check-status` gates green
  (`node scripts/count-registry.mjs --check` rc=0, `node scripts/check-status.mjs` 4/4 ok). (4) **D1 residual — owner
  design call:** tile-intro clamping is gone (`4b7f1d2`, contract-pinned), and the 7-viewport matrix shows 0
  clamp violations / no overflow / 0 errors with intro 114 px at ≥1024; the layout lab with options A/B/C is
  `docs/labs/gameshub-intro-layout-20261219.md` (+`.html`) — the lab recommends B (`minmax(150px,1fr)`,
  intro ≈154px), C (wide tiles >=1100px) held as owner escalation. D9 (#375) is landed (journey migration
  done; fresh HEAD isolated-build receipts in `tmp/fanout-20261219-4/fresh-build.md`). D10 (#376) is landed
  (`f3629f4`, receipts `422784f`/`932f129`; `manualChunks` not adopted). S21 always-on cutover still waits
  on the phone hostname.
- **Decks/cards: 1820 across 8 decks** (`docs/counts-registry.json` `decks.total`; spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200, extreme 620, mindfuck 400). Extreme `art_spec`
  coverage 620 cards. Art registry totals: cards 1820, staged 1137, resolvable 1137, corpus 1137; 0 staged/corpus cards outside decks.
- **Staged art: 1137 webp** (`docs/counts-registry.json` `artStaged.webp`, measured live from disk; EXA–EXL 600, afterdark 141, closer 96, inferno 200, spark 100).
- **Suites: 74 journey files, 125 unit suites, 18 net suites** (`npm test` unit chain: 129 entries incl. net/strip) (`docs/counts-registry.json` `tests`;
  `npm run counts`). Counts source of truth: `docs/counts-registry.json` (generated, never hand-edit).
- **Net tests run plain on Node 24** — `npm run test:rooms` passes without a custom loader (runtime relative
  imports in `src/lib/net` now carry `.ts`); hermetic room tests bind ephemeral ports (no fixed 8795/8797/8799/8899).
- **Landed 2026-12-17 (releases 3-5):** games parity (Trade + Blind Draw run template; two-phone rooms end
  screen with outcome/goal/tally + `Again` leaving to the hub — the room protocol has no in-place reset;
  full-run journeys; `docs/minigames.md` status/counts); `docs/audits/2026-12-17/` holds the worker reports.
  **Since then:** Stack minigame implementation at `02eefd9` (reducer + 11-game roster + spec corrections;
  `docs/stack-minigame-spec.md` now matches shipped rules); wave 0 at `a832218` (G0 guardrails: color-token/
  text-floor baselines, registry-completeness + live-region allowlist + root-md tests; D0 devex: disk-guard,
  worker-hygiene, journey-one, release-notes, roster-refresh, worktree-prune; P0: bundle budget, manifest
  icons/meta, SW build-asset precache + offline journey; C0: lint-copy rules + tests). Wave 1 landed at `45b66fa`:
  A Life 100 events (20/stage), shared `minigame-shared.css` + motion tokens, room Export/Delete UI +
  `docs/rooms-store-ops.md`, CustomDeck Try-example/inline-alert validation/export polish; reports and
  landing notes in `docs/audits/2026-12-18/` (`LANDING-RELEASE-8.md`, `LANDING-RELEASE-9.md`).
  full-run journeys; `docs/minigames.md` status/counts); `docs/audits/2026-12-17/` holds the worker reports;
Release 10 (wave 2) at `3ccece3`: `AppRoot.svelte` Svelte boundary + global error handlers render
  `RecoveryScreen.svelte` (reload / export local data / clear current night; recovery journey 16/16);
  Docs0 moved 32 dated docs into `docs/audits/<date>/` + `INDEX.md`; R2 adds append-only `reset` event
  so Trade/Blind Draw `Again` restarts the same room for both phones (net 33 new checks); M2 adds
  `?stackTestClock=1` seam + full 153-beat win journey (23/0); Q0 deflaked 6 journey files (landing
  fixed the offline SW wait to await cached index.html); reports in `docs/audits/2026-12-18/`.
Release 11 (wave 3) at `925ae20`: App.svelte split slice 1 (`lazy-screens.svelte.ts` + `app-wheel.ts`,
  1703 lines), PERF0 art-loading attrs + contract test + first-card measurement (`4517 ms` clean boot,
  `CLS 0`; PWA art stays APK-only per A4), top-level `two-phone-rooms.journey.mjs` (26/0 locally),
  Stack beat cue/tiered feedback/`haptics.tap()` + one-time coach line across all 7 minigames,
  `minigame-keyboard.journey.mjs` (91/0) + 320×568/844×390 and motion audit receipts; reports in
  `docs/audits/2026-12-18/` (`LANDING-RELEASE-11.md`). `npm test` 104 suites pass locally.
  Stack minigame implementation landed at `02eefd9` (spec: `docs/stack-minigame-spec.md`).

## Landed 2026-12-15 (historical; newest last unless noted)

- `a54378e` merge corpus-guard (support FF batch) · `6962ceb` merge adaptive-outcomes · `3d9accf` merge
  staging-queue · `d16b369` ceiling auto-8 · `04b177e` card-art layout fix · `08ca83d` strike-out draw filter +
  `5644312` Setup chips · `43f8ecc` per-card tag lint · `110a8cd`/`853305b`/`3a3c8ea` afterdark/curious/inferno
  tags · `a255a47` type baseline 9→0 · `14d3b40` privacy diagnostics · `a47a269` font-scale 1.3 contracts ·
  `e490dc0` seen-memory · `dda0f35` reactive registry · `017c769` timer hairline · `96d9012` card a11y ·
  `cfac366` safeword fuzz + C2b · `847c2ce`/`4caf6dd`/`f7aedc5` extreme tags.

## Verify the state yourself (under 1 minute)

```bash
git rev-parse --short HEAD          # the only HEAD claim worth quoting
git status --porcelain | wc -l      # 0 = clean
git log --oneline -5                # what the last five commits actually were
node scripts/count-registry.mjs     # every number in this file, from disk
node scripts/check-status.mjs       # drift guard: fails if this doc lies
```

## Drift guard

`node scripts/check-status.mjs` reads the `status:head=` and `status:counts=` markers above and fails when the head is not an ancestor of `HEAD`, when the counts disagree
with `count-registry.mjs`, when a local markdown link in `README.md` or `docs/plans/**` is broken, or when prose counts drift from the registry (README deck table/total, BLUEPRINT cards row, stale count tokens
outside `## History`). Unit tests: `node --experimental-strip-types --no-warnings tests/status-md.test.mjs`
(fixture-based logic + tolerant live-marker check); the suite is in `scripts/run-unit-tests.mjs` `UNIT_TESTS`.

## Open threads

- Decisions answered 2026-12-18 ([`docs/OPEN-DECISIONS.md`](OPEN-DECISIONS.md)): room store → S21 always-on
  (`docs/rooms-store-s21.md`; hosted store cutover to current code + 139-room data done 2026-12-18, S21
  always-on waits on the phone hostname), realtime rounds → abandon on silence (Cascade + Pulse two-phone
  modes built 2026-12-18; `docs/realtime-games.md`), A Life → hidden numbers (implemented).
- **Team decision record D1–D10** (2026-12-18, [`docs/plans/2026-12-18/07-decisions.md`](plans/2026-12-18/07-decisions.md)):
  per-decision current status — implemented / in-progress / deferred — is recorded in
  [`docs/OPEN-DECISIONS.md`](OPEN-DECISIONS.md) §4. Fanout-3 (#415–#420) is merged in `c322734`; D5's
  closing ritual moved the end-of-night flow (journeys migrated via `tests/lib/closing.mjs`), D9 (#375) is landed
  (journey migration done; fresh HEAD isolated-build receipts in `tmp/fanout-20261219-4/fresh-build.md`). D10 (#376) is landed in `f3629f4`
  (build-time `art_spec` strip; round-2 receipts + `manualChunks` decision in `docs/OPEN-DECISIONS.md` and
  `tmp/fanout-20261219-3/round2-report.md`). Full journey sweep on the stripped preview: 61 PASS, 2 expected SKIP, 7 explained
  non-regressions, 0 unexplained failures (see State now; `tmp/fanout-20261219-3/journeys-{a,b}.md`).
- Deploy gate: `gh run list --repo GalToast/ember --branch master --limit 1` — the last Pages run is the
  authoritative "what's live" number; the bundle hash above is what it shipped.

## History (dated snapshots)

The dated sections below are kept as history; where they disagree with "State now", "State now" wins.

### As of 2026-12-14 (branch `uiux-card-art` — awaiting sequencing)
- `2a24d82` off `f07523e`: staged-art cards get the approved treatment — full-width uncropped art, gold double
  frame, heat pips on art, deck eyebrow, deal-in flip/Ken Burns/shine/embers/3D tilt, deal haptic, tap-art
  fullscreen stage; no-art cards unchanged. Also fixes staged-art resolution (short-id filenames vs `extreme-`
  prefixed card ids — all 195 frames silently missed before). Card-art-treatment journey PASS (19 checks,
  APK build), adult-art/card-fit/consent PASS, npm test RC0, PWA re-verified art-free.
  Detail: `docs/uiux-cardart-receipt-2026-12-14.md`.

### As of 2026-12-13 (five lanes, all awaiting support/ef1b sequencing)
- `7a5d35f` off `2eb60fe`: Privacy Install section — real deferred PWA prompt (boot capture in main.ts,
  one-shot button), manual install steps, honest sideload APK copy. Full battery ALL 34 PASS.
- `1ca1518` off `23d8ce4`: gate secondary door — keep tonight under level 7 (ceiling→6 + redeal via reducer,
  private-path equivalent, count slot transfers; extreme-only lands warm). Unit 40 + journey green; battery
  ALL 35 PASS at `1ca1518`.
- `fbe8d7a`+`170e22a` off `7fafe23`: dismissible install reminder inside Setup safety rails (zero closed-state
  height; flow placement proved fold-breaking, rails placement verified) — genuine deferred-prompt button only,
  dismiss persists, appinstalled hides permanently. install-card journey green; battery ALL 35 PASS at `170e22a`.
- `519c979`+`6c390a9`+`91bbdf2`+session-carry fix off `743270c`: per-seat tokens (hash-only at rest) required
  on poll/stream/events — code+`?seat=` alone reads/impersonates nothing; pre-token seats release on load.
  seat-auth 27 + test:rooms + six two-phone journeys + battery ALL 34 PASS.
- `0f384fd`+`5b33e14`+`1a318d0`+`c1fc268`+`c26cd17` off `b10fac6`: level>=7 cards cannot deal until a
  safeword is set (reducer hold + prompt, Setup field, private-path gate). Journey + 30-assert unit green; full
  battery ALL 33 PASS at `c26cd17`.

### As of 2026-12-12 (branch `uiux-composed-merge` — awaiting ef1b verify/push-sequence)
- `0f17afd`+`b9eba41`+`44e702a` off `77e138a`: sig20 #11 zero-aria surfaces composed with support-lane hunks
  (visible CustomDeck labels, Privacy copy, consent-release waits/A3 — ported verbatim, main-tree duplicates
  diff empty at landing) + Shoot keyboard on arena. Full battery ALL 32 PASS at `44e702a`.

### As of 2026-12-10 (UNCOMMITTED — UI audit pass, owner-directed)
- `docs/ui-ux-critique-top20.md` — the ranked top-20 with evidence (26 Playwright shots + S23 @font_scale 1.3
  device pass + code lines); 16 fixed in-tree, 3 deferred with reasons (splash reorder, landing escape, bundle
  split), 1 withdrawn (#17, pinned contract strings).
- Fixes stacked on the uncommitted B-list lane's hunks (no revert): dock/pause legend, heat-matrix rail,
  sticky setup rail, chip fade, names clip cap, topbar icon cluster, games door out of the swipe surface,
  pointer-aware swipe copy, 11px micro-type floor (superseded: 12px floor), room-code hint + placeholder, landing chrome quiet, safe-top
  max(env), card-text selection, loopback banner in the hub, contract line in the rails, B8 reserve resized
  40→26px and made conditional (tap-targets 320×568 budget).
- Gates at time of writing: build green · check new=0 · lint green · **all 29 journey suites PASS**.
- Round-2 audit (same day): `docs/ui-ux-critique-round2.md` — the next 20, all OPEN, led by wheel label
  collisions at 390px, the undiscoverable custom-deck write action, shoot fallback targets off-viewport,
  A Life dropping the couple's names at the secret moment. Ledger correction recorded: round 1 = 17 fixed /
  1 withdrawn / 2 owner-gated open (#375, #376).
- Round-2 progress (same day, later): rows 17+18 FIXED (gradient rail band; short rail labels at ≤430px with
  the 44px tap floor restored after tap-targets caught the first attempt at 35/36/41px); row 19 CLOSED on
  device (S23 @1.3 re-shot: topbar two clean rows, banner live). Rows 21-22 added from that device pass:
  stale loopback rooms listed as "your move", and the rooms section eating the first hub screen at 1.3.
  qa:rooms: first attempt failed 6/6 on an env collision (workbuddy proxy on the store's default port);
  clean rerun on ROOM_PORT=8991 in flight. Peer review (read-only, logfare/deepseek-v4.1-flash) running;
  board …597193 carries a retraction: the 16:28 dist rebuild was MY rooms-qa job, not another lane's.
- qa:rooms clean-port result: 4 of 6 green; two harness bugs fixed in tests/net (hardcoded store port inside
  page.evaluate, then a Node-scope const dying in browser scope). The fix unmasked a rooms-lane question
  (UI room-create writes no identity in this build; blind-draw masks it by synthesizing one) — handed over
  with a probe bundle; hot-cold/trade stay red until that lands. Board …597194.
- Round-2 rows closed this pass: 6 (names drilled App → Closer → all six minigames with Player-one/two
  fallback; life deal reads "Fred" / "Hide it, pass to Christen"; seven game journeys fails=0) and 21
  (loopback room tag). Rows 1/2/22 remain open and unclaimed.
- Peer gate: REVIEW.md written at C:/tmp/ember-peer-review/REVIEW.md, SELF-LABELED rung-3 after four
  dispatch attempts (two stale lanes, one 429 death mid-review, one followup that ended unwritten);
  claims 1-5 CONFIRMED with falsifications; m26-private-sealed.png closes the sealed-card visual gap.
- Round-2 batch 2 (same day): rows 2 (custom-deck entry sentence), 8 (::placeholder override),
  16 (fmtNight with year) FIXED and 3 PARTIAL (clampIntoView; gold-ring legend still open).
  Round-2 ledger: 9 of 22 closed; design-call rows 1/4/22/13/14 await a deliberate slice.
  Gates: build green; custom/shoot/rooms/tokens/reporting journeys fails=0 on the private build.

### As of 2026-12-01, branch `ci/journey-gate`
- **HEAD `4459fb3`**, tree dirty only with another lane's svelte-check gate. `npm test` **rc=0** (36 chained
  steps, 25 PASS blocks) · `npm run test:rooms` **7 suites** · `npm run qa:rooms` **4/4** with a HEAD anchor ·
  `npm run check` 34 errors, baseline 36, **new 0**. Journey suites **34** (30 single-device + 4 two-phone).

### As of 2026-11-30, branch `ci/journey-gate`
- **HEAD `1b4a843`**, tree clean, pushed to `origin/ci/journey-gate` (4 branches on origin). `master` is the
  published branch: **`2ab12b8` (2026-11-19), 83 commits behind**, same package version `2.8.0`.
  `dist/` is not tracked — the live site is `deploy.yml`'s own build of master.
- **1,400 cards across 7 decks** (spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200,
  extreme 600).
- `npm test` is **29 steps**, and on 2026-11-30 with a freshly built debug APK it is **rc=0 — all 29 green
  on Windows for the first time** (1,790 assertions across the six tally blocks, 0 failures, 0 APK errors).
- **19 journey suites**, and they now include the two states no suite measured before: locked 320×568
  (Start bottom 489, warning readable) and the disclosure opened at 390×844 (chips 44 px).
- `npm run lint` green: decks clean, games valid, FIT OK (max 258 ≤ 260).
- `npm run check` green: errors 34 / baseline 36 / **new 0**.

## Gates and what they are for

| command | gates |
|---|---|
| `npm test` | **deck lint first**, then 26 node tests + `signing-verify` (Windows needs an APK; Linux skips loudly) |
| `npm run lint` | deck lint + games + fit envelope |
| `npm run check` | svelte-check + tsc against a baseline; only NEW diagnostics fail |
| `npm run test:journeys` | real-browser suites; needs a preview on `:4173` (`BASE=http://127.0.0.1:4173`) |
| `node scripts/near-dupe-audit.mjs` | trigram near-dupes; **in `npm test` as step 1** since 2026-11-29 |

Two traps worth knowing before you run anything:

- **`npm run build` no longer depends on `node_modules/.bin`** (2026-12-19): the `dev`/`build`/
  `build:apk`/`preview` scripts now call `node node_modules/vite/bin/vite.js …` (`docs/dev-commands.md`).
  Symptom of the old form: `'vite' is not recognized`. `build:apk` runs `postbuild:apk` (stamped and
  recorded), but it overwrites `dist/` with the APK variant — run `npm run build` after it to restore the PWA variant.
- **A build is only fresh if `dist/.build-info.json` says so.** `scripts/preview.mjs` refuses a stale tree
  (exit 6 for a different commit, exit 8 for a dirty one). Rebuild after the last commit — it is 3 seconds.

## Open decisions

| # | decision | owner | state |
|---|---|---|---|
| 1 | **Deploy `master`** — fast-forwards 83 commits: the one-screen setup surface (vibes + heat matrix), the 620-card extreme deck, `content/games.json` (+199 lines), 4 deck edits | Fred | **landed** — master deployed 2026-12-17 (live `index-GDsFGEVx.js`); historical gate note: **Gate verified in `.github/workflows/deploy.yml`**: job 1 = build + 19 journeys on `ubuntu-latest`; job 2 = `check` + `lint` + `npm test` + build + `deploy-pages`. So a broken bundle cannot publish — provided `npm test` is green on Linux, where `signing-verify` returns 0 after a LOUD skip (verified by reading the guard: `if (process.platform !== 'win32') { ...; return; }`) |
| 2 | ~~R1 landing~~ **LANDED `3318929`** — vibes are the only selector, deck chips behind one 44 px disclosure, a fixed vibe renders `deck fixed by this vibe` instead of disabled deck chips | Fred authorized | 19/19 journey suites pass (415.6 s, exit 0) against `index-YVkthsTg.js`; measured: locked 320×568 fits (Start bottom 489, warning readable), opened 390×844 adds 50 px and still does not scroll, chip height 44 px |
| 3 | **E (limits-first)** — needs a per-card content tag across 1,820 cards | Fred / muse | costed in [`content-tags.md`](./content-tags.md); not started |
| 4 | **ROLI v0.3.0 ship** | Fred | artifacts deleted (verified: not in the phone archive either); a cold Rust rebuild wants 10–15 GB against ~7 GB free |

## Where the knowledge lives

- [`setup-surface.md`](./setup-surface.md) — the one-screen budget, six removed duplicates, three rejected designs, seven layout traps
- [`art-pipeline.md`](./art-pipeline.md) — cap/soften/type rules, the two exempt lists, the stripper rule
- [`state-ownership.md`](./state-ownership.md) — which reducer owns which slice
- [`content-tags.md`](./content-tags.md) — what limits-first would cost
- `CONTENT-GUIDE.md`, `CRITIQUES.md`, `DISPATCH.md` — content voice, open critiques, dispatch rules