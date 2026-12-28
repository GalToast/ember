# Ember card-face 10/10 push — honest verdict & design findings

**Goal:** Qwen4 local-vision >= 9/10 on BOTH card states within 3 design rounds.
**Verdict: NOT MET.** Best measured: no-art **8/10** (r10) / best-of 7/10; staged art **7/10** (best-of, up from 6/10 on master). Grader variance ~1 point on identical input.

## Measurement fix that mattered most
The original protocol crop `(0.03w–0.97w, 0.24h–0.86h)` cut off the card's bottom 46 px — including the turned fold and bottom rim — because the real card rect is `[16,186,359,508]` CSS (`y=0.238h..0.890h` at 390×780 @2x). Re-cropping to `(0.02w–0.98w, 0.235h–0.895h)` immediately raised no-art from 7 → 8/10 (object 1→2) with zero code change. **All future card-face grading must use the true card bounds.**

## Deterministic A/B rounds (seeded `Math.random`, identical card, basalt :8080 Qwen4 JSON only)
| Round | Changes | No-art | Art |
|---|---|---|---|
| baseline (master `0f9b19f`, true crop) | engraved seal r9 + art crest v1 | 6.67 avg (6,7,7, old crop) / 7 (true crop) | 6 |
| r10 | unified 10-pip CardMeta meter (replaces 5-dot half-step encoding), large faint motif backdrop + ornamental spine/diamond + continuous ember bar, 44px fold, sheet bevel | **8/10** (object 2, identity 1, heat 2, composition 1, type 2) | 6 |
| r11 | bold backdrop + halo rings + corner frame; art dotted ribbon → solid deck crest rail with motif + 10 pips + ember bar | 7 (halo read as "empty halo", `CURIOUS` clipped by `.plate-panel` bottom:28% overlapping sheet at ~33%) | 6 (composition **1→2**, "clear motif"; "dotted band" gap gone) |
| r12 | 58px striped fold above sheet, bigger 6×10 heat pips, italic prompt at all levels, quieter 22px fade, `.plate-panel` bottom:36% | 7 (fold read as "flat striped triangle", object 2→1) | 6 (type **1→2**; fold read as "stray triangle") |
| best-of | r10 quiet fold + r12 DeckPlate/Meta/Text/Card + r11 crest rail | 7 (object 2, type 2) | **7/10** (composition 2, type 2) |

Recurring gaps never fully resolved: *"empty dark field / dead halo around the emblem"* (no-art) and *"flat dark prompt slab, tiny heat dots, generic deck mark"* (art). Qwen4 wants **full-bleed deck-specific artwork and embossed/foiled material**, not a centered emblem in a gradient panel plus CSS rules.

## What would actually get to 9–10/10 (concrete next design, not CSS nudges)
1. **Replace the centered no-art medallion with a full-bleed printed deck face**: a large complex deck-specific engraving (multi-layer `DECK_MOTIFS` composition — repeated motif bands, corner ornaments, guilloché/hairline frame) covering the ENTIRE upper field edge-to-edge, with the deck name set into a proper masthead cartouche. Removes "empty field flanking the sigil" at its root.
2. **Make the lower sheet a real material object**: visible 2–3px beveled rim, foil-like top highlight, deck-tinted inner emboss, and a generous notched/turned corner that isn't a flat triangle (use a real curved page-curl with shadow + underside contrasting material). Fixes "flat dark slab / fake fold".
3. **One expressive heat system**: replace tiny 10-pip bars with a bold segmented **heat gauge** (10 wide luminous bars, ~10×4px each, clearly matching "Heat N of 10") plus a strong whole-card ember bloom/glow that visibly transforms from level 1 to 10 (Qwen4 repeatedly says the card doesn't intensify with heat).
4. **Unique deck identity on art cards too**: promote the deck motif beside the eyebrow to a foiled crest with a deck-specific printed band across the mid-field (r11's crest rail proved composition 2/2 works; give it real graphic weight and foil).
5. **Type tension**: keep italic prompt at all levels (r12 proved type 2/2), add weight/size contrast between the main prompt and the trailing line, and make the "more below" fade quiet (22px) with an explicit cue instead of a gray clipped line.

## Gate status
- Best-of worktree `C:/tmp/ember-10-push10-wt` (branch `design/10-10-push-20261227`): PWA + APK builds OK, `check-chunks` OK (ratchet 214,000; measured 213,497B), `card-fit` / `vibe-strip` / `tap-targets` PASS, deterministic playtest PASS (no overflow at 390/360/320, no page/console errors). **Not pushed to master** (owner call: 7/10 is not a 10/10 landing).
- Master `dd3c767` fixed a budget oversight from `0f9b19f` (CSS budget 208,700 → 209,700; measured 209,592B) and is gate-green.

---

## Full-bleed redesign campaign (r14–r17, owner GO "hit it")

Measurement: TRUE card crop `(0.02w–0.98w, 0.235h–0.895h)` on seeded deterministic shots, Qwen4 JSON only.

| Round | Design | No-art | Art |
|---|---|---|---|
| r14 | full-bleed guilloché + triple frame + line-art motif triptych + foiled masthead + 10-segment gauge; embossed beveled sheet; quarter-circle fold | 6 (object 2: "textured quilt and gold edge give object weight"; flanking line glyphs too faint, lower panel = UI chrome) | 5 (deck-tinted heat bars read "cool blue", dark panel flat, fold = purple blob) |
| r15 | solid deck-tinted printed stock + FILLED hero motif + bold flanking columns + **warm ember-only** heat gauge & bloom + foiled eyebrow cartouche + curved fold above sheet | 7 (heat 2, type 2; flanks still too faint, fold = "cropped partial circle") | **8/10** (identity 2, heat 2, type 2; fold = "stray purple blob", flat body) |
| r16 | retired fold entirely (`.fold{display:none}`), bold flanking columns, thicker foiled eyebrow, woven card-body grain | 6 (composition **2/2** from bold flanks; emblem still "generic keyhole", flat lower slab) | 6 (type 2; "bottom dark panel empty side margins", "eyebrow flat thin bar") |
| r17 best-of (2 runs) | r15 warm ember system + r16 bold flanks + no fold | 7, 7 | 6, 7 |

**Honest verdict: NOT MET.** Best single-state results: no-art **8/10** (r10) and staged art **8/10** (r15), on different builds; no single build reached >=9 on both. The Qwen4 rubric keeps demanding three things CSS gradients/strokes cannot deliver at 334×460: (a) a **real deck-specific illustration** (not a small centered key glyph or thin line motif), (b) **physical card material** — paper/foil emboss, real turned corner, visible grain — not a dark glass sheet, and (c) a **heat-driven surface transformation** beyond a pip meter. Reaching 9–10/10 requires authored deck artwork/texture assets (SVG/raster per deck + material texture + heat-state artwork), not another CSS pass.

Basalt reliability note: the vision service crashed repeatedly under shared-box load (`cannot run ...python.exe: No error`, ECONNRESET); `C:/tmp/grade-with-restore.sh` restores and retries cleanly.

---

## Blender-baked raster deck-face campaign (r18–r20, owner GO "could also use blender?")

Workflow: `scripts/render-deck-faces.py` (Blender 5.2.2 LTS, headless Cycles CPU, 20 samples + OIDN) bakes one physical plate per deck into `public/deck-faces/<deck>.webp` (13–22 KB each, 720×680): cardstock with procedural paper-fiber bump, beveled extruded metallic-foil deck emblem, embossed frame/rails/corner rosettes, raking warm area lights. Heat stays LIVE in CSS (`--heat` ember bloom + 10-segment gauge) — pure (deck, level). `scripts/gen-deck-faces.py` is the 2D PIL fallback recipe; `src/lib/assets/paper-foil.webp` is the tileable sheet material.

| Round | Design | No-art | Art |
|---|---|---|---|
| r18 | Blender baked plate + live heat bloom + 10-segment warm gauge + deck name cartouche | **8/10** (identity **2/2**, heat 2, type 2; "keyhole glyph flat, side ornaments float") | 7 |
| r19 | deeper emboss (extrude .06, bevel .018), raking lights, larger hero R=.94, connected side rails, guilloché relief; baked foil crest cropped into `.art-crest`, paper-foil sheet | **8/10** (object **2/2**, heat 2, type 2; "top corners empty, key flat beige silhouette") | 7 (heat 2, type 2; "lower dark panel flat slab") |
| r20 | brushed-foil bump, corner foil fans + tethers, stronger `.sheet` foil overlay + bevel, larger crest | 7 ("circuitry lines don't assert deck identity", "empty teal field") | 6 ("mid-art hairline arbitrary", "uniform bold weight") |

**Honest verdict: NOT MET.** Best single-state: no-art 8/10 (r18/r19) and art 8/10 (r15); no single build >=9 on both. Blender gave real deck identity (identity 1→2) and object weight (object 1→2), but procedural geometry still reads as "flat beige silhouette / empty teal field" to Qwen4 — reaching 9–10 requires authored, hand-illustrated per-deck artwork + a real material/foil texture set (not procedural emboss), ideally paired with a dedicated quiet grading window (basalt :8080 is heavily contended by other lanes, causing 1–3 point grade variance and intermittent vision-helper crashes; `C:/tmp/grade-with-restore.sh` restores/retries with a 240s timeout).
