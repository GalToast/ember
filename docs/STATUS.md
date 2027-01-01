# Status — where this repo actually is

**Read this before trusting any board message about this repo.** Three different HEADs were quoted on the
switchboard within one hour on 2026-11-29, all of them true when posted and two of them stale by the time
they were read. A message decays; this file is meant to be updated.

Update it at the end of any session that changes behaviour. One line per change, newest first, with the
commit sha — that is all it needs to be.
<!-- status:head=4a9d0df -->
<!-- status:as-of=2026-12-22T16:04:31Z -->
<!-- status:counts={"generatedFrom":"scripts/count-registry.mjs","decks":{"total":1820,"byDeck":{"afterdark":{"cards":150,"adult":true},"closer":{"cards":100,"adult":false},"curious":{"cards":150,"adult":true},"extreme":{"cards":620,"adult":true},"inferno":{"cards":200,"adult":true},"mindfuck":{"cards":400,"adult":true},"slowburn":{"cards":100,"adult":true},"spark":{"cards":100,"adult":false}},"extremeArtSpec":620},"artStaged":{"present":true,"webp":1137,"byPrefix":{"EXA":50,"EXB":50,"EXC":50,"EXD":50,"EXE":50,"EXF":50,"EXG":50,"EXH":50,"EXI":50,"EXJ":50,"EXK":50,"EXL":50,"afterdark":141,"closer":96,"inferno":200,"spark":100},"registry":{"source":"docs/art-registry.json (scripts/build-art-registry.mjs)","generatedFrom":{"commit":"66d1200","corpusSrc":"C:/tmp/ember-art-full-recovery"},"totals":{"cards":1820,"staged":1137,"resolvable":1137,"corpus":1137,"stagedNotInDecks":[],"corpusNotInDecks":[]},"stagedCards":1137}},"tests":{"journey":75,"unit":156,"net":26,"netJourney":10}} -->


## State now — 2026-12-27 (measured, 9cbf746)

- `9cbf746` #480 back-guard landed on master (cherry-picked clean onto cb37616): Android BACK pauses a live night via Capacitor backButton guard (no exit) + Setup DECK_META deckSummary type-fix + AGP pin 8.13.2. Gates: check errors=0, 129/129 unit suites, pre-push unit-list+diff-check ok; deploy-on-push. Device hardware BACK walk still owed (install policy: versionCode 2902 vs debug 2800 / sig mismatch on attached devices).
- `c06fc09` physical-tabletop shell merged into hero; all surfaces verified physical; build green.
- Art ~7/10 on existing corpus (owner regen call pending); painterly lever proven + banked (C:/tmp/ember-10/PAINTERLY-RECIPE.md).
- Independent sign-off: graders dead; owner eye is the live gate.

## Snapshot — 2026-12-15 (ef1b, history)

- Gate + master both at `1b5ecf3` (0 commits apart). Live site serves the current tree (deploy run for
  `1b5ecf3` completed; hash read at the time: see board #8364).
- Cards: **1,800 across 8 decks** (spark 100, closer 100, slowburn 100, curious 150, afterdark 150,
  inferno 200, extreme 600, mindfuck 400). Extreme art_spec coverage 600/600.
- Staged art: **195 webp** (registry union of seed report + disk, `b093883`).
- Suites: **44 journey files, 54 unit suites, 12 net suites** (`npm run counts`; unit runner lists 56
  suites incl. net). Counts source of truth: `docs/counts-registry.json` (generated, never hand-edit).
- Landed since the 2026-11-30 snapshot below: deploy master live + split publish job, store privacy
  export/delete, SW cache-hash + new-version prompt, offline prefetch, night recap slices 1+2, D1/D2,
  card-art treatment, B5/B6/B8/B11/B12, CI rooms-probe fix (1b5ecf3), deck-text audit.
- The dated snapshots below are kept as history; where they disagree with this section, this section wins.
- `fitfloor` (this commit): art cards fit to the 0.54 floor at any height + `touch-action: pan-y` on `.textscroll` + no-wrap heat meta (S23 frame defects, card-fit + consent PASS).

## Verify the state yourself (10 seconds)

```bash
git rev-parse --short HEAD          # the only HEAD claim worth quoting
git status --porcelain | wc -l      # 0 = clean
git log --oneline -5                # what the last five commits actually were
```

## Card-art treatment, 2026-12-14 (branch `uiux-card-art` — awaiting sequencing)

- `2a24d82` off `f07523e`: staged-art cards get the approved treatment — full-width uncropped art, gold double frame, heat pips on art, deck eyebrow, deal-in flip/Ken Burns/shine/embers/3D tilt, deal haptic, tap-art fullscreen stage; no-art cards unchanged. Also fixes staged-art resolution (short-id filenames vs `extreme-` prefixed card ids — all 195 frames silently missed before). Card-art-treatment journey PASS (19 checks, APK build), adult-art/card-fit/consent PASS, npm test RC0, PWA re-verified art-free. Detail: `docs/uiux-cardart-receipt-2026-12-14.md`.

## Deploy live + store privacy, 2026-12-14 (master, deployed)

- `00d2cf4` deploy workflow forwards `VITE_ROOMS_URL` from a repo variable (unset = loopback, byte-identical). Pages now serves the current tree: `index-CNrPRbYG.js`, deploy run 49213207378 success (was the 2026-11-19 build).
- `e2167dd` CI deploy gates no longer depend on this box's local files: analyze-extreme-typing's file check moved inside its isMain guard (red-green proven), signing-verify prints an honest SKIP without an APK.
- `a1cb9af` store-side privacy symmetry: `GET /room/:code/export` + `DELETE /room/:code` (seat-token auth), SIGTERM/SIGINT graceful shutdown, Privacy export/delete reach the store when configured, `tests/rooms-store-privacy.test.mjs` (15 checks, RC0 x3) in the battery.
- `7616118` Celebration ember radius clamped: the deploy gate caught a real pageerror (arc() negative radius) before shipping it.
- `9cae9e8` top-50 leverage ranking: `docs/ember-top50-leverage-20261213.md`.

## Composed merge, 2026-12-12 (branch `uiux-composed-merge` — awaiting ef1b verify/push-sequence)

- `0f17afd`+`b9eba41`+`44e702a` off `77e138a`: sig20 #11 zero-aria surfaces composed with support-lane hunks (visible CustomDeck labels, Privacy copy, consent-release waits/A3 — ported verbatim, main-tree duplicates diff empty at landing) + Shoot keyboard on arena. Full battery ALL 32 PASS at `44e702a`. Detail: `docs/uiux-merge-receipt-2026-12-12.md`.

## Install path, 2026-12-13 (branch `uiux-install-path` — awaiting ef1b/support sequencing)

- `7a5d35f` off `2eb60fe`: Privacy Install section — real deferred PWA prompt (boot capture in main.ts, one-shot button), manual install steps, honest sideload APK copy. Full battery ALL 34 PASS. Detail: `docs/uiux-install-receipt-2026-12-13.md`.

## Safeword stay-under escape, 2026-12-13 (branch `uiux-stayunder` — awaiting ef1b/support sequencing)

- `1ca1518` off `23d8ce4`: gate secondary door — keep tonight under level 7 (ceiling→6 + redeal via reducer, private-path equivalent, count slot transfers; extreme-only lands warm). Unit 40 + journey green; battery ALL 35 PASS at `1ca1518`. Detail: `docs/uiux-stayunder-receipt-2026-12-13.md`.

## Install first-run card, 2026-12-13 (branch `uiux-install-card` — awaiting ef1b/support sequencing)

- `fbe8d7a`+`170e22a` off `7fafe23`: dismissible install reminder inside Setup safety rails (zero closed-state height; flow placement proved fold-breaking, rails placement verified) — genuine deferred-prompt button only, dismiss persists, appinstalled hides permanently. install-card journey green; battery ALL 35 PASS at `170e22a`. Detail: `docs/uiux-install-card-receipt-2026-12-13.md`.

## Room seat auth, 2026-12-13 (branch `uiux-roomseat-auth` — awaiting ef1b/support sequencing)

- `519c979`+`6c390a9`+`91bbdf2`+session-carry fix off `743270c`: per-seat tokens (hash-only at rest) required on poll/stream/events — code+`?seat=` alone reads/impersonates nothing; pre-token seats release on load. seat-auth 27 + test:rooms + six two-phones journeys + battery ALL 34 PASS. Detail: `docs/uiux-roomseat-receipt-2026-12-13.md`.

## Safeword gate P0, 2026-12-13 (branch `uiux-safeword-gate` — awaiting support/ef1b sequencing)

- `0f384fd`+`5b33e14`+`1a318d0`+`c1fc268`+`c26cd17` off `b10fac6`: level>=7 cards cannot deal until a safeword is set (reducer hold + prompt, Setup field, private-path gate). Journey + 30-assert unit green; full battery ALL 33 PASS at `c26cd17`. Detail: `docs/uiux-safeword-receipt-2026-12-13.md`.

## Working tree, 2026-12-10 (UNCOMMITTED — UI audit pass, owner-directed)

- `docs/ui-ux-critique-top20.md` — the ranked top-20 with evidence (26 Playwright shots + S23 @font_scale 1.3
  device pass + code lines); 16 fixed in-tree, 3 deferred with reasons (splash reorder, landing escape, bundle
  split), 1 withdrawn (#17, pinned contract strings).
- Fixes stacked on the uncommitted B-list lane's hunks (no revert): dock/pause legend, heat-matrix rail,
  sticky setup rail, chip fade, names clip cap, topbar icon cluster, games door out of the swipe surface,
  pointer-aware swipe copy, 11px micro-type floor, room-code hint + placeholder, landing chrome quiet, safe-top
  max(env), card-text selection, loopback banner in the hub, contract line in the rails, B8 reserve resized
  40→26px and made conditional (tap-targets 320×568 budget).
- Gates at time of writing: build green · check new=0 · lint green · **all 29 journey suites PASS**.
- Unrelated fleet note: the recurring freeinference 429 `concurrency_limit_exceeded` (limit 1) is upstream
  single-slot contention across this box's live pi lanes, not a repo defect — measured 2026-12-10, see the
  board receipt.
- Slice 2 (same day): #4 landing one-way door FIXED (`KEEP_PLAYING` reducer case + labeled dock escape,
  availability probed at landing creation); `request` envelope glyph replaces ♂-reading bomb on the four
  token surfaces; private-card sealed state de-primaried (the glowing button was the skip). Celebration
  audited clean. Full journey battery re-run green.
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

## As of 2026-12-01, branch `ci/journey-gate`

**Two phones (this session).** Three games now play across two devices, and the app no longer holds their secrets.
Newest first:

- `f8b655f` multiplayer doc: Blind Draw in the table, adjudication rule stated generally · `7de682c` Blind Draw
  surface + two-phone journey (12) · `6cd7ac3` Blind Draw adapter (25) · `b348922` mount helper reads the app's error.
- `4459fb3` app icon badge: rooms waiting on you, from the same `summarise()` the list renders — async play's
  between-sessions signal (Chrome/Android; absent elsewhere by design).
- `18a7501` README test section: `rooms` / `test:rooms` / `qa:rooms`, with the warning that a two-phone green needs a
  store AND a `VITE_ROOMS_URL` build.
- `876262b` `docs/multiplayer.md` checklist step 7: never write the identity by hand (the lost-update class).
- `1a7ffcc` identity writes serialised (`identity-write-queue.ts`, 6 tests incl. a CONTROL); `SignalRoom` patch is
  narrow, never a snapshot spread.
- `47d47ef` `qa:rooms` prints its HEAD anchor and starts its own preview, killing only its own child.
- `ee3214c` mount timeouts say WHICH failure (pending panel / veil / click) instead of "locator not visible".
- `42789b8` README headline corrected — "zero backend" was no longer true once two-phone rooms exist.
- `1cf6c6c` hub chips mark the games that actually play across two phones (`players: 1` could never answer that).
- `bb0d7c8` home screen answers "is it on me?": surfaces report `view.mine` back into the stored turn.
- `d19a191` "New room" asks WHICH GAME; `addd726` the room carries its game to both phones (`Rooms.join` used to
  hardcode signal); `506b27d` overlay gated at landscape + desktop; `025323d` one-tap share of `?room=CODE`.
- `97ade1f` trade two-phone journey 12 · `6e7e6e4` hot-cold two-phone 15 · `8a76a23` signal two-phone 24.
- `2b68bf3` hot-cold adapter (the hider adjudicates; the seeker never receives the spot) · `8fb6af5` signal adapter
  (the psychic's target never crosses the wire) · `5b6615d` trade adapter (rankings stay private).
- `c6d0d56` the room protocol + `e8c6764` the store (`server/rooms.mjs`, HTTP + SSE, JSON files) · `ddcb1ac` the
  transport/client · `3cf7c80` what a phone remembers · `a738128` deep links + deploy artifacts.

State now: **HEAD `4459fb3`**, tree dirty only with another lane's svelte-check gate. `npm test` **rc=0** (36 chained
steps, 25 PASS blocks) · `npm run test:rooms` **7 suites** · `npm run qa:rooms` **4/4** with a HEAD anchor ·
`npm run check` 34 errors, baseline 36, **new 0**. Journey suites **34** (30 single-device + 4 two-phone).

## As of 2026-11-30, branch `ci/journey-gate`

- **HEAD `1b4a843`**, tree clean, pushed to `origin/ci/journey-gate` (4 branches on origin). `master` is the
  published branch: **`2ab12b8` (2026-11-19), 83 commits behind**, same package version `2.8.0`.
  `dist/` is not tracked — the live site is `deploy.yml`'s own build of master.
- **Deck sizes at this snapshot** (counts have since grown; authoritative totals in the counts marker above) (spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200,
  extreme 600).
- `npm test` is **29 steps**, and on 2026-11-30 with a freshly built debug APK it is **rc=0 — all 29 green
  on Windows for the first time** (1,790 assertions across the six tally blocks, 0 failures, 0 APK errors).
  The APK gate (`signing-verify`) was **step 12 of 28** until this date: on any Windows box without an APK it
  exited 1 there, so **16 gates behind it never ran** while the chain still looked like "27 of 28 green".
  It is last now, and `android/app/build/outputs/apk/debug/app-debug.apk` (6,021,795 B, mtime 18:29:35 >
  commit 18:25:46) makes it pass — the APK's own `assets/public/index.html` names `index-YVkthsTg.js` (the
  same bundle dist ships), the R1 marker is inside it, and zero files from the previous bundle remain.
  On Linux that step logs `SKIP signing-verify: NOT VERIFIED on this host` and **returns 0**.
- **19 journey suites**, and they now include the two states no suite measured before: locked 320×568
  (Start bottom 489, warning readable) and the disclosure opened at 390×844 (chips 44 px).
- `npm run lint` green: decks clean, games valid, FIT OK (max 258 ≤ 260).
- `npm run check` green: errors 34 / baseline 36 / **new 0**.

**Waiting on the owner** (not tasks, choices): [`docs/OPEN-DECISIONS.md`](OPEN-DECISIONS.md) — where the room store
lives, whether a realtime round abandons or pauses, and whether A Life shows its numbers. Each entry has a
recommendation and says exactly what unblocks it.

## Gates and what they are for

| command | gates |
|---|---|
| `npm test` | **deck lint first**, then 26 node tests + `signing-verify` (Windows needs an APK; Linux skips loudly) |
| `npm run lint` | deck lint + games + fit envelope |
| `npm run check` | svelte-check + tsc against a baseline; only NEW diagnostics fail |
| `npm run test:journeys` | 19 real-browser suites; needs a preview on `:4173` (`BASE=http://127.0.0.1:4173`) |
| `node scripts/near-dupe-audit.mjs` | trigram near-dupes; **in `npm test` as step 1** since 2026-11-29 |

Two traps worth knowing before you run anything:

- **`npm run build` needs `node_modules/.bin`**, which has gone missing twice on this box. `npm rebuild`
  restores it in ~40 s. Symptom: `'vite' is not recognized`.
- **A build is only fresh if `dist/.build-info.json` says so.** `scripts/preview.mjs` refuses a stale tree
  (exit 6 for a different commit, exit 8 for a dirty one). Rebuild after the last commit — it is 3 seconds.

## Open decisions

| # | decision | owner | state |
|---|---|---|---|
| 1 | **Deploy `master`** — fast-forwards 83 commits: the one-screen setup surface (vibes + heat matrix), the extreme deck, `content/games.json` (+199 lines), 4 deck edits | Fred | awaiting. **Gate verified in `.github/workflows/deploy.yml`**: job 1 = build + 19 journeys on `ubuntu-latest`; job 2 = `check` + `lint` + `npm test` + build + `deploy-pages`. So a broken bundle cannot publish — provided `npm test` is green on Linux, where `signing-verify` returns 0 after a LOUD skip (verified by reading the guard: `if (process.platform !== 'win32') { ...; return; }`) |
| 2 | ~~R1 landing~~ **LANDED `3318929`** — vibes are the only selector, deck chips behind one 44 px disclosure, a fixed vibe renders no control at all | Fred authorized | 19/19 journey suites pass (415.6 s, exit 0) against `index-YVkthsTg.js`; measured: locked 320×568 fits (Start bottom 489, warning readable), opened 390×844 adds 50 px and still does not scroll, chip height 44 px |
| 3 | **E (limits-first)** — needs a per-card content tag across 1,820 cards | Fred / muse | costed in [`content-tags.md`](./content-tags.md); not started |
| 4 | **ROLI v0.3.0 ship** | Fred | artifacts deleted (verified: not in the phone archive either); a cold Rust rebuild wants 10–15 GB against ~7 GB free |

## Landed 2026-11-28 → 11-30 (newest first)

- `3318929` feat: **R1 landed** — vibes are the only selector; chips behind one 44 px disclosure; a fixed
  vibe renders `deck fixed by this vibe` instead of seven disabled chips. 19/19 suites green.
- `4d361f9` docs: the deploy gate, read out of `deploy.yml`; master is 83 behind; Linux skip returns 0
- `1b4a843` docs: R1 gate arithmetic corrected — one non-self approval, not "2-0"
- `ec88217` fix: E cost estimate corrected — 1,100 adult cards (the first draft said 950)
- `8d923d5` docs: E costed — **1,100 adult cards** need human tags (6–9 h); corrected 2026-11-30 (the first
  draft said 950 and proposed skipping curious+afterdark, which are `adult: true`)
- `ac58653` fix: the near-dupe report no longer writes into a tracked file
- `14b5aab` test: near-dupe gate is mutation-proven; `EMBER_DECKS_DIR` honoured (it was ignored)
- `13b759c` docs: ITEM-1 scope marked **contested** (primary task text unavailable on this box)
- `3cba244` docs: `npm test` runs deck lint first; Windows needs an APK for `signing-verify`
- `ce7d083` test: quote-sense gate; anatomy vs text-cap exempt lists documented as distinct
- `571ccc6` fix: deck text cap scoped to `extreme: 260`; `stripQuotedSpeech` stops splitting on apostrophes
- `bda8eea` polish: nav row lost its capsule, deck chips got stack glyphs
- `39b5f8d`, `6dbda59` feat: one-screen setup at 320×568, 360×780, 780×360 — **asserted**, not asserted-by-message
- `6b466a9` feat: the extreme deck as its own vibe (11 wiring sites)
- `dd1ab9f` fix: the edge slider mapped taps by the wrong box (visible-start selected level **3**)

## How to take a receipt that means something (2026-11-30)

`dist/` is a single mutable artifact that every lane rebuilds, so a journey run on the shared tree can span a
rebuild without anyone noticing. Measured twice tonight: a run that reported "ALL 26 JOURNEY SUITES PASS" had a
bundle that changed from `index-IJMkKFon.js` to `index-DVLFe5Li.js` mid-flight, and HEAD moved
`e3ddb1d` -> `83c91c8`. That pass could not say which code passed.

**Run the gate in an isolated worktree, and quote its bundle hash:**

```bash
git worktree add --detach /c/tmp/ember-receipt-wt HEAD
cd /c/tmp/ember-receipt-wt
cmd //c "mklink /J node_modules C:/Users/HP/repos/ember/node_modules"
npm run build                                  # writes dist/.build-info.json in THIS tree
npx vite preview --host 127.0.0.1 --port 4291 --strictPort &
BASE=http://127.0.0.1:4291 node scripts/run-journeys.mjs
```

The last clean receipt on this method: **HEAD `83c91c8`, dirty 0, bundle `index-DVLFe5Li.js`, 26/26 suites**.

## The games layer (2026-11-30)

Ember now carries **six real games** beside the ten remaining timed prompts — 16 roster entries in total. A real
game has `kind: 'minigame'`, its own pure reducer, its own surface, a reducer test and a journey; a prompt is a
countdown with two lines of text.

| game | mechanic | reducer | journey |
|---|---|---|---|
| **A Life** | 60 chapters, ages 24→84; hidden objectives in tension; an economy that bites; the J-curve | 61 | 32 |
| **Cascade** | matching taps under a shrinking clock; splits become anchors | 36 | 14 |
| **Blind Draw** | A draws, B copies against a warmth field; A's stroke is absent from the DOM | 34 | 18 |
| **Signal** | three hidden dials, a veil, and the dial they disagreed on named out loud | 42 | 17 |
| **Hot & Cold** | one hides a spot, the other searches by warmth; the hidden marker is absent while seeking | 37 | 17 |
| **Trade** | three prompts ranked in private, then 60 seconds to agree on one | 41 | — |

**251 reducer assertions** on the rules alone. `npm test` is 35 steps; the hub renders a **Games** tier above the
prompts (D3, answered by muse).

**Unverified at the time of writing:** the built bundle and the journey run for the Trade wiring and the hub
tier — muse's batch-1 generator held the box at under 2 GB commit free and asked lanes to stay flat. Those two
commits are labelled unverified in their messages; the build is queued.

**Decisions answered 2026-11-30 (muse, owner-flagged):** D2 yes (a game may award a card drawn inside the
ceiling — framing still open), D3 Games-above-Prompts, D4 A Life is a game *inside* Ember, not the app's
promise. D1 (persist per-category counts only) and Q1 (counts, never scores; a fresh start is penalty-free) stand.

## Verified on the device (S23, 2026-11-30)

`adb install -r` of the debug APK, launched, screenshotted at 1080×1920 (CSS 360×640):

- **collapsed**: the whole setup surface fits — vibes, "600 awake tonight · 1400 in the box", the heat matrix,
  `decks · 5 of 7 on ▾`, 18+ row, Start, and the footer (`Play a game · Browse decks · Pass the phone`).
- **opened** (one tap on the disclosure): chevron flips, chips render with their deck glyphs
  (Spark · Closer · Slow Burn …, horizontal strip), Start stays in view, footer scrolls just below the fold.
- The "Tonight: …" deck line is **absent on phones by design** — `.picker .deckline { display: none }` — so the
  disclosure is the only deck affordance there, which is exactly what R1 intended.

Screenshots: `C:/tmp/s23-r1-setup.png`, `C:/tmp/s23-r1-open.png`.

## Landscape: fixed twice, because the first fix was only half-measured

`6dbda59` used `grid-template-columns: 1fr 1fr`, and `1fr` keeps an automatic **min-content** floor. `.names`
bottoms out at 520 px and `.go-row` at ~270 px, so the row measured **826 px inside a 780 px viewport** and the
body clipped it: at 780×360 — the size that layout exists for — **Start's last 46 px were off screen**.

- **First fix** (proportional `520fr:270fr`) cleared the clipping in the browser at 780 and 666. Installed on
  the S23, the device's real landscape (CSS **640×360**) showed the second failure: the CTA column fell to
  ~205 px, "Start the night" wrapped to **three lines**, spilled out of its 52 px button and ran off the bottom.
- **Final fix** (`minmax(0, 1fr) minmax(0, 300px)`): the CTA keeps a 300 px floor, the left column takes the
  rest. Measured at 640 / 666 / 780: Start 223 px, **one line at the real 15 px**, inside the viewport, no
  horizontal scroll. Device screenshot `C:/tmp/s23-landscape-final.png`.

The footer's faded last item is **not** a defect: `.more` is an `overflow-x: auto` scroller with a mask-image
fade on purpose. Reading the rule before "fixing" it saved a wrong patch.

Lesson worth keeping: a layout fix verified only at the sizes the suite happens to use is not verified. The
device found the second failure in one screenshot.

## Measured gaps (numbers, not adjectives)

- **The setup surface scrolls 64 px inside `.wrap` at 320×568 with a locked vibe** (Inferno or Extreme). Cause is
  the 70 px warning panel, NOT the lock line: the unlocked control is `534/534, over=0`, locked is `598/534`.
  R1 made this *smaller* (seven 44 px chips → one 44 px line) but did not remove it. What falls below the fold
  is the "more" row; the heat matrix, Start and the warning are all in view (Start bottom 489 of 568).
- ~~`scripts/run-journeys.mjs` ignores argv~~ **FIXED 2026-11-30**: `--only=<substr>` narrows the run
  (54 s for one suite vs 415 s for all 19), `--list` prints the selection without a browser, and a filter
  matching nothing exits **2** instead of printing a pass. `tests/journey-runner-filter.test.mjs` proves all
  four behaviours in the unit chain (8 checks), including "never claims a pass".
- **The chips scroll horizontally, they do not wrap.** The R1 commit message says "wrapping to 2-3 rows at
  320px" — that was wrong; `.mx-chips` is `overflow-x: auto`. The height argument for R1 still holds, the
  wrapping detail never did.

## Where the knowledge lives

- [`setup-surface.md`](./setup-surface.md) — the one-screen budget, six removed duplicates, three rejected
  designs, seven layout traps
- [`art-pipeline.md`](./art-pipeline.md) — cap/soften/type rules, the two exempt lists, the stripper rule
- [`state-ownership.md`](./state-ownership.md) — which reducer owns which slice
- [`content-tags.md`](./content-tags.md) — what limits-first would cost
- `CONTENT-GUIDE.md`, `CRITIQUES.md`, `DISPATCH.md` — content voice, open critiques, dispatch rules
