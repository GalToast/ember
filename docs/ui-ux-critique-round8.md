# Ember UI/UX — round 8: P2 design-call fixes + remaining-queue reconciliation (2027-01-01)

Round 7 (`ui-ux-critique-round7.md`) closed the round-6 P1s on non-card surfaces and
ranked the remainder. This rung takes the two P2 design calls it left open — **r6#11
(disabled-Start prominence)** and **r6#12 (heat-slider red stem)** — and lands them,
then reconciles the queue against what other lanes shipped overnight (buffy's
`a5d3d3e` card-art candidate on `integrate/unified-20261231`).

Branch `fix/r6-ux-round6-20270101`, worktree `C:/tmp/ember-r6fix-wt`, base `9af8c36`.
A/B receipt with annotated frames: `C:/tmp/ember-10/AB-R8-P2.html` (opened in viewer).

## Round-8 dispositions (A = before frame @ 9af8c36, B = after frame @ d49bd87)

| # | r6 issue | Verdict | Evidence |
|---|----------|---------|----------|
| 11 | Disabled Start reads as the CTA (largest element, invites dead tap) | **FIXED** (d49bd87) | r8-1-setup-{before,after}.png: 52px slab/15px label → 44px/13px label/0.16em tracking/ink-dim. Full opacity KEPT per the 2026-12-23 disabled-CTA decision — de-emphasis is the size step-down, not fading. Enabled state untouched: 52px + breathe animation stay the wake-up affordance. `GoRow.svelte:409–413`. a11y.journey PASS confirms the step-down lands exactly on the 44px tap floor |
| 12 | Heat slider: thin red "drop stem" under the thumb reads as a render bug | **FIXED** (d49bd87) | Root-caused by probe, not guessed: the `.mx-edge` vertical rule (top:0 → bottom:0 of the overlay) marks a cell region that does not exist in compact mode (deck rows are disclosure chips, not the 70 cells). Its 2px ember tail + 12px glow was measured **9px below the handle bottom** (handleBottom 517.95 vs overlay-bottom 526.98 at 390×844; `elementsFromPoint` below the knob returns only `mx-gridwrap` → the tail is the overlay line, not a cell). Plane + edge now `display:none` in compact; the value is fully carried by knob position + rail fill. Non-compact matrix keeps both. `HeatMatrix.svelte:564–570`. Zoom frames r8-2-slider-{before,after}.png; heatmatrix.journey PASS (rail drag/scroll/gesture behavior unchanged — the hidden elements never took pointers) |
| — | CSS chunk budget | **RATCHETED** 259,100 → 259,300 | Measured 259,022B at base, +231B = the two fixes above (rules + audit comments). `check-chunks.mjs:143` — raised in the same commit that says why, per the gate's own rule |

## New findings this round

| # | Issue | Sev | Evidence | Fix direction |
|---|-------|-----|----------|---------------|
| N7 | The r8 B-frames show the disabled Start now reads correctly, but the "Add both names to start." hint line sits directly above it in the same column — two stacked dim text lines (hint + dim button label) | P3 (polish) | r8-1-setup-after.png, top ~74–82% | Design call: hint could adopt the button's color (ink-dim already shared — no change needed) or move inline; leave as-is unless the owner reads it as noise |
| N6 | (carried, unchanged) consent-release "timer resumes after pause" product bug — resume half never restarts the countdown | P1 (trust) | round-7 N6 | 8304 P0 lane owns the App.svelte timer path; regression pin owed |
| N3 | rooms.journey flake (`rooms-new-signal` element-stability timeout, identical on clean base) | P2 | round-7 N3 | rooms lane |
| N4 | Stale preview servers on fixed ports silently flip journey results when BASE is left default | P2 | round-7 N4 | journeys should default-fail on unknown BASE |
| N5 | pwa-art hard gate 14/17 — committed `audit.json` vs PC-computed universe disagree (quarantine dirs) | P2 | round-7 N5 | muse/art lane: regenerate `public/art/audit.json` or commit quarantine manifests |
| N8 | buffy's `a5d3d3e` (r6 P1#1 card-art treatment, 2.9.43) is device-verified on the S23 but unpushed, on `integrate/unified-20261231` in `C:/tmp/ember-uni-build-wt` | P1 (card lane) | Claim backed: commit exists (CardArt.svelte/CardFace.svelte + journey + chunk-budget edits), APK `C:/tmp/ember-apk-release-a5d3d3e.apk` = 45,312,024 B, sha256 prefix `83ef6ccc…` matches the post. S23 screenshots + critique record at `C:/tmp/ember-s23-qa-critique-2.9.43.md` | Next rung for this lane: merge `a5d3d3e` + round-6 branch into the uni-build, re-verify build/journeys on the combined tree, then push — r6#1/#6 (art scrim + landscape art band) close with it |

## Verified good (said plainly)
- Both P2 design calls closed with root cause (the stem was measured, not guessed) and
  with the journeys that own the surfaces green: heatmatrix / a11y / setup-item1 PASS
  against the :5299 dist of the r8 build.
- Build green at 264,952B index / 1,536,760B JS / 259,253B CSS — all inside the
  ratcheted budgets.
- The disabled/enabled Start asymmetry now *is* the affordance: 44px quiet "not yet"
  slab that springs to a breathing 52px when names land.

## Next rung (ranked)
1. **Integrate the card lane**: merge buffy's `a5d3d3e` + this branch's P1/P2 work onto
   one tree, re-verify (build + card-art-treatment + r6 journeys), push → closes r6#1/#6
   and the P1 card surface in one move.
2. **N6 timer-resume regression pin** with 8304's P0 lane (their seam, our flag stands).
3. N3 rooms flake · N4 BASE default-deny · N5 pwa-art audit regen.
