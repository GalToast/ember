# Card chrome lab r23 (2027-01-02)

CSS + one small texture slice for the gaps named by the r22 / r22b jurors: foil heat ticks,
the `.meta` divider, the HEAT cartouche, the type glyph, the close latch. No markup change
(index JS flat); dead keyframes pay for the CSS.

- Lab page with annotated crop-pair A/B: `docs/labs/card-chrome-r23-20270102.html`
- Images: `docs/labs/card-chrome-r23-ab.jpg` (6 callout crop pairs), `…-before.jpg` (r22-plate),
  `…-after.jpg` (r23b-plate)

## Changed elements

1. **Stamped foil heat ticks** — new `src/textures/foil-tick.webp` (24×78, 956 B,
   `scripts/gen-foil-tick.py`): brushed ember-gold ramp, horizontal grain, diagonal glint,
   lit top/left lip, burnished bottom/right wall, chipped edges. `.pip.on` (DeckPlate.svelte)
   uses it as `background: #8a3d18 url(…) center / 100% 100% no-repeat` and drops six
   inset/outer shadows for a seat ring + contact shadow. `vite.config.ts` `assetsInlineLimit`
   excludes `foil-tick` (inlined it added 1,330 B of base64 CSS and broke the CSS budget).
2. **Pressed `.meta` groove** — CardMeta.svelte: `border-bottom` mid-tone incised rule
   `rgba(8,4,3,.52)` + deck-tinted lit lip. (r23 first tried `.78`; shell jurors called it a
   stark black line → softened in r23b.)
3. **Debossed HEAT cartouche** — `.lvl`: pale gold 1px rim removed; dark groove all round,
   deeper top shadow, lit lower lip.
4. **Embossed type glyph** — `.type :global(svg)`: letterpress drop-shadow pair + opacity .92.
5. **Aged-brass latch + cast shadow** — App `.icon-btn.stage-exit`: radial amber brass,
   3px body step `0 3px 0 #2a1a0c`, soft cast shadow `0 5px 8px -1px rgba(0,0,0,.72)`.
6. **Sheet recess — reverted** — `.sheet` top inner shadow 2/3/0.45 → 3/7/0.55 was named
   "harsh" by the r23b flash juror; final diff keeps 2/3/0.45.
7. **CSS budget** — removed dead `@keyframes art-glow` and `@keyframes art-shine`
   (CardArt.svelte; `.art-shine` span kept — a journey test asserts it).

## Grades (calibrated, both Gemini lanes)

| capture | cardcraft | tabletop-shell |
|---|---|---|
| r21-plate (baseline) | 7.5 / 7.5 | 9.0 / 9.0 |
| r22-plate | 8.0 / 7.5 | 7.0 / 7.0 |
| r22b-plate | 8.5 / 9.0 | 9.0 / 9.0 |
| r23-plate | 7.5 / 7.5 | 9.0 / 9.0 |
| r23b-plate | 7.5 / 7.5 | 9.0 / 9.0 |

**Gate 9.5 NOT MET.** r23 mean cardcraft 7.5 vs r22 mean 8.25: inside ±1.0 capture noise.

## Finding

At 360 px, 1–4 px chrome edits sit under the jury noise floor. All four cardcraft grades name
the same two big surfaces: the stock texture ("uniform, digital; lacks cotton fibre") and the
plate art ("clean vector lines" not blind-embossed; foil is "flat gradients"). Next lever:
deck-art slice 2 — baked relief / specular in the plates and an organic rag stock; the close
button needs a markup-level corner-clasp redesign (needs a JS byte plan; 37 B headroom now).

## Checks

`npm run build` PASS — index JS 265,663/265,700; total JS 1,533,935/1,550,000; CSS
262,564/263,400; payload 3,782,092/4,900,000. `check:svelte` 0 errors. Card battery 9 PASS +
1 SKIP (`card-art-treatment` needs an APK-mode dist) — `/c/tmp/r23-battery.log`.
