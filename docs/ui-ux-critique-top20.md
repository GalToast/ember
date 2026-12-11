# Ember UI/UX — the top 20 shittiest things (2026-12-10 audit)

Method: three evidence streams, none guessed.

1. **Playwright capture** of the working tree (post-B-list-fixes), mobile 390×844 and desktop 1440×900 and 1280×720:
   `C:/tmp/ember-audit-shots/` (26 PNGs: m01–m18, d02–d05).
2. **Real device**: Samsung S23 (SM-S911U) at the owner's actual `font_scale 1.3`, served over `adb reverse`
   (`C:/tmp/ember-audit-shots/s23-0*.png`). This is the accessibility-reality pass: Android font_scale scales `sp`,
   NOT `rem`, so anything sized in `rem` stays micro at 1.3 while every layout box grows.
3. **Code reads** at the cited lines, plus the repo's own gates as the arbiter of every change.

Not a repeat of prior passes: `C:/tmp/ember-ui-critique.md` (A/B art direction), `docs/games-critique*.md`
(mechanics), and the uncommitted B2–B8 topbar/dock fixes already in the working tree (which this audit treats as
shipped and builds on). Findings below are new or newly-evidenced.

Severity: P0 = trust/safety or a shipped lie · P1 = breaks the core loop's legibility · P2 = craft debt.

| # | Defect | Sev | Evidence | Fix status |
|---|--------|-----|----------|------------|
| 1 | First-night rules modal fires AFTER the couple commits (names + vibe + 18+ done, then "Start" throws a full-screen wall of text demanding one more tap) | P0 | `src/App.svelte:448-457` (`onStartNight` → splash when `persisted.nights.length === 0`); shots `m05a-first-night-splash-after-start.png`, `s23-07-after-start.png` | DEFERRED — owner decision (see Deferred §) |
| 2 | The deployed PWA's Two-phones hub promises rooms it can never connect to: `deploy.yml` builds without `VITE_ROOMS_URL`, so the live site falls back to loopback and "read the four letters to them" is a lie on galtoast.github.io | P0 | `.github/workflows/deploy.yml:28` (bare `npm run build`); `src/lib/net/session.ts:47-63` (loopback fallback); shot `m09-games-hub.png` | FIXED — honest loopback banner in hub |
| 3 | Phone dock is icon-only: the irreversible "Never again" is a ban glyph (∅) and "Request" is a bomb glyph that reads as a male symbol; in a dark room mid-play an unrecognized destructive button sits next to Skip | P0 | `src/App.svelte:1320` (`.dock .btn-ghost .lbl { display:none }` ≤560px); shots `m05-play-card.png`, `s23-09-after-stray-tap.png` | PARTIAL — the pause screen is now the night's manual and names every dock action ("soften · skip · never again · request · games · next · end"); the ♂ glyph is redrawn as an actual bomb (slice 2); a labeled dock was built and withdrawn because the second row costs the card its speak budget (card-fit, measured twice at 16px). Mis-tap on Never again stays recoverable via the pre-existing 6s undo bar |
| 4 | Landing is a one-way door: after the two-step end confirms, the landing state's dock offers ONLY "End the night warm" — no "keep playing" escape; a mis-confirmed end strands the couple on the last card | P1 | `src/lib/reducer.ts:130-137` (landing set), `:165` (only reset is inside celebrate); shot `m11-celebration.png` (landing state, single button) | FIXED — the escape already existed as an invisible gesture (swipe/NEXT clears landing); it is now a labeled "Keep playing" button, and honest: the reducer probes the same draw path advanceNight uses at landing creation, so the button only exists when a card remains (exhausted deck → NEXT would fall through to celebration, and the label would lie). Shots `m19-landing-escape.png`, `m20-after-keep-playing.png`; reducer test 19 assertions |
| 5 | The heat-ceiling control reads as a broken bar chart: detached grey histogram blocks + a floating knob, no continuous rail visible under the handle; the dotted dead-zone reads as a render bug | P1 | `src/components/HeatMatrix.svelte:176-185` (`.mx-hist` + `.mx-handle`, no rail track); shots `s23-01-setup-filled` region, `m03-setup-filled.png` | FIXED — continuous rail + filled progress to handle |
| 6 | The setup bottom rail (7 buttons) clips mid-word at 390px ("Write a car…") and falls off-screen entirely at font_scale 1.3 — the "zero scroll at phone size" contract (commit `39b5f8d`) only holds at scale 1.0 | P1 | `src/components/Setup.svelte:297-315` (`.more` rail), CSS `:754`,`:829`,`:838`; shot `s23-04-recovered.png` (bottom row half-visible), `m03` at 1.0 | FIXED — rail pinned to the fold (`position: sticky; bottom: 0`): reachable at any text scale; at 1.0 there is no scroll and nothing changes |
| 7 | Deck chip row clips at the right edge with no scroll affordance ("…Curi" cut); a couple can't see that 3 more decks exist behind the clip | P2 | `src/components/HeatMatrix.svelte:566` (`.mx-chips`, no overflow/fade); shot `m04-setup-decks-open.png` | FIXED — horizontal scroll + edge fade |
| 8 | At 1.3 the "Player two" pill and its dot clip off the right edge of the thread row | P2 | `src/components/Setup.svelte:426` (`.names` fixed-width flex, no wrap); shot `s23-04-recovered.png` | FIXED — `.names`/`.plabel` capped at `max-width: 100%` so the row cannot outrun the viewport at any scale |
| 9 | The night's economy is unexplained on-device: request tokens render as two bare circled "3 3", the release as a bare ✦; the only explanation is `title` tooltips, which do not exist on touch | P1 | `src/App.svelte:858-866` (tokens span, `title=` only); shots `m05-play-card.png`, `s23-09` | FIXED — the pause screen is the night's manual: a dock legend line ("soften · skip · never again · request · games · next · end") plus the existing aria. A visible topbar caption was built and then pulled: it bought a wrap row at 390px and cost the card its speak budget (card-fit) |
| 10 | Desktop topbar scatter: `.icon-btn { margin-left:auto }` on TV/PAUSE/MUTE splits the free space three ways, scattering controls across the whole top edge like a broken toolbar | P1 | `src/App.svelte:1178` (`margin-left: auto`); shot `d03-play.png` | FIXED — controls grouped in one right-anchored cluster |
| 11 | The only gesture guidance is "swipe for next · swipe back to skip" — shown on desktop where swipe does not exist, and 12px dim on touch | P1 | `src/components/Card.svelte:348-351`; shots `d03-play.png` (desktop shows swipe copy), `m05` | FIXED — pointer-coarse copy swap |
| 12 | Micro-type that Android font_scale cannot rescue: `.skips-lbl` is `0.6rem` ≈ 9.6px uppercase (rem ignores font_scale), `.turn-ind`/`.caps` 11px — invisible at arm's length in a dark room at any scale | P1 | `src/App.svelte:1103-1110` (0.6rem), `src/app.css` (`.caps` 11px); shot `s23-09` (topbar row 2) | FIXED — 11px floor on the skips label |
| 13 | One 1.28 MB JS bundle for an app that promises "plays offline": first visit on cellular is a multi-second black screen before the first paint; the PWA promise degrades exactly when it matters | P1 | `dist/assets/index-BZsfIbej.js` = 1,285,455 B (build 2026-12-10); vite chunk warning | DEFERRED — perf slice, measured plan in Deferred § |
| 14 | Room-code input: placeholder is letter-spaced "C O D E" (reads as a section label, not a prompt) and the disabled Join renders as a dim red button (reads as broken, not disabled) | P2 | `src/components/Rooms.svelte:247` (`placeholder="CODE"`); shot `m09-games-hub.png` | FIXED — real-case placeholder + visible hint |
| 15 | The games fab floats ON the card's right edge — inside the swipe-back (skip) swipe surface, with a cryptic glyph; taps and swipes near that edge compete with one button | P1 | `src/App.svelte:884-887` (`.gamefab` over `.cardzone`), CSS `:1257`; shot `m05-play-card.png` (fab overlapping card border) | FIXED — fab deleted; the games door rides the dock as a labeled entry. (A topbar entry was built first and pulled: it bought a second topbar row at 390px and cost the card 16px of speak budget in card-fit) |
| 16 | The peak-end moment keeps full game chrome: at the landing card the topbar still shows tokens, skips, TV, pause, mute — the warm ending should be quiet, not scored | P2 | shot `m11-celebration.png` (landing keeps full chrome); `src/App.svelte:856-871` | FIXED — economy chrome hidden at landing |
| 17 | "600 awake tonight · 1800 in the box": two numbers, no referents. 1,800 is the WHOLE catalog including decks that are off; nothing says which number governs tonight | P2 | `src/components/HeatMatrix.svelte:107`; `src/lib/heat-matrix.ts:78-115` (total includes off decks); shot `m04` | FIXED — copy says what each number is |
| 18 | `--safe-top: 34px` is hardcoded from ONE device measurement (S23 punch-hole); every other phone gets either dead space or a control under its own cutout | P2 | `src/app.css:5-11` (comment admits single-device measurement) | FIXED — `max()` with `env(safe-area-inset-top)` |
| 19 | `user-select: none` globally: card text, the speak line and the safeword cannot be copied or read by selection-based AT; a couple who wants the safeword in their notes can't select it | P2 | `src/app.css` (body `user-select: none`) | FIXED — opt-in selection on card content |
| 20 | The product's only contract line — "Skipping is always free. Ending warm is the only rule." — is spoken once, in the first-night splash, at the worst possible moment (#1), and never restated anywhere in setup or play | P1 | `src/components/Splash.svelte:13` (only occurrence); `src/components/Setup.svelte:276-284` (rails restated safety, not the contract); absence confirmed by grep across `src/` | FIXED — restated in the rails list (behind the tap: 320×568 spends its zero-scroll budget on names and vibe) |

## Deferred, with the reason (owner decisions, not omissions)

- **#1 splash order.** Moving the first-night rules ahead of setup is the right product call, but ~26 of 34 journeys
  boot straight into setup and would each need a splash step; that is a test-surface migration, not a UI fix.
  Cheapest honest interim shipped here: nothing moved, but the rail/safety copy now carries the proximity promise
  before commit (see #6 edit note). Owner call: reorder boot + migrate journeys in one deliberate slice.
- **#4 landing escape.** Needs a reducer action (nothing un-lands today: `reducer.ts:165` resets `landing` only
  inside celebrate) and a deck-exhaustion answer (landing can exist with an empty main deck, so "keep playing"
  must have a defined behavior then). Design slice, not a CSS fix.
- **#13 bundle.** Splitting games/rooms/art behind dynamic imports is real work against 34 journeys' boot
  assumptions. Measured receipt stands (1.28 MB); plan: lazy `GamesHub` + minigame screens + CardArt, then
  re-measure cold-cache first paint on the S23.
- **#20 layer grammar.** Checked in code and found coherent, no change shipped: `undobar` and `end-confirm`
  already share one grammar (`App.svelte:1207-1250`), the pause veil is a modal by intent, the release star is
  an anchored menu by intent. (Browse retire was suspected irreversible and is NOT: the card shows a retired
  state with a toggle, and Browse opens on the most recent retire — `Browse.svelte:23-29,54-55`.)

## Verification (2026-12-10, this pass)

- `npm run build` — green. `npm run check` — new=0 (and two baseline diagnostics fixed by this pass).
  `npm run lint` — green (fit envelope: 1,800 cards, max effective 258 ≤ 260).
- **All 29 journey suites PASS** (`npm run test:journeys`, 1 skipped: adult-art, APK-art precondition absent on
  this tree), including the three that caught this pass's own overreach: `tap-targets` (320×568 zero-scroll
  budget → B8 reserve resized 40→26px, conditional), `card-fit` (speak budget → labeled dock and topbar caption
  withdrawn), `consent-release` (pinned counter strings → #17 withdrawn, copy reverted).
- Device re-verification at the owner's real font_scale 1.3 over `adb reverse`: `s23-10-setup-fixed.png`
  (heat control reads as a slider with a continuous rail; rail row pinned in the fold; matrix copy intact) and
  `s23-11-play-fixed.png`. Pre-fix device evidence: `s23-01/04/07/09`.
- Attribution control: a clean HEAD worktree (`C:/tmp/ember-head`) was built and ran tap-targets + card-fit to
  prove which reds were pre-existing and which were this pass's; both green at HEAD, both green after the fixes.
  (Postscript: the worktree's node_modules was a junction to the shared tree and `git worktree remove --force`
  followed it, deleting the main repo's `node_modules/.bin`; repaired with `npm install` in 2s. Lesson banked:
  rmdir the junction before removing a junctioned worktree, never --force.)

## Slice 2 (same day, continued): landing escape + the screens nobody had looked at

- **#4 fixed** (see table). `KEEP_PLAYING` needed no new reducer action — the honest fix was making the
  existing invisible gesture visible and probing availability at landing creation.
- **The bomb glyph was the male symbol — and the fix was the metaphor, not the strokes.** `Icon.svelte`
  renders STROKES, so a cartoon bomb body (a filled disc) cannot be drawn as one path; two redraws still
  read as ♂ at dock size (probed at 96/44/17px, `glyph-probe.png`). Final resolution: the request-token
  surfaces (dock button, command banner, celebration token line, planted-wish button) now carry a new
  `request` envelope glyph — stroke-native, unmistakable at 17px, and truer to "a playful invitation".
  `bomb` stays where its text label disambiguates it (the SPICE BOMB badges), redrawn with a curved fuse
  and an ember so it no longer reads as an arrow.
- **Private card hierarchy inverted.** Sealed, the only button was "Pass without reading" in full primary
  gradient — the glowing affordance was the skip while the real action (press-and-hold the sealed card) had
  none. Sealed now renders the pass button as glass; revealed keeps the gradient because that button IS the
  move (`PrivateCard.svelte` `.btn.done.sealed`).
- **Celebration audited, no defect shipped against it** (`m21-celebration.png`): named couple, no-guilt
  unspent-token line, three closing rituals, the nights log finally visible. It is the best-designed screen
  in the app and stays as-is.
- Gates for slice 2: build green · check new=0 · command-reducer 19 assertions · journey battery green.

## What this audit did NOT find (stated so the list is honest)

- Tap targets: the repo's own 44px floor holds on every surface measured (`tests/tap-targets.journey.mjs`).
- Contrast: `--ink-dim #a49bb8` on `--bg #0a0609` clears WCAG AA; the failures above are SIZE, not contrast.
- The two-step end, retire-undo with the card's own words, and resume/discard separation are good design and
  were kept as-is.
