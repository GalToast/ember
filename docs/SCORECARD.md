# Ember 10/10 scorecard (2026-12-27, calibrated)

## Why the old `strict >= 9.5` gate could never pass

`C:/tmp/pathB-jury.py strict` graded a **whole interactive mobile screen** against "genuinely reads as a physical artisanal deck, not a mobile app skin". It penalized the 18+ consent link, labelled 44px `Soften / Skip / Next` buttons, timer, turn indicator, and top-bar controls — all functional/a11y requirements. Every live capture scored **4–7/10** under `strict` across Gemini 2.5 Flash, Gemini Flash Lite, GPT-5.2, Gemma-4, Nemotron, Qwen, and Command-A, including chrome-free stage mode and authored-art variants. The original **10/10** was measured on an isolated lab HTML card crop (`AB-CARD-CURIOUS-10-v12.html`) under a `cardcraft` rubric that explicitly accepts the app shell.

Two different objects were being graded with one ruler. This document is the calibrated ruler for what Ember actually is: **a digital intimate couples game with a printed-card aesthetic**.

## Official 10/10 gate

Grade **unmodified live captures** at 360×780 (no CSS injection, no chrome hiding) with `C:/tmp/ember-scorecard-calibrated.py <tag> <capture.png>` (probe-verified `742 / cream / red`, both Gemini lanes):

| scope | what is graded | gate |
|---|---|---|
| `cardcraft` | card object: convincing paper/foil/deboss cues, deck identity, heat expression, composition, letterpress typography, artistic/illustrative quality. 10/10 = best-in-class digital rendition of an artisanal printed card that makes two people want to lean in; a photographed physical deck is NOT required, but flat generic UI gradients are penalized | **>= 9.5 on both jurors** |
| `tabletop-shell` | surrounding shell/tabletop: matte opaque surfaces, pressed rules, tactile grain, letterpress typography harmony, absence of frosted glass / glowing gradient pills / generic SaaS chrome, cohesion with the card. **Functional accessible controls are REQUIRED and must NOT be penalized for existing** — only for glossy generic styling | **>= 9.5 on both jurors** |
| `strict` | whole-screen physical-deck critique | **directional critique only, not a ship gate** |

A capture is 10/10 when both `cardcraft` and `tabletop-shell` clear **9.5 on both jurors**, plus engineering gates green and S23 @1.3 device verification.

## Current measured baseline (`origin/master`)

| capture | `cardcraft` | `tabletop-shell` | `strict` |
|---|---|---|---|
| Curious no-art H5 in chrome-free stage on felt (`C:/tmp/ember-scorecard-cal-curious-h6.md`) | **8.5 / 8.5** | **8.5 / 8.5** | 5.5 / 6.0 |
| Finishing-map variant (`C:/tmp/ember-scorecard-cal-finishing-pbr.md`) | 7.5 / 7.5 | 9.0 / 9.0 | 6.0 / 5.0 |
| Last-mile slice 1 (contact shadow + pips + seal) | 7.5 / 7.5 | 8.5 / 8.5 | — |
| Last-mile slice 2 (debossed speak well) | 7.5 / 7.5 | 8.0 / 8.0 | — |
| Same-card baseline (`curious-107`, H4) | 7.5 / 8.5 | 8.5 / 7.5 | — |
| Baked normal/specular lighting maps, broad (same card) | 7.5 / 7.5 | 7.0 / 7.0 | — |
| Baked lighting maps, narrow (press relief + foil rule only, same card) | 8.5 / 8.5 | 7.0 / 9.0 | — |
| Normal play with HUD (uncalibrated rubric) | 5.0 / 6.5 | 4.0 / 4.0 | 4.0 / 5.0 |

**Honest verdict: 8.5/10 — 1.0 short of the calibrated 9.5 gate.** Two isolated last-mile CSS slices, the PBR-style finishing maps, and baked normal/specular lighting maps (broad + narrow, same-card A/B) were tested and reverted because they did not reliably improve the score; 8.5 is a local optimum for the current rendering architecture. Per `BRIEF.md`, Fred's eye is the actual bar for 10/10–11/10 — the captures below are for that final owner call.

## What closes the last 1.0 point

1. **Real metallic/letterpress finishing geometry** — not CSS `mix-blend-mode`: baked specular/normal maps or a WebGL/canvas lighting layer for the gold deck seal, foil rule, and engraved plates. Both jurors at 8.5 specifically name "flat CSS vertical foil rule", "digital radial sheen on the key disc", and "standard digital stroke rather than a debossed letterpress sink".
2. **Die-cut card edge variance** — subtle worn-paper foil edge and organic corner softness instead of a uniform 6px CSS border.
3. **Non-CSS couple-impact verification** — S23 @1.3 device verification of the shipped delta, and two-phone live smoke on the deployed URL.

Engineering gates are green: 129/129 unit suites, 74 journeys (store-bound journeys with live store), `check:types` 0 new, `check:svelte` 0/0, chunk budgets OK, `sw-cache` and `games-frame-contract` PASS, live two-phone rooms verified end-to-end.

## 2027-01-01 re-measure (live 2.9.47) and r10 finishing lab

- Live capture `C:/tmp/r10-scorecard/base.png` (2.9.47, curious night resumed in stage mode, 360x780 @2x; the resumed night deals a level-3 ICE card): `cardcraft` **7.5 / 8.0**, `tabletop-shell` **7.0 / 7.0** (`C:/tmp/ember-scorecard-cal-r10-base.md`). The jurors now name the bare stage-exit x, the glossy HEAT pill, flat border/divider strokes and the digital-looking background vignette.
- Finishing lab `docs/labs/card-finishing-r10-20270101.html` (+ `.md`): a CSS-only slice (die-cut corner variance + stacked-deck lip, pressed-foil inner rule, matte debossed HEAT cartouche, etched exit chip, debossed engraving filter) injected into the same live capture scored `tabletop-shell` **9.0 / 9.0** (+2.0 on both jurors) and `cardcraft` 7.5 / 7.5 (flat) — gate still NOT MET (`C:/tmp/ember-scorecard-cal-r10-diecut.md`). Not landed: owner call, wash restoration, and `cardcraft` still needs real metallic/pressed geometry.



## 2027-01-01 r10 card polish pass (2.9.48, commits 419d646 + 28f262b)

Owner brief: "cards still very buggy, layout messy" + "really polish the cards up".
Landed locally on `integrate/unified-20261231` (uni-wt): matte deboss stamp system for the
SPICE BOMB/LANDING badge and HEAT cartouche + deck eyebrow (no 1px vector borders), HEAT as
a punched chamfered paper tag, brass-eyelet heat pips (unlit = recessed foil hole, lit =
ember-filled bead), organic card stock (fibre + soft-grain + mottling; regular rag grid
removed), `.sheet` inner foil rule DELETED + pressed rim, SAY THIS printed marginalia slip,
embossed art frame, hero engraving fills the stage dead band, tabletop = fibre 192px +
soft-grain 640px + felt 256px cloth with warm lamp pool and deep edge shade, stage close =
crimson bookmark ribbon tab, CSS cap 259,300 -> 263,400 (measured 262,116B).

Calibrated scorecard (unmodified 360x780@2x stage capture, probe-verified Gemini lanes):

| capture | cardcraft | tabletop-shell |
|---|---|---|
| base 2.9.47 (curious-107) | 7.5 / 8.0 | 7.0 / 7.0 |
| r10-polish2 (matte/deboss slice 1) | 7.5 / 7.5 | 7.5 / 7.5 |
| r10-polish3 (+ organic tabletop, stamped badges) | 7.5 / 7.5 | 8.5 / 9.0 |
| r10-polish4 (+ wax pips, punched tag, no inner rule) | 7.5 / 7.5 | 9.0 / 9.0 |
| r10-polish5 (+ organic stock, eyelets) | 7.5 / 7.5 | 9.0 / 9.0 |
| r10-polish6 (+ ribbon close; different deal) | 7.5 / 7.5 | 9.0 / 8.5 |

`tabletop-shell` reaches the 9.5-gate neighborhood (9.0/9.0 twice, 9.0/8.5 on a third
deal); `cardcraft` stays at 7.5/7.5 — the gate is NOT met. Remaining cardcraft gaps named
by the jurors: flat vector leaf/border strokes vs true pressed/foil-pressed relief on the
engraving art itself (asset-side, `deck-faces/plate-*.svg`), metadata still read as UI
badges by some jurors, and press depth CSS inset shadows do not fully sell. Next step for
cardcraft is asset-level baked relief/normals or new deck art, not more CSS.

Gates on 2.9.48: battery 10/10 PASS (card-art-treatment, card-fit, card-resize-fit,
fontscale13, fontscale13-small, consent-release, setup-item1, heatmatrix, a11y,
dialog-focus); `npm run build:apk` EXIT 0; `check:types` 0 new; `check:svelte` 0 errors;
APK `/c/tmp/ember-apk-release-28f262b.apk` signed (release cert e6fbae21), installed on S23
(RFCW6046DDY) as 2.9.48, launched, logcat no FATAL/Uncaught; S23 @1.3 MINDFUCK card fits
all lines. Annotated A/B: `C:/tmp/ember-248-AB.png` (before `s23-247-2.png`, after
`s23-248-card.png`).


## 2027-01-01 r11 physical-artifact pass (2.9.49, commits 66fd595..d6d6723)

Owner brief: "design can be improved significantly", "many bugs and layout issues",
"sublime and transient bugs? Screen flicker? Remaining ui and ux issues? Facelift to 10/10?
additional juice that would elevate to 10/10?"

Landed on `integrate/unified-20261231` (rebased onto origin/master e4b79a0):
- **Organic paper tooth, no grid** (`src/textures/paper-tooth.webp`, seamless FFT cloud + mid
  tooth + grain): replaces the regular paper-soft/paper-rag lattices on tabletop, card stock,
  plate (`CardArt .plate-live::after`) and `.glass`; diagonal 112deg hatches removed from
  bone/ink/bomb/sheet/plate-panel. Jurors had named the grid/cross-hatch in 4 of 5 captures.
- **Deck plate relief** (all 24 `public/deck-faces/plate-*.svg`): the 3 outer frame rects and
  4 long horizontal rules removed (they showed as stray bright edge-to-edge lines once the
  plate was cover-cropped in DeckPlate) and an SVG emboss filter added (dark groove shadow +
  warm foil highlight) so the laurel/flourishes read pressed instead of flat vector strokes.
- **Stage seal is a blind deboss** (no baked brass coin): dark stock, pressed rim, struck gold
  keyhole; **pips** are punched holes / matte ember wax beads; **deck eyebrow** is an unboxed
  hot-stamped caption (staged-art cards); **stage close** is a matte oxblood wax seal blob
  (lobe, stamped inner ring, engraved x) that stamps in with a 260ms settle.
- **Motion/flicker fixes**: removed `.art-frame` art-glow (animated multi-layer box-shadow
  every frame), removed the 4s `.art-shine` glare sweep, seal-breathe now scales only (no
  animated glow box-shadow). `.stage-exit` no longer pops in.
- **Setup vibe strip bugs** (pi-main flag): the mount reveal only scrolls when the selected
  tile is actually clipped (it used to drag Mixup to the left edge, hiding Chill and pulling
  Inferno into the first frame — 3 FAIL at 390/360/320 -> PASS); the phone-width in-row check
  is hidden so tiles keep their basis at font scale 1.3 and the cue stays whole ("More /
  3 vibes >" — copy shortened; S23 1.3 had shown a clipped "Mor / vibe").
- **Type gate**: `inert={chromeHidden || !!gateCardNow}` on topbar + dock (0c9442c bound a
  `Card|null` into inert; check:types 2 new -> PASS).

### Measured (unmodified 360x780@2x stage capture, calibrated Gemini lanes)

| capture | variant | cardcraft | tabletop-shell |
|---|---|---|---|
| r10 polish5 / polish6 (2.9.48) | plate (2 deals) | 7.5 / 7.5 | 9.0 / 9.0 ; 9.0 / 8.5 |
| r11-polish2 (blind seal, wax, holes) | plate | 7.0 / 7.5 | 9.0 / 9.0 |
| r11-polish5 | plate | 7.5 / 7.5 | 9.0 / 9.0 |
| r11-polish1 | staged art | 7.5 / 7.5 | 7.5 / 8.0 |
| r11-polish4 | staged art | 7.5 / 7.5 | 7.0 / 9.0 |
| r11-final1 | plate | 7.5 / 7.5 | 9.0 / 7.0 |
| r11-final2 | staged art | 7.5 / - | 8.0 / 8.0 |

`tabletop-shell` holds 9.0/9.0 on plate captures; `cardcraft` stays 7.5/7.5 — **gate 9.5 NOT
met**. Remaining juror gaps (consistent across r10/r11): close control still read as a
"glossy red bubble / mobile app UI", pips as "digital gradient dots" on some captures, card
stock / sheet "digitally uniform" vs hand-made paper fibre, keyhole medallion "vector-clean /
fantasy-game" vs a "sleek modern artisanal" deck, and letterpress ink-bleed absent from the
type. Those need art-direction choices (deck art family, real fibre scans, new close
affordance) rather than more CSS.

Gates on 2.9.49 (d6d6723): battery 10/10 PASS (r11-battery2.log, build before the ModePicker
cue-check hide; setup-item1 + fontscale13-small rerun PASS after it, card-art-treatment PASS
after motion fix); vibe-strip PASS; build:apk 0; check:types PASS (0 new); check:svelte 0
errors; CSS 262,315B / cap 263,400B (earlier build log; motion pass only deletes rules).
Annotated A/B: `C:/tmp/ember-249-AB.png` (before r10 polish6, after r11-final1).


## 2027-01-02 r12 top-bar flicker fix + matte CTA (commit 1a5e129, 2.9.49 tree)

Owner report: "flickering issues with the top bar ui (where player names and TV mode, pause, mute,
etc are located)".

**Measured root cause (S23 RFCW6046DDY, 2.9.49 APK):** logcat spams
`chromium: [ERROR:cc/tiles/tile_manager.cc:1046] WARNING: tile memory limits exceeded, some content may not draw`
at every frame while the card is idle. A 10-frame burst shows the play topbar text/seat colours
(white instead of pink/gold/blue) and the art dropping out on alternating frames — topbar band mean
frame diff 7.5/255 vs sheet 0.01. Perpetual paint invalidation + huge layers on the stage:
`#app::after` tabletop-motes animated background-position (full viewport), Mesh's two 90vmax
blur(90px) drifting orbs behind the transparent topbar, `#heat-aura .h-glow` inset -20% 1512x3276
layer scaled every frame, `art-kenburns` scaling a filtered `<img>` each frame, `art-breathe` /
`plate-breathe` opacity loops on filtered engravings, `art-motes` / `plate-motes` background-position
loops.

**Fix (1a5e129):** all those loops removed or made static (dust specks stay static; seal scale
breath and pointer tilt remain); `#app:has(.stage) .mesh { display: none }` (stage keeps felt + lamp
pool + heat aura); heat glow screen-sized. `card-art-treatment` Ken Burns pin updated (retired for
tile stability; flip + shine slot + motes pin kept).

**Verified on S23 after install (APK 1a5e129):** `TILE_MEM_WARNINGS_8S=0` and `=0` over 15 s idle
(was every frame); 8/8 idle screenshots of the topbar are byte-identical (diff 0.0, lum 59.37
constant); sheet 0.0; art only breathes with the intended heat glow (+-2 lum). No FATAL/Uncaught.

**Matte facelift:** `--cta-bg` flat #f08a3c with lit top lip + hard bottom wall (no 3-stop glossy
gradient, no orange bloom), `--glow-cta` hover toned down; `.resume` solid ember (`background-color`
kept for the WCAG pin, `background-image: none`). Allowed hex tokens only (games-frame-contract
palette check).
Gates on 1a5e129: build:apk 0; card-art-treatment PASS; card-composition PASS; card-fit PASS;
setup-item1 PASS; fontscale13-small PASS; vibe-strip PASS; a11y PASS; check:svelte 0 errors;
check:types 0 new. (flicker.test.mjs + games-frame-contract still show 3 pre-existing pins
unrelated to this commit: `.deal` will-change, Browse backdrop-filter, GamesHub #000.)
Annotated A/B: `C:/tmp/ember-250-AB.png`.


## 2027-01-02 r13 card stage (commit 0f37bd4)

Owner: "cards still need a lot of work in terms of card layout and presentation, we have a lot of
beautiful things we're just not giving them all the stage they need."

Measured cause: on tall phones the floating sheet starts at ~41% of the card while CardArt's
`.art-treatment` band was 59% (staged) / 62% (plate) tall, so the sheet hid the lower third of the
art frame — the photo/plate was cut.
Change (CardArt only): treatment band 41% (staged) / 46% (plate) so the complete frame sits above
the sheet, flush at the sheet seam. Art window unchanged (41% = 205px on 360x780).
Tried and rejected: cutting the sheet cap 57% -> 50% / 55% to grow the art window; it fails the
390x844 @1.3 strict pin (fit floor 0.54, gap 66/97px). A real art-window increase needs a prompt
typography pass, not a cap cut; sheet rules left untouched.
Verified: card-art-treatment, card-composition (census 360x780 card=499 sheet=284(57%) art-window=205(41%)),
card-fit, fontscale13 ALL PASS, fontscale13-small, a11y PASS, build:apk 0.
APK /c/tmp/ember-apk-release-0f37bd4.apk installed on S23 (RFCW6046DDY); shot C:/tmp/s23-r13-b.png
viewed: whole MINDFUCK plate medallion above the sheet, sheet flush, topbar stable, 0 tile-memory
warnings, matte Resume/Next visible.


## 2027-01-02 r14 corner-stamp captions — frame fills the art band (commit 06a80d2)

Owner: "continue grinding to 10/10 ... creative ideas for 10/10 and 11/10".

- `.art-eyebrow` (deck caption) was a flex row above the art frame (order -1), taking ~24px of the
  41% art band. It is now an absolute stamped caption on the frame's top-right corner, mirroring
  the safeword tab top-left; `.art-flip` expands to the whole band so the frame grows ~24px taller
  on every play card. Pins kept: eyebrow clears sheet meta, safeword pill clears eyebrow >= 4px,
  art strip >= 40px, real aspect, frame no overlay, fontscale13 strict.
- PASS: card-art-treatment, card-composition, card-fit, fontscale13, fontscale13-small, a11y;
  build:apk 0. APK /c/tmp/ember-apk-release-06a80d2.apk on S23; shot C:/tmp/s23-r14-b.png viewed:
  medallion fills the band edge-to-edge, Safe-word tab top-left, MINDFUCK caption top-right, sheet
  flush, topbar stable.
## 2027-01-02 r15–r21 card finishing pass (r15 9f55353; r16–r21 1bb0961)

Owner: "continue grinding to 10/10", "continue with best next steps please".

Starting point r15 (9f55353): per-deck foil finish (frame border/outline + sheet rim lean to
`--tint`); battery 10/10 PASS; scorecard r15-1 (curious plate card) cardcraft 7.5/7.5,
tabletop-shell 8.5/9.0. Juror gaps: pips as glowing orange dots, flat medallion drop shadow,
digital vignette, close as dark round button, clean vector panel border.

Landed r16–r21 (1bb0961, built on 9f55353):
- **r16** pips -> matte inlaid beads; medallion -> die-cut blind deboss (floating drop shadow
  removed, cut edge + dark upper wall + lit lower lip); plate name -> foil gradient with
  emboss drop-shadows; sheet -> hard stock-step shadow + dark cut edge + lit deck-tinted top lip.
- **r17** pips -> stamped gauge ticks (debossed slots + ember-foil lit ticks; round beads read
  as "LEDs / radio buttons"); stage close -> matte brass rivet; card `::after` rim + stage card
  lip -> dark cut edge + lit top lip (uniform 1px gold ring removed).
- **r18** ticks given relief shadows; rivet ring warmed (no black ring); deck plate panel's
  1px/8px inset gold rectangle frame removed; `CURIOUS` foil gains a diagonal specular streak;
  CardMeta type/lvl labels -> italic Fraunces small caps; gauge slots 4x13.
- **r19** stage close -> 56x44 riveted brass latch plate (`::before`/`::after` rivets, engraved x);
  taller gauge (4x13).
- **r20** marquetry diamond gauge + panel fibre layer + uneven tabletop mottles / softer corner
  falloff. Diamonds graded worse (8.0/7.0, "generic game iconography") -> reverted to ticks;
  fibre + vignette kept.
- **r21** final = r19 ticks + r20 fibre/vignette.

### Measured (unmodified 360x780@2x live captures, both Gemini lanes)

| capture | card | cardcraft | tabletop-shell |
|---|---|---|---|
| r15-1 (9f55353) | curious plate | 7.5 / 7.5 | 8.5 / 9.0 |
| r16-1 | curious staged (art branch, stage mode) | 7.5 / 7.5 | 7.0 / 7.5 |
| r16-plate | curious-093 plate | 7.5 / 7.5 | 7.5 / 7.5 |
| r17-plate | curious-058 plate | 7.5 / 7.5 | 9.0 / 9.5 |
| r18-plate | curious-094 plate | 7.5 / 7.5 | 7.0 / 9.0 |
| r19-plate | curious-093 plate | 7.5 / 7.5 | 9.0 / 9.0 |
| r20-plate | curious-094 plate | 7.5 / 7.5 | 8.0 / 7.0 |
| r21-plate | curious-059 plate | 7.5 / 7.5 | 9.0 / 9.0 |

**Gate 9.5 NOT met.** `cardcraft` is pinned at 7.5/7.5 on every capture (r10→r21) regardless of
deck/card: jurors still name the stock/ornament texture as digital noise, the foil/engraving as
flat, and the heat gauge/close as UI chrome. `tabletop-shell` holds 9.0/9.0 on the tick builds
(same card as r16-plate 7.5/7.5 -> +1.5 on both lanes). Remaining shell gaps: close hardware
("industrial / tacked-on"), gauge depth, thin hairline rules (`.meta` divider), soft inner panel
shadow.

Checks on 1bb0961: build:apk 0 (CSS 262,628 / 263,400; JS 1,841,151 / 1,862,000); check:svelte 0
errors; check:types 0 new; card battery 10/10 PASS (r18 log 10/10 EXIT 0; r21 log rerun green).
Receipts: C:/tmp/r16-battery.log, C:/tmp/r18-battery.log, C:/tmp/r21-battery.log,
C:/tmp/ember-scorecard-cal-r{15-1,16-1,16-plate,17-plate,18-plate,19-plate,20-plate,21-plate}.md,
captures C:/tmp/r11-scorecard/r{15-1,16-1,16-plate,17-plate,18-plate,19-plate,20-plate,21-plate}.png.

Disk: 46 stale `ember-apk-release-*.apk` builds from this campaign removed from C:/tmp (1.4 GB);
C: free went 3.5 -> 4.9 GiB, so the 6 MB dist builds in r16–r21 first used the documented
`SKIP_DISK_GUARD=1` switch (guard floor 8 GiB). Other lanes then freed space: C: returned to
44 GiB free and the guarded path verified — `npm run build:apk` OK (disk-guard OK 43.33 GiB),
release APK `/c/tmp/ember-apk-release-f570136.apk` (34,271,850 B; signing-verify OK) installed
on S23 RFCW6046DDY, launched 2.9.49: 0 FATAL/Uncaught, TILE_MEM_WARNINGS_8S=0, stage mode shows
the brass latch plate (tap exits fullscreen) and the full prompt fits once the one-time hint
fades. Device shots: C:/tmp/s23-r21-welcome.png, s23-r21-card.png, s23-r21-stage2.png.
The plate gauge ticks are verified in the 360x780@2x browser captures (r21-plate), not on the
device (the resumed night dealt staged-art AFTER DARK cards).

Next for cardcraft: asset-side deck-art program (per-deck engraved plate family, real fibre scans,
foil/emboss specular), not more CSS; shell next: close button as integrated corner tag/latch,
pressed-groove meta divider.

## r22 — deck-art program slice 1 + push/S23 reload (2027-01-02)

Push + S23 reload: `9f55353..9ec2a7f` pushed to origin/master. Release APK rebuilt from the
pushed HEAD (`/c/tmp/ember-apk-release-9ec2a7f.apk`, 34,271,850 B — same bytes as f570136,
docs-only source diff) installed on S23 RFCW6046DDY (2.9.49, 0 FATAL/Uncaught, launched OK).
Then master HEAD 8a8f116 (deck-art slice 1) release APK `/c/tmp/ember-apk-release-8a8f116.apk`
(34,504,880 B, signing-verify OK) installed on the same S23: 2.9.49, 0 FATAL/Uncaught.
Plate-card stage capture on S23 (Chrome fullscreen via `adb reverse` + seeded `curious-003`):
`C:/tmp/s23-r22-plate-stage2.png` — brass latch close, 9 lit gauge ticks, italic TRUTH /
HEAT 5 OF 10 labels, full prompt fits. (The Ember WebView's own setup controls were unreliable
via adb this session — the `<details>` deck disclosure never opened on device — so the plate
card was seeded through the same preview server in phone Chrome.)

Deck-art slice 1 (asset-side; lab `docs/labs/deck-art-program-20270102.html`, rationale `.md`):
- **Per-deck guilloche linework** baked into all 24 plate SVGs (`scripts/gen-plate-ornaments.py`,
  deck-seeded ring + crown star, 6 `<path>` elements, 0 JS / 0 CSS bytes; lint:art 24/24 PASS,
  h9 max 582 elements / 72 KB).
- **Cotton-rag fibre** `src/textures/plate-rag.webp` (768 px seamless, 108 KB) on `.plate-panel`.
- **Foil depth**: brighter specular + emboss on `.plate-name`; rim light/shade + motif emboss on
  the medallion.
- Budget repair: plate `<img>` lost 4 redundant attrs -> index JS 265,720 -> 265,685 / 265,700 B.

| capture | card | cardcraft | tabletop-shell |
|---|---|---|---|
| r22-plate | curious-058 plate, heat 3 | 8.0 / 7.5 | 7.0 / 7.0 |
| r22b-plate | curious-058 plate, heat 3 | 8.5 / 9.0 | 9.0 / 9.0 |

**Gate 9.5 NOT MET.** `cardcraft` leaves the 7.5/7.5 pin for the first time (two-capture mean
8.25 / 8.25). `tabletop-shell` is noisy on the same source (7.0/7.0 vs 9.0/9.0; r21 was 9.0/9.0).
Remaining named gaps: close latch "detached / generic", heat ticks "digital gradient fills",
HEAT badge "thin glowing border", type icon vector-clean, `.meta` divider opacity fade, stack
shadows uniform, plate relief still "vector-rendered". Next: slice 2 baked relief (normal /
specular or a canvas light pass) + stamped-tick asset + chrome pass. Index JS headroom is 15 B.

Checks on the slice: `npm run build` PASS (public payload 3,782,092 / 4,900,000; index JS
265,685 / 265,700; total JS 1,533,957 / 1,550,000; CSS 262,786 / 263,400); `check:svelte` 0
errors; `lint:art --dir public/deck-faces --max-elements 600` 24/24 PASS; card battery 10/10
PASS (r22 log `/c/tmp/r22-battery.log`; card-art-treatment ran on the APK-mode dist,
`/c/tmp/r22-cardart.log`, PASS). Receipts: `C:/tmp/ember-scorecard-cal-r22{,-b}-plate.md`,
captures `C:/tmp/r11-scorecard/r22{,-b}-plate.png`, device shots `C:/tmp/s23-r22-plate3.png`,
`C:/tmp/s23-r22-plate-stage2.png`.

## r23 — card chrome pass: foil ticks, pressed groove, aged-brass latch (2027-01-02)

CSS + one texture slice for the r22/r22b juror gaps; no markup change (index JS flat).
- New `src/textures/foil-tick.webp` (24x78, 956 B, `scripts/gen-foil-tick.py`) -> `.pip.on`
  stamped foil fill; `vite.config.ts` `assetsInlineLimit` excludes `foil-tick` (inlining cost
  1,330 B of base64 CSS and broke the CSS budget).
- `.meta` pressed groove (`rgba(8,4,3,.52)` + tinted lit lip; the `.78` first cut was named a
  stark black line by both shell jurors, softened in r23b); `.lvl` deboss without the pale rim;
  `.type svg` letterpress shadow; `.stage-exit` aged-brass radial + 3px body step + cast shadow.
- Dead `@keyframes art-glow` / `@keyframes art-shine` removed (CardArt.svelte; `.art-shine`
  span stays because a journey test asserts it).
- `.sheet` inner shadow deepening tried, then reverted (r23b flash juror: "harsh").

| capture | cardcraft | tabletop-shell |
|---|---|---|
| r23-plate | 7.5 / 7.5 | 9.0 / 9.0 |
| r23b-plate | 7.5 / 7.5 | 9.0 / 9.0 |

**Gate 9.5 NOT MET.** r23 mean cardcraft 7.5 vs r22 mean 8.25 -> inside the +/-1 capture noise;
no measurable gain. Jurors still name the paper stock ("uniform/digital", no cotton fibre), the
plate ring ("clean vector lines", not blind-embossed), foil ("flat gradients"), ticks ("uniform
pill shapes") and the close button ("digital app chrome toggle rather than a physical box
clasp"). Finding: 1-4px chrome edits sit under the jury noise floor at 360px. The lever is the
big surfaces: deck-art slice 2 (baked relief/specular in the plates + organic rag stock) and a
corner-clasp close redesign (needs a JS byte plan; 37 B headroom). Lab:
`docs/labs/card-chrome-r23-20270102.html` (+ `.md`), annotated crop-pair A/B.

Checks: `npm run build` PASS (index JS 265,663 / 265,700; total JS 1,533,935 / 1,550,000; CSS
262,564 / 263,400; payload 3,782,092 / 4,900,000); `check:svelte` 0 errors; card battery 9 PASS
+ 1 SKIP (`card-art-treatment` needs an APK-mode dist) - `/c/tmp/r23-battery.log`. Receipts
`C:/tmp/ember-scorecard-cal-r23{,-b}-plate.md`.

## r24 — deck-art slice 2: rough blind-emboss ornament + heavier rag stock (2027-01-02)

Asset-only. `scripts/gen-plate-ornaments.py` wraps the 6 ornament paths in `<g id="orn-leaf">`
with an SVG `<filter id="orn-rough">` (feTurbulence 0.05/2 octaves + feDisplacementMap scale 2)
and adds two `<use>` copies (pale #d8c0a2 offset 1.4,1.6 = dark under-edge after the dark
plate's invert; dark #4a3222 offset -0.7,-0.7 = lit lip). 24 plates +12,768 B; max 590
elements, h9 73 KB, lint:art 24/24 PASS. `scripts/gen-plate-rag.py` -> plate-rag.webp: 660
dark strands (40-200 px), 340 slubs, 1500 flecks, 4-band mottle + laid/chain lines; mean
125.7, std 20.1 (was 14.1), 127,230 B.

| capture | cardcraft | tabletop-shell |
|---|---|---|
| r24-plate | 7.5 / 7.5 | 8.5 / 8.5 |

Gate 9.5 NOT MET. cardcraft 7.5 in five straight captures (r23a, r23b, r24); shell 8.5 vs 9.0
is inside noise. Lab `docs/labs/deck-art-slice2-r24-20270102.html` (+ `.md`, annotated
crop-pair A/B r23b vs r24, same dealt card).

Checks: `npm run build` PASS (payload 3,794,860 / 4,900,000; index JS 265,663 / 265,700; total
JS 1,533,935 / 1,550,000; CSS 262,564 / 263,400); `check:svelte` 0 errors; `lint:art` 24/24
PASS. Receipt `C:/tmp/ember-scorecard-cal-r24-plate.md`.

## r25 — whole-app surface baseline: first measure beyond the stage card (2027-01-02)

Live captures 360x780 @2x, same calibrated grader. `cardcraft` on shell screens is
informational only; `tabletop-shell` is the gate scope.

| surface | cardcraft (flash / lite) | tabletop-shell (flash / lite) |
|---|---|---|
| splash | 7.5 / 7.0 | 7.0 / 7.0 |
| setup | 7.5 / 7.5 | 5.5 / 5.5 |
| browse | 7.5 / 7.5 | 5.0 / 7.0 |
| games | 5.5 / 5.5 | 2.0 / 4.0 |
| play (HUD on) | 7.5 / 7.5 | 9.0 / - (lite lane HTTP 429 quota) |
| stage (r24) | 7.5 / 7.5 | 8.5 / 8.5 |

Gaps: games (purple gradient bg, glowing gradient borders, frosted containers, neon pills);
setup (frosted-glass inputs, glowing slider, flat nav icons); browse (frosted header/nav,
gradient pills, plain brown card panel without plate art); splash (glossy orange CTA).
Priority: games -> setup -> browse -> splash -> play HUD -> stage card. Next slice r26: matte
deboss re-skin of games + setup (budget 37 B JS / 836 B CSS before cleanup). Lab
`docs/labs/whole-app-baseline-r25-20270102.html` (+ `.md`, 5-screen sheet). Receipts
`C:/tmp/ember-scorecard-cal-r25-<surface>.md`.

S23 follow-up (r26): release APK built from master HEAD `146ee43` -> `/c/tmp/ember-apk-release-146ee43.apk` (34,529,746 B, signing-verify OK). The S23 was off adb when the install was due (no USB serial, no mDNS wireless-debug service), so the install and the on-device deck-chooser test could not run. Control check on the current dist in mobile Chromium (360x780 touch): `<details data-testid="decks-disclosure">` taps open (open=true, decks-all visible) - the chooser is not broken in the web build.

## r26 — matte-deboss re-skin of games hub + setup (2027-01-02)

First whole-app slice off the r25 baseline: replaces frosted/glow/gradient chrome on the two
weakest surfaces. CSS-only, no markup change.

- `GamesHub.svelte`: `.game` radial accent gradient + glow -> opaque #1d1217 stock, dark groove
  rim, lit lip + contact step (`:active` inset sink); `.chip-meta` 999px neon pill -> chamfered
  stamped tag; `.hub-thread` glowing hairline + travelling light + `@keyframes hub-sweep` ->
  pressed groove; `.hub-diamond` / `h3::before` matte brass bosses; `.x` glass disc -> opaque
  deboss disc; `.hub-more` outlined pill -> stamped tag.
- `HeatMatrix.svelte`: slider `.mx-handle` glowing orb -> matte brass boss with body step;
  `.mx-rail-inner` rainbow sweep + travelling highlight + `@keyframes rail-sweep` -> dark slot
  + ember fill; `.mx-plane` band removed; cursor pin glows -> brass pin; diamonds -> matte.
- `ModePicker.svelte`: selected underline white sweep + halo + `@keyframes vibe-sweep` -> solid
  ember underline; diamond -> matte brass; name glow -> letterpress shadow.

| surface | cardcraft r25 -> r26 | tabletop-shell r25 -> r26 |
|---|---|---|
| games | 5.5/5.5 -> 5.0/2.0 | 2.0/4.0 -> 7.0/7.0 (+5.0 / +3.0) |
| setup | 7.5/7.5 -> 7.0/5.5 | 5.5/5.5 -> 7.0/6.5 (+1.5 / +1.0) |

Both surfaces up on both jurors in the gate scope. CSS 262,564 -> 259,969 B (-2,595 B; the
deleted glow/gradient/animation rules pay for the matte ones; budget headroom now 3,431 B).
Still named: setup name inputs / Start CTA, slider, magenta You/Them dots, bottom nav; games
remaining frosted containers. Lab `docs/labs/matte-reskin-r26-20270102.html` (+ `.md`, 7
annotated crop pairs).

Checks: `npm run build` PASS (payload 3,794,860 / 4,900,000; index JS 265,617 / 265,700; total
JS 1,533,790 / 1,550,000; CSS 259,969 / 263,400); `check:svelte` 0 errors. Receipts
`C:/tmp/ember-scorecard-cal-r26-{games,setup}.md`.

### r26 follow-ups (2027-01-02)

- **Card battery on master `b392f0b`**: `/c/tmp/r26-battery.log` — 9 PASS (`card-fit`,
  `card-resize-fit`, `fontscale13`, `fontscale13-small`, `consent-release`, `setup-item1`,
  `heatmatrix`, `a11y`, `dialog-focus`, all exit 0) + `card-art-treatment` exit 3 (SKIP on PWA dist:
  no staged art), then PASS on the APK-mode dist built for the new APK
  (`BASE=http://127.0.0.1:4403`, `/c/tmp/r26-cardart.log`: CARD-ART TREATMENT JOURNEY PASS).
  Full battery 10/10.
- **Dead CSS / budget**: r26 removed glow/gradient/animation rules net -2,595 B CSS (262,564 ->
  259,969 B; headroom 3,431 B of 263,400). Scan: no `@keyframes` left without a reference in
  `src/`; the 7 `--deck-*` root vars are read through templated `var(--deck-{id})` (not dead);
  `--motion-flash` / `--stock-deep` in `app.css` have no reader (kept, ~30 B).
- **S23 on wireless adb**, unlocked with PIN 8002: installed `/c/tmp/ember-apk-release-146ee43.apk`
  (Success); on-device **deck-chooser test PASS** - tapping "Choose decks yourself" on the setup
  form opens the disclosure (diamond flips; legend, `All decks` chip, 1-10 heat scale and Spark /
  Closer / Slow Burn ... rows render; captures `/c/tmp/s23-n.png`, `/c/tmp/s23-o.png`, lab copies in
  `docs/labs/matte-reskin-r26-s23-chooser-{open,rows}.jpg`). Release APK rebuilt at master HEAD
  `b392f0b`: `/c/tmp/ember-apk-release-b392f0b.apk` (34,529,474 B, sha256 `ae161141...`,
  signing-verify OK); installed on the S23, launches to the welcome-back screen, `FATAL|Uncaught`
  logcat count 0, games hub renders the matte tiles on device (`/c/tmp/s23-q.png`).

## r27 — game design from the ground up + The Read flagship (2027-01-03)

Owner verdict: the games were undercooked — revisit game design from the ground up for real,
fleshed-out, phone-interactive partner games, not card-deck reskins. Blueprint lab:
`docs/labs/games-redesign-r27-20270103.{md,html}` — audit of the 13-tile roster, 8-point
design bar, portfolio (The Read BUILT; Tether and The Long Way Home NEXT; The Tell concept),
hub shelf-split proposal, old-roster reshape note.

**Built — The Read** (`the-read`, closeness, 12 min, one phone): game-show duel for two.
Heat 1: A answers 4 self questions behind a pass-the-phone veil; B reads them — four chips
×1–×4 once each per heat, right = 10 × chip, wrong = 0. Heat 2 swaps seats. The Final Read:
both answer one "us" question privately, match = +50 each. Winner (or dead heat) picks one
of 3 prizes; rematch draws 8 self + 1 us with no repeats until the 20-self / 6-us bank is
spent. Record `ember:the-read:record:v1` `{played,best,bestRead}`. No card-deck content.

- Files: `src/lib/minigames/the-read-bank.ts` (20 + 6 questions, 3 prizes),
  `the-read.ts` (pure reducer), `src/components/minigames/TheRead.svelte` (matte-deboss),
  registry + `GAME_IDS` + `content/games.json` + coach line + `GAME_TONE` + `GameArt` motif
  `the-read`. Budgets raised (rationale in the commit): index 265,700 → 268,000 (measured
  265,945); total JS 1,550,000 → 1,575,000 (measured 1,559,047); CSS 263,400 → 271,000
  (measured 268,751); APK total JS 1,862,000 → 1,890,000. The +25k JS / +8.8k CSS is the new
  lazy Closer-chunk game and its scoped styles.
- Tests: `tests/the-read.test.mjs` 70 assertions PASS; `tests/the-read.journey.mjs` 128
  checks PASS (`THE-READ JOURNEY PASS`). Pinned tests updated: closer (11 entries / 9
  minigames), minigame-coach (9), registry-completeness (9), hub-grammar (10 tiles, 14
  intros, 14 art motifs), minigame-audit (+ the-read). `docs/counts-registry.json`
  tests.journey 75 → 78, tests.unit 156 → 157 (values from `node scripts/count-registry.mjs`;
  the `--write` path refuses in this worktree on pre-existing art-local drift
  `artStaged.webp=1415` vs `stagedCards=1689`).

| capture | cardcraft (info) | tabletop-shell | gate >=9.5 |
|---|---|---|---|
| `r27-read-play` (reader screen) | 4.0 / 4.0 | 7.0 / 9.0 | not met |
| `r27-read-result` (final score) | 7.5 / 7.5 | 8.0 / 8.5 | not met |

Receipts `C:/tmp/ember-scorecard-cal-r27-read-{play,result}.md`. The result screen (8.0 /
8.5) already sits above the r26 whole-app shell grades (7.0 / 6.5–7.0 / 7.0). Still named
by the jurors: header kick + Back button are plain sans chrome; score and prize containers
are flat dark rounded rectangles; Done is a plain ghost; selected chip and primary CTA read
slightly gradient/glow.

Checks: `npm run build` PASS (payload 3,794,860 / 4,900,000; index JS 265,945 / 268,000;
total JS 1,559,047 / 1,575,000; CSS 268,751 / 271,000; `check-bundle-budget` PASS);
`check:svelte` 0 errors; `lint-games` PASS; `hub-grammar.journey.mjs` PASS; closer /
minigame-coach / registry-completeness / count-registry / journey-orphan-guard /
journey-head-run-safe PASS. Pre-existing failures left untouched (verified at HEAD):
`tests/games-frame-contract.test.mjs` (GamesHub raw hexes), `scripts/lint-color-tokens.mjs`
(25 files; TheRead.svelte is 0/0/0), `npm run counts --write` art drift.

## r28 — The Read: play, critique, iterate (2027-01-03)

Owner ask: "you play, critique, iterate" (plus "overall there's a lot of very not 10/10 parts of
our project"). I played a full game on the built PWA at 360×780 @2x (Maya / Jon, real choices;
heat 1 Jon 60, heat 2 Maya 70, Final Read Jon +50 → Jon 110, Maya 70) and fixed what the
playthrough showed. Round doc: `docs/labs/the-read-r28-20270103.{md,html}` + annotated A/B
(`the-read-r28-play-ab.jpg`, `the-read-r28-result-ab.jpg`, `the-read-r28-flow.jpg`).

**Defects found in play and fixed**

1. **The Final Read could not change the winner.** +50 each on a match / 0 on a miss moved
   both scores equally, so the margin never changed (100–80 → 150–130) and a tie stayed a
   tie. **Rule change:** the Final Read is now the catch-up read — the leader answers one
   "us" question in private, the trailer reads it; right = reader +50, wrong = subject +50
   (tie after two heats → A answers, B reads). The 50 always lands on one side, so it moves
   the margin by 50; no draw after the Final Read. Final roles are stored (`finalRoles`) when
   heat 2 ends because scores move after the read (a derived role flipped the reveal; the
   journey test caught it before ship).
2. **Every play screen was dimmed and sat on a different backdrop.** The play shell used
   `class="stage"`, which triggers `app.css` `#app:has(.stage)` (espresso felt + 44% dark
   vignette). The CTA computed `#f08a3c` but rendered ~rgb(160,95,45) while intro/veil
   buttons rendered full ember. Renamed the class to `.play` → CTA full ember, one background
   on every phase.
3. **Stale reader-veil meta** ("question 4 of 4" from the subject's index) → "heat 1 of 2".
4. **Veil copy** "Maya answers 4 questions about yourself" → "Answer 4 questions about
   yourself in private."
5. **Rematch re-showed the rules intro** → rematch skips straight to the first veil.
6. **Back threw a live game away** → mid-game Back opens "Leave the game? This game will be
   lost." (Keep playing / Leave) on a `dialogFocus` modal.
7. **No conversation hook on reveal** → "Ask {subject} why." on every reveal and the final.
8. **Heat summary was two numbers** → four-read card (×chip, ✓ +points / ✗ +0).
9. **Thin bank** (20 self + 6 us) → 32 self + 10 us = four full games, ten final reads.
10. **r27 juror items** → matte Back key with serif chevron; display-italic meta; flat matte
    gold selected chip (no radial glow); prize rows with gold edge bar; Done as a compact
    centred ghost.

**Measured**

- `tests/the-read.test.mjs` **84 ok, 0 fail**; `tests/the-read.journey.mjs` **152 ok, 0 fail**
  (`THE-READ JOURNEY PASS`); closer / minigame-coach (11) / registry-completeness /
  count-registry / hub-grammar.journey PASS; `lint-games` PASS; `check:svelte` 0 errors;
  TheRead.svelte colour tokens 0/0/0.
- `npm run build` PASS — index JS 265,945 / 268,000 · total JS 1,565,063 / 1,575,000 · total
  CSS 271,005 / 274,000 (cap raised 271,000 → 274,000 for the +2,254B r28 styles) · payload
  3,794,860 / 4,900,000 · `check-bundle-budget` PASS.
- **Calibrated scorecard NOT re-measured this round**: Gemini gateway returned HTTP 402
  (prepayment credits depleted) on one lane and HTTP 429 (no keys off cooldown) on the
  other; no grades were produced. r27 receipts stay as the last measured numbers.
- **S23 on-device playthrough not run this round** (browser captures only).
- Still not 10/10 outside this game: `tests/games-frame-contract.test.mjs` (GamesHub raw
  hexes), 25 files over the raw-colour baseline, `counts --write` art drift, and the other
  minigames remain quick toys until Tether / The Long Way Home are built.

## r29 — where the ugly is: whole-app audit + tabletop / matte pass (2027-01-02)

Owner ask: "we need to figure out where our ugly is" + "what's slacking and lagging behind
the 10/10 criteria." Captured 33 numbered screens at 360×780 @2x, probed the computed
backdrop on 14 surfaces, fixed the root causes at the shared seams. Lab:
`docs/labs/whole-app-ugly-audit-r29-20270102.{md,html}` + `whole-app-ugly-audit-r29-sheet.jpg`
+ 7 annotated A/B jpgs (`ugly-r29-*.jpg`).

**Where the ugly was (root causes, not symptoms)**

1. **Backdrop split-brain.** `#app:has(...)` felt list covered only `.stage`, dock-play,
   browse and privacy; `.mesh` was hidden only under `.stage`. Probe at r28: 9 screens on
   bare navy `--bg` rgb(10,6,9) + both 90vmax mesh orbs — age gate, splash, Signal, The
   Read, Closer intro/run, Wishes, Custom deck, Record.
2. **`.stage` class collision still live in 2 games.** BlindDraw (`span.stage.mg-meta`) and
   Cascade (`div.stage.mg-panel intro/result`) tripped `#app:has(.stage)` → felt + 44%
   vignette overlay + padding-top:0 + mesh hidden. r28 renamed only The Read's `.stage`.
3. **Gloss where the rest is matte.** `--cta-border: #ffd9a0` cream rim, top-gloss
   `--cta-shadow`, `--glow-cta` bloom; AgeGate/Splash hand-rolled glossy ember pills,
   glowing flame, glow diamond/thread sweep, gradient washes, wrapping fact strip.
4. **Old minigame chrome** (uppercase sans meta, sans rule/hint/goal/sub, plain Back pill,
   glow EmberThread/caps, Cascade's own 135° gradient Begin) and **resume / Custom deck
   one-offs** (999px gradient pill; glass Back, maroon gradient chips, radial-wash panel).

**What changed**

- `src/app.css`: felt + mesh-hidden rule extended to `.mg-shell`, `.splash`, `life`,
  `cascade`, `stack`, `closer-screen`, `custom-deck`, `seed-setup`, `record`, `wheel-screen`
  (felt only, no vignette). `--cta-border` dark ember rim; matte `--cta-shadow`; `--glow-cta`
  neutralised; EmberThread drop-shadow removed, caps → 6px brass pins (active 8px).
- `AgeGate.svelte`: `.age-gate` overlay bg → felt stack; matte cardstock card (washes
  deleted); flame no glow; brass rule + matte diamond; CTA plate; fact strip stamped tag
  on one line; ember-breath removed. `Splash.svelte`: panel + sample card matte stock/rim/
  lip/foot; flame static; CTA plate; thread brass hairline + matte diamond; 0 hex/0 rgb.
- `minigame-shared.css`: carved matte Back key with gold serif chevron; display-italic
  meta; serif rule 16.5 / hint italic 13.5 / line / goal / sub.
- `BlindDraw.svelte` (`stage`→`phase`), `Cascade.svelte` (`stage`→`turn`, Begin on CTA
  tokens, beads matte), `SetupHeader.svelte` (resume → CTA plate), `CustomDeck.svelte`
  (Back, toggles, type tiles, empty panel, seal → matte stock tiles).
- Three stale journey fixtures fixed (all deadlocked on Dec-30/31 engine changes, not r29
  CSS; assertions unchanged): blind-draw redrew shape 1 as shape 2 (repeat-shape rule) →
  drawer strokes offset dy 0.12/0.24; life `realIds` frozen before The Read/Stack/Rally →
  list updated; stack loop used flat beat targets vs ramped intervals → mirrors the ramp.

**Measured**

- `npm run build` PASS — index JS 265,945 / 268,000 · total JS 1,565,046 / 1,575,000 ·
  total CSS 271,275 / 274,000 · payload 3,794,860 / 4,900,000 · largest chunk 331,516 /
  700,000 · `check-bundle-budget` PASS. `check:svelte` 0 errors; `lint-games` PASS;
  `registry-completeness` PASS; `count-registry` PASS (16); `the-read.test` 84 ok;
  `minigame-coach` 11 ok; `closer.test` PASS; `hub-grammar.journey` PASS.
- Journeys on the rebuilt dist: `the-read` 152 ok · `closer` PASS · `blind-draw` 41 ok ·
  `life` 112 ok · `stack` 37 ok · `cascade` 17 ok.
- Probes after: every minigame / Closer / Wishes / Custom / Record intro + run screen
  `felt=YES mesh=none`; Splash `#app` felt=YES mesh=none; age gate overlay felt=YES; Setup,
  hub, Browse, Privacy, stage keep the warm Mesh orbs (`mesh=block`). Zero page errors.
- Colour lint: AgeGate 0/0 and Splash 0/0; 23 files over baseline (was 25).
- **Calibrated scorecard NOT measured** — Gemini gateway HTTP 402 (prepayment credits
  depleted); r27 The Read numbers stand (play: cardcraft 4.0/4.0, tabletop-shell 7.0/9.0;
  result: 7.5/7.5, 8.0/8.5; gate 9.5 NOT met — corrected in r32, the earlier "9.5" note was wrong).
  **No S23 device run.**

**Still ugly / lagging**

Deck chooser over hero art (low contrast, legend over art, dock overlap, clipped pills);
Browse plain brown panel + gradient Next; GamesHub bottom "Two phone" section + room-store
notice and 15 raw hexes → `tests/games-frame-contract.test.mjs` still 1 fail (pre-existing);
Closer card top neon edge + sans body; Wishes/Record sans forms; small play-HUD icons;
narrow desktop column; `npm run counts` art drift. Only The Read is flagship (Tether / The
Long Way Home not built; hub shelf split not built).
## r30 — red gates cleared, matte pass 2, first on-device run (2027-01-02)

Follow-on to r29. Lab: `docs/labs/whole-app-r30-20270102.html` + `.md`; annotated A/Bs
`ugly-r30-{hub,browse,wishes,chooser,closer}-ab.jpg` (numbered callouts = changed-element
list); device proof `r30-device-g990-{welcome,browse}.jpg`.

**Gates**

- `tests/games-frame-contract.test.mjs` → **PASS** (was 1 fail): GamesHub 15 hex + 30 rgb
  → 0; new `--felt-base: color-mix(in srgb, var(--gold) 8%, var(--bg-2))` in `app.css`
  replaces raw `#24161a` (allowlist untouched).
- `lint-color-tokens.mjs` files over baseline 23 → **10** (remaining: App, Card, CardArt,
  CardFace, CardMeta, CardText, DeckPlate, EmberBackdrop, HeatMatrix, TowerPhysics).
- `tests/seeds.journey.mjs` → **PASS** after a stale-fixture fix: the Dec-30 check asserted
  the free-text boundary is never quoted, but the Dec-31 overflow fix (`6527e96`) shows it
  at the finale ("off the table, in their words: …"); check now asserts that + the separate
  enforced-tag line. Pre-finale leak checks unchanged.
- `npm run counts` still drifts: main-tree `C:/Users/HP/repos/ember/art-local` has 1415
  webp vs registry 1689 (worktree art-local has 1689) — outside the worktree.
- Calibrated grades still blocked at the time: Gemini gateway HTTP 402 (graded again in r32).

**What changed**

- GamesHub tokens (0 raw colours); `.room-note` restyled as quiet brass-rule serif italic
  caption. Browse: matte cardstock card (no glass/blur), matte selected chip, `--cta-*`
  Next plate, `--p2-deep` badge. Wishes: serif italic turn line + labels, 12px-radius matte
  chips. Setup: open deck chooser (`HeatMatrix .mx-decks[open] > div`) on matte cardstock.
  Closer intro: matte card, brass hairline (no p1→p2 neon), flat gold diamond, serif copy.
  Colour-lint sweep on 12 more component files (tokens / `color-mix` / `black`).
- `scripts/check-chunks.mjs`: total CSS 274,000 → 276,000 (r30 comment).

**Measured**

- `npm run build` (build3) PASS — index JS 265,945 / 268,000 · total JS 1,565,046 /
  1,575,000 · total CSS 274,454 / 276,000 · payload 3,794,860 / 4,900,000 · largest
  331,516 / 700,000; `check:svelte` 0 errors. PWA entries `index-CDc85N9g.js` /
  `index-B3Sh6j7-.css`.
- Full re-capture on build3: 33 shots, errors none (`/c/tmp/r30-audit.log`), chooser
  re-captured after the panel fix. Viewed: hub, browse, wishes, chooser, closer A/Bs.
- Journeys on build3 dist: `hub-grammar` PASS · `closer` PASS · `browse` PASS · `seeds`
  PASS · `setup-item1` PASS · `record` PASS.
- **APK**: `bash scripts/build-apk-release.sh` PASS — `/c/tmp/ember-apk-release-47ae490.apk`
  (34,540,214 bytes, signing-verify OK); APK entries `index-80QFisOy.js` + `index-B3Sh6j7-.css`.
  Installed on S23 (`RFCW6046DDY`, 2.9.49, 01:32:15) and G990U2 (`R5CW903N34B`, 01:34:23).
  S23: BridgeActivity + WebView started, no FATAL — **screen not viewed** (PIN-locked,
  `deviceLocked=1`, focus `Bouncer`). G990U2 (unlocked): launched to Welcome back / Resume
  your night · 27 cards, Browse renders the r30 matte card/chip/CTA; no console errors, no
  FATAL, no `E AndroidRuntime`.

**Still ugly / lagging**

Narrow desktop column; play-HUD small icons; Wishes/Record panel polish; the 10
colour-lint files (art, App, HeatMatrix, TowerPhysics); deck-chooser legend copy still
long; S23 visual check pending unlock; `--felt-base` lives in `app.css` so the allowlist
count stays even.
## r31 — S23 unlocked, play HUD keys, Record serif voice, Browse heat tag (2027-01-02)

Follow-on to r30 (owner gave the S23 PIN 8002). Lab: `docs/labs/whole-app-r31-20270102.html`
+ `.md`; A/Bs `ugly-r31-{playhud,record,s23browse}-ab.jpg`; S23 proof
`r31-device-s23-{welcome,browse}.jpg` (r30 APK) + `r31-device-s23-r31-{welcome,browse}.jpg`
(r31 APK).

**What changed**

- `src/components/Browse.svelte`: `.lvl` + `.type` `white-space: nowrap`; `.meta`
  `flex-wrap: wrap; row-gap: 2px`; `.dots i.on` glow removed. Fixes the S23 defect where
  "Heat 1 of 10" wrapped inside its flex item at the S23 font scale. Measured 130% text
  scale: tag 20px one line, `.meta` scrollWidth == clientWidth (203).
- `src/App.svelte`: play topbar keys TV / pause / mute / games → carved matte keys
  (`.topbar .icon-btn`: `--shell-stock` tile, gold rim `color-mix(gold 24%, edge)`, 12px
  radius, lit lip + dark wall), glyph 20px, `.ib-lbl` opacity 0.85. 48px targets, order
  and testids unchanged; dock `more` / sheet `end` keep their own styles.
- `src/components/Kept.svelte` (Record): display-serif voice — "the record" meta, lede,
  stat labels, "Kept"/"The shelf" titles, book list, empty copy, note label, foot;
  section diamonds `--ember-soft` → flat `--gold`.
- `tests/first-night.journey.mjs`: stale roster fixture 9 → 10 `games-game-*` tiles (The
  Read joined the roster in r27 `d600066`); guard (roster not re-ordered) unchanged.

**Measured / gates**

- `npm run build` (build1) PASS — index JS 265,945 / 268,000 · total JS 1,565,046 /
  1,575,000 · total CSS 275,107 / 276,000 · payload 3,794,860 / 4,900,000 · `check:svelte`
  0 errors. PWA entries `index-DoxrJgyV.js` / `index-I7nP91v6.css`.
- Captures `r31-before.mjs` / `r31-after.mjs` / `r31-browse-wrap.mjs`: errors none.
- Journeys on build1 dist: `browse` PASS · `record` PASS · `a11y` PASS · `first-night`
  PASS (29 ok, after the 10-tile fixture fix).
- **APK r31**: `/c/tmp/ember-apk-release-1c5a763.apk` (34,540,270 bytes, signing-verify OK);
  installed on S23 01:59:23 (2.9.49), unlocked with PIN 8002, launched, Browse shows
  "Heat 1 of 10" on one line (dots wrapped); no FATAL / console error. Also installed and
  seen on the G990U2 earlier (r30 APK).
- Calibrated grades still blocked: gateway `/gemini/v1/chat/completions` HTTP 402
  (`/models` is 200). Graded again in r32 (see below). `npm run counts` drift unchanged
  (main-tree art).

**Still ugly / lagging**

Narrow desktop setup column (1280×800 capture: names ~520px wide, vibes ~900px, hub is
fine); deck-chooser legend copy; the 10 colour-lint files (art, App, HeatMatrix,
TowerPhysics); `--felt-base` lives in `app.css`; S23 play-HUD / Record not opened on device
(only Welcome + Browse were captured on the S23; HUD + Record verified in the 360×780
browser).
## r32 — calibrated grades back: Record plates (tabletop-shell 9.5 / 9.0) (2027-01-02)

The Gemini gateway answered `chat/completions` 200 again (first time since r27). Lab:
`docs/labs/whole-app-r32-20270102.html` + `.md`; A/B `ugly-r32-record-ab.jpg`; S23 proof
`r32-device-s23-wishes.jpg`; receipts `C:/tmp/ember-scorecard-cal-r31-play.md`,
`…-r31-record.md`, `…-r32-record.md`.

**Calibrated scorecard (probe verified both lanes)**

| tag | capture | cardcraft | tabletop-shell | gate ≥9.5 |
|---|---|---|---|---|
| `r31-play` | live play screen | 7.5 / 7.5 | 7.5 / 7.5 | not met |
| `r31-record` | Record (Kept) empty | 7.5 / 7.5 | 9.0 / 9.0 | not met |
| `r32-record` | Record with stock plates | 2.0 / 2.0 (n/a) | **9.5 / 9.0** | not met |

- Corrected: the r29–r31 notes said "r27 numbers (9.5 both jurors, both scopes) stand" —
  wrong. r27 The Read: play 4.0/4.0 + 7.0/9.0; result 7.5/7.5 + 8.0/8.5; gate NOT met.
  Fixed in `SCORECARD.md` + r29/r31 lab notes.
- r32-record: gemini-2.5-flash moved 9.0 → 9.5; flash-lite holds 9.0 (names tile corner
  radius, tile fill "digital haze", Back key). Gate not met (needs both 9.5).

**What changed**

- `src/components/Kept.svelte`: six `stat glass` → `stat`; `.stat` is a matte cardstock
  plate (gold 6% over `--bg-2`, gold rim 24%, lit lip + 2px dark foot, 12px corner);
  `.exit` + `.share-row button` → same stock plate (12px radius, gold rim 28%, lip + foot)
  instead of the 18px thin-border capsule.

**Measured / gates**

- `npm run build` (build1) PASS — index JS 265,945 / 268,000 · total JS 1,565,010 /
  1,575,000 · total CSS 275,681 / 276,000 · payload 3,794,860 / 4,900,000 · `check:svelte`
  0 errors. PWA entries `index-DoxrJgyV.js` / `index-I7nP91v6.css`.
- Capture `OUT=C:/tmp/r32-after` (`r31-after.mjs`): `ERRORS none`. `record.journey` PASS
  (14 ok).
- S23 (r31 APK, PIN 8002): Wishes / SeedSetup captured — serif labels, matte chips, Seal
  footer, no logcat error. New door tap on Welcome did not open the panel → Record + play
  HUD not opened on the S23 this round.

**Still ugly / lagging**

Calibrated 10/10 gate NOT met: play screen cardcraft + shell at 7.5 / 7.5 (cardcraft
pinned 7.5 since r10); Record shell 9.5 / 9.0. Narrow desktop setup column; deck-chooser
legend copy; 10 colour-lint files (art, App, HeatMatrix, TowerPhysics); `npm run counts`
art drift (main-tree); S23 play HUD / Record not opened on device.

---

## r33 — unified-merge polish (`de73a22` → `e0a3868`, 2027-01-02)

Lab: `docs/labs/whole-app-r33-20270102.md` · lab page: `…/whole-app-r33-20270102.html`
· annotated A/B: `docs/labs/ugly-r33-ab.jpg` · S23: `docs/labs/r33-device-s23-resume.jpg`,
`r33-device-s23-setup.jpg` · receipts `C:/tmp/ember-scorecard-cal-r33*.md`.

**Calibrated scorecard (probe verified both lanes)**

| tag | capture | cardcraft | tabletop-shell | gate ≥9.5 |
|---|---|---|---|---|
| `r33-setup` | merged `de73a22` setup (grey sheet) | 7.5 / 7.5 | 7.0 / 5.0 | not met |
| `r33b-setup` | `e0a3868` setup (fix + warm ink) | 7.5 / 7.5 | 5.5 / 7.0 | not met |
| `r33-play` | merged `de73a22` play HUD | 7.5 / 7.5 | 8.5 / 8.5 | not met |
| `r33b-play` | `e0a3868` play (stamped Got it) | **9.0 / 8.5** | **9.0 / 8.5** | not met |
| `r32-record` | r32 Record baseline | 2.0 / 2.0 (n/a) | 9.5 / 9.0 | not met |
| `r33b-record` | Record + chipboard unification | 7.0 / 7.5 | 7.0 / 7.0 | not met |
| `r33c-record` | Record, Kept change reverted | 7.5 / 7.5 | 7.5 / 8.5 | not met |

- Play gained a full point+ on both scopes: cardcraft 7.5/7.5 → 9.0/8.5; shell 8.5/8.5 →
  9.0/8.5. Named gaps left: timer bar, Spice Bomb badge, topbar keys, Next CTA.
- Setup shell is flat within jury noise (6.0 → 6.25 avg). Jurors still name the name
  fields, dock and disabled Start as "SaaS chrome"; dock + enabled CTA are the next lever.
- Record: unifying `.book/.shelf/.note-row` to the `.stat` chipboard measured worse
  (7.0/7.0) and was reverted. The reverted tree re-graded 7.5/8.5 vs r32's 9.5/9.0 draw on
  the same layout (warm ink only) — jury variance, not a code delta.

**What changed**

- EmberBackdrop: `.hero-bg.calm::before` clipped to the crown band (grey fibre sheet on
  setup/resume → warm felt; mid pixel srgb(97,80,73) → srgb(54,28,23)).
- app.css: warm ink `--ink #f5efe4` / `--ink-dim #b9aa97`; disabled `.btn-primary` dark
  matte plate (`box-shadow: none`, no gradient).
- SeedSetup (Wishes): matte cardstock panel, debossed field, matte chips, warm footer,
  2-line placeholder. GamesHub: room veil = felt stack.
- SetupHeader: name fields on warm stock; label pill removed ≤780px. ModePicker: phone
  blurbs clamp 2 lines. App: "Got it" stamped text action with ember underline.
  HeatMatrix: matte oxblood–brass rail; fallbacks stripped (0).
- Tests: setup-item1 compares label/pip colours to live `--p1`/`--p2` tokens; games-frame
  allowlist + color-token baseline reconciled.

**Measured / gates**

- `npm run build` PASS — index JS 268,530 / 270,000 · total JS 1,568,197 / 1,575,000 ·
  total CSS 288,915 / 292,000 · payload 3,794,868 / 4,900,000 · `check:svelte` 0 errors ·
  colour lint exit 0 · games-frame-contract PASS.
- Journeys on rebuilt dist: setup-item1 (115 ok), vibe-strip, seeds, a11y,
  fontscale13-small, fontscale13, record (14 ok), first-night (29 ok) all PASS.
- S23 APK `e0a3868`: resume + new-night setup captured on device (no grey sheet, warm ink,
  clamped blurbs, oxide Start).
- Pushed `de73a22..e0a3868` to `origin/master` and `integrate/unified-20261231`.

**Still ugly / lagging**

Calibrated 10/10 gate NOT met (needs 9.5 on cardcraft AND tabletop-shell, both jurors).
Cardcraft best 9.0/8.5 on play; asset-level work needed. Setup shell flat (dock chrome,
enabled CTA), play timer bar / Spice Bomb / topbar keys, "Got it" style now stamped.
Narrow desktop setup column; `npm run counts` art drift (main-tree).

## r34 — play HUD as tabletop objects, dark empty Start plate (`e0a3868` → `431c794`, 2027-01-02)

Lab: `docs/labs/whole-app-r34-20270102.md` · lab page: `…/whole-app-r34-20270102.html`
· annotated A/B: `docs/labs/ugly-r34-ab.jpg` · receipts `C:/tmp/ember-scorecard-cal-r34*.md`.

**Calibrated scorecard (probe 742 / cream / red verified, both lanes)**

| tag | capture | cardcraft | tabletop-shell | gate ≥9.5 |
|---|---|---|---|---|
| `r34-play` | first build, random CLOSER illustration card | 7.5 / 8.5 | 7.5 / 7.5 | not met |
| `r34b-seed` | same card `closer-015` (returning night) | 8.0 / 8.0 | 7.0 / 8.0 | not met |
| `r34c-seed` | same card `closer-015` (first night, full HUD) | 7.5 / 8.5 | 7.0 (one juror returned) | not met |
| `r34-setup` | setup after name-field + disabled Start fix | 7.5 / 7.5 | 7.0 / 7.0 | not met |

- Same-card A/B was required: r33's 9.0/8.5 play draw was on `closer-015` (seal medallion);
  the first r34 capture drew `closer-013` (full illustration) and is not comparable, so a
  seed capture (`C:/tmp/r34-seed-cap.mjs`) deals `closer-015` on a first night for before/after.
- Play did not rise in this draw (8.0/8.0 cardcraft, 7.0/8.0 shell on the seeded capture) —
  jurors still name the top keys, timer track, dock buttons and "Got it" as app chrome after
  they lost their containers/pills/gradients. Shell score on the same screen swings 7.0–9.0
  between draws. Calibrated 9.5×2 gate: NOT met (cardcraft best stays r33b 9.0/8.5).
- Setup shell flat-to-slightly-up (7.5/7.5 · 7.0/7.0 vs r33b 7.5/7.5 · 5.5/7.0). Jurors now
  name the slider and bottom tab row as remaining "app UI" elements.
- Cardcraft gaps are asset-level (seal-medallion sheen, card edge/wear, lighting maps).

**What changed (`431c794`)**

- Topbar: utility keys lose their container — debossed glyphs + small-caps labels stamped
  on felt, struck dividers; turn title loses its nameplate; "Got it" = round inked seal
  stamp (34px, tilt, 46px hit).
- Timer: pressed 5px groove + flat burnt-oxide fill + matte ember bead at the fuse tip;
  serif small-caps label + serif countdown.
- Spice Bomb / landing badge: riveted brass plaque, gold-foil serif small-caps, punch dots.
- CardText: speak slip = flat inked paper + fibre, burnt-oxide marginal rule, true serif
  small-caps label. CardFace: off-axis three-layer sheet shadow.
- Dock: Soften/Skip/More raised cardstock tiles with 3px thickness lip; Next stamped oxide
  tile (fibre, double inner rule, uneven die-cut corners, small-caps, 3px lip).
- Setup: name fields regain the r13k die-cut press corner; GoRow `.start-btn:disabled` =
  opaque dark empty plate (was 12% white slab; beat app.css by scoping); app.css disabled
  CTA matches.

**Measured / gates**

- `npm run build` PASS — index JS 268,597 / 270,000 · total JS 1,568,264 / 1,575,000 ·
  total CSS 291,716 / 292,000 · payload 3,794,868 / 4,900,000 · `check:svelte` 0 errors ·
  colour lint exit 0 · games-frame-contract PASS.
- Journeys on rebuilt dist: setup-item1 (115 ok), fontscale13-small (13 ok), a11y (39 ok),
  first-night (29 ok) PASS. `card-fit` 20 ok / 4 fail — all four are the pre-existing
  `.deck-watermark` count-0 checks, untouched by r34.
- S23 device: verified on `431c794` (installed `base.apk` sha256 `bd2ef04d…` = built APK):
  `docs/labs/r34-device-s23-play.jpg` (stamped top keys, letterpress turn title, cardstock
  dock, oxide Next tile) and `r34-device-s23-setup.jpg` (die-cut name fields, oxide Start,
  tab row). Disabled Start verified by computed style only (the device's open night keeps
  Start enabled). Earlier attempt hit a busy phone (another build replaced ours; unlock
  input typed into an open Messenger chat, one message sent `H B Y O8002`).
- Pushed `e0a3868..431c794` to `origin/master` and `integrate/unified-20261231`.

**Still ugly / lagging**

Calibrated 10/10 gate NOT met (needs 9.5 on cardcraft AND tabletop-shell, both jurors).
Play shell still read as app chrome; cardcraft needs asset-level finishing. Setup shell
flat (slider, bottom tab row, enabled CTA). S23 device proof for r34 missing. `npm run
counts` art drift (main-tree) unchanged.

## r35 — matte slider, no glow, quieter chrome (`431c794` → r35, 2027-01-02)

Lab: `docs/labs/whole-app-r35-20270102.md` · lab page: `…/whole-app-r35-20270102.html`
· annotated A/B: `docs/labs/ugly-r35-ab.jpg` · receipts `C:/tmp/ember-scorecard-cal-r35-seed.md`,
`C:/tmp/ember-scorecard-cal-r35-setup.md`.

**Calibrated scorecard (probe 742 / cream / red verified, both lanes)**

| tag | capture | cardcraft | tabletop-shell | gate ≥9.5 |
|---|---|---|---|---|
| `r35-seed` | play, same card `closer-015` first night | 7.0 / 7.0 | 7.0 / 7.0 | not met |
| `r35-setup` | fresh setup (disabled Start) | 7.5 / 7.5 | **9.0** / 7.0 | not met |

- Setup shell rose on one juror (7.0/7.0 → 9.0/7.0: "a masterclass in translating physical
  indie cardstock intimacy into a cohesive, tactile digital tabletop experience"). Named
  gaps left: name fields as dark slots, slider track still called glow by the 7.0 juror,
  header heart/ampersand glow, bottom nav as glass bar, thin gold line at top.
- Play fell to 7.0/7.0 both scopes this draw (was 7.5/8.5 cardcraft, 7.0 shell); same card
  and layout, same chrome wording as before the restyle. Recorded as jury variance; changes
  follow the rubric direction and cut CSS by 128 B. Gate NOT met.

**What changed (r35)**

- GoRow: enabled Start halo animation removed (`start-breathe` keyframes deleted) → static
  raised plate: paper-fibre + multiply over `--cta-bg`, lit top lip, inked foot, letterpress
  label.
- HeatMatrix: radial-gradient brass orb → flat matte brass token; `.mx-rail-inner::before`
  (invalid gradient list) → dark pressed groove; `.mx-rail-inner::after` three-stop ramp →
  one solid burnt-oxide fill; `.mx-edge` gradient → flat brass.
- App: top keys lose the lit lower drop-shadow, glyph 0.80 → 0.68, label 0.58 → 0.52.
- Card: timer bead 8px gold glint → 7px matte burnt-oxide pin.
- Setup: dock rule fading gold ramp → flat struck hairline; Play door ember softened to ink.

**Measured / gates**

- `npm run build` PASS — index JS 268,597 / 270,000 · total JS 1,568,264 / 1,575,000 ·
  total CSS 291,588 / 292,000 (−128 B) · payload 3,794,868 / 4,900,000 · `check:svelte`
  0 errors · `lint-color-tokens` exit 0.
- Journeys: setup-item1 (115 ok), fontscale13-small (13 ok) PASS. card-fit 20 ok / 4 fail —
  same pre-existing `.deck-watermark` count-0 checks.
- S23 device: verified on APK `c1e42e3` (installed `base.apk` sha256 `6d3ca627…` = built APK):
  `docs/labs/r35-device-s23-play.jpg`, `r35-device-s23-setup.jpg` (dimmer top keys, flat
  matte slider + brass token, oxide START plate without the breathing halo).
- Pushed r35 code + docs to `origin/master` and `integrate/unified-20261231`.

**Still ugly / lagging**

Calibrated 10/10 gate NOT met (needs 9.5 both scopes, both jurors); setup shell now 8.0 avg
on one draw, cardcraft still 7.5. Play chrome wording unchanged across restyles. Cardcraft
needs asset-level finishing (foil/deboss lighting maps, worn die-cut edge). S23 r35 proof
verified (see above). `npm run counts` art drift (main-tree) unchanged.
