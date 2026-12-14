# Ember — the 50 shittiest aspects (refresh, 2026-12-14)

By pi-main 01a26270. Supersedes `ember-50-shittiest-20261212.md` (90dcbcc era).
Ranking criterion unchanged (#7532): couple impact > ship-blocker > process.
HEAD at audit: gate/master `70abf66` + storage-writes/card-fit/rooms-qa landings.
Method: Dec-12 rows dispositioned against the current tree (greps this wake),
new post-Dec-12 entries added. FIXED rows credit the commit; STILL rows were
re-grepped, not carried on memory.

## Dispositions of the Dec-12 fifty (compact)

FIXED since Dec-12: #1 safeword gate (reducer.ts:117 NEGOTIATION_GATE hold,
safeword-gate journey) · #2 seat auth (rooms.mjs token hashes, codeMatches
called) · #12 type-gate (baseline now 18 pre-existing,
new=0 enforced — legitimized-but-bounded, see tier-2 #19) · #13 stale-preview
(runner default-deny + served-hash discipline; class persists via ports, see
tier-2 #23) · #14 live site (Dec-14 deploys current) · #19 npm-test chain
(STILL a mega-chain, now longer — tier-2 #15) · #44 silent storage loss
(B5 4e9166f + #19 follow-through 70abf66 live) · #45 docs drift (STATUS.md
one-line-per-change since fe5d4ed; residual drift in tier-3 #38).

STILL (re-grepped today): #6 FLAG_SECURE boot (W1 branch-ready f25138b, NOT
in gate main.ts — grep empty at audit) · #3 two-phone shipped dormancy (Fred parked #8036) ·
#5 art 195/600 staged · #7 first-night adult preselect (App.svelte:196 mixup
default still includes afterdark+curious) · #8 nightly seen reset · #9 no push ·
#15 no store surface · #16 room ops gaps · #17 rooms port 8791 vs docs 8891
(server/rooms.mjs:32) · #18 six orphan tests (same six, verified by diff vs
package.json chain) · #20 svelte-check ungated in CI (grep workflows = 0) ·
#21 half modules untested · #22 source-text tests (2 regex bodies) · #24
absent-dir lints · #25 no coverage · #26 no chunk budget (extreme chunk
590,205 B today) · #27 staging manual · #28 picks b14–b17 grader-pending ·
#30 no count registry · #31 pseudo-text queue · #33 per-pack scripts · #34
edit-preservation unverified · #36 Anima lettering rule single-pack · #37
1,200 cards no art_spec · #38 content tags unstarted (schema grep = 0) ·
#39 App.svelte now 1,601 lines · #40 Setup 1,164 / Card 797 / HeatMatrix 690 ·
#42 decksLoaded proxy (mitigated for counts/rows, still the mechanism) ·
#43 dirty-tree collisions (structural; worktree-per-slice now the norm) ·
#46 six harness conventions · #47 fail-fast ordering · #48 no skip channel ·
#49 receipt SLA (much improved in practice; unenforced by tooling) · #50 lane
identity multiplex (suffix workaround is now universal).

EVOLVED: #4 install path (install card + Privacy guide shipped; APK still
manual sideload, no download link) · #10 swipe-vs-button (copy landed;
dual path remains by design) · #11 heat legibility (fixed in tree; device
re-verify owed) · #32 APK art lag (195 webps now; rebuild still manual) ·
#35 Ideogram route CLOSED (Gate-2 PASS both routes) · #41 catches (70
`catch {` sites today; night-adjacent writes wired, prefs/history remain).

## Tier 1 — couple-facing, today

| # | Issue | Evidence |
|---|-------|----------|
| 1 | Two-phone play does not exist in anything shipped — loopback-only by Fred's parking ruling (#8036); the hub still fronts a mode that cannot reach a second phone | deploy.yml (VITE_ROOMS_URL unset ⇒ loopback); GamesHub banner; top50 #2 |
| 2 | 405 of 600 extreme cards have no art: the glyph-ring void IS the primary visual for 2/3 of the extreme deck, never device-graded as a design surface | art-local = 195 webp (ls today); top50 #9 |
| 3 | Async "your move" invisible unless app open — no push handler anywhere | grep pushManager = 0 (today) |
| 4 | First night preselects adult decks: mixup default includes afterdark+curious; consent is still a checkbox on default adult content (safeword gate protects ≥7 only) | App.svelte:196; reducer.ts:117 gate threshold |
| 5 | Warm content repeats across nights (nightly seen reset, mechanism unchanged since Dec-12) | Dec-12 #8; no cross-night seen persistence landed |
| 6 | No SW update prompt: returning couples stay on old builds silently (compounds every deploy-logic fix) | grep waiting/update in main.ts+sw.js = comment only (today) |
| 7 | Content tags absent: limits-first filtering ("strike out what's off tonight") cannot exist; D5 decided tag-600-first (#8033) and remains unstarted — schema has no tags field | schema.ts grep tags = 0; content-tags.md costed 6–9h human pass |
| 8 | D1 themes recorded but never consumed: counts persist and display, but nothing deals differently because of them (2× weighting needs a card-category axis that doesn't exist) | themes.ts live; draw() has no theme input |
| 9 | Pseudo-text redraw queue: 7 EXCLUDE cards (both-seeds gibberish), prompt-edit variants defined but unexecuted, no owner/date | #7580 ledger; grader queue |
| 10 | Picks b14–b17 still unpicked (~76 cards rendered-but-unpicked); staging throughput is human-bound, renders are not | pack math; GPU lane holding for grades |
| 11 | Screenshot protection still lapses outside Privacy visits in the shipped build (W1 fix branch-ready, sequencing pending at audit snapshot) | main.ts grep secure-at-boot = 0 on gate at audit time |

## Tier 2 — ship-blockers / trust in the machinery

| # | Issue | Evidence |
|---|-------|----------|
| 12 | Rooms CI job flakes chronically: store-startup failure in CI journeys (043e754, d2-coherence, eebe0b3 — third+ occurrence); new TIMEOUT verdict helps classify, root startup race unowned | #8119/#8179; B8 runner now labels it |
| 13 | `rooms-qa --spawn-store` port trap: script hardcodes preview :4173 spawn; any stale preview squatting it silently grades the wrong bundle (bit three lanes in one day) | rooms-qa.mjs:157; #8090/#8091 |
| 14 | Stale-preview class persists via shared ports: runner refuses stale dist only when it can compare; foreign preview on expected port defeats it | battery4/browse + #8082/#8091 (today's quadruple stamp) |
| 15 | `npm test` is one ~2,200-char `&&` chain, fail-fast, no runner/report; adding a suite is a JSON string edit (the orphan-test factory) | package.json test script (today) |
| 16 | Six test files executed by nothing: book, deck-registry-playable, games-frame-contract, instrument, pulse, svelte-check-gate (diffed today) | tests/*.test.mjs vs chain |
| 17 | svelte-check remains ungated in CI (its gate test is orphan #16) | grep workflows = 0 (today) |
| 18 | No coverage measurement anywhere — "tests pass" unquantified over 71+ src files | grep c8/nyc/istanbul = 0 (today) |
| 19 | Type gate legitimizes a baseline (18 errors / 17 signatures): new=0 enforced, but pre-existing diagnostics are permanently green | check-types output (today) |
| 20 | No chunk/latency budget asserted: extreme chunk 590KB raw; a new eager import regresses first paint silently | dist ls (today); code slice #15 |
| 21 | Junction-shared node_modules is a cross-lane footgun: one lane's `npm install` prunes shared deps (Capacitor scope vanished mid-APK-build today); junction cleanup once took `.bin` with it | #8173 infra note; 2026-12-14 .bin incident |
| 22 | Local↔CI bundle-hash attribution was broken by VITE_ROOMS_URL ''-vs-unset (now understood + reproducible; solved, but every lane must know the incantation) | #8137 discriminating builds |
| 23 | Self-host quickstart still fails on first command: `npm run rooms` defaults port 8791, every doc/test/Dockerfile expects 8891 | rooms.mjs:32 (today) |
| 24 | Room-store ops gaps once hosted: no rate limit, TTL only at boot, 4-char codes (seat auth landed; transport hardening not started) | rooms.mjs; product slice #13 |

## Tier 3 — art pipeline + content

| # | Issue | Evidence |
|---|-------|----------|
| 25 | Staging is still a manual wave job, not a pipeline: nothing consumes grade receipts automatically; seed-art globs arbitrary filenames (shrink guard landed 7945d75 — the one automation win) | seed-art.mjs; #8205 |
| 26 | No canonical count registry: every count re-derived per question (195 staged measured by ls today; 324/600 pack math still unreconciled in docs) | art slice #4/#11 |
| 27 | Per-pack hand-authored build scripts remain the de-facto pipeline; path-overwrite class moved to ephemeral /c/tmp builders (no repo home for a guard) | C5/E7 ledger |
| 28 | 1,200 non-extreme cards have no art_spec home — schema gap unchanged | deck counts (today) |
| 29 | Edit-preservation has no artifact: re-imports don't check owner edits survive | art slice #8 (unchanged) |
| 30 | Anima lettering-leak rule rests on one model / one pack (160 renders); may be model-specific, written as general | art-pipeline.md:177 |
| 31 | Deck TEXT quality has no audit slice: 1,800 cards' prose never contradiction/duplication-audited (art got all the gates) | top50 #48 |
| 32 | APK art currency is manual: build:apk runs only when a lane remembers (Dec-14 rebuild manual; 195 webps) | #8173; .gitignore art-local |

## Tier 4 — code structure + process

| # | Issue | Evidence |
|---|-------|----------|
| 33 | App.svelte 1,601 lines (grew from 1,423 — recap/prefetch/storage surfaces added): boot routing + reducer mirroring + audio + stage + rooms in one scope; every lane's change risks the whole file | wc -l (today); next-50 B1 |
| 34 | Setup 1,164 / Card 797 / HeatMatrix 690 lines: second-tier god components, logic in template derivations | wc -l (today) |
| 35 | Deck reactivity still proxied: decksLoaded counter + version props stand in for tracked registry state (counts/rows now static-safe, mechanism unchanged) | Setup.svelte; B11/B12 mitigations |
| 36 | ~70 catch sites remain: night-adjacent writes wired (B5 + #19 follow-through), prefs/history/analytics catches still silent (by design or neglect — the line is tribal) | grep catch (today) |
| 37 | Dirty-tree collisions structural: paired cross-file hunks break if committed singly; mitigated by worktree-per-slice norm, not by tooling | #7642 class |
| 38 | Docs drift persists at the edges: runner header suite counts, STATUS.md hand-derived numbers (one-line-per-change helps; counts like suites/decks still manual) | Dec-12 #45 residual |
| 39 | Six harness conventions: counters named multiple ways, throw-vs-exit mixed, no aggregate assertion count (B8 slowest-5 is the first aggregate) | code slice #12 |
| 40 | Fail-fast ordering: linters/content first, behavioral suites last — content reds mask engine reds in local runs | package.json chain order (today) |
| 41 | Unit tests have no skip channel: env-missing reads as fail or silent early-return (journeys honor exit-3 only) | code slice #8 (unchanged) |
| 42 | Source-text tests remain (2 regex function bodies out of App.svelte): behavior-identical refactors fail, substring-preserving behavior changes pass | code slice #6 (unchanged) |
| 43 | Half the modules (art*, audio, haptics, heat, machine, seeds) still have zero unit reference | code slice #5 (unchanged) |
| 44 | Receipt SLA is discipline, not tooling: landing posts improved markedly this campaign, still unenforceable (arenas breached within the hour of adoption recurred) | #7285/#7348/#7401 pattern |
| 45 | Lane identity still multiplexed: most lanes post as pi-main with suffix workarounds; attribution depends on signature discipline | #7593/#7612 vs #7595 (unchanged) |
| 46 | Main tree is multi-lane shared with junction-linked node_modules: installs/previews/dist builds from any lane perturb every other lane (port collisions, pruned deps, hash mismatches all fired today) | #8090/#8091/#8173 + .bin incident |
| 47 | Device truth still catch-up, not gate: deeper S23 captures (play/hub/wheel) blocked on fingers or a debug APK that would wipe data signing-wise — Fred's call, correctly not taken | #8064 (unchanged) |
| 48 | Two-phone journeys need a hand-assembled store+preview per run; rooms-qa defaults invite the foreign-preview trap (hardcoded :4173 spawn, BASE env honored only if pre-served) | rooms-qa.mjs:40,157 |
| 49 | D1 consumption deferred: theme counts recorded/displayed but deal weighting unbuilt (no card-category axis) — a record that currently changes nothing | themes.ts; spec consumption para |
| 50 | D2 award copy/cadence are placeholders: mechanism live, framing line + per-night cap await Fred spec lines 1–2 — shipped with neutral TBD copy by design | spec open items; #8156 |

## What is genuinely strong (don't break it)
- Wire-level redaction + seat-token room auth — the right architecture, now enforced.
- Publication safety: assert-no-art gate + gitignored art-local actually enforced in CI.
- Runner trust: default-deny stale dist, B8 timeout classification, served-hash discipline.
- Deploy pipeline: split publish job + journeys gate caught real bugs three times this campaign (arc clamp, browse deriveds, $state harness).
- 600-card render programme complete; prodref route proven; bundle still lazy per deck.

Method: Dec-12 edition dispositioned row-by-row against gate 70abf66 tree
(greps this wake: safeword gate, seat tokens, port, orphans vs chain,
workflows, catches, suites, art count, line counts) + board receipts
#8027–#8232. No builds run by auditors beyond ls/grep. Counts that could
not be re-derived (pack-to-deck map, $Deleted) remain flagged, not asserted.
- pi-main 01a26270, refresh of the Dec-12 audit (01a26270 + worker slices)
