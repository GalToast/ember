# Matte-deboss re-skin of games hub + setup — r26 (2027-01-02)

CSS-only slice for the two weakest whole-app surfaces from the r25 baseline (games shell
2.0 / 4.0, setup shell 5.5 / 5.5). No markup change (index JS 265,663 → 265,617 B); the
removed glow/gradient/animation CSS paid for the matte rules: **total CSS 262,564 → 259,969 B**
(−2,595 B, budget grows to 3,431 B headroom).

- Lab page: `docs/labs/matte-reskin-r26-20270102.html`
- Annotated A/B (7 crop pairs, before r25 baseline vs after r26): `matte-reskin-r26-ab.jpg`
- Frames: `matte-reskin-r26-games-{before,after}.jpg`, `matte-reskin-r26-setup-{before,after}.jpg`

## Changed elements

1. **`GamesHub.svelte` game tiles** — `.game` radial accent gradient + linear gradient shell and
   glow shadow replaced by opaque `#1d1217` stock, dark groove rim, lit top lip + contact step;
   `:active` is an inset sink (no coloured bloom); hover rim mixes `--a` with warm grey.
2. **`.chip-meta` badges** — `border-radius: 999px` neon pill → chamfered `3px 5px 3px 4px`
   stamped tag, dark `#2a1a22` stock, inset gold hairline + groove + lit lip, no border.
3. **Thread rule + section bullets** — `.hub-thread::before` glowing gradient hairline →
   pressed groove line; `.hub-thread::after` travelling light + `@keyframes hub-sweep` deleted;
   `.hub-diamond` and `h3::before` matte brass bosses (inset light + dark foot, no glow).
4. **Close disc** — `.x` glass + pale border → opaque `#24161c` disc with groove rim and lit lip.
5. **More-games tag** — `.hub-more` outlined glass pill → chamfered `#24161c` stamped tag.
6. **`HeatMatrix.svelte` slider** — `.mx-handle` glowing orb (18px ember halo, 3px ring) → matte
   brass boss (radial brass, inset highlight, 2px body step, soft cast shadow); `.mx-rail-inner`
   rainbow sweep track + travelling highlight + `@keyframes rail-sweep` deleted → dark slot
   (`::before`) + matte ember fill (`::after`); `.mx-plane` light band removed; `.mx-edge` cursor
   pin twin glow → brass pin; `.mx-end::before` / `.mx-decks > summary::after` diamonds → matte.
7. **`ModePicker.svelte` underline** — `.mode.on .m-top::after` travelling white sweep + halo +
   `@keyframes vibe-sweep` → solid ember underline; `::before` diamond → matte brass; `.m-name`
   glow text-shadow → 1px letterpress shadow.

## Grades (calibrated, both Gemini lanes)

| surface | r25 cardcraft | r26 cardcraft | r25 shell | r26 shell |
|---|---|---|---|---|
| games | 5.5 / 5.5 | 5.0 / 2.0 | **2.0 / 4.0** | **7.0 / 7.0** |
| setup | 7.5 / 7.5 | 7.0 / 5.5 | **5.5 / 5.5** | **7.0 / 6.5** |

- **Shell: games +5.0 / +3.0, setup +1.5 / +1.0.** Both surfaces moved up on both jurors.
- `cardcraft` on shell screens is informational only and noisy (setup lite dropped to 5.5).
- Still named: setup name inputs / Start button "frosted-glass", slider "glowing golden", magenta
  `You/Them` dots, bottom nav; games "frosted-glass containers", pill badges. Next: finish the
  matte pass on setup inputs + Start CTA + bottom nav, and browse's glass header/pills.

Checks: `npm run build` PASS (payload 3,794,860 / 4,900,000; index JS 265,617 / 265,700; total
JS 1,533,790 / 1,550,000; CSS 259,969 / 263,400); `check:svelte` 0 errors.
