# Ember — next 50 milestones (2026-12-15, gate `0c683f0`)

**Purpose:** replace the consumed Dec-15 top-50s with the work that remains
*after* this evening's landings (rooms hosted, Web Push code landed, all
1,500 adult cards tagged, strike-out live, type baseline zero, per-card tag
lint, disk-floor gate, counts drift gate). Ranked by leverage × evidence ÷
cost. Every row carries a **done signal** — a file, count, test, or device
artifact that proves it, not an intention.

**Status legend:** `[ready]` branch exists / verified · `[Fred]` needs a
Fred decision or eyes · `[device]` needs the S23 · `[GPU]` needs the render
lane · `[blocked]` named dependency · `[measure]` scope by measurement first.

**Honesty notes (measured 2026-12-15 17:5xZ, gate `0c683f0`):**

- Web Push code is landed but **dormant**: deploy forwards only
  `VITE_ROOMS_URL`; there is no `VITE_VAPID_PUBLIC` forwarding and no VAPID
  env on the server, so the client toggle never renders in production.
- D1 weighting branch exists but is **inert**: 0/1,800 cards carry
  `category`, and `Card` has no such field — the weights are all 1.
- The third-person voice fix is **applied on gate** (43 rewrites,
  `audit-deck-text`); do not re-list it as open.
- Counts registry now counts journeys at the repo root only (48) and
  excludes 6 `tests/net/*.journey.mjs` files — the drift gate compares
  generated-vs-committed, so it passes while understating journey files.
- C: was at **6.4GB free** at the last read, below the new 8.59GB floor
  (the gate correctly fails). Disk recovery is milestone 2, not a footnote.

---

## Wave 0 — land what is already built (sequencer, no new features)

| # | Milestone | Done signal |
|---|---|---|
| 1 | Land the clean branch queue (merge-tree verified at `0c683f0`): `fix/b4-audio-catches2`, `fix/b4-lib-catches`, `fix/b4-net-catches`, `tags-slowburn-union @d85e7d4`, `room-store-backup`, `uiux-setupresume`, `uiux-cardscroll2`, `fontscale-cardfix` | Each merged to gate; gates green; branches deleted |
| 2 | Resolve the two conflicts and land: `feat/d1-weighting` (runner registration) and `uiux-app22-pauserecap` slices 1–4 (Setup.svelte) | Both on gate; full journey battery green after |
| 3 | Prune the 31 unmerged remote branches: delete blob-identical/superseded (`apk-automation`, `coverage-baseline`, `t50/guards`, `card-fit-seam`, `tags-afterdark/curious/inferno/lint`, `uiux-cardscroll` ⊂ cardscroll2, empty `uiux-install-card`); disposition `fix-cardart-layout`, `uiux-rooms-qa-exit`, `t50/coachmark`, `t50/resume-start`, `t50/swipe-tip`, `safeword-focus`, `fontscale13-pin`, `uiux-card-art` each as land-or-delete with a reason | `git branch -r --no-merged gate` lists only intentionally-live work |
| 4 | Restore disk above the 8.59GB floor and keep it there (per-lane prune receipts; the floor gate is landed) | `node scripts/disk-floor.mjs` exits 0 on the dev box |
| 5 | Refresh `docs/STATUS.md` State-now to gate `0c683f0` (currently describes `3a3c8ea` / 1,100 tags / pre-Web-Push) | STATUS gate, live hash, tag counts (1,500 adult + slowburn) all match a fresh read |
| 6 | Fix counts-registry journey accounting: include `tests/net/*.journey.mjs` (or rename the field to what it counts) and regenerate | Registry journey count equals file count on disk; `--check` still passes |

## Wave 1 — couples feel these (product)

| # | Milestone | Done signal |
|---|---|---|
| 7 | **[Fred] D2 award copy + cadence cap.** Mechanism is live (`GAME_AWARD`, one award/completion); reducer comment says the cap is Fred's open call | Two Fred-approved lines in code + a cap constant with a journey assert; no award from setup/ended night (already guarded, keep the pin) |
| 8 | **[Fred] D1 decision: category axis or retire weighting.** Cards have no `category`; Cascade categories are `money/family/time/mess/play/work` | Either (a) a reviewed category mapping for at least the decks in play + schema field + lint, then D1 branch lands *live*, or (b) `feat/d1-weighting` closed with the reason recorded. No inert code on gate |
| 9 | **Web Push end-to-end:** mint VAPID keys, forward `VITE_VAPID_PUBLIC` in deploy + publish var, set server env on the home host, prove a real your-move ping on a phone | Toggle renders on live; a move on phone B notifies phone A; 410-prune path exercised |
| 10 | **APK cleartext parity:** per-domain `networkSecurityConfig` (funnel host + LAN) or CapacitorHttp decision, in the release APK | Two-phone room join/pull works in the sideload APK against the funnel; `verify:apk` green |
| 11 | **Room-store ops hardening:** scheduled backups running on the home host (script is branch-ready), boot-time TTL sweep live (today TTL is boot-filter only), documented restore drill done once | One real snapshot + restore drill receipt; expired rooms disappear without a restart |
| 12 | **[device] One S23 verification session on the current live build:** splash → setup (1.3) → play → hub → wheel → landscape 780×360 → rooms; captures filed | Frame set named by surface; font-scale defects (UX50 #1/#11/#12) called fixed or filed with frames |
| 13 | **Wheel label collisions** (round-2 #1, P1): 12 radial labels overlap into nonsense at phone width | Device frame at 390px shows legible labels or the landed promise line carries the read; journey geometry assert added |
| 14 | **Hub fold at 1.3** (round-2 #22, P1): rooms section eats the first hub screen | Rooms list caps with expand affordance or folds below games; 1.3 frame proves games reachable without scroll |
| 15 | **Browse retire undo** (round-2 #11, P1): permanent-loss action with only a dim note | 6s undo bar in Browse matching play-screen behavior; journey covers retire→undo→restore |
| 16 | **Content-hashed static decks + SW versioning:** text tweaks deploy without a full rebuild; cached deck JSON invalidates on change | A text-only commit publishes new deck bytes with no app-code change; stale-cache journey asserts freshness |
| 17 | **Shareable night recap:** one-tap share of the finale recap (counts + keeper) via `navigator.share` with clipboard fallback | Share sheet/clipboard contains the recap lines; cancel does not clobber clipboard (pattern from room share) |
| 18 | **Install-state surface:** Privacy already shows installed state from live events; persist `appinstalled` across reloads so the state is true on cold start | Reloaded installed PWA still reads installed; Setup card never nags an installed phone |

## Wave 2 — content and art (the long pole)

| # | Milestone | Done signal |
|---|---|---|
| 19 | **[GPU] Extreme staging waves 195 → 600**, receipt-driven (grade → verdict → seed-art shrink-guarded), picks b14–b17 finished | Registry staged count ≥600 with per-wave receipts; counts registry regenerated same commit |
| 20 | **[GPU] Level-7 priority wave:** at ceiling 8 only a minority of the awake pool has art; stage L7 next so gentle-entry nights look finished | Awake-pool art coverage at edge 8 measured and raised; number quoted in STATUS |
| 21 | **[GPU][Fred-eye] Pseudo-text redraws:** EXI-046, EXJ-015/023/027/030/037, EXK-009, EXK-013, EXJ-031 — prompt-edit variants, not re-rolls | Redrawn frames pass Fred's eye or are formally EXCLUDEd with the decision recorded; registry updated |
| 22 | **Prebuild prompt packs for every unstaged card** so the GPU lane never idles waiting on prompts (1000x lever 1) | Pack files exist for all 405 unstaged extreme + a stated non-extreme policy; builder is repo-resident (see 24) |
| 23 | **[Fred] Editor-only routing ruling** (Ideogram vs both-routes) — evidence complete, decision open since Dec-13 | Ruling recorded in OPEN-DECISIONS; the losing route's spend stops same day |
| 24 | **Repo-resident batch builder + path guard:** port one `/c/tmp` batch driver into `scripts/` with basename==batch assert (seed-art guard is only a partial cover) | Builder runs a wave from repo; a deliberately wrong OUT path fails before any write |
| 25 | **Close the non-extreme art question (1,200 cards):** extend `art_spec` schema or formally declare non-extreme text-only in deck data + docs | Schema or written closure exists; lint agrees either way |
| 26 | **Art-less glyph stage grade** (405 cards' primary visual): size/contrast/motion at 1.3 on device | Grade receipt with frames; collapse-or-keep decision implemented |
| 27 | **[GPU][Fred] Template-fatigue writer pass:** 411→424 repeated 5-grams; alternatives list delivered, pass unapplied | Top-10 clusters rewritten; near-dupe audit re-run quoted; deck-text-quality ceilings updated by measurement, not by fiat |
| 28 | **Blurbs for inferno/extreme/mindfuck** (audit F4) + soften-gap plan for the 383 cards without `soften` (audit F5) | Three blurbs shipped; soften authoring queued by traffic with a lint ceiling that only ratchets down |
| 29 | **[Fred] Civitai token** → `C:/tmp/civitai-token.txt` (never via board), then LoRA fetch + smoke queue | Token present locally; first NiceGirls/Anima-native frames graded |
| 30 | **[blocked: disk] Turbo Y-arm grades + Anima Turbo v1.2 fair arm**, then blind-vs-X/Z verdict | Y grades landed; blind result recorded; loser parked |

## Wave 3 — multiplayer depth

| # | Milestone | Done signal |
|---|---|---|
| 31 | **[Fred] Realtime rounds ruling** (abandon-on-silence vs pause) for Cascade/Pulse — OPEN-DECISIONS #2, still open | A/B recorded; the chosen semantics implemented or the games formally scoped single-device |
| 32 | **[Fred] A Life numbers ruling** — OPEN-DECISIONS #3 (hide numbers recommended) | A/B recorded; Life surface matches the ruling end-to-end |
| 33 | **Presence, deliberately:** "partner is here / away" without a lobby — server-timestamp based, pressure-free copy | Both phones show presence state; a dropped connection reads as "away", never as a loss |
| 34 | **Room picker grammar** (round-2 #7 + UX50 #27/#28): one explicit question, one grid, Cancel visually subordinate; taps-to-game measured per entry | Picker frame + tap counts receipted; journey asserts the question heading |
| 35 | **Rooms honesty when the store is down** (UX50 #25): picker states hosting plainly; `lastError` reaches the UI everywhere it matters | Store-down frame/journey shows the honest state; no silent loopback success |
| 36 | **Server abuse posture:** origin posture documented (CORS `*` + seat-token is the current model), body-size and code-space limits reviewed, backup sensitivity called out in deploy docs | One-page ops note on `docs/deploy-store.md`; backup script header matches actual schedule |
| 37 | **Shareable room invite polish:** native share sheet first (branch-ready in room-store-backup), clipboard fallback, expiry story when a code dies | Share from hub uses the sheet on a real phone; expired-code join explains itself |

## Wave 4 — machinery that protects the product

| # | Milestone | Done signal |
|---|---|---|
| 38 | **Finish the silent-catch sweep in components/App** (34 of 77 real `catch {` sites): classify state-changing vs benign; Privacy diagnostics surface already exists to receive them | Per-file classification table; state-changing sites report; rooms/security/consent journeys green |
| 39 | **Coverage floor in CI:** baseline 83.1% exists but no workflow runs it | `coverage` job (or deploy gate step) fails on regression; floor only ratchets up |
| 40 | **Harness uniformity:** one result-line contract, aggregate assertion counts, behavioral suites first in `npm test`, exit-3 skip channel for unit suites | A deliberately broken suite reports identically whichever runner hits it |
| 41 | **Source-text tests → behavior tests**, highest-risk first: swap-pinned App/Card assertions and the 15 file-reading suites where a journey/unit behavior pin exists | Named suites migrated with red-green proof (break behavior → red; refactor text → still green) |
| 42 | **Zero-reference modules get suites:** `audio.svelte.ts`, `audio-health.ts`, `haptics.ts` measured at zero test references; seed from the coverage dark list | Each module has at least one behavior suite; coverage dark list shrinks by name |
| 43 | **Chunk-budget ratchet:** index ≤200K / total ≤2.1M / single ≤700K are caps, not targets | Budgets tightened toward measured +5%; CSS/asset budgets added; catch-up-slice branches re-verified against them |
| 44 | **Rooms CI startup timing:** store-startup latency emitted in CI log; readiness asserted <5s | CI log shows the number; a slow store fails at the store step, loudly (guard already landed) |
| 45 | **Preview-port discipline in tooling:** served==dist hash asserted by default in the journey runner, not by lane memory | A foreign-preview run fails fast naming both hashes (lived twice this week) |
| 46 | **Deploy-window convention:** sequencer-only pushes during a deploy (concurrency cancels in-flight runs) | Written in session-coordination doc; next multi-push landing produces zero cancelled runs |

## Wave 5 — UX debt with evidence (from UX50 + round-2, still open)

| # | Milestone | Done signal |
|---|---|---|
| 47 | **Setup cluster:** silent disabled-Start reason (#3), consent copy recheck (#4), vibe-vs-Advanced precedence (#5), heat-edge delta wording (#6), deck-summary truncation (#8), 320×568 Start visibility (#10/#44) | Emulated-1.3 + 320×568 journey asserts; device frames in the Wave-1 session |
| 48 | **In-night cluster:** dock label recheck (#13), swipe teaching after tip removal (#14), soften first-encounter hint (#17), scroll-vs-swipe diagonal probe (#18), badge announcement assert (#20), reduced-motion deal/fly check (#22) | Journey asserts added per item; diagonal-drag matrix result recorded either way |
| 49 | **Secondary surfaces:** Browse 1.3 recheck + depth bar (#10) + capability inventory (#24), CustomDeck import first-error detail (#30), empty-states inventory (#32), build-identity string on a surface (round-2 #20) | Screenshots/asserts per surface; a user can quote the build from the app itself |
| 50 | **Design-system pass:** tokenize top hex offenders (#33), collapse type scale (#34), measure dim contrast (#35), three-tier shadows (#36), named motion durations (#37), uniform focus ring (#38), loading skeletons (#41) | Grep counts re-measured and quoted lower; contrast ratios published; no journey regressions |

---

## Fred-gated decisions (not engineering — rulings that unblock waves)

1. **D2 award copy + cadence cap** (milestone 7) — two lines of copy and a
   number. Blocks nothing technically; the mechanism waits on the words.
2. **D1 axis** (milestone 8) — card `category` mapping, or retire weighting.
3. **Editor-only art ruling** (milestone 23) — routes all future art spend.
4. **Civitai token** (milestone 29) — file drop at `C:/tmp/civitai-token.txt`.
5. **Realtime rounds A/B** (milestone 31) and **A Life numbers A/B**
   (milestone 32) — both already framed in `docs/OPEN-DECISIONS.md`.
6. **Disk cull word** (milestone 4) — the floor gate fails today; a pick
   unblocks FATE, Turbo, and every fetch.
7. **FATE manual toolchain step:** agent-shell UAC is dead (#8609); VS2022
   BuildTools + CUDA via an interactive shell, then S1 port + S2 A/B against
   the pre-registered baselines (28.99 t/s @32K, 17.41 t/s @393K).

## Explicitly closed — do not re-list

- Voice fix F1 (43 extreme rewrites applied on gate), per-card tag lint
  (landed + enforced), type baseline zero, counts drift gate (landed
  `0c683f0`; accounting fix is milestone 6), disk-floor gate (landed),
  strike-out consumer + Setup chips, seen-memory, reactive registry,
  ceiling-8, Privacy diagnostics, machine↔reducer parity pin.
- Superseded branches whose blobs are identical on gate
  (`apk-automation`, `coverage-baseline`, `t50/guards`) — delete, don't land.

## Delta addendum — 2026-12-16 ~00:25Z (gate `0ecf856`, for ef1b's v3 sweep #8723)

Measured main-lane while v3 workers run. Items here supersede/extend the
waves above; anything ef1b's synthesis contradicts, ef1b wins (fresher read).

**Landed since the map:** counts drift gate itself (`0c683f0` — milestone 6's
field is still missing, see below), storageHealth routing (`01ecfc5`),
smallview pins (`067f852`), CSS purge (`a371eeb`), APK cleartext
(`8bb991a` — milestone 10 done, device proof still queued), wtguard
(`893853c`), Setup-fold fix (`0ecf856` — chips into rails disclosure).
Mindfuck tags landed (`e4ffda4`): all 1,500 adult cards tagged on gate.
FATE: port built + linked (`llama-server.exe`), S2 static audit done
(#8721, default-off verified); bench awaits Fred's sequence pick (#8706)
and the disk/model placement plan (#8720/#8722 — ComfyUI inventory
58,755MB classified keep/trash by pi-main; delete calls are theirs).

**Branch-queue truth (38 unmerged, merge-tree vs gate `0ecf856`):**

- **Blob-identical to gate — delete, do not land:** `apk-automation` (1/1),
  `t50/guards` (2/2), `tags-afterdark` (1/1), `tags-curious` (1/1),
  `tags-inferno` (1/1), `tags-mindfuck` (1/1). `uiux-install-card` has an
  empty diff vs gate. `tags-lint` conflicts because gate already carries
  the landed lint work (`43f8ecc`) — disposition by diff, likely delete.
- **Conflicting (rc=1) — resolve or retire:** `card-fit-seam` (gate carries
  an evolved `card-fit.ts` — blob differs), `coverage-baseline` (3 files
  identical, 3 differ — runner registration drifted), `feat/d1-weighting`
  (runner line), `fix/b4-lib-catches` + `fix/b4-net-catches` (gate took
  `01ecfc5` storage routing for overlapping sites — rebase must dedupe,
  not double-report), `fix/fanout2-tests`, `tags-slowburn-curious`
  (superseded by `tags-slowburn-union` for curious; slowburn half is
  inside the union branch), `uiux-app22-pauserecap` (Setup.svelte),
  `uiux-card-art` (gate carries treatment + layout fixes; 5/7 files
  differ — needs a conscious port-or-delete call, not a blind merge).
- **Merge-clean and live:** `ci/coverage-floor`, `fix/b4-audio-catches2`,
  `fix/b4-component-catches`, `fix/counts-net-journeys`,
  `fontscale-cardfix`, `fontscale13-pin`, `recap-share` (new: shareable
  recap PNG, Kept + tests), `room-store-backup`, `safeword-focus`,
  `staging-queue` (new: exact unstaged-set generator, feeds milestone 22),
  `t50/coachmark`, `t50/resume-start`, `t50/swipe-tip`,
  `tags-slowburn-union`, `uiux-cardscroll2`, `uiux-setupresume`,
  `vapid-deploy-env` (new: 3-line deploy forward for `VITE_VAPID_PUBLIC`),
  `docs/next50-milestones` (this doc's first commit), `fix-cardart-layout`,
  `uiux-rooms-qa-exit`, `uiux-cardscroll` (subset of cardscroll2 — land
  cardscroll2 only).

**Landed-but-inert re-check (gate `0ecf856`):**

- Web Push: keys minted (#8710, `C:/tmp/vapid-keys.env`, never committed);
  `vapid-deploy-env` branch forwards the public half. Still dormant until
  that branch lands + repo var set + store env sourced. Milestone 9 =
  wiring + one real phone ping, nothing more.
- D1 weighting: still inert (0/1,800 `category`). Milestone 8 unchanged.
- Coverage CI: `ci/coverage-floor` branch-ready; gate has no coverage step
  yet. Milestone 39 = land it.
- Catches: gate still 77 real sites / 34 in components+App;
  `fix/b4-component-catches` covers the 34 (branch count reads 35 because
  CustomDeck's new `catch (e)` is a named catch, not a regression).
- Counts: committed registry (49/65/13) vs disk today (50 journey files
  incl. 6 net = 44 root + 6 net in this checkout; 62 root unit + 13 net).
  The drift gate compares generated-vs-committed so it passes while the
  *field* understates — milestone 6's `netJourney` field (branch-ready)
  is the fix; STATUS.md State-now is several landings stale (milestone 5).

**Updated best-next (collaboration order):** (1) sequencer lands the
merge-clean queue incl. `vapid-deploy-env` + `recap-share` +
`staging-queue`, deletes the blob-identical set; (2) Fred: VAPID var set +
store env (push live), FATE bench sequence pick, disk cull word;
(3) S23 session when the lockscreen window opens (font-scale recheck +
cleartext spare proof + smallview frames); (4) ef1b v3 synthesis folds
this delta in — cite or refute per row.

## Method / provenance

Measured 2026-12-15 ~17:55Z at gate `0c683f0`: deck tag/category/art_spec
recounts from gate JSON, 31-branch merge classification + merge-trees for
the 11 live candidates, catch census (77 real sites, 34 in components/App),
coverage baseline file, deploy workflow reads, board #8644–#8680. Where a
board claim and the tree disagreed (Web Push "landed", D1 "consumer",
counts "48 journeys"), the tree won and the gap became a milestone.
