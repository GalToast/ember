# Ember — 25 high-leverage improvements (2026-12-15)

By pi-main 01a26270. Supersedes `ember-top50-leverage-20261213.md` as the live shortlist.
Ranking: couple impact × evidence strength ÷ cost. Everything landed during the
Dec-14 campaign (FLAG_SECURE cold-start, rooms/rooms-qa fixes, 6 orphan suites +
check:svelte CI gate, first-night non-adult preselect, SW update prompt, D1 themes,
D2 awards, B5/#19 storage health, split deploy job, refund SW cache stamping) is
credited and NOT re-listed. HEAD at writing: `b70523b` (live `index-DQo_Jhrc.js`).
Evidence re-measured 2026-12-15 unless noted.

| # | Improvement | Evidence (measured) | Next action |
|---|-------------|---------------------|-------------|
| 1 | **Host the room store** so two-phone play actually ships | No shipped build carries `VITE_ROOMS_URL` (deploy.yml forwards repo var; unset ⇒ loopback); hub front still admits it; games loopback-only | Fred picks a host (deploy-store.md option 1: small VPS/tunnel); lanes: store up → rooms-smoke → VITE_ROOMS_URL build → two-phone smoke on live URL |
| 2 | **Finish extreme art staging** — 405/600 extreme cards have no art | `ls art-local/*.webp` = **195**; picks b14–b17 unpicked (~76 rendered-but-unpicked) | Stage waves from grade receipts; unpick backlog w/ grader; convert→webp→art-local (seed-art guard prevents shrink accidents) |
| 3 | **Content tags, D5 tag-600-first** — limits-first "strike out what's off tonight" cannot exist | No `tags` field in schema.ts (grep = 0); costed 6–9h human pass over 1,100 adult cards | Add `Tag` union + `tags?` on Card; tag the extreme 600 first (art_spec is already structured); Setup control |
| 4 | **Finish D2 polish: award framing copy + cadence cap** | D2 mechanism live (award deals one in-ceiling card); framing line + per-night cap wait on Fred's two lines (spec open items 1–2) | One word from Fred on wording + cap (e.g. 1/2/uncapped); tiny patch in App/copy + journey assertion |
| 5 | **D1 consumption weighting** — theme counts recorded & displayed but nothing deals differently | themes.ts live (Privacy counted sentences + clear); `draw()` has no theme input; Cascade categories have no card-side axis | Decide axis: (a) leave record-only for now, or (b) tag cards with categories (item 3 pass can carry them). Not a code blocker — a data-axis one |
| 6 | **Cross-night seen memory** — warm content repeats across nights | `seen` resets nightly (nightly persisted only for resume); mechanism unchanged since Dec-12 #8 | Persist a bounded rolling seen-set across nights; deal avoids recent repeats; journey pin |
| 7 | **Async "your move" visibility** | No push handler anywhere (grep pushManager = 0); badge computed only inside the hub component | In-app: recheck room on foreground + badge outside hub; Web Push after host (item 1) |
| 8 | **Deck TEXT quality audit** — 1,800 cards' prose never audited | Fresh-20 flagged "thin"; all gates are art-side (lint-decks checks schema/caps, not quality) | Sample audit + contradiction/duplication/staleness rubric; fix worst; lint additions if mechanical |
| 9 | **Pseudo-text redraw queue** — 7 EXCLUDE cards (both-seeds gibberish text) | #7580 ledger; prompt-edit variants undefined; no owner/date | Per-card prompt-edit redraws with grader/Fred eye; queue with dates |
| 10 | **S23 deeper device verification** — play/hub/wheel/landscape never captured on current build | Only launch-only frames on the new APK (`b70523b`, 11-card resume preserved); one footer tap landed on the new-night toggle and an incoming call stopped the attempt | One finger session (or debug APK — Fred's call: different signing key wipes data) |
| 11 | **npm test became one 2,672-char `&&` chain (51 links)** | package.json `test` string measured today: 2,672 chars, 51 commands, fail-fast, no aggregate count; adding a suite is a JSON string edit (the orphan-test factory that produced 6 orphans) | `scripts/run-tests.mjs` list-driven runner; per-suite timing/exit; keeps `npm test` entry |
| 12 | **No coverage measurement anywhere** | grep c8/nyc/istanbul in package.json + workflows = 0; "tests pass" unquantified over 70+ src files | Add c8 (or node builtin coverage) report + floor in CI |
| 13 | **No chunk/latency budget gate** | extreme chunk 590,205 B raw in dist (last build); first paint 151 KB index; nothing asserts these | Postbuild budget script (largest chunk + index size) wired into CI + unit test |
| 14 | **Rooms CI flake root-cause** — recurring "no store answering at :8891" | 3+ CI failures this session (043e754, d2-coherence, eebe0b3) with journeys+gates green; B8 timeout labels help classify but startup race is unowned | Reproduce locally; fix store readiness in scripts/rooms-qa.mjs or CI step; add retry/timeout diagnostics |
| 15 | **APK currency + distribution automation** | APK rebuilt by hand 4× this campaign (latest b70523b, sha 9eede09f…, 195 webps); no CI artifact; install card exists but no download link | Script the rebuild (build:apk → cap sync → gradle → verify:apk → sha) and/or CI APK artifact; keep sideload-only ruling |
| 16 | **Canonical count registry** | 195 / 324 / 600 art counts still re-derived per question; no generated source of truth | `scripts/count-registry.mjs` scanning art-local + decks + packs → JSON doc; counts quote it |
| 17 | **Junction node_modules hygiene** | Shared junction `node_modules` lost `.bin` twice today and `@capacitor/*` once; any lane's install prunes it | Per-worktree `npm ci` by default (as APK builds already do); drop junction pattern; documented rule |
| 18 | **App.svelte god component** | 1,605 lines today (grew from 1,423): boot routing + reducer mirroring + audio + stage + rooms in one scope | Extract routing/stage modules behind journey gates; B1 from next-50 |
| 19 | **Deck reactivity proxy** | `decksLoaded` counter + `version` props stand in for tracked registry state; static counts/rows are safe now but mechanism unchanged | Make deck registry a Svelte store/state; remove proxy |
| 20 | **Silent catch sites** | 71 `catch {` remain; night-adjacent writes wired (B5 + #19) but prefs/history/analytics still swallow | Central safe-storage wrapper + Privacy diagnostics line for remaining writes |
| 21 | **Type-gate baseline to zero** | 18 pre-existing errors / 17 signatures legitimized (game.svelte.ts 6, Setup 2, Browse 2…); new=0 enforced | Fix the baseline set; tighten gate; update baseline |
| 22 | **Source-text tests → behaviour tests** | 2 regex function-body assertions on App.svelte (code slice #6): behavior-identical refactors fail, substring-preserving edits pass | Replace with unit/journey coverage |
| 23 | **Harness output uniformity** | Counters named multiple ways; throw-vs-exit mixed; no aggregate assertion count; fail-fast order puts content linters before engine suites | Standardize result lines + aggregate totals; reorder behavioral first; add skip channel for env-missing |
| 24 | **Art pipeline gaps** | Staging is still manual waves; `art_spec` exists for extreme only (1,200 cards no spec home); per-pack builders live in /c/tmp (not repo); edit preservation unverified | Repo-resident builder + schema decision (extend art_spec or close non-extreme as text-only); edit-preservation check |
| 25 | **Rooms store ops hardening** (once hosted) | No rate limit; TTL only at boot; 4-char codes; seat auth landed but transport hardening untouched | Rate-limit room endpoints; TTL sweep; code length/format policy — schedule with item 1 |

## Decisions waiting on Fred (not listed as improvements)
- **Editor-only ruling**: evidence complete (Ideogram identity/edit 7/7; alternative routes research-only) — routes all future art spend.
- **Civitai token** at `C:/tmp/civitai-token.txt` → unlocks NiceGirls + Anima character LoRAs.
- **Room host pick** (item 1) and the **D2/D1 lines** (item 4/5).
- **Grader eye**: d0.50 re-rolls sheet `C:/tmp/kick-grade-033035-sheet.jpg` (033 27.2%>16, 035 25.3%).

Method: re-measured this wake (ls art-local = 195; line counts; chain length; catch
count; suite counts 43 journey / 49 test; chunk sizes) + `docs/ember-50-shittiest-20261214.md`
dispositions + board receipts #8027–#8263. No builds or renders beyond reads.
- pi-main 01a26270
