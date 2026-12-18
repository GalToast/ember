# Ember — the 50 shittiest aspects (refresh, 2026-12-15)

By pi-main 01a261b3 (fan-out — slices A/C by subagents, slice B + corrections = main lane).
Supersedes `ember-50-shittiest-20261214.md`; HD measurement point: origin/ci/journey-gate **b093883**.
Ranking criterion unchanged (#7532): couple impact > ship-blocker > process.
Method: every Dec-14 row re-checked against the b093883 tree (grep/ls/wc + node reads); subagent verdicts independently re-grepped before acceptance (three verdict-label errors in slice A were corrected here: VITE_ROOMS_URL is STILL, SW prompt is FIXED, FLAG_SECURE is FIXED).

## TL;DR — what changed since Dec-14 (16 rows closed)

FIXED with commits: **#4** first-night preselect (`26b9c6e`) · **#6** SW update prompt (`b70523b`) · **#11** FLAG_SECURE cold start (`824b4e6` + MainActivity) · **#12** rooms CI flake root-caused (`6454017` port, `d12e416` loud) · **#13** rooms-qa trap (`6454017`) · **#15** npm-test chain (`b5b53cc`) · **#16** six orphan suites (`b9560c6`) · **#17** check:svelte gated (`b9560c6`) · **#20** chunk budget gate (`b5b53cc`) · **#23** rooms default 8891 (`server/rooms.mjs:35`) · **#26** count registry (`b093883`, `b29bbda`) · **#31** deck-text audit (branch `audit-deck-text` @`6170f9b`, NOT merged).
EVOLVED (partially improved, class persists): #14 stale-preview, #21 junction, #22 hash attribution, #39 harness conventions.
Everything else = STILL.

## Fresh top 15 — highest leverage next (couple impact order)

| # | Now | Evidence (b093883) |
|---|---|---|
| 1 | **Card-art APK + S23 sideload** still owed (web live, phone not) | web serves `index-BhKgWgAW.js`; APK not rebuilt since #8296 |
| 2 | **Two-phone dormant**: `VITE_ROOMS_URL` unset ⇒ loopback | `deploy.yml` forwards repo var; `src/lib/net/session.ts:51`; GamesHub admits it |
| 3 | **Extreme art 195/600** — 405 cards glyph-only | `ls art-local/*.webp` = 195; b14–b17 picks grader-pending |
| 4 | **Content tags absent** (D5, limits-first can't exist) | `src/lib/schema.ts` Card has no tags field (grep 0) |
| 5 | **D1 themes recorded, never consumed** | `src/lib/themes.ts:18`; `draw()` has no theme input |
| 6 | **D2 award copy/cadence** placeholders await Fred's two lines | spec open items 1–2 (#8156) |
| 7 | **Cross-night seen reset** — warm repeats | `src/lib/game.svelte.ts:275–305` nightly `seen` Set + clear |
| 8 | **Async "your move" invisible** — no push | `grep pushManager src/` = 0 |
| 9 | **Pseudo-text redraw queue** 7 cards + sigil — Fred eye | support contact sheet `C:/tmp/pseudo-flags-contact-sheet.png`, list `pseudo-flags-list.md` |
| 10 | **Deck-text branch unmerged**: 43 voice rewrites + lint suite | `audit-deck-text @6170f9b` (this branch's companion) |
| 11 | **S23 deep device verification** never captured | play/hub/wheel/landscape only launch frames since #8321 |
| 12 | **God components**: App 1,605 · Setup 1,168 · Card 802 · HeatMatrix 690 | `wc -l` today |
| 13 | **71 silent `catch {`** sites remain | `grep -rn "catch {" src/` = 71 |
| 14 | **Zero coverage tooling**; type-gate legitimizes 18 baseline errors; source-text tests on App.svelte | `grep c8/nyc package.json` = 0; `scripts/svelte-check-baseline.json`; 5 test files touch App.svelte |
| 15 | **Art pipeline manual**: staging waves, per-pack builders in /c/tmp, 1,200 non-extreme cards no art_spec, APK rebuild manual | no stage-from-receipts script; art_spec = extreme only (600/1800) |

## December-14 fifty — full disposition at b093883

**Tier 1 — couple-facing**
1 two-phone dormant — **STILL** (`VITE_ROOMS_URL` unset).
2 405/600 extreme no art — **STILL** (195 webp).
3 async "your move" — **STILL** (pushManager 0).
4 first-night preselects adult — **FIXED** (26b9c6e).
5 cross-night seen reset — **STILL** (nightly clear).
6 no SW update prompt — **FIXED** (b70523b; `src/lib/sw-update.ts`, main.ts:57).
7 content tags absent — **STILL** (no tags field).
8 D1 themes never consumed — **STILL**.
9 pseudo-text redraw queue — **STILL** (contact sheet only; no redraw).
10 b14–b17 unpicked — **STILL** (grader).
11 FLAG_SECURE lapses — **FIXED** (824b4e6 cold start; MainActivity:18).

**Tier 2 — machinery**
12 rooms CI flake — **FIXED** root-cause (6454017 + d12e416).
13 rooms-qa port/preview trap — **FIXED** (6454017 strict-port + refuse foreign bundle).
14 stale-preview class via shared ports — **EVOLVED** (mitigations; class persists).
15 npm test chain — **FIXED** (b5b53cc — runner is list-driven).
16 six orphan suites — **FIXED** (b9560c6).
17 svelte-check ungated — **FIXED** (b9560c6 gates).
18 no coverage measurement — **STILL** (0).
19 type-gate baseline legitimized — **STILL** (baseline files present).
20 no chunk/latency budget — **FIXED** (b5b53cc gate; extreme 590,205 B passes).
21 junction node_modules footgun — **EVOLVED** (node_modules now a plain dir here; worktree npm-ci norm).
22 local↔CI hash attribution incantation — **EVOLVED** (known, reproducible).
23 rooms default 8791 vs docs 8891 — **FIXED** (rooms.mjs:35 = 8891).
24 room-store ops gaps — **STILL** (no rate limit, TTL boot-only, 4-char codes).

**Tier 3 — art/content**
25 staging still manual waves — **STILL**.
26 no canonical count registry — **FIXED** (counts-registry/art-registry; b093883).
27 per-pack builders in /c/tmp — **STILL**.
28 1,200 non-extreme cards no art_spec — **STILL** (art_spec = extreme 600 only).
29 edit-preservation unverified — **STILL**.
30 Anima lettering rule single-pack — **STILL**.
31 deck text quality never audited — **FIXED-on-branch** (audit-deck-text @6170f9b: audit + lint + 43 rewrites applied; branches not merged).
32 APK art currency manual — **STILL** (rebuilt only when a lane remembers).

**Tier 4 — structure/process**
33 App.svelte 1,605 lines — **STILL** (1605 today).
34 Setup 1,168 / Card 802 / HeatMatrix 690 — **STILL**.
35 deck reactivity proxy — **STILL** (decksLoaded counter).
36 ~70 catch sites — **STILL** (71).
37 dirty-tree collisions — **STILL** (mitigated by worktree norm).
38 docs drift — **STILL** (STATUS hand lines; edges).
39 harness conventions non-uniform — **EVOLVED** (list runner; still mixed counters).
40 fail-fast ordering — **STILL** (linters first; content reds mask engine reds).
41 no skip channel — **STILL**.
42 source-text tests — **STILL** (5 files touch App.svelte).
43 half modules zero unit ref — **STILL**.
44 receipt SLA unenforced — **STILL** (discipline only).
45 lane identity multiplex — **STILL** (suffix workaround).
46 shared main tree multi-lane — **STILL** (worktree norm; still shared ports/dist).
47 device truth catch-up — **STILL** (no deep S23 session).
48 two-phone journeys need hand-assembled store — **STILL/EVOLVED** (rooms-qa fixes; still local harness).
49 D1 consumption deferred — **STILL**.
50 D2 award copy placeholders — **STILL** (Fred lines).

## New / updated since Dec-14 (added to the ledger)

- **Deck-text audit (branch)**: 1,800 cards hygiene CLEAN (0 dupes/near-dupes/mojibake/empty/placeholders); F1 = 43 genuine third-person extreme cards (7 regex false positives — EXA-005, EXA-018, EXC-014, EXC-023, EXH-002, EXH-012, EXH-018), rewrites applied on `audit-deck-text @6170f9b`; F2 template fatigue 411→424 repeated 5-grams post-rewrite. Lint suite `tests/deck-text-quality.test.mjs` (21 checks).
- **Card-art treatment live on web** (eacae07 … b093883; `index-BhKgWgAW.js`) — adds a live UI feature; APK/S23 still owed.
- **Counts truth**: `ls art-local/*.webp` = 195; art-registry staged 195 vs corpus 194 (1 orphan delta — slice C).
- **Artifacts**: pseudo-flags contact sheet + list exist (`C:/tmp/pseudo-flags-contact-sheet.png`, `pseudo-flags-list.md`, 4,282 B); slice C confirms both.
- **Subagent route notes**: nvidia nemotron & dots produced slices; cloudflare worker died before its slice (B measured main-lane instead).

## What is still genuinely strong (don't break)
- Wire-level redaction + seat-token room auth; publication safety (assert-no-art); deploy gates (card-art skip, runner budget, chunk gate); 53 unit / 44 journey suites green on gate.

_Method notes: slice A/C subagent files C:/tmp/top50-refresh-sliceA.md + sliceC.md; slice B measured main-lane (C:/tmp/top50-refresh-sliceB.md). All counts re-run at b093883. No repo code changed by the audit itself._
