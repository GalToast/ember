# Release 10 landing — wave 2 (2026-12-18 04:0xZ)

Base: origin/master `b54507e` (release 9). Branch `land/wave2-20261218`.

## Tickets landed
- **Main lane A1-slice — #21 app error boundary + recovery screen** (`6320acd`): new
  `src/AppRoot.svelte` mount wrapper (Svelte 5 `<svelte:boundary>` + window `error` /
  `unhandledrejection` listeners) and `src/components/RecoveryScreen.svelte` (tokens-only, role=alert,
  48px actions) with Reload / Export my data (`ember-recovery-data.json` of local `ember.*` keys) /
  Clear current night (`clearNight()` + reload); `src/main.ts` mounts `AppRoot`; new
  `tests/recovery.journey.mjs` (16 checks PASS). `App.svelte` untouched — #17 split remains open.
  Landing added `RecoveryScreen.svelte` to the live-region policy allowlist.
- **Docs0 — #47 docs consolidation** (`a916d8c`): moved 32 dated audit/receipt/review docs from
  `docs/` root into `docs/audits/<YYYY-MM-DD>/<basename>` (35 root md remain incl canonical guides),
  created `docs/audits/INDEX.md` mapping old→new with dates/purposes, report `DOCS0-DOCS.md`;
  no STATUS/counts edits; no moved basename referenced in tests/scripts/src/.github/root md.
- **R2 — #1 in-room restart protocol** (`f517ff3`): room-level `reset` event in `src/lib/net/room.ts`
  (append-only marker, clears reveals/turn, seat auth/seq preserved); `liveEvents()` filters
  projections after last reset so TradeRoom + BlindDrawRoom `Again` restarts fresh on the same room
  code for both phones; Trade/BlindDrawRoom buttons wired, Back still exits; new
  `tests/net/room-reset.test.mjs` (33) + trade/blind-draw net updates; report `R2-ROOM-RESET.md`.
  Verified net: room 38, trade-room 48, blind-draw-room 43, room-reset 33, signal-room 32,
  hot-cold-room 24; journeys trade 50/0, blind-draw 39/0.
- **M2 — #2 Stack win-path journey** (main lane after worker `m2-stack-win` was canceled at the
  8 MB stdout cap; its 3x `timeScale` approach could not land scaled-tolerance taps): opt-in
  `?stackTestClock=1` manual-clock seam in `Stack.svelte` (`window.__emberStackTestClock.advance/state`,
  rAF loop disabled only in test mode; production page asserted to have no hook); `tests/stack.journey.mjs`
  now plays the full 90 s win run through all 153 beats by clicking the real A/B buttons, asserting
  `t=90000`, `outcome=won`, `tower=12`, `bestTogether=153`, win heading/closing line. **STACK JOURNEY
  PASS (23 ok, 0 fail)**. Report `M2-STACK-WIN.md`.
- **Q0 — #41 journey deflake** (`6268c5a`): replaced 7 multi-second sleeps across 6 journey files with
  state-based waits (offline-prefetch saveData idle poll, closer timer polls, offline SW cache wait,
  tower-physics redundant settle, recap-share `window.__shared`, coherence night-count poll); report
  `Q0-JOURNEY-DEFLAKE.md`. Landing correction: Q0's offline wait `caches.keys().length>0` resolved too
  early (cache opens before precache addAll) and its "pre-existing" note was wrong; replaced with a wait
  for `./index.html` in the SW cache. All 6 changed journeys pass on the merged build.
- **Plan docs**: merged `origin/docs/improvements-50-20261218` (`docs/improvements-50-20261218.md`,
  `docs/delegation-plan-50-20261218.md`).

## Verification on land/wave2 (line)
- `check-types` PASS; `check-svelte --strict` 0/0; `npm run lint` FIT OK; `lint:copy` PASS (9 files,
  0 violations); `lint-color-tokens` pass (no new raw colours — RecoveryScreen tokens only);
  `check-text-floor` pass; `live-region-policy` pass (allowlist updated for RecoveryScreen);
  `registry-completeness`/`repo-root-hygiene`/`status-md` pass.
- `counts:check` matches regenerated registry: decks 1820, art 800, journeys 63, unit 98, net 15.
- Build rc0 (`vite build`); `stamp-sw` CACHE=`ember-324c0178b6`, BUILD_ASSETS = entry index JS/CSS only;
  `check-chunks` OK; `check-bundle-budget` PASS; `sw-cache` PASS; `chunk-budget` 8/8;
  `games-frame-contract` pass.
- Journeys on preview 4235: recovery PASS (16), stack PASS (23/0), offline PASS, offline-prefetch PASS,
  trade PASS (50/0), blind-draw PASS (39/0), closer PASS, coherence PASS, recap-share PASS,
  tower-physics PASS.
- `npm test` → **ALL 102 UNIT SUITES PASS in 98.6s** on the merged landing build.
