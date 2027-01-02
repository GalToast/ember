# Deck-art slice 2 lab — r24 (2027-01-02)

Asset-only slice answering the r22/r23 juror lines: plate ornament "clean vector lines rather
than ink bleed / blind embossing" and stock "uniform digital noise, no cotton fibre".

- Lab page: `docs/labs/deck-art-slice2-r24-20270102.html`
- Annotated A/B (same dealt card, curious-058 ICE heat 3, 4 crop pairs): `card-relief-r24-ab.jpg`
- Frames: `card-relief-r24-before.jpg` (r23b), `card-relief-r24-after.jpg` (r24)

## Changed elements

1. **Roughened ornament linework** — `scripts/gen-plate-ornaments.py` now wraps the 6 ornament
   paths (braid, rules, dotted, crown, halo, side) in a `<g id="orn-leaf">` and applies an SVG
   `<filter id="orn-rough">` (`feTurbulence` fractalNoise 0.05 / 2 octaves + `feDisplacementMap`
   scale 2) via presentation attributes — CSS `filter:` stays banned by lint:art.
2. **Blind-emboss shadow + lit lip** — two `<use href="#orn-leaf">` copies under the linework:
   pale `#d8c0a2` offset (1.4, 1.6) opacity .36 (the dark plate's `invert(1)` filter turns it
   into the dark under-edge) and dark `#4a3222` offset (-0.7, -0.7) opacity .32 (turns bright
   as the up-left lit lip). Re-generated into all 24 plates (+12,768 B total; max 590 elements,
   h9 73 KB — `lint:art --dir public/deck-faces --max-elements 600` 24/24 PASS).
3. **Heavier cotton-rag stock** — `scripts/gen-plate-rag.py` → `src/textures/plate-rag.webp`:
   660 dark strands (40–200 px, 1–2 px wide), 340 pale slubs, 1500 bark flecks, 4-band mottle
   + faint laid/chain lines. Output mean 125.7, **std 20.1** (was 14.1), 127,230 B (was 110,382).

## Grades (calibrated, both Gemini lanes)

| capture | cardcraft | tabletop-shell |
|---|---|---|
| r23b-plate (before) | 7.5 / 7.5 | 9.0 / 9.0 |
| r24-plate (after) | **7.5 / 7.5** | **8.5 / 8.5** |

**Gate 9.5 NOT MET.** `cardcraft` stays at 7.5 in five straight captures (r23a, r23b, r24);
shell 8.5 vs 9.0 is inside noise. Jurors still name the key disc "concentric strokes", the
ticks "standard software progress nodes / flat vertical gradients", the close button "flat
rounded rectangle with stark studs", and the "Heat 3 of 10 badge uses a stark white
pill-shaped container border". Note: the `.lvl` tag's clip-path chamfer + pale bottom lip
apparently reads as a white pill rim in shell — next chrome target.

Checks: `npm run build` PASS (payload 3,794,860 / 4,900,000; index JS 265,663 / 265,700;
total JS 1,533,935 / 1,550,000; CSS 262,564 / 263,400); `check:svelte` 0 errors; `lint:art`
24/24 PASS.
