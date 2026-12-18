# Ember UI/UX — round 3: twenty more areas (2026-12-11)

Successor to `ui-ux-critique-top20.md` (round 1) and `ui-ux-critique-round2.md`
(round 2), both 2026-12-10. Round 3 is written AFTER the round-1/2 fix slices
landed (commits bf3085b/1bc1d7b/17d873c on ci/journey-gate, all gates green:
check new=0, lint, build, 30/30 journeys) and after the 2026-12-11 fix batch
(splash-first reorder, browse undo/depth, build identity, wheel labels, rooms
cap, picker question, stage peek, heat-ceiling announce, viewport zoom,
export hint). Items below are what is STILL open or newly visible — nothing
here repeats a closed round-1/2 row. Method: code reads at cited lines, the
round-1/2 ledgers, journey-battery behavior observed during the splash
migration. Device re-shoot (S23, font_scale 1.3) still owed — several items
are flagged VERIFY for exactly that reason.

| # | Area | Sev | Evidence | Direction |
|---|------|-----|----------|-----------|
| 1 | JS bundle split still deferred: one ~1.28MB chunk, games/rooms/art load with first paint (round-1 #13, task #376) | P1 | round-1 #13; build chunk warning this pass | Lazy-load GamesHub/minigames/Rooms behind dynamic import; re-measure cold first paint on S23 |
| 2 | Composition voids (round-2 #4, still open): A Life deal leaves ~40% empty above objective; Shoot middle empty; Custom ~55% below buttons; wheel top void | P2 | round-2 #4 captures; minigame layouts unchanged this pass | Per-screen anchor: content min-height + centered stack; verify at 1.3 font scale (voids grow with scale) |
| 3 | Orphaned controls on wrapped rows (round-2 #5): single items alone on row two (wheel Done, browse-era Next, custom Topic chip) | P2 | round-2 #5 | Balance wrap per screen: `justify-content` + max-widths per row, or move orphans into the primary row |
| 4 | Hub section grammar (round-2 #13/#14): CAMERA and LET CHANCE CHOOSE sections spend headers on single tiles while GAMES grids six text-only tiles with no visual identity vs icon+blurb tiles above | P2 | `GamesHub.svelte` sections; round-2 captures | One grammar: every tile icon+blurb+duration, sections only where contents ≥3 |
| 5 | Setup speaks in two voices (round-2 #15): teach line ("stop whenever you want") and rails list restate the same promises | P2 | `Setup.svelte` teach line + rails `<details>` | Steps in teach line, safety only in rails; drop the duplicated stop/contract phrasing from one of them (journey asserts teach-line 'stop' — update both together) |
| 6 | Mid-first-night reload lands on splash before the resume chip: boot routing sends any no-completed-night boot to splash, even with a saved night in progress | P2 | `App.svelte` initial screen (splash-first); observed in living-room spec migrations 2026-12-11 (consent-release/pass-the-phone reloads) | If `loadNight()` has a resumable night, boot straight to setup and let the resume chip carry it; splash only when there is nothing to resume |
| 7 | Returning couples never see the contract again: splash is first-night-only; rails restatement sits behind a `<details>` tap | P2 | Boot routing; `Setup.svelte` rails | One-line contract strip on setup for returning couples too (320×568 budget was the round-1 objection — re-measure with the current compact setup) |
| 8 | Wheel truncated labels: segments now ellipsize to fit the wedge (2026-12-11 fix); full label exists only in the landed promise line and aria | P2 | `Wheel.svelte` label render; landed promise below | Add `aria-label` with full segment text on segment paths; visually verify at phone width (VERIFY) |
| 9 | Stage-mode peek fires on every stage pointerdown, including taps meant for dock buttons while chrome is faded | P2 | `App.svelte` `onpointerdown={peekChrome}` (2026-12-11) | VERIFY on device: peek timeout (2.5s) vs tap-through buttons; consider excluding hits on `.dock/.topbar` |
| 10 | Heat-ceiling auto-raise announcement lives in the warn banner, which can sit below the fold on short screens | P2 | `Setup.svelte` warn block (2026-12-11) | Also mirror the note into the persistent deckline (`Tonight: …`) so it survives scroll |
| 11 | Browse undo bar placement: appended after controls at wrap end — on short screens it may sit below the fold where the retire tap happened | P2 | `Browse.svelte` undobar (2026-12-11) | VERIFY at 320×568/1.3; consider fixed bottom bar like the play undobar |
| 12 | Rooms cap resets on hub re-entry: show-all state is component-local; leaving and returning collapses the list again | P3 | `Rooms.svelte` `showAllRooms` (2026-12-11) | Persist in session module state if it annoys; low priority |
| 13 | No update surface: build identity now shows in Privacy (2026-12-11), but a couple on a stale PWA gets no "new version" prompt — the service worker updates silently or not at all | P2 | `Privacy.svelte` buildline; no update toast in `src/` | Surface "New version ready — tap to reload" via SW `waiting` worker |
| 14 | Landscape (780×360) and keyboard focus were captured in round 2 but never viewed — still uncertified | P2 | round-2 "Not verified" section (`r2-landscape-play.png`, `r2-focus.png`) | View both captures; landscape card/dock layout audit; focus-ring pass at desktop sizes |
| 15 | qa:rooms quiet-window run still unresolved (round-2 matrix): hot-cold/trade suites die without summary lines depending on preview-port state | P1 | round-2 ledger; runner needs external :4173 preview (observed 2026-12-11: stale preview contaminated two battery runs) | One quiet-window run with full stdout teed; runner should spawn+own its preview or refuse to start without one |
| 16 | Test-infrastructure: journey runner reuses whatever stale preview listens on :4173 — two full-battery runs this pass were silently contaminated (passed against an old bundle) | P1 | 2026-12-11: leftover vite preview pid served pre-splash bundle through two "green" runs | Runner spawns its own preview on a free port per run and records the serving hash (it already prints it — fail if it mismatches dist) |
| 17 | No haptics anywhere: zero `navigator.vibrate` in `src/` — in a touch-first, in-bed app, every confirm/land/deal is silent to the hand | P2 | grep 2026-12-11 (audio exists: `src/lib/audio.svelte.ts`) | Short haptic ticks on deal/land/confirm behind the mute setting; respect reduced-motion/reduced-data |
| 18 | Two AudioContext sites (`audio.svelte.ts` and `game.svelte.ts:313`) — duplicated unlock paths drift independently | P3 | code read 2026-12-11 | One audio module owning unlock+mute persistence; delete the second context |
| 19 | Card-length budget: `lint:fit` caps effective prompt length (258 ≤ 260) but speak panels and soften variants ride the same runtime fit-shrink without a data-side cap | P2 | `lint-fit` output 2026-12-11; `Card.svelte` fit loop comment | Extend lint-fit to speak+soften effective lengths so author-time failure beats runtime shrink |
| 20 | Stale visual truth: newest full-screen captures are 2026-12-10 round-2 shots; this pass's splash/wheel/rooms changes have no device verification at font_scale 1.3 | P1 | `C:/tmp/ember-audit-shots/` dates; round-2 #19 method | Fresh S23 pass (setup/splash/play/browse/wheel/rooms at 1.3) before calling round 3 closed; store beside journeys |

## Fixed in the 2026-12-11 pass (for the ledger, not counted above)

- Splash-first reorder + sample card (round-1 #1 / task #375): first-night boot
  lands on splash (contract + flip sample), then setup; returning boots unchanged;
  6 journey specs migrated to step-through-splash at boot/reload points.
- Browse retire undo bar + 6px depth bar (round-2 #10/#11).
- Build identity line in Privacy (round-2 #20).
- Stage-mode press-and-hold peek + first-entry hint (round-2 #12).
- Wheel segment labels rotated radially + ellipsized to wedge arc (round-2 #1).
- Rooms list capped at 2 with show-all toggle (round-2 #22); picker gained the
  "Which game?" question (round-2 #7, heading half).
- Heat-ceiling auto-raise announced in the warn banner (silent rewrite removed).
- Viewport: pinch-zoom re-enabled.
- Export-deck disabled reason line (round-2 #9, CustomDeck half; Join already had one).
- Dirty tree committed: 3 commits (docs/src/tests), type-clean (svelte-check new=0),
  baselines refreshed, journeys 30/30.
