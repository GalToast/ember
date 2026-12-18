# Ember UI/UX — round 4: the 20 biggest issues, post-splash-landing (2026-12-11)

Fresh audit after the splash-first fix batch (5d3418d) shipped and pushed.
Method: S23 device frames at the owner's real `font_scale 1.3`
(`C:/tmp/ember-audit-shots-r3/s23-splash-*.png`, `s23-setup-after-splash-13.png`)
for splash/setup; headless-Chrome device-size frames (`r4-04-play-first-card.png`,
`r4-05-browse.png`, `r4-06-games-hub.png`, `r4-07-wheel.png`, 360×780 @3x) for
play/browse/hub/wheel — device taps stopped mid-capture because the owner was
actively using the phone (Muse app foreground); noted honestly rather than
fighting for the handset. Code reads at cited lines. Ranked worst-first for the
couple-in-bed moment, per Fred's criterion. Distinct from the fresh-20 project
list (7545) — this is UI/UX surface only. Rounds 1–3 ledgers are not repeated;
closed items stay closed.

| # | Issue | Sev | Evidence | Fix direction |
|---|-------|-----|----------|---------------|
| 1 | On the shipped (store-less) build the hub's first screen is an infrastructure apology: a 4-line "No room store is configured…" banner naming a docs path, above a dead "Two phones" section — the actual games start below the fold. A couple opening Games meets a hosting limitation, not a game | P0 | `r4-06-games-hub.png`; `GamesHub.svelte` banner + Rooms section order | Collapse banner to one line ("Two phones need a room store — single-device games below"), move Rooms section below GAMES on loopback builds, or hide Two-phones entirely when unconfigured |
| 2 | Wheel segment labels are still unreadable stubs: "After…", "Intim…", "Switc…", "Myste…" — radial rotation fixed the collisions (round-2 #1) but at 14 segments the wedge arc fits ~5 characters, so the wheel itself cannot be read; only the landed line below tells you what you got | P1 | `r4-07-wheel.png`; `Wheel.svelte` LABEL_R + maxChars clamp | Put numbers/glyphs on wedges and the full names in a legend list beside/below; or cut to 8 segments with full labels |
| 3 | The night's economy is unexplained on the first frame of play: bare circled 3/3 tokens, a ✦ "release" pill, and 7 skips pips arrive with no teaching moment; the manual lives on the pause screen, which a couple has no reason to open mid-first-night | P1 | `r4-04-play-first-card.png`; round-1 #9 partial stands | First-deal coach marks (token spends the request; ✦ is the one-time release) or a one-line economy strip under the topbar for night one only |
| 4 | Phone dock is still icon-only (labels `display:none` ≤560px): soften ⌄ / skip × / never-again ⊘ / request envelope, with explanations only in `title=` — invisible on touch. The irreversible ban glyph sits one tap from Skip | P1 | `App.svelte` dock + `.lbl` media rule; `r4-04` dock row | Measured constraint honored (labeled dock costs the speak panel — card-fit); next best: icon+micro-label stacked like TV/PAUSE already do, dock height re-budgeted in card-fit |
| 5 | First card reads empty: the top third of the card is an unfilled art zone (bare ring), the prompt starts mid-card, and the ghost watermark sits directly behind the text it decorates | P1 | `r4-04`, `r4-05`; `Card.svelte` art/watermark+fit | Art zone shrinks when no art exists (text recenters); watermark confined to header/edge zone, never behind body text |
| 6 | Two advance paths compete and the copy argues with itself: "swipe for next · swipe back to skip" printed on the card while a labeled Next button and a Skip × sit in the dock — swipe-back-to-skip is the most gesture-loaded surface in the app, in the dark | P1 | `r4-04` hint line + dock; `Card.svelte` hint | One forward gesture (button), swipe reserved for long-card scroll; delete the swipe hint or gate it to first night |
| 7 | Browse header truncates its own title ("Browse t…") to protect the position readout, and 8 deck chips wrap across 3 rows eating ~200px before the card — the browser's first screen is mostly chrome | P2 | `r4-05-browse.png`; `Browse.svelte` header + deckrow | Deck chips become one horizontal scroller (like the dials row in HeatMatrix) or a select; title drops to "Browse" |
| 8 | A resumable night presents two co-equal starts: a green Resume pill AND the full new-night setup beneath it, with Start disabled in a gradient that still reads tappable — the couple must parse which path they're on before touching anything | P2 | `r4-07` setup-resume frame (`s23-setup-after-splash` flow + reload state); `Setup.svelte` resume-row + go-row | When resume exists, setup collapses to Resume / Start-fresh choice only (details disclosure for a new night instead) |
| 9 | The heat-ceiling control still reads as broken grey histogram bars floating behind the rail — round-1 #5 added the continuous rail but left the detached blocks, which at a glance look like a rendering bug | P2 | `s23-setup-after-splash-13.png`; `HeatMatrix.svelte` `.mx-hist` | Histogram becomes the rail's filled track (single visual), or blocks removed entirely |
| 10 | The vibe strip's overflow is invisible: Inferno/Mindfuck sit offscreen right with no fade, peek, or partial tile in the first frame — a couple can conclude three vibes exist | P2 | `s23-setup-after-splash-13.png` (Chill/Mixup/Heat whole, nothing peeking) | Edge fade + 24px peek of the next tile (the snap-strip affordance the class relies on) |
| 11 | Hub grammar unchanged (round-2 #13/#14): CAMERA and LET CHANCE CHOOSE are section headers spending a screen-third each on ONE tile, while the six GAMES tiles (no icons, no blurbs) start below the fold | P2 | `r4-06-games-hub.png`; `GamesHub.svelte` sections | One grammar: drop single-tile sections into the GAMES grid with icon+blurb+duration on every tile |
| 12 | Mid-first-night reload lands on the splash, not the resume: boot routing sends any no-completed-night boot to splash-first, so a couple interrupted mid-night-1 reloads into the contract wall before their resume chip (fresh-20 rank #4) | P1 | Boot routing (`App.svelte` initial screen); observed across 4 journey specs during the splash migration | If a resumable night exists, boot to setup (resume chip carries it); splash only when nothing is in progress |
| 13 | Zero haptics anywhere in `src/` — in a touch-first, in-bed app every deal/land/confirm (wheel landing, card deal, request sent) is silent to the hand; audio exists but sound off = no feedback at all | P2 | grep 2026-12-11: no `navigator.vibrate`; `src/lib/audio.svelte.ts` | 10-20ms ticks on deal/land/confirm behind the mute setting |
| 14 | One ~1.28 MB JS chunk still ships everything (games, rooms, all minigames) behind first paint — the PWA's offline promise degrades exactly on a first cellular visit (round-1 #13, task #376, still deferred) | P1 | Build output this pass (chunk-size warning); `dist` asset | Lazy-load GamesHub/minigames/Rooms/CardArt behind dynamic imports; measure cold first paint |
| 15 | Minigame composition voids persist (round-2 #4): A Life's deal floats ~40% below empty space, Shoot's middle is empty, Custom leaves ~55% under its buttons — content has no anchor at phone aspect | P2 | Round-2 captures `r2-game-life/shoot/custom`; layouts untouched | Per-screen composition: content vertically centered as a stack with min-height budget, verified at 1.3 |
| 16 | Card header semantics are never taught: "TRUTH •••••" / "ICE •••••" heat dots assert a level with no scale — couples can't tell a level-2 from a level-9 card at a glance in the dark | P2 | `r4-04`, `r4-05` headers; `heatDots` | Level shown as word+number on deal ("Heat 4 of 10" already exists in SR text — make it visual) |
| 17 | Stage-mode peek is undiscoverable and unverified on touch: chrome fades to 0.22, restore is press-anywhere peeking (landed this pass) — but discoverability on a real phone in the dark is unmeasured; the first-entry hint has never been seen on device | P2 | `App.svelte` stage-mode (2026-12-11); device capture blocked (owner active on handset) | Device-verify the hint+peek when the phone is free; consider tap-anywhere-to-restore instead of press-and-hold |
| 18 | Returning couples never re-hear the contract: splash is first-night-only and the setup restatement sits inside a collapsed rails `<details>` — night two onward, "skipping is always free" exists nowhere visible | P2 | Boot routing; `Setup.svelte` rails | One-line contract strip on setup every night (re-measure the 320×568 budget — setup is more compact now than when this was rejected) |
| 19 | Test trust: the journey runner reuses whatever stale preview listens on :4173 — during this pass two full-battery "green" runs silently tested an OLD bundle (round-3 #16, still open) | P1 | 2026-12-11 battery contamination, reproduced twice | Runner spawns its own preview on a free port per run and hard-fails if the serving hash ≠ dist hash |
| 20 | The two-phones story contradicts itself on one screen: banner says rooms stay on this phone alone, then "Two phones — read the four letters to them" invites exactly that, and Join sits disabled-but-red beside them (round-2 #9 residue) | P2 | `r4-06-games-hub.png`; `Rooms.svelte` | On loopback builds the whole Two-phones block collapses to the one-line banner; Join/loopback rows carry the honest tag inline (partially shipped) |

## Verified good this round (said plainly)

- Splash-first at 1.3 on the real S23: contract + sample flip + setup-after-tap all
  read clean, no overflow (`s23-splash-*.png`).
- Setup first screen at 1.3: Start visible, 18+ chip space reserved (no layout
  shift), rail pinned with whole short labels.
- Wheel disaster (round-2 #1) is materially better: no overlapping label strings;
  what remains is truncation legibility (#2 above), not collision.
- Browse undo bar + depth bar shipped; retire in Browse is now recoverable like play.
- All 29 journey suites pass on the shipped tree; tap-targets caught and fixed a
  real landscape-splash clipping bug in this pass.

## Method limits (stated, not hidden)

- Play/browse/hub/wheel frames are headless-Chrome device-size captures, not S23
  shots: the owner was actively using the S23 (Muse app foreground) when taps
  began, so device interaction stopped. Splash/setup frames ARE the real device.
- Landscape (780×360) play layout was gate-verified (tap-targets) but not
  eyeballed this round; keyboard focus rings likewise.
- `qa:rooms` quiet-window debt (round-2) carried, unrelated to these surfaces.
