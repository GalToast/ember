# Deck-art program lab r22 — slice 1: plate linework, rag fibre, foil depth (2027-01-02)

Companion lab: `docs/labs/deck-art-program-20270102.html` (annotated A/B with callout boxes + changed-element list, full before/after, grades, remaining gaps).

## Why this program

`docs/SCORECARD.md` shows `cardcraft` pinned at 7.5/7.5 on every capture from r10 to r21. The r10 lab concluded CSS cannot move it: it needs asset-side work — a per-deck engraved plate family, real fibre, and foil/emboss depth. Until now the 24 `public/deck-faces/plate-{deck}-h{2,6,9}.svg` plates were **universal** (the same wreath for every deck, deck identity only in a tint + motif glyph), so the plate face read as "generic ornament".

## Slice 1 — what shipped

1. **Per-deck guilloche linework** (`scripts/gen-plate-ornaments.py`). Each deck gets an interlaced engine-turned ring around the blind-deboss medallion plus a top-centre crown star, seeded from the deck name (lobe count 8–16, bands 8–11, ring radius, amplitude, second-harmonic weight, twist, crown ray count). It is **baked into all 24 plate SVGs** between `<!-- ornament:start -->` / `<!-- ornament:end -->` markers as 6 `<path>` elements (all bands merged into one path with Catmull-Rom → cubic Bézier, 32 anchors per curve). Because it lives inside the plate image it inherits the plate's own `invert + sepia + screen` foil filter, radial mask and heat opacity — it reads as part of the engraving and costs **0 JS / 0 CSS bytes**. A first attempt as a separate `<img>` layer (with its own parallax) graded visual noise and pushed the index JS over its budget; it was reverted the same turn.
2. **Cotton-rag fibre stock** (`scripts/gen-plate-rag.py` → `src/textures/plate-rag.webp`, 768×768 seamless, mean 126 / σ 14, 108 KB: 560 dark strands + 260 pale slubs wrapped at 9 offsets, 900 flecks, 3-scale mottle). `.plate-panel` stacks it at 520 px soft-light above the old 150 px `paper-fiber.webp`.
3. **Deeper foil** on `.plate-name`: specular stop `#fff7de` at 28 %, re-cut stops, upper emboss highlight `.44`.
4. **Medallion depth**: `.plate-seal` upper-left rim light + lower-right shade; `.plate-mark` emboss deepened with a faint heat glow.
5. **Budget repair**: `DeckPlate.svelte`'s plate `<img>` lost 4 redundant attributes (`aria-hidden` on `alt=""`, default `loading="eager"`) → index JS 265,720 → **265,685 / 265,700 B** (the tree was already 20 B over budget before this slice).

## Measured (unmodified 360×780 @2x captures, calibrated scorecard)

| capture | card | cardcraft | tabletop-shell |
|---|---|---|---|
| r21-plate (9f55353) | curious-059 plate, heat 5 | 7.5 / 7.5 | 9.0 / 9.0 |
| r22-plate | curious-058 plate, heat 3 | **8.0 / 7.5** | 7.0 / 7.0 |
| r22b-plate | curious-058 plate, heat 3 | **8.5 / 9.0** | 9.0 / 9.0 |

**Gate 9.5 NOT MET.** Two captures on the same source: `cardcraft` two-capture mean 8.25 / 8.25 (first movement off the 7.5/7.5 pin since r10); `tabletop-shell` is noisy on the identical build (7.0/7.0 vs 9.0/9.0), so shell deltas smaller than ±1.0 are not measurable with one capture pair. Receipts: `C:/tmp/ember-scorecard-cal-r22-plate.md`, `C:/tmp/ember-scorecard-cal-r22b-plate.md`, captures `C:/tmp/r11-scorecard/r22-plate.png`, `r22b-plate.png`.

## Finding

- Baking deck-seeded linework into the plate SVG is the right shape for this program: zero bundle cost, deck identity in the line, and it is the first change that moved `cardcraft`.
- The r22b verdict credits "rich textures, letterpress typography and debossing cues" and "gorgeous texture and letterpress harmony" — the stock/engraving direction lands.
- Remaining named gaps are specific and mostly **chrome**, not the plate field: the close button still "detached / modern and generic", the heat ticks "digital gradient fills rather than stamped foil", the `HEAT 3 OF 10` badge "thin glowing border line", the type icon vector-clean, the `.meta` divider an opacity fade, stack shadows "too uniform", and the medallion/guilloche still "vector-rendered rather than stamped into actual cardstock" at close look.

## Next slices

1. **Slice 2 — baked relief**: per-deck plate normal/specular maps or a canvas light pass so medallion + ring catch light as stamped metal/foil; higher-frequency rag scan (or real scan) at larger tile.
2. **Stamped ticks**: replace box-shadow ticks with a small per-tick foil asset (struck top-left bevel, worn seat) — jurors name them on every capture.
3. **Chrome pass**: close as an integrated corner tag; `HEAT x OF 10` as a foil-stamped plate; pressed-groove `.meta` divider; debossed type icon; organic stack-shadow variance.
4. **Budget**: index JS is at 265,685 / 265,700 B (15 B headroom) — slice 2 must either trim bytes or ratchet the budget deliberately with a measured note.
