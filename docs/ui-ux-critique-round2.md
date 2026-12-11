# Ember UI/UX — round 2: the next 20 shittiest things (2026-12-10)

Round 1 (`ui-ux-critique-top20.md`) was a pass over the card-night surfaces. Round 2 audits what round 1 never
touched: every minigame in play, the room flow, custom deck, seeds, privacy, record, browse-retire, stage mode,
landscape, keyboard focus. 21 captures (`C:/tmp/ember-audit-shots/r2-*`), code reads at cited lines, and one
honest ledger correction below.

## Ledger: did we fix the first 20? No — 17 of 20.

- **17 fixed** in the working tree (slice 1 + slice 2): #2 #3(partial) #4 #5 #6 #7 #8 #9 #10 #11 #12 #14(partial)
  #15 #16 #18 #19 #20. Receipts: board …597145 / …597163; gates: build, check new=0, ALL 29 journeys.
- **1 withdrawn**: #17 (the terse counter string is a pinned contract, `consent-release.journey.mjs:87-105`;
  the "clarification" broke it and was reverted).
- **2 open, owner-gated**: #1 (first-night splash reorder — task #375) and #13 (1.28 MB bundle split — task #376).
- #3 is partial by measurement, not by choice: a labeled phone dock costs the card its speak panel (card-fit,
  16px clip, reproduced twice); the pause screen is the dock's manual and the glyph was fixed instead.
- #14 is partial: the hint line landed; the placeholder still renders letter-spaced uppercase via CSS (row 8).

## The next 20

| # | Defect | Sev | Evidence | Fix status |
|---|--------|-----|----------|------------|
| 1 | The wheel's segment labels collide into nonsense strings at phone width: "GoldTurn Up the H…", "Soften Onbubble Down", "Witch Decks" — 12 radial labels overlap near the hub where text is widest; the landed promise below saves the information, but the wheel itself is unreadable | P1 | `r2-wheel.png`; `Wheel.svelte` label placement | OPEN — round-3 candidate |
| 2 | The custom deck's primary action was undiscoverable: the empty view offers author chips and type chips ("Fred writes: Truth / Dare / Both / Topic") that read as filters; there is no write/add affordance in view (automation found none; so would a couple) | P1 | `r2-custom-invalid.png`; `CustomDeck.svelte` | FIXED — the chips ARE the entry (start(type) opens the editor); what was missing was the sentence saying so. Empty state now reads: "Pick what the card is above — the editor opens with that kind." (m27). custom.journey fails=0 |
| 3 | Shoot's camera-refused fallback spawns targets half off-viewport (a pink heart clipped at the left edge = an unreachable target) and the empty gold ring carries no glyph or legend — three ring styles, no key | P1 | `r2-shoot.png`; `Shoot.svelte` placement + fallback copy | PARTIAL — clampIntoView now clamps every layout pass (resize scaled centers but never radii, so a shrink slid circles past edges); m29 shows all targets fully in viewport; shoot.journey fails=0. The unexplained empty gold ring ('object' kind, no glyph/legend) stays OPEN under this row |
| 4 | Composition voids: the A Life deal leaves ~40% of the screen empty above the objective; Shoot leaves the middle empty; Custom leaves ~55% empty below the buttons; the wheel leaves a top void. Content floats in emptiness with no compositional anchor | P2 | `r2-game-life.png`, `r2-shoot.png`, `r2-custom-invalid.png`, `r2-wheel.png` | OPEN |
| 5 | Orphaned controls on wrapped rows: the wheel's "Done" alone on row two, browse's "Next" (the primary) alone on row two, custom's "Topic" chip orphaned — wrap math isn't balanced per screen | P2 | `r2-wheel.png`, `r2-browse-retired.png`, `r2-custom-invalid.png` | OPEN |
| 6 | A Life drops the couple's names exactly at the secret moment: "PLAYER ONE / player two" — while the handoff screen, turn indicator and celebration all say "Fred". Personalization vanishes where secrecy makes it most meaningful | P1 | `r2-game-life.png`; names exist in state (`names.a/b`) | FIXED — names drilled App → Closer → every minigame (Life, Signal, Trade, HotCold, Cascade, BlindDraw accepts the prop); each resolves `names.a/b` with a Player-one/two fallback. Proof: Life deal reads "Fred" and "Hide it, pass to Christen" (`m25-life-names.png`); life/signal/trade/hot-cold/cascade/closer/blind-draw journeys all fails=0 |
| 7 | The room game-picker inserts mid-flow with no question ("which game?" is implicit), gives Cancel the same visual weight as the game chips, and mixes grids (three-up row, then two full-width rows) | P2 | `r2-room-open.png`; `Rooms.svelte` chooser | OPEN |
| 8 | Round-1 #14 residue: the room-code placeholder still renders letter-spaced uppercase ("R O O M  C O D E") because CSS transforms it — it reads as a section label again even after the copy fix; the hint line below helps but the placeholder should follow the case | P2 | `r2-room-open.png`; `Rooms.svelte` input CSS | FIXED — the typed code keeps spaced uppercase (read aloud letter by letter); a ::placeholder override returns the PROMPT to normal case and tracking (m28). rooms.journey fails=0 |
| 9 | Disabled states read as broken, not waiting: Export deck (0 cards) and Join (no code) are dim shapes with no reason line — Start has a reason row ("Add both names to start."), the others don't | P2 | `r2-custom-invalid.png`, `m09-games-hub.png` | OPEN |
| 10 | Browse depth is a sliver: "1 / 100" sits beside a 1px nearly-empty line — the deck-position bar (a README feature) is unreadable at a glance | P2 | `r2-browse-retired.png`, `m12-browse.png` | OPEN |
| 11 | Browse retire recovery is quiet: the only permanent-loss signal is an 11-13px dim note under the card text, and the pink Restore button sits a thumb-row below; the play screen ships a 6s undo bar for the same action, browse ships none | P1 | `r2-browse-retired.png`; `Browse.svelte` (no undo bar) | OPEN |
| 12 | Stage mode fades chrome to opacity 0.22 with hover/focus-within restore — on touch there is no hover, and nothing tells a first-time viewer the chrome exists at all; tap-restores only if you already know to tap | P2 | `App.svelte` stage-mode CSS (`.stage.stage-mode .topbar/.dock { opacity: 0.22 }`) | OPEN |
| 13 | Hub carries single-tile sections: CAMERA (Shoot) and LET CHANCE CHOOSE (wheel) each spend a section header on one item while GAMES grids six — header overhead with no comparative value | P2 | `m09-games-hub.png`, `r2-room-open.png` | OPEN |
| 14 | The hub reads as two products in one scroll: Shoot/Wheel tiles carry icons and blurbs; the six GAMES tiles are text + duration with no visual identity | P2 | `m09-games-hub.png` | OPEN |
| 15 | Setup restates its own contract twice on one screen: the teach line ("Two names, pick a vibe…") and the rails summary/list re-state the same promises; two voices, one screen | P2 | `Setup.svelte:130` + `:276-284` | OPEN |
| 16 | The night-log chip prints "12-10 · 1 · mixup" — US-style, no year; after a year passes the record is ambiguous, and the same format repeats on Kept | P2 | `m21-celebration.png`; `Kept.svelte` | FIXED — fmtNight renders "Dec 11, 26" on the first-night line and every history chip (m30). Kept correction: Kept does NOT display raw date chips (the row's Kept claim was wrong); its notes carry dates inside the stored "ISO: note" string, surfaced with the words |
| 17 | The sticky setup rail paints a solid `--bg` band against the page's warm gradient — a hard seam at the fold on every scrolled view at large font scale (my slice-1 fix; the band needs a gradient fade, not a flat color) | P2 | `s23-10-setup-fixed.png`, `s23-12-play-13.png`; `Setup.svelte` `.more { background: var(--bg) }` | FIXED — gradient fade to transparent at the band's top edge |
| 18 | The setup rail's horizontal scroller still shows mid-word clipped text in the first viewport ("Write a car…") — the mask fade exists, but a clipped word reads as an overflow bug rather than an affordance | P2 | `s23-12-play-13.png` | FIXED — short labels (Play/Browse/Pass/Write/Record/Privacy/Wishes) at ≤430px keep every visible button whole; `min-width: 44px` restores the tap floor the first attempt broke (tap-targets caught it at 35/36/41px); tap-targets + setup-item1 + card-fit green on a private outDir build |
| 19 | Verification gap, stated as a defect: the post-fix play topbar at font_scale 1.3 was never re-shot on the S23 (the device went to another lane's gate mid-pass); round-1 device shots predate the games-in-topbar change, so three-row wrap at 1.3 is unmeasured | P2 | `s23-09-after-stray-tap.png` (pre-fix); device busy per board …597176 | CLOSED — re-shot post-fix: topbar wraps to two clean rows with the four-button cluster, nothing clipped (`s23-14-play-13-postfix.png`); loopback banner renders on device at 1.3 (`s23-15-hub-13-banner.png`) |
| 20 | No build identity anywhere in the app: a couple who reports "the card was wrong" cannot say which build they hold; version lives only in `dist/.build-info.json`, never on a surface | P2 | `dist/.build-info.json`; no version string in `src/` | OPEN |

## Not verified this round (stated, not hidden)

- `r2-landscape-play.png` and `r2-focus.png` were captured but not viewed; landscape (780×360) and keyboard
  focus rings are therefore absent from the list above rather than certified clean.
- `qa:rooms`: CLEAN-PORT RUN = **4 of 6 GREEN** (two-phones 25 ok, blind-draw 12 ok, room-link-join 7 ok,
  room-tap-floors 12 ok; board …5972xx). Two harness bugs fixed en route (hot-cold/trade hardcoded the store
  port inside `page.evaluate`; then the STORE const died in browser scope → `window.__STORE`). The fix
  unmasked a question I then RETRACTED: the app's UI room-create was reported to write no identity, but
  both probes that said so were invalid (one against a store I had killed myself; one against a port vite
  had auto-incremented onto an older build). Clean re-probe with a live store and a deterministic static
  server: identity PRESENT, room open, zero errors. The shared debt 'rooms identity bug' is withdrawn
  (board …597214).
- `qa:rooms` run matrix (all contaminated in different ways; the ledger is UNRESOLVED until a quiet-window
  run lands):
  - review1, default port 8891, my previews live: 0/6 — 127.0.0.1:8891 is held by workbuddy-gateway-proxy.
  - review2, ROOM_PORT 8897: 3/6 (two-phones, blind-draw, room-link-join green; hot-cold, trade, tap-floors
    "no summary line").
  - review3, 8991: same 3/6 shape.
  - review4, 8992, my stray previews still live: 4/6 (tap-floors green; hot-cold, trade no summary).
  - review5, 8992, EVERY stray preview evicted: 0/6 before I killed it — and the log lacks the
    "starting a preview" line even though nothing was on 4173, so even the script's own preview
    self-start did not behave as read. Killed rather than reasoned over.
  Failure mode throughout: suites die before emitting a summary line, and the identity-dependent suites
  correlate with preview-port state. Owed: one quiet-window run (no other preview listeners) with full
  suite stdout teed, not just summary lines; if reds persist, the rooms lane picks up hot-cold/trade with
  that capture. The two harness fixes shipped in tests/net are independent of this matrix.- The two rooms surfaces (`r2-room-new`, `r2-room-open`) were captured while a store-configured build was
  serving (the rerun's own `--build`, misattributed to another lane at first — corrected at …597193); their
  UI structure is build-independent, but their banner state reflects that bundle. Re-shoot queued.

## Addendum: two more, from the device pass (s23-15)

| # | Defect | Sev | Evidence | Fix status |
|---|--------|-----|----------|------------|
| 21 | The hub room list presents STALE LOOPBACK ROOMS as live: five four-letter rooms from device Chrome's localStorage (Trade/Signal/Hot-Cold/Blind-Draw×2) each read "your move" — the same loopback lie as the pre-banner hub, but in the list, where a couple will wait for a partner who can never join | P1 | `s23-15-hub-13-banner.png` (five rooms, all "your move", on a build with no store); `Rooms.svelte` list renders loopback rooms identically to store rooms | FIXED — every row on a store-less build carries an honest ` · this phone only` tag beside the move line (Rooms.svelte, gated by isLoopback()); rooms.journey 42/0 + tap-targets PASS on the private build; visual: `m24-loopback-room-tag.png` |
| 22 | At font_scale 1.3 the rooms section occupies the ENTIRE first hub screen (banner + five rooms + code input), pushing every single-device game below the fold — the majority of what a couple plays lands after a scroll | P1 | `s23-15-hub-13-banner.png`; `GamesHub.svelte` section order + room row heights at scale | OPEN — fold-aware ordering, or cap the rooms list with an expand affordance |
