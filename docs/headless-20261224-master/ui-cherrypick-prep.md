# UI cherry-pick prep (ci/journey-gate -> origin/master)

Generated 2026-12-24T19:16:53-06:00 by supervisor fix-forward (lane ACKed, then provider hung; see receipt).
ci/journey-gate has 19 unique commits vs origin/master f9cec4c.
Main tree dirty entries are NOT part of the branch and were not touched.

## Direct merge prediction
`git merge-tree --write-tree origin/master ci/journey-gate` exit=1, CONFLICT markers: 25.
Direct merge is not the route; cherry-pick slice by slice onto a clean master worktree.

## 19 commits (newest first)
| hash | subject | files | slice |
|---|---|---|---|
| dc70b7c | fix(ui): audit lane-ui c262a21/98e6fd8 - restore one-screen rails, a11y summary, eligible copy; drop unreachable safeword badge | 4 | ui-audit/a11y |
| c262a21 | feat: card tradeoff safeword indicator | 1 | card |
| 98e6fd8 | feat: home/dock fixes + setup middle band + advanced verify | 3 | home/dock (MUST NOT LAND per standing record) |
| 1a2a42a | ui(audit): remediate items 10/16/18/19; land prior UX WIP in these files (gate-green) | 6 | ui-audit/a11y |
| 5254154 | ui(setup): one deck-override surface (matrix rows); drop duplicate chips + dead disclosure code; precedence copy | 2 | setup |
| d254178 | test(svelte): refuse a zero-file scan instead of reporting success | 1 | journey-ci/build |
| eca58af | ui(card): hot-card rim breathes (opacity-only, 4s, reduced-motion off) | 1 | card |
| 8b0a666 | ui(dock): micro-labels 9/8px -> 10px; card-fit and tap-targets gates both pass | 1 | home/dock (MUST NOT LAND per standing record) |
| 9a95c46 | ui(setup): heat-ceiling warning renders above the go-row (audit #8 - the batch-5 credit was wrong) | 1 | ui-audit/a11y |
| cc6d11f | ui(a11y): browse wrap announced, 14-char name limit feedback, guarded secure-flag read | 3 | ui-audit/a11y |
| ea19b26 | ui(landscape): two-column card layout for Browse and PrivateCard (port of Card.svelte's pattern) | 2 | card |
| bd4b72d | ui(a11y): more-actions sheet is a real modal (aria-modal, Escape, focus in/out, Tab trap); stage-hint above the dock | 1 | home/dock (MUST NOT LAND per standing record) |
| a094ad5 | ui(wheel): segment numbers in --bg ink (1.4/2.34 -> 12.8/7.6:1 contrast) | 1 | other |
| 48826d1 | ui(card): low-heat glow + :is() collapse; watermark 0.10; tower-pull 44px; setup copy/cta; journey-runner dirty guard, lanes, timeouts, preview reuse | 5 | tower-pull (product call, park) |
| 86cbd9a | build: emit dist/.build-info.json (commit, dirty count, entry asset) so journey runs can prove bundle provenance | 2 | journey-ci/build |
| d004155 | ui(card): v6 card language - heat rim + italic posture + deck-tinted watermark, low-heat glow; de-flake ptp journey | 3 | journey-ci/build |
| 76e8dd9 | ui(ptp): reducer-owned pass-the-phone flow, private/handoff screens, release/type slices | 7 | ptp/ab (review) |
| d44a907 | ui(ab-campaign): 13 verified A/B + a11y variants (AB campaign checkpoint, local only) | 13 | ui-audit/a11y |
| 49233e7 | feat(minigames): Tower Pull UI prototype (hot-seat, fidelity step 1) | 2 | tower-pull (product call, park) |

## Recommended order
1. journey-ci/build + ui-audit/a11y slices first (lowest product risk), gate each with tests.
2. card + setup slices next, visual check vs Option-3 full-bleed on master (f9cec4c) -
   card commits predate it and are the likeliest conflict source.
3. ptp/ab slices only after owner review.
4. PARK: home/dock slice (98e6fd8 and the home/dock parts of dc70b7c; standing must-not-land
   regression record) and Tower Pull prototype 49233e7 (product call).
5. dc70b7c/c262a21 (safeword/tradeoff) last, after the slices they fix have landed or been parked;
   deck Advanced disclosure landing still unconfirmed - verify in the slice that carries it.

## Method per slice (owner lane, NOT run here)
```
git worktree add C:\tmp\ember-ui-pick-wt origin/master
cd C:\tmp\ember-ui-pick-wt
git cherry-pick <hashes in oldest-first order for the slice>
# run repo gates; if conflict, resolve against master Option-3 card, do not take ci wholesale
```
Nothing cherry-picked/merged/pushed by lane or supervisor. Fred gates: slice order,
home/dock park confirmation, Tower Pull product call.
