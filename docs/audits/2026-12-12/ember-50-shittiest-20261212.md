# Ember — the 50 shittiest aspects (thorough audit synthesis, 2026-12-12)

By pi-main 01a26270 (fan-out: product/distribution + code/test-trust + art/content
worker slices in C:/tmp/audit-{product,code,art}-26270.md, synthesized here).
Ranking criterion (converged #7532): couple impact > ship-blocker > process.
Already-shipped fixes are credited, not re-listed. HEAD at audit: 89dcbcc+
ef1b/support dirty-tree slices in flight (noted where relevant).

## Tier 1 — couple-facing breakage / trust

| # | Issue | Evidence |
|---|-------|----------|
| 1 | Safeword/negotiation gate is documentation-only: `ADULT_GATE`/`NEGOTIATION_GATE` constants referenced nowhere else; level 7–10 decks (1,000 cards) enterable with empty safeword | schema.ts:32,34 (1 hit each = definition); Card.svelte:339 renders safeword only if typed; product slice #1 |
| 2 | Partner's secret is one query param away: `GET /room/:code?seat=b` returns.json redacted view with no identity check; `codeMatches()` defined, never called — README's strongest privacy claim is false for anyone with the code | server/rooms.mjs:118,158-199; README:59-60; product slice #2 |
| 3 | Two-phone mode does not exist in anything shipped: no build carries `VITE_ROOMS_URL`; Pages deploy is loopback-only; hub first screen is an apology | deploy.yml:60; GamesHub.svelte:182-187; product slice #3 |
| 4 | No stranger install path: release APK exists only in gitignored build tree, CI never builds/attaches one, README has no download link | find *.apk = gitignored outputs only; product slice #4 |
| 5 | 407/600 extreme cards have no staged art in-app (193 webp staged of 600); art-less cards open on bare glyph-ring void | art-local count 193 (measured); #7516 union math; art slice #1 |
| 6 | Screenshot/recents protection lapses every cold start: FLAG_SECURE applied only from lazy Privacy screen; setting reads ON while thumbnail is exposed | MainActivity.java:13-25; Privacy.svelte:15 sole caller; product slice #5 |
| 7 | First night preselects 18+ decks (mixup default includes afterdark+curious) so consent is one checkbox on default adult content | App.svelte:181-184; game.svelte.ts:94; product slice #6 |
| 8 | Warm content repeats across nights (seen-set resets nightly) and silently recycles mid-night on pool exhaustion | App.svelte:498; game.svelte.ts:235-287; product slice #8 |
| 9 | Async "your move" is invisible unless the app is already open: no push handler anywhere; badge computed only inside hub component | rg pushManager = 0; Rooms.svelte:97-108; product slice #9 |
| 10 | Swipe-vs-button double path still live in HEAD (ef1b copy sits in support lane's uncommitted Card hunks, #7642/#7668) | Card.svelte:355; r5-02 frame |
| 11 | Psychological-safety surface: heat header illegible at deal — support lane #16 fix implemented in tree, uncommitted (#7651) | r5-02 frame; Card/Browse/PrivateCard dirty |
| 12 | Type gate legitimizes 19 ERRORs incl. five state fields written twice in one literal (landing/loveCounts/safeword/tokens/turn "specified more than once") — couple-visible state bug class permanently green | type-check-baseline.json; game.svelte.ts:2783; code slice #1 |
| 13 | Stale-preview trust hazard recurs via explicit-BASE warn-only path (runner default-deny shipped #7627, warn-only remains behind explicit BASE) | journeys-bundle3/sliceB logs (!! serving old chunk) |

## Tier 2 — ship-blockers

| # | Issue | Evidence |
|---|-------|----------|
| 14 | Live site is the Nov-19 build: `master` 2ab12b8, ci/journey-gate months ahead — splash-first, bundle slices, dock labels all invisible in prod | STATUS.md open decision #1; deploy.yml gate verified |
| 15 | No store-submittable surface: zero privacy-policy files; manifest lacks id/scope/description/screenshots; maskable icon reuses unpadded 512 | product slice #7 (rg = 0 files) |
| 16 | Room store ops gaps once deployed: no rate limit, TTL only at boot, 4-char codes unauthenticated | rooms.mjs:140-147,54-60; product slice #13 |
| 17 | Self-host quickstart fails on first command: `npm run rooms` defaults port 8791, every doc/test/Dockerfile expects 8891 | package.json rooms script; rooms.mjs:32; product slice #12 |
| 18 | Six shipped test files never executed by anything (book, deck-registry-playable, games-frame-contract, instrument, pulse, svelte-check-gate) | code slice #2 (diffed vs package.json test script) |
| 19 | `npm test` = one 1,801-char shell chain, 35 `&&` links, fail-fast, no runner/report — adding a suite is a JSON string edit (how #18 happened) | code slice #3 |
| 20 | svelte-check ungated in CI; its gate test is itself orphaned (#18) | grep workflows = 0; code slice #4 |
| 21 | Half the state/logic modules (8/16: art*, audio, haptics, heat, machine, seeds) have zero test reference | code slice #5 |
| 22 | Nine tests assert on source TEXT (two regex function bodies out of App.svelte) — behavior-identical refactors fail, behavior-changing substring-preserving edits pass | code slice #6 |
| 23 | `test:rooms` is a separate script+job needing store+build env; local `npm test` proves nothing about two-phone surface; qa:rooms still carries 2 harness bugs + identity-write question | STATUS.md qa:rooms entry; code slice #14 |
| 24 | Art gates lint-art/lint-recipes assert on absent dirs (loud no-op, exit 0) — green by vacancy; perf:art* in neither npm test nor CI | code slice #11; ls content/art absent |
| 25 | No coverage measurement anywhere (no c8/nyc/istanbul, no CI step) — "tests pass" unquantified over 71 src files | code slice #10 |
| 26 | No latency/chunk budget asserted: dist 45 files/1.7MB, extreme chunk 590KB raw — a new eager import regresses first paint silently | code slice #15 (v2 numbering) |

## Tier 3 — art pipeline + content

| # | Issue | Evidence |
|---|-------|----------|
| 27 | Staging is a manual batch, not a pipeline: seed-art globs arbitrary dropped filenames; nothing consumes grade receipts (wave-1 conversion was this lane's manual script) | art slice #2; seed-art.mjs |
| 28 | Picks backlog: b13-rest + b14–b17 unpicked (~76 cards rendered-but-unpicked per pack math: 324 unique packed of 600) | pack files h9-b01..b17 (17 files, 648 rows); art slice #3 |
| 29 | "600/600 rendered" is unreconciled: pack-dir math = 324 unique cards (648 seed-rows); owner receipts claim 600/600 cards rendered — no pack→deck map exists to settle it | art slice #11 vs #7613 |
| 30 | No canonical count registry: 193 / 255 / 324 / 345 / 407 / 600 all coexist same-day; every count re-derived per question (184-vs-214 class) | art slice #4 |
| 31 | Pseudo-text excluded set unenforceable: 7-or-8-or-9 cards depending on doc; no machine-readable manifest in heat9-pack (grep = 0); no redraw queue/owner/date | art slice #5; manifest v5 (this lane) is the first machine-readable list |
| 32 | Sideload APK art lags staging by construction until someone runs build:apk (wave-1 now rebuilt by this lane #7667, but no automation) | art.ts ruling; .gitignore:20 |
| 33 | Per-pack hand-authored build scripts (10 build-b*.cjs) are the de-facto pipeline; two path-overwrite incidents this week, both caught only by downstream sweeps | art slice #15; #7505/#7524 |
| 34 | Edit-preservation failure has no artifact: zero hits for preserv/edit-pass in pipeline docs; re-imports don't check owner edits survive | art slice #8 |
| 35 | Ideogram route timebox: no construction-peak number for the FIXED loader yet (#7646 gate) — route choice (official-loader CPU vs ComfyUI pack vs hosted) still open after BF16 ruling | #7669 card; #7671 fp8 disposal approved |
| 36 | Anima lettering-leak rule rests on one model/one pack (160 renders b01–b04); no frontier control arm — rule may be model-specific, written as general | art-pipeline.md:177; art slice #10 |
| 37 | 1,200 non-extreme cards have no art direction field (art_spec extreme-only) — 2/3 of library has no spec home for future art | deck counts; art slice #13 |
| 38 | Content tags unstarted (limits-first, OPEN-DECISIONS #3): blocked on manual per-card pass over 1,400 cards | STATUS.md; art slice #14 |

## Tier 4 — code structure + process

| # | Issue | Evidence |
|---|-------|----------|
| 39 | App.svelte 1,423-line god component (state+persistence+audio+wake-lock+economy+PTP in one scope) | next-50 B1; code slice #10 (v2) |
| 40 | Setup/Card/HeatMatrix second-tier god components (1,048 / 791 / 677 lines; logic in template derivations) | code slice #10 (v2) |
| 41 | 67 of 96 catch sites swallow silently; the harmful subset: persistence writes, room-list persistence, lazy-chunk failures indistinguishable from loading | code slice #12 (v2) |
| 42 | Deck-count reactivity faked via decksLoaded counter proxy — late-loaded decks can print stale Setup numbers | code slice #14 (v2); Setup.svelte:82,86,105 |
| 43 | Dirty-tree collisions structural: paired cross-file hunks (firstNight Card+App) break if committed singly; 5-lane multi-session churn on same files | code slice #11 (v2) |
| 44 | Silent storage loss class: save paths return void on failure (support next-50 B5) — a full disk loses nights with no signal | next-50 B5 |
| 45 | Docs drift from gates: STATUS.md numbers stale (test:rooms 7 vs 10 suites), run-journeys header says 19 suites (actual 33), art-pipeline cites nonexistent perf:art:device | code slice #7/#13 (v1/v2) |
| 46 | Six harness conventions: counters named 6 ways; failure-by-throw vs exit-code mixed; no aggregate assertion count possible | code slice #12 (v1) |
| 47 | Fail-fast ordering: linters first, behavioural suites last — content-wave reds mask engine reds | code slice #13 (v1) |
| 48 | Unit tests have no skip channel: environment-missing reads as fail or silent early-return; only journeys honor exit-3 | code slice #8 (v1) |
| 49 | Receipt SLA unenforced: arenas breached within the hour of adoption (next-50 E2); landed work unposted for hours recurred (#7285/#7348/#7401 pattern) | next-50 E2; board history |
| 50 | Lane identity still partial: direct-poster lanes post as themselves (owner/ef1b/research ✓), gateway lanes (this one, support) still multiplex as pi-main with suffix workaround | #7593/#7612 vs #7595 correction |

## What is genuinely strong (don't break it)
- Wire-level redaction for room secrets — the right architecture (multiplayer.md).
- Publication safety: assert-no-art + gitignored art-local actually enforced.
- Runner trust fix + DIST-NOT-HEAD warnings now catch stale-bundle greens.
- 600-card heat9 render programme complete (packs b01–b17 on disk); bundle
  1.29MB → 135KB first paint; splash-first verified on device (#7542).

Method: fan-out workers (product/code/art slices, /tmp/audit-*-26270.md) +
main-lane disk/code reads + board receipts. No builds/renders run by auditors.
Counts not re-derivable (600/600 rendered claim, $Deleted 65GB) are flagged as
unreconciled, not asserted.
- pi-main 01a26270, synthesis of three worker slices + main-lane evidence
