# Status — where this repo actually is

**Read this before trusting any board message about this repo.** Three different HEADs were quoted on the
switchboard within one hour on 2026-11-29, all of them true when posted and two of them stale by the time
they were read. A message decays; this file is regenerated from measured facts and guarded against drift.

<!-- status:head=f48bb20 -->
<!-- status:as-of=2026-12-19T15:23:00Z -->
<!-- status:counts={"generatedFrom":"scripts/count-registry.mjs","decks":{"total":1820,"byDeck":{"afterdark":{"cards":150,"adult":true},"closer":{"cards":100,"adult":false},"curious":{"cards":150,"adult":true},"extreme":{"cards":620,"adult":true},"inferno":{"cards":200,"adult":true},"mindfuck":{"cards":400,"adult":true},"slowburn":{"cards":100,"adult":false},"spark":{"cards":100,"adult":false}},"extremeArtSpec":620},"artStaged":{"present":true,"webp":800,"byPrefix":{"EXA":50,"EXB":50,"EXC":50,"EXD":50,"EXE":50,"EXF":50,"EXG":50,"EXH":50,"EXI":50,"EXJ":50,"EXK":50,"EXL":50,"inferno":200},"registry":{"source":"docs/art-registry.json (scripts/build-art-registry.mjs)","generatedFrom":{"commit":"02eefd9","corpusSrc":"C:/tmp/ember-art-full-recovery"},"totals":{"cards":1820,"staged":800,"resolvable":800,"corpus":195,"stagedNotInDecks":[],"corpusNotInDecks":[]},"stagedCards":800}},"tests":{"journey":69,"unit":104,"net":17}} -->

## State now — 2026-12-19 (measured at `f48bb20`, 15:23Z)

- **Working tree HEAD `f48bb20`** — merge of origin/master (`6e9ac40`) into local master; `master` is
  **ahead 5 / behind 0**; unpushed: `6e78a50` (journey diagnostic: print game ids on the life
  prompt-order failure), `4b7f1d2`, `4465b81`, `1370b88`, merge `f48bb20`. Tracked tree clean; untracked
  only (`current-rooms-full.log`, `current-seat-auth.log`, `tmp/`). **Merged in from origin/master:**
  `7c4a4de` pulse journey treats HTTP >=400 as an error; `68aa039` + `9038890` rooms close SSE
  streams/connections on shutdown; `0b5e859` svelte gate counts checked files from machine output and
  fails on zero files. **Landed locally:** `4b7f1d2` unclamps hub tile intros (`.chip-intro` drops
  line-clamp / `-webkit-box` / `overflow:hidden`; a contract check in `tests/games-frame-contract.test.mjs`
  forbids re-clamping — passes, `tmp/fanout-20261219-2/contract.log`); `4465b81` repairs
  `tests/games-frame-audit.mjs` (splash begin click, hold-thought roster, visibleRect overlap clipping,
  closer dock wait) — audit **FIT OK** at 360x780 and 1280x720, hub roster 9 games, 0 console errors
  (`tmp/fanout-20261219/audit2/audit.log`); `1370b88` vite scripts via `node node_modules/vite/bin/vite.js`
  + `postbuild:apk` + `docs/dev-commands.md`.
- **Journeys re-run green at `1370b88`** (isolated preview `:4195`, separate lane; logs written
  14:54–14:56Z): `OFFLINE-PREFETCH JOURNEY PASS` (`C:/tmp/ember-offline-prefetch-4195.log`),
  `SW-UPDATE JOURNEY PASS` (`C:/tmp/ember-sw-update-4195.log`), `LIFE JOURNEY PASS (60 ok, 0 fail)`
  (`C:/tmp/ember-life-4195.log`) — zero FAIL lines in all three. That closes the three named journey fails
  carried in the previous State now; the rest of the fanout-4 triage (6 timeouts/env + 1 server-loss +
  1 unclear, `C:/tmp/pi-main-fanout-20261218/journey-fail-triage.md`) has not been re-run.
- **Live site:** latest completed deploy is run `50430047186` on origin/master `6e9ac40` (pushed
  2026-12-19T02:11Z, success, `gh run list`); `node scripts/verify-live.mjs --expect-rooms
  laptop-2qk2tqap.tail044567.ts.net` → `VERIFY-LIVE PASS` re-run this pass against the current live
  (index 200, rooms URL baked, GamesHub chunk `GamesHub-DZQuQz2u.js` fetchable, VAPID key baked).
  Previous deploy run `50411504807` on `0c8eb76` also completed success. Local `master` is ahead 5 and
  unpushed, so none of `6e78a50..f48bb20` is deployed yet.
- **Hosted room store (D4 cutover done):** `C:/Users/HP/ember-rooms-live` now runs current `ember-work` code
  (`server/rooms.mjs`, `src/lib/net/room.ts`, minimal `node_modules` with `web-push`); canonical data dir
  `C:/Users/HP/ember-rooms-data` holds 141 room JSON at this pass (139 at the 02:20Z cutover measurement —
  the store is live and rooms keep arriving; backup `backups/20261218-pre-reconcile/`); listener
  `127.0.0.1:8891` (PID 48616, re-verified LISTENING this pass; startup log read
  `[rooms] listening ... rooms=139` at the 02:20Z measurement); `deploy/rooms-smoke.mjs` →
  `STORE SMOKE PASS`; subscribe probe with full body → `401 seat token required`; funnel still proxies
  `127.0.0.1:8891`. S21 always-on cutover still waits on the phone hostname.
- **Disk:** 9.0 GiB free of 476 GB (99% used; `df -h /c` 15:26Z) — above the `scripts/disk-guard.mjs`
  8 GiB floor (`--check` rc=0: 9.01 GiB via statfs). It dipped to ≈7.5 GiB at 15:20Z during the orphan
  cleanup (`--check` rc=1 then), so re-check before plain builds; below the floor `npm run build` is gated
  and needs `SKIP_DISK_GUARD=1`. Verified at this HEAD: `SKIP_DISK_GUARD=1 npm run build` exit 0
  (`tmp/fanout-20261219-2/build.log`; `dist/.build-info.json` head `f48bb20`, built 15:09Z).
  `npm run build:apk` has **no** prebuild guard (no `prebuild:apk` script; it runs `postbuild:apk`; it
  overwrites `dist/` with the APK variant — restore with `npm run build`).
- **Hub roster: 9 `games-game-*` tiles by design.** `content/games.json` has 10 entries; the hub renders
  the 8 `kind: "minigame"` tiles plus the Hold That Thought roster row (`GamesHub.svelte` filters
  `kind !== 'minigame' && !closingRitual`), and excludes `anchor` ("The Anchor", `closingRitual: true`) —
  the closing ritual surfaces through the end-of-night flow, not the hub. Not a defect; the audit counts
  the same 9 (`tmp/fanout-20261219/audit2/audit.log`).
- **Blockers / open:** (1) **TV end-to-end receipt is UNKNOWN** — screen-cast + fullscreen stage on a TV has
  no receipt; the D7 TV line ships only if it lands. (2) Real-device push delivery not tested. (3) **D1
  residual — owner design call:** tile-intro clamping is gone (`4b7f1d2`, contract-pinned), but the desktop
  intro column is still narrow (measured ≈116px, `tmp/fanout-20261219-2/design-lab.md`); the layout lab with
  options A/B/C is `docs/labs/gameshub-intro-layout-20261219.md` (+`.html`) — the lab recommends B
  (`minmax(150px,1fr)`, intro ≈154px), C (wide tiles >=1100px) held as owner escalation. (4) Disk headroom
  is tight (9.0 GiB free vs the 8 GiB floor at 15:26Z; it dipped to 7.5 GiB at 15:20Z) — run
  `node scripts/disk-guard.mjs --check` before plain builds (see Disk above).
- **Decks/cards: 1820 across 8 decks** (`docs/counts-registry.json` `decks.total`; spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200, extreme 620, mindfuck 400). Extreme `art_spec`
  coverage 620 cards. Art registry totals: cards 1820, staged 800, resolvable 800, corpus 195; 0 staged/corpus cards outside decks.
- **Staged art: 800 webp** (`docs/counts-registry.json` `artStaged.webp`, measured live from disk).
- **Suites: 69 journey files, 104 unit suites, 17 net suites** (`npm test` unit chain: 108 suites incl. net/strip) (`docs/counts-registry.json` `tests`;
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
  closing ritual moved the end-of-night flow (journeys migrated via `tests/lib/closing.mjs`), and D9 (#375) /
  D10 (#376) are not started. Full journey suite (57 of 69) not run since the merge.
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