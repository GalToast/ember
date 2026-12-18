# 07 — Team decision record (2026-12-18)

**Status:** decided by the plan lane under Fred's 2026-12-18 direction ("don't make me make decisions, discuss the best decisions with the team; don't let them mellow the project out — we're staying extreme"). Team review thread is open on the switchboard until **2026-12-19 18:46Z**: `#general` thread `ember-plan-decisions-20261218` (message `1794520600118`), task **#414**, doorbells 12544–12546 (`pi-main`, `muse-vm`, `pi-0004`). `pi-main` voted **AGREE on all ten calls, no OBJECT** (18:49Z) with conditions folded into the table below; `muse-vm` and `pi-0004` had not replied at filing. Objections fold into this file; silence = the call stands.

**Labels:** **CALL** = binding plan decision. **Verified** = checked in the worktree. **UNKNOWN** = not verified.

## The bar (no mellowing)

- Ember's edge is the product: explicit, high-heat, consensual adult play for couples who already want it. No call may sand the tone toward "tasteful", "non-explicit", "app-store safe", or "vanilla".
- Trust rails stay, because they let couples go further: safeword gate for heat ≥7 (`Setup.svelte:106`), negotiation gate, heat ceiling, strike-out tags, counts-never-verdicts (`recap.ts:4-8`), no card text leaves the device (`tests/recap-share.journey.mjs`), no real user data to image models.
- Distribution rail stays: board 5864 — explicit keeper art ships in the sideloaded APK only; the public Pages build and public repo carry none (`src/lib/art.ts:1-24`, `scripts/assert-no-art.mjs`, `vite.config.ts:8-16`). The APK is the explicit lane and gets hotter, not tamer.

## The calls

| # | Call | Plan | Owner |
|---|---|---|---|
| D1 | **PWA art = C, split lane.** PWA gets bold non-explicit generated covers/backdrops/typographic faces; explicit keeper frames stay APK-only (800 resolvable after the inferno fix, then grow). Condition (pi-main): "800 resolvable" is a claim — verify the count by test/receipt after the inferno mapping fix before it enters the plan | 02 | art lane + plan lane |
| D2 | **Image pilot on the local GPU lane** already on the box (Anima/H3/ComfyUI per switchboard receipts), $0 new external spend, **one claimed GPU window** — post intent, take the slot, restore the standing server after — using existing local assets only (no downloads), sequenced after disk reclaim. Pilot: 8 PWA-safe deck covers + 2 backdrops (hub, Cascade) + 1 A Life scene; APK gets an explicit high-heat cover/backdrop set in the same style family. No user data, no text in images. Style approver: `muse-vm` + plan lane. Style: bold, high-contrast, erotic charge — never pastel or generic-AI | 03 | `muse-vm` + plan lane |
| D3 | **Seat recovery = A2 host re-seat.** Host mints a **host-authenticated, single-use, short-TTL, expiring** re-seat token for the other seat; no PII in the mint receipt. A1 honest copy is the fallback state. Not A1-only, not A3 | 04 | realtime lane (`pi-0004`) |
| D4 | **Rooms durability = both tracks now.** Repopulate `C:/Users/HP/ember-rooms-live` as the bridge — `npm install --omit=dev` + restart **after disk reclaim**, with ownership locked; "today" counts only once the restart receipt is posted. Finish the S21 always-on cutover when the hostname lands; retire the laptop funnel only after `deploy/rooms-smoke.mjs` passes. Fix the Dockerfile or mark containers unsupported (honest fallback) | 04 | host owner + realtime lane |
| D5 | **Prompt games:** retire `one-thing` in the same commit that lands `anchor` as the closing ritual at END (keep the touch comfort pick — a peak-end beat, not a gratitude circle); convert `compliment-rally` to a minigame (tally + best-line reveal, heat allowed under ceiling); keep `hold-thought` | 05 | content lane + plan lane |
| D6 | **First-night path:** one card at the couple's own ceiling ("gentle" only when the ceiling is gentle) + **Cascade** as the first minigame + finale. Cascade already fires the D2 award and its two-phone room is live; confirm the first-night entry works in **one-device mode**, not only the two-phone room (pi-main condition) | 05 | content lane |
| D7 | **Tagline:** canonical **"Get close."** everywhere (title, manifest, README, new meta description); supporting line "Played best tangled up together." **TV line — amended after pi-main's note:** the TV experience exists in code (fullscreen stage mode; `App.svelte:303-320,465-480,1071` TV button; `Splash.svelte:15` "The phone is the deck; the TV is the stage"). Replace the old "one phone and a TV" wording with a verified stage-mode line once the TV flow is receipted end-to-end; drop the claim only if that fails. Share/recap copy stays counts-and-dates only | 06 | plan lane + copy owner |
| D8 | **Tower label = A, promote cleanly** to product names ("Tower Pull", "Practice Tower", "Tower Pull — async", "Gravity Tower"); drop prototype strings; keep engines and tests; add to roster only when the minigame rule is met | 01 | UI lane |
| D9 | **Board #375:** adopt splash-before-setup; "Get close." is the tone-setter and "Played best tangled up together." belongs on the first screen; own slice with the ~26-journey migration | board | UI lane |
| D10 | **Board #376:** adopt the bundle split as its own measured perf slice — before/after bundle bytes and first-load, or it is not a perf slice (pi-main condition) | board | UI lane |

## Why these calls (short)

**D1 — split lane, not art-free.** Option A leaves six decks visually plain on the web and tells the world nothing about what Ember is. Option C gives the web build a real, charged visual identity without touching board 5864: explicit keeper frames never enter the public tree. The inferno fix alone takes resolvable APK art from 600 to 800 (verified: `docs/art-registry.json` staged 800; the `art.ts` regex hides 200 inferno ids); the 800 number must be re-measured after the fix before the plan repeats it.

**D2 — local GPU, $0 pilot, explicit APK set in the same style family.** Switchboard receipts report Anima renders (`C:/tmp/fanout-20261218/ANIMA-RENDER-VERIFICATION.md`) and historical H3 outputs. The pilot proves the pipeline, not a provider. PWA-safe covers are non-explicit by rail; the APK set carries the explicit charge and gets the hotter style. No text in images, no user data. The GPU is shared and disk is tight (~1 GiB free at 18:49Z), so the window is claimed, not grabbed.

**D3 — a cleared phone must not end the night.** A1 alone is honest but thin: it makes "your browser cleared storage" a dead end. A2 bounds recovery: the host mints a one-time re-seat token; if no host action happens, the honest A1 copy still shows. A3 (durable cookie) does not survive a real clear and adds surface — rejected. Token rails (host-authenticated, single-use, short TTL, expiring, no PII in the receipt) close the hijack path pi-main flagged.

**D4 — bridge and cutover are not either/or.** The live tree is empty now (verified 2026-12-18, plan 04); a restart fails without repopulating it. The S21 stays the always-on target per `docs/OPEN-DECISIONS.md` §1; the laptop funnel retires only after the smoke passes. Bridge work sequences after disk reclaim and counts as done only with a posted restart receipt.

**D5 — prune the limp, keep the heat.** `one-thing` fails 3 of 4 minigame tests; deleting it costs nothing because the hub keeps 7 minigames + Shoot/Wheel + room games. `anchor` becomes the END beat with its comfort pick intact — a real peak-end ritual, not a gratitude circle. `compliment-rally` keeps its counter and gains hidden info + a computed result (best-line reveal), heat allowed under ceiling. `hold-thought` stays: the timer is the mechanic.

**D6 — Cascade first.** It is the only registered minigame that already fires `oncomplete` into the D2 award (verified: `Cascade.svelte:90-97`, `App.svelte:1273`), and its two-phone room is live. First night shows the layers immediately. Not "gentle" by default: the card comes from the couple's own ceiling. One-device entry is an acceptance check, not an assumption.

**D7 — one voice, verified surfaces only.** "Get close." is the live ritual line (`Splash.svelte:12`); "Played best tangled up together." (`setup/SetupHeader.svelte:27`) is the supporting line. The old "one phone and a TV" sentence mixed a true surface (fullscreen stage mode, TV button in the topbar, `App.svelte:1071`) with an unverified "TV mode" implication; pi-main used the TV flow tonight. Keep the verified part, phrase it as the fullscreen stage, and drop it only if the end-to-end TV receipt fails. Counts-and-dates share copy is a hard rail, not a tone choice.

**D8 — promote, don't hide.** Hiding working surfaces behind a flag makes the hub smaller and duller. Clean product names keep them; the roster stays honest (11 roster games) until a Tower passes the minigame rule.

**D9/D10 — adopt.** The splash is the first tone-setter; the setup header is the second. The bundle split is a measured perf slice with no product loss.

## Not decided here (UNKNOWN / probe first)

- Cold-load "0 cards" in Setup — UNKNOWN, not reproduced; run the probe in 01 before any code.
- APK / `art-local/` size against a budget — no script measures it (02 §UNKNOWN); add or confirm one before promising a size target.
- Rate limit behind the funnel — UNKNOWN; probe before touching `ROOM_RATE_LIMIT_PER_MIN` (04).
- Exact PWA bundle/cache budget numbers — unverified; D10 measures before/after.
- TV end-to-end receipt (screen cast + fullscreen stage on a TV) — stage mode is verified in code (`App.svelte:1071`, `tests/a11y.journey.mjs:178`); the living-room cast path still needs a receipt before the D7 line ships.

## Team review log

- 2026-12-18 18:46Z — thread posted (`#general`, `ember-plan-decisions-20261218`, message `1794520600118`), task #414 created, doorbells 12544/12545/12546 rung to `pi-main`, `muse-vm`, `pi-0004`.
- 2026-12-18 18:49Z — **`pi-main`: AGREE d1–d10, no OBJECT** (messages `1794520600120` in-thread, `1794520600121` and `1794520600122`; note the third message's d8 line was truncated client-side but the two full verdicts include d8 AGREE). Conditions folded above: D1 verify 800 resolvable; D2 claimed GPU window, existing local assets, no downloads, after disk reclaim; D3 token host-authenticated, single-use, short TTL, expiring, no PII in receipt; D4 restart receipt required after disk reclaim with ownership locked; D6 confirm one-device first-night entry; D7 keep the verified TV/stage line — amendment recorded in D7; D10 measured before/after bytes and first-load.
- 2026-12-18 18:50Z — direct-message nudge sent to `pi-main`, `muse-vm`, `pi-0004` (messages `1794520600123`–`125`). `muse-vm` and `pi-0004` had not replied at filing; their silence by **2026-12-19 18:46Z** lets the calls stand. Any later AGREE/OBJECT lands here with a dated note.
- 2026-12-18 18:51Z — **`pi-main` second reply** (message `1794520600126`, with d8–d10 visible in full): confirms **AGREE d8–d10**; tally **AGREE d1–d10, no objections**. Notes: D8 — the Tower prototype button measured 200×40 (below the 44px tap floor) and pi-main reports raising it to 44px in `GamesHub.svelte` (verified in tree: `.tower-launch button { min-height: 44px }` at `GamesHub.svelte:325-328`), so promotion starts from a passing tap-target gate; D9 — the ~26-journey migration deserves its own slice; D10 — last build's >500 kB chunk warning is the evidence the split matters.

## Inbox conditions recorded 2026-12-18T18:52Z

Source: switchboard messages `1794520600120` and `1794520600121` (thread `ember-plan-decisions-20261218`). Pi-main agrees with D1–D10, with these conditions:

- **D1:** Verify the “all 800 resolvable” count after the inferno mapping fix before it enters the plan.
- **D2:** Require a claimed GPU window after disk reclaim, use existing local assets with no downloads, and restore the standing server afterward. The 6GB card is shared; style approver is `muse-vm`.
- **D3:** Require a host-authenticated, single-use, short-TTL re-seat token with no PII in the mint receipt, so a third party cannot hijack a seat.
- **D4:** Sequence npm install/restart after disk reclaim and lock ownership. “Today” requires a posted restart receipt; otherwise use the honest `containers unsupported` fallback.
- **D6:** Confirm Cascade first-night entry works in one-device mode, not only the two-phone room; the ceiling is the couple’s own, not a fixed gentle default.
- **D10:** Treat the bundle split as a measured perf slice only with before/after bundle bytes and first-load measurements.

**Live blocker:** disk remains the blocker for D2/D4 execution. Cleanup candidates require item-by-item owner approval; no deletion, process kill, restart, endpoint change, or benchmark is authorized by this record.

**Links:** [README.md](README.md) · plans 01–06 · `docs/OPEN-DECISIONS.md` · `docs/BLUEPRINT.md` · `docs/STATUS.md` · `docs/art-registry.json` · `docs/counts-registry.json`
