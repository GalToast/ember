# Ember — 50 meaningful improvements (2026-12-18)

Grounded against `origin/ci/journey-gate @ 02eefd9` (release 7, Stack live; 11 games = 7 minigames + 4
prompt-games; 1,820 cards across 8 decks; 61 journeys / 92 unit / 14 net suites). Effort: **S** ≤ 1
focused slice, **M** a day, **L** multi-session. Owner-gated items are marked **[owner]**.

## A. Games & product depth

1. **In-room restart for two-phone rooms.** Rooms' `Again` currently calls `onclose` → hub because the
   room protocol has no reset event (`TradeRoom.svelte:181`, `BlindDrawRoom.svelte:224`). Add a `reset`
   event type handled by the room projections so Again starts a fresh run on the same room code. (**M**)
   **Shipped (2026-12-20):** `reset` handled in `trade-room.ts` and `blind-draw-room.ts`; `Again` resets on the same code; covered by `tests/two-phone-rooms.journey.mjs`.
2. **Journey-test the win path for Stack (and other timed games).** Stack's 90 s win is unit-only today
   (`tests/stack.journey.mjs` covers the ~6 s lose path). Add a clock-injection/test-scale hook so a full
   win is journey-tested without waiting 90 s. (**S/M**)
3. **Decide the remaining prompt-games.** `hold-thought` and `anchor` are still timed instructions with no
   `kind: "minigame"` and no component, while the other 8 games have real mechanics — the "low effort
   placeholder" critique the games rewrites were meant to end. `compliment-rally` is now a full minigame and
   `one-thing` was retired. Spec a minigame or retire `hold-thought` and `anchor`. (**owner decision**)
   **Deputy decision (2026-12-20):** retire `hold-thought` only; keep `anchor` as the closing ritual
   (`src/lib/reducer.ts` builds the closing screen from `ANCHOR_ID`).
4. **Two-phone browser journey.** Rooms are net-tested but never played in a browser by CI. Add a
   two-page Playwright journey (Trade or Blind Draw): create/join → play → end → Again/exit. (**M**)
   **Shipped (2026-12-20):** `tests/two-phone-rooms.journey.mjs` runs in CI `test:journeys`.
5. **Stack feel polish.** Add a real beat cue (visual pulse/ring tied to `stackBeatTarget`), tiered
   feedback (`perfect / together / miss`), haptics on tap/beat, and a closing line that names the couple's
   best together streak in the voice of Trade/Blind Draw. (**S**)
6. **Once-per-game coach line.** Each minigame intro explains the controls only in prose. Add a one-time
   coach line per game (Stack's rhythm, Blind Draw's warmth, Trade's clocks) that also works for SR users.
   (**S**)
   **Shipped in working tree (2026-12-20, uncommitted):** `src/lib/minigame-coach.ts` has 8 entries;
   `ComplimentRally.svelte` mounts `CoachLine`; `tests/minigame-coach.test.mjs` lists 8 keys.
7. **Room reconnect / expiry UX.** No friendly path for an expired/unknown room code, no resync cue on
   tab focus, presence only exists on the server. Add "room ended — start a new one" copy and refresh
   affordances; cover with a journey. (**M**)
   **Shipped (2026-12-20):** `tests/rooms-reconnect.journey.mjs`; the `room ended` copy is in
   `BlindDrawRoom.svelte` (Trade has the same resync/ended treatment).
8. **First-night guided flow.** A new couple lands on setup → a card → the hub with 11 games and no
   suggested path. Add a short curated first night (one gentle card + one easy minigame + recap). (**M**)
   **Shipped (2026-12-20):** `src/lib/first-night.ts`, `tests/first-night.test.mjs`,
   `tests/first-night.journey.mjs`.

## B. Visual detail & UI consistency

9. **Card face language v4.** Unify deck marks / material / composition across the 8 decks (open task
   #368 lane) — the card is the product's identity and currently the faces still vary by deck. (**L**)
10. **Art or deliberate typographic identity for the 6 art-less decks.** `afterdark`, `closer`, `curious`,
    `mindfuck`, `slowburn`, `spark` (1,000 cards) have zero art assets and zero `art_spec` fields; extreme
    is 620/620 and inferno staged — the mixed look reads unfinished. Either commission specs or design a
    first-class no-art card face so those decks feel intentional. (**L**)
    **Superseded (2026-12-18):** all 1,820 cards carry an `art_spec`; staged keeper art is 800 webp (600 extreme
    EXA–EXL + 200 inferno), resolvable 800 after the inferno filename fix, leaving 1,020 cards with no staged art
    (afterdark, closer, curious, mindfuck, slowburn, spark). See
    [`docs/plans/2026-12-18/02-art-coverage-and-web-delivery.md`](plans/2026-12-18/02-art-coverage-and-web-delivery.md).
11. **Finish D2 award system.** Copy exists (`CardMeta.svelte:44`), `awardsDealt` exists, but the per-night
    cap (`AWARDS_CAP`) and owner-approved framing were noted as open in older docs. Enforce cap + add
    unit/journey assertions for the award line and the cap. (**S**)
12. **Extract shared minigame CSS.** Seven minigame components each re-declare `.panel`, `.primary`,
    `.ghost`, `.top`, `.exit`, headings. Move to one shared stylesheet/primitives so polish lands
    everywhere at once and styles can't drift. (**M**)
13. **Automated type-floor + contrast check on all surfaces.** Stack's journey checks "no visible text
    under 12px"; generalize that helper to every journey/audit and fail on raw hex/rgba in `src/components`.
    (**S**)
14. **Motion tokens + reduced-motion checklist.** Durations/easings are hand-typed per component; some
    transition blocks rely on ad-hoc `@media (prefers-reduced-motion)`. Centralize tokens and add a test
    that flags animations without a reduce fallback. (**S**)
15. **Landscape + 320×568 audits for all 7 minigames and rooms.** Frame audits cover viewports for some
    screens; Stack/TradeRoom/BlindDrawRoom/HotColdRoom/SignalRoom and small-phone landscape are unshot.
    Capture receipts and fix overflows. (**M**)
16. **Icon & haptic consistency sweep.** Ensure decorative icons are `aria-hidden`, icon-only buttons have
    labels, and tap/success/miss haptics use one vocabulary across cards, games, and rooms. (**S**)

## C. Architecture & state

17. **Split `App.svelte` (1,738 lines).** Extract screen routing, night orchestration, demo mounting, and
    card-zone logic into focused modules — this file is the single biggest merge-conflict magnet in the
    repo. (**L**)
18. **Slim `Setup.svelte` (1,205 lines).** Pull sections and static copy into child components/data so
    setup polish stops touching a monolith. (**M**)
19. **Finish the reducer move (task #343, F4-PRE).** Card/private/handoff night mutations still live
    outside the reducer; move them for testability and undo-safe state. (**M**)
20. **Persisted-state schema version + migrations.** Add `version` to persisted night/settings shapes and
    migration tests so future shape changes can't silently corrupt old nights. (**M**)
21. **App-level error boundary + recovery screen.** `src/` has no `ErrorBoundary`/global `onerror`. Add a
    styled recovery surface (reload, export data, clear current card) so one exception never blanks the
    screen mid-night. (**S**)
22. **Single palette rule: no raw colours outside `app.css`.** Add a lint/test rule blocking raw hex/rgba
    in `src/components` (beyond the frame-contract surfaces that already enforce it). (**S**)
23. **Registry completeness contract.** A test should fail if any `kind: "minigame"` entry in
    `content/games.json` lacks a component+reducer+unit test+journey entry — prevents half-wired games.
    (**S**)

## D. Performance & PWA

24. **Bundle budget in CI.** `extreme.json` chunk trips Vite's 500 kB warning; add a size budget check
    (largest chunks + total initial JS) so growth is deliberate and visible in the deploy gate. (**S**)
25. **Image loading strategy for art.** Verify webp cards are lazy-loaded/decoded off the main thread,
    with sized variants for phone vs TV, and measure first-card paint on the S23. (**M**)
26. **Manifest upgrade.** Only a 512 PNG exists (no 192/1024, screenshots, or shortcuts). Add full icon
    set with maskable safe zone, app shortcuts (Play / Games / Recap) and install screenshots. (**S**)
27. **Offline contract test.** Prove a cold offline start after first load shows decks + art + a playable
    card (Playwright offline mode), and wire the existing SW-update event to a visible "new version —
    reload" toast. (**S**)
28. **Live Lighthouse pass with receipts.** Run mobile Lighthouse against the Pages URL; record scores
    and fix the top 5 concrete findings (contrast, tap targets, meta, unused payload). (**M**)

## E. Accessibility

29. **Screen-reader walkthrough on S23.** VoiceOver/TalkBack pass across splash → setup → card → Stack /
    Blind Draw → room → recap; record where announcements double-speak or go silent (a11y journeys check
    attributes only). **[owner/device]** (**M**)
30. **One polite live region per screen.** After the recent `role=status` additions (Blind Draw, Stack,
    Trade), audit live regions so two regions never announce the same event; add a source-check test.
    (**S**)
31. **Keyboard/focus journey for every minigame.** Tab order, visible focus, Enter/Space activation, no
    traps — Stack has real buttons now; Blind Draw has a keyboard pen; cover all 7 in one journey. (**S**)
32. **Flash/motion safety check.** Glimpse flash, warmth glow, tower pulse: verify they respect
    `prefers-reduced-motion` and stay under flash thresholds; document in `docs/` with numbers. (**S**)

## F. Content & copy

33. **Grow A Life toward 100 events.** 60 events across 14 chapter slots is already better than 15 but a
    second life repeats; add stage-specific texture (first flat, diagnosis, parent's funeral, grandchild)
    per `docs/a-life-tone.md`. (**M**)
   **Target met (2026-12-20):** `src/lib/minigames/life.ts` has 105 `stage:` events.
34. **Decide content-tags / limits-first.** `docs/content-tags.md` costs the limits-first feature across
    1,500 cards but it is still unstarted; either commission a first slice or archive the proposal and
    remove it from open decisions. **[owner]** (**M**)
35. **Copy lint across UI + content.** Extend deck lint/voice checks (typos, banned phrasing, consistent
    curly quotes/em-dashes) to game intros/warm lines and UI strings. (**S**)
36. **Custom deck polish.** Better inline validation errors, an example custom deck (loadable), and
    export/share of a custom deck so couples can keep their own deck. (**S**)

## G. Rooms, backend & privacy

37. **User-facing room delete/export buttons.** Server export/delete APIs are tested (`rooms-store-privacy`)
    but the UI only shows the code; add visible "export" and "delete for both" with confirm + journey.
    (**S**)
38. **Push notifications — finish or remove.** `server/rooms.mjs` has VAPID/web-push hooks; there is no
    opt-in UI. Either ship "your move" notifications end-to-end with settings/docs or delete the stub.
    (**M**)
39. **Room-store ops drills.** Add expiry/prune test + a runbook entry for backup/restore (a backup test
    exists) and cap disk growth of stored rooms. (**S**)
40. **Privacy center honesty.** One screen that lists exactly what is stored locally, where rooms live,
    and one-tap clear-all/export; add a journey asserting the copy matches the code. (**M**)

## H. QA, CI & delivery

41. **Fix journey flakiness at the source.** Deploy.yml retries failed journey shards once; 9 journey
    files still use multi-second `waitForTimeout`s and shard 1 takes ~9–12 min. Replace sleeps with
    state-based waits, split the slow shard, and delete the retry bandaid. (**M**)
42. **Visual regression snapshots.** Playwright `toHaveScreenshot` (small pixel tolerance) for a dozen key
    frames (card, hub, Stack run/end, room end, setup, recap) so polish waves can't silently break layout.
    (**M**)
43. **CI doc-truth gates.** `scripts/check-status.mjs` and counts drift aren't in the deploy gate and art
    staging makes the marker drift; add a non-blocking report or settle-then-refresh job, and reject new
    root-level report files. (**S**)
44. **One-command journey ergonomics.** `npm run journey <name>` boots a preview on an ephemeral port, runs
    that file, and cleans up (no more `BASE=http://127.0.0.1:4173 node tests/x.journey.mjs`). (**S**)
45. **Release notes + "what's new".** Deploys publish only a bundle hash; generate per-release notes from
    commits and surface a small "what's new" stanza in the app after an update. (**S**)

## I. Ops, docs & harness

46. **Disk guard before builds.** C: has been as low as 5.6 GB free (`spawn UNKNOWN errno -4094`
    historically = disk full). Add a preflight in npm scripts/workers that fails fast under 8 GB free.
    (**S**)
47. **Consolidate 64 dated docs.** `docs/` has 64 markdown files, many one-day audits, with stale claims
    (e.g. old D2 placeholder notes). Move dated ones under `docs/audits/` with an index; keep one current
    STATUS + guides. (**M**)
48. **Worktree prune automation.** ~40 worktrees remain; add `npm run worktrees:prune` that removes only
    clean + remote-backed + not-in-use entries (and handles Windows' `git worktree remove … Invalid
    argument` by rmdir after deregistration). (**S**)
49. **Worker output hygiene.** Workers repeatedly commit whole-file CRLF diffs and reports to the repo
    root; add a commit hook/check rejecting >50-line EOL-only churn and root `*.md` reports, and require
    LF-normalized commits. (**S**)
50. **Free-lane roster refresh script + close dead threads.** OpenRouter gemma `:free` / zen remain dead
    ends; add a small script that runs a resurvey, updates `model-roster.json` atomically with backup and
    re-runs `done-check` (nvidia inkling mini/small were added this way). (**S**)
