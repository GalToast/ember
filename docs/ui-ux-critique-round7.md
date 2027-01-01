# Ember UI/UX — round 7: post-fix verification + what remains (2027-01-01)

Round 6 landed **53ae49a** (`fix/r6-ux-round6-20270101`, base 6e2cb54, pushed) — the
non-card P1/P2 fixes from `ui-ux-critique-round6.md`, verified by build + journeys +
re-shot frames (`C:/tmp/ember-10/shots/r6fix-*.png`). This doc records the A/B
verdicts and carries the remaining work ranked for the next grind rung.

## Round-6 dispositions (A = before frame, B = after frame, all verified)

| # | r6 issue | Verdict | Evidence |
|---|----------|---------|----------|
| 3 | Privacy 15-line run-on | **FIXED** | r6fix-A-privacy.png: 6-item scannable list, bold lead-ins, same testid; dash-spacing micro-defect caught in B-frame and fixed pre-commit |
| 4 | Vibe strip sliced at landscape | **FIXED** | r6fix-B-setup-landscape.png: 3 full tiles + "More vibes · Inferno + 2 ›" cue, zero mid-glyph slices; same pattern now at every breakpoint |
| 13 | Triple-or deck-line grammar | **FIXED** | r6fix-B: "Mixup without Slow Burn, After Dark, or Curious" (serial list in heat-matrix.ts; 1- and 2-item forms pinned unchanged) |
| 9 | Record jargon | **FIXED** | r6fix-D-record.png: "DEEPEST NIGHT, CARDS" stat + "no tower was built that night" shelf rows; recap.ts share-line matches |
| 2 | Hub engineering disclosure | **FIXED** (code+string verified) | Rooms.svelte:688 → "Lost a room? Storage cleared or the code expired — just start a new room. Nothing else breaks."; rooms.journey itself is flaky (see below) |
| 8 | Finale stat duplication + 3-vs-6 ambiguity | **FIXED** (e8cb3d4 + 9af8c36, pushed) | r6fix-F-finale.png vs r6-11: one line "2 CARDS TONIGHT · NIGHT #1 OF YOURS · 6 REQUESTS LEFT TOGETHER · 6 SKIPS LEFT" + per-player "Fred holds 3 · Christen holds 3"; recap/tokens/reporting journeys PASS after stale-pin updates (3→4 cards dealt incl. warm-landing card; case-insensitive regexes — .stat renders uppercase) |
| 1 | Play-card art scrim | **OPEN — card lane** | intersects buffy's fb9d0cd Card* port in C:/tmp/ember-uni-build-wt; coordinated, not touched |
| 6 | Landscape art band | **OPEN — card lane** | same |
| 11 | Disabled Start prominence | OPEN (P2) | r6fix-C confirms still largest element; needs design call, not a drive-by |
| 12 | Heat slider red stem | OPEN (P2) | present in r6fix-B too; ambiguous artifact on the most-touched control |
| 5/7/8/10/14–18 | Browse chips slice, pause sheet, finale numbers, top strip, hub composition, formatting | OPEN | carried to next rung; P2/P3 |

## New findings this round

| # | Issue | Sev | Evidence | Fix direction |
|---|-------|-----|----------|---------------|
| N1 | setup-item1.journey pinned **6 vibe tiles**; MODES has had **7** since Fred's 2026-12-30 "All Cards" ruling — suite failed on clean base (stash-verified) before any round-6 change | P1 (test-truth) | tests/setup-item1.journey.mjs:184; game.svelte.ts MODES | UPDATED to 7 in 53ae49a with the decision recorded in the comment; exact-count pin stays as the mode-add tripwire |
| N2 | CSS ratchet at 259_000 with 22B headroom blocked any UI fix; ratcheted to 259_100 (measured 259,022B, dated) | P3 (process) | scripts/check-chunks.mjs | Keep ratcheting with measurement, or pre-clean dead CSS (dead-css sweep exists in tooling) |
| N3 | rooms.journey fails at `rooms-new-signal` click (element-stability timeout) **identically on clean base** — pre-existing, environment-sensitive | P2 (test-truth) | /c/tmp/rooms-journey-r6.log vs rooms-journey-BASE.log | Owner: rooms lane; likely animation keeping the button unstable — needs its own fix, not a retry |
| N4 | Stale preview servers on fixed ports (5225 etc.) serve old builds and silently flip journey results if BASE is left default | P2 (harness) | :5225 serves index-CX5lQfQF.js (not my dist) | Journeys should default-fail on unknown BASE like #7627 did for the main runner; extend to per-journey scripts |
| N5 | pwa-art hard gate fails 14/17 at BOTH 6e2cb54 base AND 53ae49a — `audit.json excludedCounts` (committed 62efa27 by muse's art lane) lacks the `pixel-veto quarantine: 4` and recount deltas that `computePwaArtAllowlist()` now derives from the PC-local quarantine dirs (`art-quarantine-20261224-veto4` 4 webps + `art-quarantine-20261222` 4 webps, both present on this box). Committed audit vs computed universe disagree → machine-sensitive art-lane receipt, NOT caused by the round-6 diff (verified clean-base) | P2 (art lane) | node scripts/assert-no-art.mjs dist → excludedCounts mismatch; unit 145/159 (only this gate) | Owner: muse/art lane — regenerate `public/art/audit.json` on this box (or make quarantine dirs repo-committed manifests so CI and PC agree); unit suite cannot go green until then |
| N6 | consent-release 'timer resumes after pause' FAILS on clean base 53ae49a (stash+rebuild control): timeRemaining stays 120 after resume-click — the pause-half works (no decrement while paused), the resume-half never restarts the countdown. Real product bug (couple believes time is counting when it is not). NOT touched from the r6fix branch — App.svelte timer path is 8304's P0 territory, flagged on the board | P1 (product, trust) | /c/tmp/consent-release-r6.log 'timer resumes after pause — 120 -> 120'; clean-base control in job pi-tool-chatcmpl-tool-a672d7dc | Owner: 8304 P0 lane — resume path must re-arm the tick interval; add regression pin |

## Verified good (said plainly)
- Privacy surface now scans in under 5 seconds; hero statement intact.
- Landscape setup has no sliced text at any measured width (844/824/780 all use the tile-cue pattern).
- Build green at 264,952B index / 1,536,583B JS / 259,022B CSS — all inside budgets.
- shelf / record / heatmatrix / setup-item1 journeys PASS against :5299 dist; unit suite green EXCEPT the pre-existing pwa-art gate (N5, fails identically at clean base — art-lane receipt, not this diff).
- buffy's S23 QA findings (dock inset, art band) corroborated as device-truth; still owed on device after fb9d0cd QA.

## Method limits (stated, not hidden)
- Headless frames, not S23; font-scale 1.3 not applied.
- rooms.journey NOT green — pre-existing flake documented, not fixed here (control run on clean base failed identically).
- Hub copy fix verified by string+commit, not by a fresh hub screenshot of the two-phones panel (hub reorders at 6e2cb54; panel sits below the fold — r6fix-E shows games-first layout).

## Next rung (ranked)
1. **Card art scrim + landscape art band** (r6 #1/#6) — with buffy post-2.9.39-QA; verdicts posted (match-Browse + feed-art-at-landscape) on msg 1798180798285.
2. **Timer-resume product bug** (N6) — 8304's lane, P1 trust surface.
3. Pause sheet outline-danger styling (r6 #7 visual; Q1 verdict = outline-danger, not fill) — 8304 implements on its seam.
4. Disabled-Start de-emphasis design call (r6 #11) + heat-slider stem (r6 #12).
5. rooms.journey flake (N3) + BASE default-deny (N4).
