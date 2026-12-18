# Ember Plans — 2026-12-18

Planning package that turns the December 18 critique and audit set into ranked,
buildable work. These documents are plans only; no app code is changed here.

## Basis

- Critique follow-up and prior inventory: [improvements-50-20261218.md](../../improvements-50-20261218.md)
- Worker/ticket conventions: [delegation-plan-50-20261218.md](../../delegation-plan-50-20261218.md)
- Audit set: [audits/2026-12-18](../../audits/2026-12-18/) and [roadmap-20261216.md](../../audits/2026-12-16/roadmap-20261216.md)
- Current state: [STATUS.md](../../STATUS.md), [BLUEPRINT.md](../../BLUEPRINT.md), [OPEN-DECISIONS.md](../../OPEN-DECISIONS.md), [counts-registry.json](../../counts-registry.json)

The six plans and the decision record (07) extend those documents. They do not replace the 50-item backlog.

## Verified corrections to the brief/inventory

Checked at HEAD `e731ff5` on `work/next-20261218`. Plans correct these in place:

- **Cards/decks:** 1,820 across 8 decks (spark 100, closer 100, slowburn 100, curious 150, afterdark 150, inferno 200, extreme 620, mindfuck 400) — not 1,400/7. All 8 decks have a blurb and every card has `art_spec`.
- **Content repair:** 0 cards missing soften; third-person = 7, vswitch = 1, dup5 = 410 (ceiling 424), dupSpeak = 2; soften>text = 280. Remaining copy work is dup5→≤350, soften>text, and visual QA (06).
- **Art:** 800 staged frames (600 `EXA`–`EXL` + 200 `inferno`), only 600 resolvable through `art.ts` today (inferno filename regex gap); 6 decks / 1,020 cards have zero staged frames (02).
- **A Life:** 14 ages (24→84), 5 stages, 100 events — not 15/5 (05).
- **Roster:** 11 games = 7 minigames + 4 prompt-games; adaptive dealing steps 1–2 are already live (05).
- **Rooms:** abandon-on-silence, reset, reconnect honesty, push FINISH, privacy UI are settled; live room tree is EMPTY and the Dockerfile installs no deps (04).
- **Docs:** `docs/ux-copy-rules.md` does not exist; root `README.md`, `BLUEPRINT.md`, and parts of `STATUS.md` still say 1,400/7 (01).
- **Games hub:** production hub renders `Tower Pull — prototype` / `Gravity Tower — prototype` controls (01).
- **`npm run bundle`** does not exist in `package.json`; use the verified scripts only.

## Plan Index

| # | Plan | Owns | Primary outcome |
|---|------|------|-----------------|
| 01 | [Trust and quick fixes](01-trust-and-quick-fixes.md) | Prototype labels in hub, stale counts/status docs, missing copy-rules doc, silent catches, one truth gate | App and docs stop saying false things; counts gate bites |
| 02 | [Art coverage and web delivery](02-art-coverage-and-web-delivery.md) | Staged/corpus card art, inferno mapping gap, zero-art decks, PWA vs APK delivery ruling | Art coverage in batches with an explicit delivery ruling |
| 03 | [Image models beyond card art](03-image-models-beyond-card-art.md) | Deck covers, game backdrops, A Life scenes, setup/empty states, share backdrops, rooms frames, distribution art; one manifest/QA pipeline | One reusable, lane-safe image pipeline and a small pilot |
| 04 | [Rooms two-phone reliability](04-rooms-two-phone-reliability.md) | Seat recovery, live-tree/store durability, push receipt, S21 cutover go/no-go, limits, parity receipts | Two-phone nights survive cache clears, restarts, and host cutover |
| 05 | [One-night loop and layers](05-one-night-loop-and-layers.md) | First-night path, hub/roster honesty, prompt-game disposition, A Life wiring, recap/awards, adaptive-dealing doc, game-depth levers | One guided open → draw → play → recap flow with honest roster |
| 06 | [Design and content polish](06-design-and-content-polish.md) | Visual QA on hub/Setup/Stack/Tower, remaining voice/5-gram/soften>text fixes, meta/og tags, share/distribution copy | Consistent screens and clean content without losing tone |
| 07 | [Team decision record](07-decisions.md) | The calls D1–D10 on every open decision, the stay-extreme bar, team review thread, remaining unknowns | No decision waits on Fred; the edge stays sharp |

## Recommended Sequence

### Phase 0 — Trust gate and plan calls (0–2 days)

**Goal:** remove false signals and apply the recorded calls.

- Fix the GamesHub prototype labels (D8) and stale README/STATUS/BLUEPRINT counts with a counts/docs gate (01).
- Write `docs/ux-copy-rules.md` or drop the reference (01).
- Apply the calls in [07-decisions.md](07-decisions.md): PWA split-lane art (D1, 02), A2 host re-seat (D3, 04), bridge repopulate + S21 cutover (D4, 04).
- Start the $0 local-GPU image pilot with `muse-vm` as style approver, in one claimed GPU window after disk reclaim (D2, 03); put `Get close.` everywhere and replace the TV line with the verified fullscreen stage-mode wording (D7, 06).

**Exit:** no prototype strings in production UI; every count/status claim has one source; every call in 07 has an owner and a date; no decision waits on Fred.

### Phase 1 — Core loop and reliability (week 1)

**Goal:** make the next two-phone night dependable and coherent.

- Repopulate `C:/Users/HP/ember-rooms-live` (or land S21 cutover) with `npm install --omit=dev` and a restart receipt; implement the chosen seat-recovery rule (04).
- Build the first-night path + Pulse label/prompt-game dispositions (05).
- Fix `art.ts` inferno mapping (800 resolvable) and add intrinsic sizing for art boxes (02).
- Run the image-model pilot (D2): 8 PWA-safe deck covers + 2 game backdrops + 1 A Life scene, plus the explicit high-heat APK cover/backdrop set, through the new manifest/QA pipeline (03).
- Add visual QA capture for priority screens and fix top inconsistencies (06).

**Exit:** one first-night journey passes desktop and mobile; room survives a simulated restart and cache clear per the chosen rule; S21 go/no-go written; pilot assets pass lane/safety/size gates.

### Phase 2 — Content, coverage, and game depth (weeks 2–3)

**Goal:** finish visible quality gaps.

- Run remaining content repair in order: dup5 ≤ 350, soften>text ≤ target, visual QA fixes on hub/Setup/Stack (06). (Blurbs, third-person, and soften coverage are already green.)
- Complete art coverage batches for zero-art decks in owner priority, measuring APK size per batch (02).
- Wire A Life entry/return; pin awards cap and recap/kept agreement; document adaptive dealing + fixed-seed test (05).
- Extend the image-model set beyond the pilot per approved style (03).

**Exit:** content gates meet 06 targets; art batches accepted; prompt-games retired or converted; A Life reachable from the night and back.

### Phase 3 — Distribution polish (weeks 3–5)

- Finish share/recap copy, OG/meta tags, README/store copy (06, 03).
- Re-run visual QA and budgets; re-verify parity rows (04) and share pilots (03).

## Cross-Cutting Rules

- **Single source of truth:** [docs/counts-registry.json](../../counts-registry.json) feeds counts gates; do not hand-copy counts into prose.
- **Art split is intentional (D1):** PWA/Pages carries only generated, non-explicit covers/backdrops/typographic faces; explicit keeper card frames are APK/sideload only (board 5864). `assert-no-art.mjs` stays.
- **No real user data to image models:** never send photos, faces, names, room codes, kept cards, or share PNGs; compose share text locally.
- **Adult tone:** content edits fix voice/repetition/gaps without sanitizing consensual adult material.
- **Single writer per hot file:** `App.svelte`, `GamesHub.svelte`, Setup, Rooms, `game.svelte.ts`, `reducer.ts` get one owner per batch.
- **Journey tests:** Svelte/DOM changes add or update matching `tests/journey/*` coverage and run `npm run journey <name>` / `npm run test:journeys`.
- **Calls are recorded:** all open decisions are called in [07-decisions.md](07-decisions.md); do not reopen one unless a verified fact contradicts it.
- **Verified commands only:** `npm test`, `npm run check`, `npm run lint`, `npm run test:journeys`, `npm run test:rooms`, `npm run qa:rooms`, `npm run lint:art`, `npm run lint:recipes`, `npm run lint:games`, `npm run lint:decks`, `npm run lint:copy`, `npm run counts:check`, `npm run perf:art`, `npm run perf:art:headless`, `npm run journey <name>`. (`npm run bundle` does not exist.)

## Decisions (2026-12-18)

Direction from Fred: the plan lane and team take the calls. No decision bounces back to Fred, and nobody mellows the project — Ember stays explicit, high-heat, consensual adult play. Trust rails and the public-Pages/APK art split stay. Full calls, reasoning, and the team review log: [07-decisions.md](07-decisions.md).

| # | Call | Plan |
|---|------|------|
| D1 | PWA art = split lane: bold non-explicit generated covers/backdrops/typographic faces on web; explicit keeper frames APK-only (800 resolvable after the inferno fix) | 02 |
| D2 | Image pilot on the local GPU lane, $0 new spend, one claimed GPU window (existing local assets only, after disk reclaim): 8 PWA-safe covers + 2 backdrops + 1 A Life scene; explicit high-heat APK cover/backdrop set in the same style family; style approver `muse-vm` + plan lane | 03 |
| D3 | Seat recovery = A2 host re-seat token (host-authenticated, single-use, short TTL, expiring, no PII in receipt); A1 honest copy as the fallback state | 04 |
| D4 | Repopulate `C:/Users/HP/ember-rooms-live` as bridge (after disk reclaim; done only with a posted restart receipt); finish S21 always-on cutover when the hostname lands; retire the laptop funnel only after smoke passes | 04 |
| D5 | Retire `one-thing` in the same commit as `anchor` → closing ritual at END (keep the touch pick); convert `compliment-rally` to a minigame; keep `hold-thought` | 05 |
| D6 | First-night path: one card at the couple's own ceiling + Cascade as the first minigame + finale (confirm one-device entry, not only the two-phone room) | 05 |
| D7 | Canonical tagline `Get close.`; supporting line `Played best tangled up together.`; TV line amended after pi-main's note — fullscreen stage mode exists (`App.svelte:1071`); replace the old wording with a verified stage-mode line once the TV flow is receipted end-to-end, drop only if it fails; share copy stays counts+dates only | 06 |
| D8 | Tower labels promoted cleanly to product names; prototype strings dropped; engines and tests kept; roster only when the minigame rule is met | 01 |
| D9 | Adopt board #375: splash before setup (own slice with the ~26-journey migration) | board |
| D10 | Adopt board #376: bundle split as its own measured perf slice (before/after bytes and first-load) | board |

Team review: switchboard `#general` thread `ember-plan-decisions-20261218`, task #414, doorbells 12544–12546. `pi-main` voted **AGREE d1–d10, no OBJECT** (18:49Z) with conditions folded into the table and [07-decisions.md](07-decisions.md); `muse-vm` and `pi-0004` had not replied at filing. Objections accepted until 2026-12-19 18:46Z; silence = the call stands.

## Definition of Done (package-level)

- Every plan item names files, verification, and a rollback or risk note.
- No plan claims an unverified repo fact; unknowns are labeled.
- On implementation, all status/report/check surfaces are green, not just the happy path, and repo docs are updated in the same change.
