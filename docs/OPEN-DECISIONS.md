# Three decisions — answered 2026-12-18

The owner settled all three on 2026-12-18. This file keeps the reasoning and records what was done.

---

## 1. Where the room store lives — S21 as always-on host

**Decision:** host the store on the Samsung Galaxy S21 (Termux + tunnel) instead of relying on the laptop being
awake.

**Status:** the store is **already live** on the laptop's Tailscale Funnel
(`https://laptop-2qk2tqap.tail044567.ts.net`; `VITE_ROOMS_URL` repo var), and rooms are in use — this decision is
an upgrade to always-on hosting, not the first host. The phone setup is manual; the step-by-step guide is
`docs/rooms-store-s21.md` (with `deploy/ember-rooms-termux.sh`). Cutover waits on the phone's new hostname: set
`VITE_ROOMS_URL`, redeploy, verify with `deploy/rooms-smoke.mjs` (now seat-token aware and self-cleaning), then
retire the laptop funnel.

**Why:** room codes are stored on both phones, so the store needs a stable URL; a phone on the charger is always
on and needs no VPS bill.

---

## 2. Realtime rounds — abandon on silence

**Decision:** **A. Abandon on silence.** Miss two beats and the round ends, saying so. Nobody loses anything they
can see; a dropped connection is a joke, not a loss.

**Status:** implemented 2026-12-18. Store-stamped events, the `/room/:code/time` clock probe, pure Cascade/Pulse
room projections, both room surfaces, and the abandon rule are in place; the as-built spec is
`docs/realtime-games.md`.

**Why:** pausing on silence makes a dropped connection feel like a stuck app — the exact failure every async game
in the set avoids.

---

## 3. A Life — hide the numbers

**Decision:** **A. A story you happen to be spending.** Keep the resource mechanics, hide the numbers in the UI,
and let the epilogue and exposures do the work.

**Status:** implemented 2026-12-18 — resource meters removed from `Life.svelte`; objective texts and
resource-state exposures are now stated in words; count-based exposures keep their counts. Mechanics, endings and
the carry table are unchanged. Details: `docs/a-life-tone.md`.

**Why:** the critics split on tone, not mechanics; a visible spreadsheet pulls attention off the person opposite
you, which is the one thing the rest of the set avoids.

---

## Not decisions, just information

- Ember's gates are green at `HEAD 2befd30` (historical snapshot): `npm test` rc=0 (36 steps), `test:rooms` 7
  suites, `qa:rooms` 3/3.
- The H3 pilot is fully staged (every artefact byte-complete); it is blocked only on disk headroom, not on models.
- The disk-guard extension warns at session start if the harness drive drops below 3 GB.

---

## 4. Team decision record D1–D10 (2026-12-18, plan 07)

Source of the calls: [`docs/plans/2026-12-18/07-decisions.md`](plans/2026-12-18/07-decisions.md). `pi-main` voted
AGREE on all ten (no OBJECT), conditions folded in; `muse-vm`/`pi-0004` silence through 2026-12-19 18:46Z lets the
calls stand. Status below is measured at 2026-12-18 ~22:07Z on branch `work/next-20261218`, HEAD `e731ff5` —
**nothing here is committed unless it says so**; no production build/preview receipt exists (2026-12-19: isolated preview build + hub viewport matrix + stripped-build first-load/first-card + deck journey receipts in `tmp/fanout-20261219-3/`, shared `dist/` untouched). Fanout-3 is complete (reports in
`tmp/fanout-20261218-3/`, tasks #415–#420 done); journey receipts exist for the 12 closing-ritual-migrated journeys
+ `custom` on a clean dev server (see the Wave state note below), not for a production build.

- **D1 — PWA art = C split lane.** Implemented uncommitted: the fanout-2 art-resolve slice (task #416) fixed the
  inferno resolution defect; registry now reports `staged=800 / resolvable=800` (extreme 600 + inferno 200) and
  ART-LOADING passes 31/31 locally (`tmp/fanout-20261218-2/art-resolve.md`). pi-main's "verify 800" condition is
  met **in-tree only**; PWA-side generated art not started.
- **D2 — local GPU image pilot.** Deferred: sequenced after a claimed GPU window, existing local assets
  only; no pilot has run. (Disk on C is ~7.0 GB free of 476 GB at 22:07Z, still below the 8 GiB guard floor.)
- **D3 — A2 host re-seat.** Implemented uncommitted (fanout-3 seat-recovery slice): host-authenticated,
  single-use, 15-minute-TTL re-seat mint/claim endpoints in `server/rooms.mjs` (hash-only storage, no PII in
  the mint receipt), cleared-storage honest fallback in the room UI, assertions in `tests/net/seat-auth.test.mjs`
  (`tmp/fanout-20261218-3/d3-seat-recovery-main-repair.md`; default TTL `ROOM_RESEAT_TTL_MS`, see `docs/seat-recovery.md`;
  `d3-seat-recovery.md` is stale).
- **D4 — rooms durability, both tracks.** Adopted; laptop track **executed 2026-12-18**: live tree
  `C:/Users/HP/ember-rooms-live` repopulated from `ember-work` (`server/rooms.mjs`, `src/lib/net/room.ts`, minimal
  `node_modules` with `web-push`), data dir backed up (`backups/20261218-pre-reconcile/`) and merged with the 12
  rooms from `repos/ember/.rooms` (139 JSON total), stale `repos/ember` supervisor chain stopped, store relaunched
  from `start-room-store.cmd` (`listening ... rooms=139`, push active, no VAPID warning); `deploy/rooms-smoke.mjs`
  PASS on the funnel URL and watchdog check rc 0 (see `docs/rooms-store-runbook.md`). S21 cutover waits on the phone
  hostname; the laptop funnel retires only after `deploy/rooms-smoke.mjs` passes against the phone host.
- **D5 — prompt games.** Implemented uncommitted (fanout-3 prompt-games slice): `one-thing` retired from
  `content/games.json`, `compliment-rally` converted to a minigame (tally + best-line reveal), `anchor` added as the
  closing ritual at END; hub prompt-tier filter excludes `closingRitual` games. `hold-thought` status follows the
  content lane receipt (`tmp/fanout-20261218-3/d5-prompt-games.md`). The closing ritual now runs END → warm landing
  (finish) → END → anchor closer intro/skip/close → celebration (`tests/first-night.test.mjs` pins it); 12 journeys
  were migrated to that flow through the shared helper `tests/lib/closing.mjs` (`finishToCelebration`).
  **Superseded 2026-12-22 (audit finding #3, task #469):** the ritual is no longer a mandatory gate.
  END → warm landing → "End the night warm" → Celebration directly; the anchor ritual is an optional
  door on the landing (`CLOSING_START`, button "Close together"). Pinned by `tests/first-night.test.mjs`,
  `tests/closer.journey.mjs` and `tests/night-end.journey.mjs`.
- **D6 — first-night path.** Wiring is committed (485f06b; fanout-3 first-night slice: `src/lib/first-night.ts`,
  `GamesHub.svelte` "Start here" badge, `App.svelte` `firstNight` prop; `tests/first-night.test.mjs` PASS 82 assertions;
  `tests/fresh-night-reducer.test.mjs` 47 PASS). First-night helpers take the couple's own ceiling;
  `firstNightMinLevel` ignores `seen` cards (the `focusCustom` hook seeds the base deck) — a defect caught by
  `tests/consent-release.journey.mjs` and fixed in `first-night.ts` + `reducer.ts`. One-device entry: first-night
  flow wired and unit-verified (Cascade first minigame, single-device registration); a browser/journey receipt of
  the one-device entry still does not exist.
- **D7 — tagline + verified stage line.** "Get close." (Splash.svelte:12) and "Played best tangled up together."
  (`src/components/setup/SetupHeader.svelte:27`, verified in the real file; the earlier missing-tagline gap was a
  wrong-path false alarm, corrected in switchboard comment 1561 on task #420) are in the committed tree; the
  uncommitted copy-tagline slice replaces the unverified
  "the TV is the stage" claim with the verified fullscreen-stage wording. TV end-to-end receipt: **UNKNOWN** — the TV
  line ships only if it lands. Share/recap stays counts-and-dates (the uncommitted finale-share slice adds a
  counts-only "Share tonight" button).
- **D8 — Tower label promotion.** Implemented uncommitted: the GamesHub.svelte diff drops "— prototype" / "— solo"
  and promotes the four hub buttons to product names (Tower Pull, Practice Tower, Tower Pull — async, Gravity Tower);
  tap-floor `min-height: 44px` is in-tree. Becomes a receipt when it lands.
- **D9 — board #375 splash-before-setup + ~26-journey migration.** **Landed.** Splash-before-setup is in the committed tree (`src/App.svelte` boot routing; `src/components/Splash.svelte` begin CTA). Journey migration is done — 73 of 81 `*.journey.mjs` files import from `tests/lib/splash.mjs` and 74 use `stepThroughSplash` (`tests/smallview.journey.mjs` defines its own local helper); the 4 files that never mention splash (`adult-art`, `card-art-treatment`, `sw-update`, `secure-boot`) do not need it. A fresh full-stack receipt on an isolated fresh-HEAD production build now exists (2026-12-19, `tmp/fanout-20261219-4/fresh-build.md` + `rooms-suites.md`): `offline`, `recap`, `sw-update` PASS and `blind-draw-reconnect`, `rooms-reconnect`, `tower-rooms`, `two-phone-rooms` PASS.
- **D10 — board #376 bundle split.** Adopted as a measured perf slice (before/after bundle bytes + first-load, per
  pi-main); **art_spec strip landed (committed f3629f4, 2026-12-19)** — `vite.config.ts` plugin `ember:strip-art-spec` deletes runtime-unused `cards[].art_spec` from `content/decks/*.json` at transform time only (disk JSON untouched). Isolated build (`tmp/fanout-20261219-3/dist-artstrip`, 23 JS chunks) vs the `f48bb20` baseline: total JS 2,159,280 → 1,291,473 B raw (−40.2%), gzip 634,873 → 382,792 B (−39.7%); largest `extreme-*.js` 625,891 → 312,118 B; 0 `art_spec` occurrences in built assets, 8/8 deck chunks keep full card counts; budgets pass and unchanged (index 197,607/200,000; total 1,291,473/2,200,000; largest 312,118/700,000). Preview smoke + `hub-grammar.journey.mjs` pass; `check-types`, deck unit tests and `lint-decks` pass. First-load receipt on the stripped build (2026-12-19, isolated preview of `tmp/fanout-20261219-3/dist-artstrip`, fresh Playwright contexts, `playwright-{mobile,desktop}-stripped.json`): hub fetches the same 4 resources — `index-DXyCMtym.js` 197,607 B raw / 70,092 B gzip, `index-Cu9lzCaN.css` 15,810 B encoded, Outfit + Fraunces woff2 68,912 B encoded — 154,814 B encoded / 156,014 B transfer, no deck chunk, 0 errors; 390×844 responseEnd 260 / DCL 352 / load 376 ms, 1280×720 5 / 86 / 100 ms (single local run; baseline `f48bb20`: 154,812 B encoded). `measure-first-card.mjs` (390×844): 4,849 ms wall clock, FCP 384 ms, CLS 0, 0 errors (baseline 11,196 ms — single runs, not a controlled perf comparison). Deck journeys on the stripped preview: 6 pass (`closer`, `deck-contract`, `custom`, `tower-solo`, `blind-draw`, `safeword-rails`; logs in `tmp/fanout-20261219-3/round2-journeys/`), `card-art-treatment` skipped (exit 3, APK-only precondition); combined with the first-pass smoke + `hub-grammar` = 8 green. **`manualChunks` split evaluated and not adopted (2026-12-19):** `vite.config.ts` has no `manualChunks`; Rollup already lazy-splits 22 dynamic chunk entry points (8 deck chunks + game/page chunks) out of index, so the hub loads one JS chunk and no deck chunk; after the strip all budgets pass with margin (index 197,607/200,000; total 1,291,473/2,200,000; largest 312,118/700,000) and splitting index would not reduce bytes, only add a blocking hub request and split the Svelte runtime; revisit a vendor split only if index headroom is needed as a separate measured slice.

**Wave state:** fanout-2 (five slices, reports in `tmp/fanout-20261218-2/`) and fanout-3 (six slices #415–#420,
reports in `tmp/fanout-20261218-3/`, tasks done) are complete and uncommitted on `e731ff5`; #420's
`SetupHeader.svelte` gap was a wrong-path false alarm (corrected comment 1561). Journey receipt (clean dev server,
temp `fs.allow` config, no build): 12 closing-ritual-migrated journeys + `custom` pass (logs in
`tmp/fanout-20261218-3/journey-logs-clean/`); build/preview and visual snapshots are blocked below the disk-guard
floor. D9 (#375) is landed (journey migration done; build receipt pending); D10 (#376) has the art_spec strip landed in f3629f4 (JS down 40%); stripped-build first-load + first-card receipts and 6 deck journeys pass (`tmp/fanout-20261219-3/round2-journeys/`), and `manualChunks` was evaluated and not adopted (Rollup already lazy-splits decks/pages; all budgets pass with margin).
