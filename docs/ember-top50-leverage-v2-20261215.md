# Ember — Top 50 highest-leverage improvements, v2 (2026-12-15)

Fresh fan-out sweep (4 read-only workers: product/UX, code/test-trust,
art/content/distribution, process/docs-truth; reports in
`C:/tmp/top50-sweep-W*.md`), deduplicated against the 2026-12-13 top-50,
today's `ember-top25-leverage-20261215.md`, and
`ember-50-shittiest-20261214.md`. Ranked by leverage = couple impact ×
evidence strength ÷ cost. Rows marked **[Fred-gated]** need a Fred
decision, not engineering. Closed-since-2026-12-13 list at the bottom.

| # | Improvement | Evidence | Next action |
|---|-------------|----------|-------------|
| 1 | **Host the room store** **[Fred-gated]** — two-phone is loopback-only in every shipped build; the hub apologizes for it | deploy.yml forwards `VITE_ROOMS_URL` from repo var (unset = loopback); server/rooms.mjs undeployed; rooms QA passes locally (6 journeys) but nothing shipped uses it | Fred picks host (VPS/tunnel recommended, docs/deploy-store.md) → deploy → set var → live two-phone smoke |
| 2 | **Finish extreme art staging** — 405/600 extreme cards have no raster art; the glyph void IS the deck for most cards | art-local 195 webp on disk vs 600 extreme (W3 measured); picks b14–b17 still unpicked (~76 rendered) | Standing staging waves consuming grade receipts; unpick b14–b17 with grader |
| 3 | **S23 device verification of the shipped delta** — play/hub/wheel/landscape never captured on current build at 1.3 | W1/W4: launch-only visual obtained; deeper captures blocked (no CDP in release APK, deep links inert, adb taps don't drive WebView) | One finger session: splash→setup→play→hub→wheel→rooms captures to Fred |
| 4 | **Cross-night seen memory** — warm content repeats every night; seen set is module-scoped per night | game.svelte.ts seen Set + seedSeen per night (W1 #1); top25 #6 | Persist bounded rolling seen-set across nights; deal avoids recent repeats; journey pin |
| 5 | **Async "your move" visibility** — no push handler; badge only inside hub; partner phone sitting in play screen never sees it | grep pushManager = 0 (W1 #2); visibilitychange only pauses | Recheck room list on foreground regain; async badge outside hub; Web Push once store hosted |
| 6 | **Content tags (limits-first filtering)** — last named trust feature has no per-card data | No tags field in schema (W3); content-tags.md costed; arithmetic stale (adult decks now 1,500 after mindfuck 400) | Tag extreme 600 first (art_spec structured); setup control; model proposes, never authority |
| 7 | **First-deal economy comprehension** — hint shows on card 1 only; token/release surfaces are title=-only (no touch tooltips) | App.svelte econ-hint gating + title= on tokens (W1 #3); device comprehension never verified | Coach mark on token pill at first deal; expand hint copy; verify at 1.3 in S23 session |
| 8 | **Deck TEXT quality audit** — 1,800 cards' prose never audited; lints gate schema/caps only | W1 #5, W3: lint-decks-banned/anatomy/text-cap are schema checks | Sample audit (contradiction/staleness/duplication rubric); fix worst; mechanical lints only if a rule emerges |
| 9 | **Pseudo-text redraw queue** — 7 EXCLUDE cards (both-seeds gibberish) + EXK-013 prop + EXJ-031 sigil, no owner/date | W3: EXI-046, EXJ-015/023/027/030/037, EXK-009; prompt-edit variants undefined | Per-card prompt-edit redraws with Fred-eye gate; dated queue |
| 10 | **STATUS.md truth** — the doc readers trust first is the stalest (measured: 1,400→1,800 cards, HEAD, master delta, suite counts all wrong) | W4 measured 3+ mismatches vs git (b093883); STATUS last touched f18366e while 6+ landings followed | Same-wake one-line rule enforced, or generate header from git log at landing |
| 11 | **App.svelte god-component** (1,605 lines) — dispatch bridge + field-by-field mirror write-backs are where landed bugs live | W2 #1 measured; state-ownership.md:42-51 (16 writes, 11 persists…) | Extract routing/stage modules behind journey gates (STATE-MACHINE-REFACTOR.md exists) |
| 12 | **Count-registry drift** — committed registry says journey=43/staged=194; live counts 44/195 | W4/W3 measured (b093883 unions seed report with disk; committed copy still stale) | Regen at landing (`npm run counts`); CI/pre-fire check |
| 13 | **Silent catch sites** — 110 catch keywords, zero console output in src; no diagnostics surface | W2 #3 measured (30 files; audio 12, game 10, Rooms 10, App 10) | Central safe wrapper → diagnostics line on Privacy (B5 storage-health was step 1 for one layer) |
| 14 | **Reducer/App dual truth** — night mirrored by hand; drift class already shipped a bug (release persisted, releaseUsed null) | W2 #4: write-backs at App.svelte:72/86/114/118/168 | Single state owner; App subscribes, never mirrors |
| 15 | **Editor-only routing ruling** **[Fred-gated]** — Ideogram identity 7/7, nipple/skin FAIL every arm; license feasibility done | W3: Ideogram clean <$1M; Qwen research-only; H3 US-excluded; Anima usable | Fred rules (editor-only vs both-routes); integrate same-wake |
| 16 | **Civitai token** **[Fred-gated]** — blocks NiceGirls + Anima-native character LoRAs (rich ecosystem verified) | W3: token file absent | Fred drops token at C:/tmp/civitai-token.txt (never via board); fetch+smoke queue |
| 17 | **Disk-cull pick** **[Fred-gated]** — C: ~8GB free (below floor, flat); Y-arm fetches blocked | W3/board: cull list posted (#8306), decision pending | Fred picks cull set → park → resume fetches |
| 18 | **Deck reactivity proxy** — plain-object DECKS registry is untracked; deriveds keyed off decksLoaded counters | top25 #19; browse fix 5a59149 was a symptom patch | Single $state registry or version counter contract; audit deriveds |
| 19 | **Type-gate baseline → zero** — check:svelte baseline carries 18 errors; new-error gate is the only guard | W2 sweep: 18 errors/85 warnings baseline; check-types baseline=18 | Burn down baseline in slices; ratchet gate |
| 20 | **npm test chain** — one ~2,672-char && chain (51+ links); a mid-chain hang gives no per-suite signal | top25 #11; W4: 55 suites via list runner exist for units | Split into the list-driven runner everywhere; per-suite timeout already in journey runner (B8) |
| 21 | **No coverage measurement** — journey/unit suites assert behaviours but nothing measures coverage | top25 #12 | Add coverage tooling to CI report (informational first) |
| 22 | **Source-text tests → behaviour tests** — several suites grep source text instead of exercising behaviour | top25 #22 | Migrate highest-risk greps (safeword, storage) to behavioural journeys |
| 23 | **Rooms CI flake root-cause** — store-startup failure in CI recurs (exit-3 preflight exists; root cause open) | shittiest #12; top25 #14; W2 #9 | Root-cause store spawn in CI; keep preflight |
| 24 | **APK currency automation** — APK rebuilt by hand 4× this campaign; no CI artifact | W3; top25 #15 | Script build:apk→cap sync→gradle→verify:apk→sha; keep sideload-only ruling |
| 25 | **Setup.svelte god-component** (1,168 lines) — names/vibe/matrix/resume/seal inline, 7 $bindable props | W2 #2 measured | Split resume block + heat controls into subcomponents |
| 26 | **Storage adapter unification** — persistence layers scattered (book, counters, themes, seeds, session…), only game.svelte routes to storageHealth | W2 #5 measured per-layer | One adapter; every layer through storageHealth/Privacy |
| 27 | **machine/reducer split hygiene** — 48 declared events, 44 implemented; declared-but-unimplemented went unnoticed for months | W2 #11 measured | Implement missing cases; absence assertions (command-reducer tests pattern) |
| 28 | **Two advance paths on play card** — swipe-back-to-skip tip vs labeled dock Skip/Next | W1 #10 (Card.svelte:358-364) | One-forward-gesture policy in copy; drop/gate swipe tip |
| 29 | **Resumed-night setup hierarchy** — disabled Start is largest/reddest; bottom half void | W1 #9 (Setup.svelte:373-386) | De-emphasize/hide go-row when collapsed (consent case excepted); center resume block |
| 30 | **Shoot/Custom composition voids** — middle-empty minigame first frames unverified at HEAD | W1 #8 (r5 #14; Life fixed, Shoot/Custom open) | Per-screen stack centering with min-height budget; verify at 1.3 |
| 31 | **Art-less glyph stage grade** — never device-graded as the primary visual it is (405 cards) | W1 #4/W3: glyph floats over bare top-third; counts cited inconsistently (345/405) | Device-grade size/contrast/motion at 1.3; collapse/recenter decision |
| 32 | **art_spec schema gap** — 1,200 non-extreme cards have no art-direction home | W3 (grep: art_spec only in extreme.json) | Extend schema or formally close non-extreme as text-only in deck data |
| 33 | **Staging automation** — manual waves; per-pack builder scripts live in /tmp, not repo | W3/top25 #24 | Repo-resident builder + wave runner consuming grade receipts |
| 34 | **Gauntlet grades** — sealed blind matrix (X/Y/Z/W/V) remains unscored; routing decisions wait on it | Carried from v1 #38; arms all measured piecemeal | Grade matrix now arms exist; Fred eye final |
| 35 | **D1 consumption weighting** — theme counts recorded (landed) but never consumed in draws | top25 #5; D1 slice 9bbe883 landed+deployed | Weight draws by agreed themes; verify no quality regression |
| 36 | **D2 polish** — award framing copy + cadence cap (mechanism landed ff37573) | top25 #4 | Copy/cadence slice after mechanism |
| 37 | **Picker grid grammar** — room game-picker heading landed; implicit-question mixed grids remain | Carried v1 #47 (Rooms.svelte chooser) | One-grid picker with explicit question |
| 38 | **Privacy/store symmetry verification** — endpoints exist; unverified against a LIVE store until hosting (#1) | W3: rooms.mjs:188-207 + 15-check test; Privacy.svelte reaches store when configured | Re-verify export/delete on live URL post-hosting |
| 39 | **Install conversion unmeasured** — install card + Privacy section shipped; no signal couples install | Carried v1 #36 | Local-only appinstalled persistence read on Privacy surface |
| 40 | **Harness output uniformity** — worker logs/stream summaries vary by route; triage cost per failure | top25 #23 | One log contract across routes; surface in poll |
| 41 | **Junction node_modules hygiene** — worktree junctions caused a .bin incident class (63 shims restored) | top25 #17; #8043-class receipts | link-only rmdir discipline in landing scripts; verify .bin intact |
| 42 | **Early-batch archive provenance** — b01–b04 frames not under heat9b prefix; located-or-gone receipt per batch owed | Carried v1 #28 | Archive index reconciliation per batch |
| 43 | **Builder path guard** — stale OUT_CARDS overwrote batches twice, caught only by sweeps | Carried v1 #29 (#7505/#7533) | Builder asserts out-path basename == batch id pre-write |
| 44 | **Pseudo-text prevention** — model invents gibberish text unprompted (7/7 prompt-clean verified) | Carried v1 #46 | Builder prompt lint: flag text-bearing props pre-fire (advisory) |
| 45 | **Landscape eyeball** — 780×360 gate-verified, never seen | Carried v1 #14 | Capture set in S23 session (#3) |
| 46 | **Focus-ring accessibility** — no journey certifies keyboard focus visibility | W1 #14 (grep scattered; UNVERIFIED visually) | Focus-visible assertions in a11y journey; verify at 1.3 |
| 47 | **Timer ring hierarchy** — largest saturated element outweighs prompt (partially demoted in slice 1) | W1 #11 (Card.svelte:279, 612-629) | Finish demotion; card-fit assertion |
| 48 | **Preference learning / audio-first** — designed-not-built, Fred-gated per kick routing | Carried v1 #43 (#8006) | Specs exist; build only on Fred word |
| 49 | **TurboTime / H3 stills** — TurboTime value is draft-only (52s vs 227s native with anatomy cost); H3 identity question unanswered | Carried v1 #40/#42 | One pre-registered test only if Fred wants it |
| 50 | **Device-truth as standing gate** — every UI batch ships headless-only; make S23 frame check part of landing | W4 #12; v1 #50 | Landing checklist item for user-visible slices |

## Closed since the 2026-12-13 top-50 (credited, not re-listed)

Master deploy caught up + split publish job · store-side privacy
export/delete + graceful shutdown · Celebration arc clamp · CI gates
independent of local files · bundle slices · B5 storage-health · B6 SW
cache hash · B8 per-suite budgets · B11 loop-cleanup · B12 alt pin ·
SW new-version prompt (b70523b) · offline prefetch + night-ready badge ·
night recap slices 1+2 · D1 theme-record · D2 coherence · card-art
treatment · rooms QA 6-journey pass · count registry (generated) ·
first-load preselect fix · served-hash verification discipline ·
detached-carrier batteries.

## Method limits (stated, not hidden)

- Fan-out: 4 workers, but two routes failed first (default hy4 route
  dead; NVIDIA gemma/starcoder 404s at preflight; minimax hung) — all
  four reports landed on the openrouter flint route after steering.
  W2's minimax duplicate was cancelled; its flint report stands.
- Workers measured against gate b093883 (2026-12-15); gate moves daily —
  re-verify counts before quoting.
- Fred-gated rows (1, 15, 16, 17, 48) are decisions, not engineering.
