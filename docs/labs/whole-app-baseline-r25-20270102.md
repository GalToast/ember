# Whole-app surface baseline — r25 (2027-01-02)

First calibrated measure of the app beyond the stage card. UNMODIFIED live captures at
360×780 @2x from the preview build (r23 + slice-2 assets), same calibrated grader
(`ember-scorecard-calibrated.py`: both Gemini lanes, probe-verified). `cardcraft` on a
non-card surface is informational only; `tabletop-shell` is the gate scope for shell screens.

- Sheet: `docs/labs/whole-app-baseline-r25-sheet.jpg`
- Captures: `C:/tmp/r25-caps/{splash,setup,browse,games,play}.png`; receipts
  `C:/tmp/ember-scorecard-cal-r25-<surface>.md`
- Capture script: `C:/tmp/r25-play.mjs` (play, seeded night, HUD on), `C:/tmp/r25-surfaces2.mjs`
  (browse + games via the `dock-browse` / `dock-play` doors), `C:/tmp/r25-surfaces.mjs`
  (splash → setup).

| surface | cardcraft (flash / lite) | tabletop-shell (flash / lite) | top named gaps |
|---|---|---|---|
| splash | 7.5 / 7.0 | 7.0 / 7.0 | glossy orange gradient CTA ("We're ready"), thin glowing border on the preview box |
| setup | 7.5 / 7.5 | **5.5 / 5.5** | frosted-glass name inputs, glowing slider knob/pills, flat nav icons, generic dark-mode gradient bg |
| browse | 7.5 / 7.5 | **5.0 / 7.0** | frosted-glass header + nav, neon gradient category pills, plain brown card panel (no plate/art), flat noise bg |
| games | 5.5 / 5.5 | **2.0 / 4.0** | purple-to-dark gradient bg, glowing orange/pink gradient borders, frosted containers, neon pill badges |
| play (HUD on) | 7.5 / 7.5 | 9.0 / (flash lane only; lite hit HTTP 429) | standard sans top-bar icons, stark rounded dock container |
| stage (r24) | 7.5 / 7.5 | 8.5 / 8.5 | (see r24 lab) close latch, ticks, HEAT tag rim, medallion |

## Reading

- **The worst surfaces are the non-stage ones.** `games` shell 2.0 / 4.0 and `setup` shell
  5.5 / 5.5 are far below play (9.0) and stage (9.0). They share one pattern: frosted glass,
  glowing gradient pills, neon borders — the exact things the `tabletop-shell` rubric
  penalises. The card system already has a matte deboss alternative (`.lvl` cartouche,
  badge stamps, pressed rules); it is not applied on those screens.
- **Browse** renders its card as a plain brown panel — the deck plate is not used there, so
  the weakest card view is the first card view a player sees.
- **Priority for whole-app work:** 1) games hub, 2) setup, 3) browse, 4) splash, 5) play HUD,
  6) stage card (cardcraft 7.5 pinned).
- Suggested next slice (r26): re-skin `games` + `setup` glass/gradient elements with the
  matte deboss system (no new dependencies, CSS-level; budget 37 B JS / 836 B CSS before
  cleanup — dead CSS must be found first or the slice must be CSS-light).
