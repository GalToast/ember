# Whole-app ugly audit — r29 (2027-01-02)

Owner ask: "ok let's continue bringing the ember couple's project to 10/10 and then 11/11 we
need to figure out where our ugly is" + "we need to figure out what's slacking and lagging
behind the 10/10 criteria."

I captured every surface of the built PWA at 360×780 @2x (33 numbered screens + smalls),
probed the real computed backdrop (felt texture, Mesh orbs, vignette) on 14 of them, listed
the root causes behind each ugly thing instead of fixing one game, fixed the shared seams,
and rebuilt. This is the map, the fixes, what is still ugly, and what is still lagging.

- Lab page: `docs/labs/whole-app-ugly-audit-r29-20270102.html`
- Whole-app baseline sheet (16 before surfaces): `whole-app-ugly-audit-r29-sheet.jpg`
- Annotated A/B pairs (numbered callouts = the changed-element list below):
  `ugly-r29-first-ab.jpg` (age gate) · `ugly-r29-splash-ab.jpg` · `ugly-r29-game-ab.jpg`
  (Signal intro: the shared game shell) · `ugly-r29-cascade-ab.jpg` (the `.stage` collision)
  · `ugly-r29-closer-ab.jpg` · `ugly-r29-resume-ab.jpg` · `ugly-r29-custom-ab.jpg`
- Captures: before `C:/tmp/r29-caps/*.png` (r28 `efd1201`), after `C:/tmp/r29-after/*.png`
  (r29 tree, build `index-1GsZF0RR.js` / `index-L9bQLnYu.css`); smalls `C:/tmp/r29-small/`,
  `C:/tmp/r29-after-small/`; probe logs `C:/tmp/r29b-probe.log` (before),
  `C:/tmp/r29-after-probe.log` + `/c/tmp/r29d-fix.log` (after); capture/probe scripts
  `C:/tmp/r29-audit.mjs`, `C:/tmp/r29b-probe.mjs`, `C:/tmp/r29d-fix.mjs`, `C:/tmp/r29e-caps.mjs`.

## Where the ugly was — the backdrop probe

`felt` = `#app` background-image carries `felt-espresso.webp`; `mesh` = `.mesh` orbs;
`table` = `#app::before` vignette. Before = r28 master `efd1201`.

| screen | BEFORE | AFTER |
|---|---|---|
| age-gate | felt=no mesh=block table=no, bg rgb(10,6,9) | `.age-gate` overlay carries its own felt stack (fixed overlay, probe shows felt=YES) |
| splash | felt=no mesh=block table=no | felt=YES mesh=none |
| setup | felt=YES mesh=block table=yes | unchanged (warm orbs kept) |
| hub | felt=YES mesh=block table=yes | unchanged (warm orbs kept) |
| intro-blind-draw | felt=YES mesh=none table=yes (`.stage` collision) | felt=YES mesh=none table=no |
| intro-signal | felt=no mesh=block | felt=YES mesh=none |
| intro-the-read | felt=no mesh=block | felt=YES mesh=none |
| intro-life / intro-cascade / intro-stack | navy + orbs (cascade/stack: felt=YES only because of the `.stage` collision) | felt=YES mesh=none table=no |
| closer-intro / closer-run | felt=no mesh=block | felt=YES mesh=none |
| browse | felt=YES mesh=block | unchanged (blue orb pre-warmed to amber, r25) |
| privacy | felt=YES mesh=block | unchanged |
| wishes | felt=no mesh=block | felt=YES mesh=none |
| custom | felt=no mesh=block | felt=YES mesh=none |
| record | felt=no mesh=block | felt=YES mesh=none |
| stage (card) | felt=YES mesh=block table=yes | unchanged |

**Nine screens were still on the bare navy `--bg` (#0a0609) with the Mesh blue/red 90vmax
blurred orbs behind them while the card, hub, setup and browse sat on espresso felt.**

## Root causes (not symptoms)

1. **Backdrop split-brain — an allowlist.** `app.css` keyed the felt tabletop off
   `#app:has(.stage)`, `#app:has([data-testid="dock-play"])`, `browse` and `privacy-screen`
   only, and hid the Mesh orbs only under `.stage`. Every surface added since (The Read's
   `.read mg-shell`, A Life, Cascade, Stack, Closer, Wishes, Custom deck, Seed setup, Record,
   Wheel, Splash) fell through to the bare navy `--bg` + orbs.
2. **`.stage` class collision.** `#app:has(.stage)` is a container-scoped hook that applies
   felt **plus a 44% dark vignette overlay, `padding-top:0` and hides the mesh**. r28 renamed
   The Read's `.stage` → `.play`, but `BlindDraw.svelte` still had `<span class="stage mg-meta">`
   and `Cascade.svelte` still had `class="stage mg-panel intro"` / `"stage mg-panel result"`.
   Those two games alone ran under the vignette (Blind Draw was the only `felt=YES mesh=none`
   in the probe; its text and CTAs rendered dimmed). This is the same bug class r28 found,
   finished at all 3 sites.
3. **Gloss where the rest of the app is matte.** r22–r27 moved cards, hub and setup to matte
   debossed stock, but the shared CTA tokens were still a glossy gel pill: `--cta-border:
   #ffd9a0` cream rim, a top-gloss inset in `--cta-shadow`, and a `--glow-cta` ember bloom.
   Age gate and Splash had their own hand-rolled glossy ember pills (999px, inset highlight,
   gradient), glowing flame marks, glow diamond/thread sweep, gradient washes, a fact strip
   that wrapped "account" to a second line, and "Get close." twice.
4. **Old minigame chrome.** Uppercase sans `.mg-meta`, sans `.mg-rule / .mg-hint / .mg-goal /
   .mg-sub / .mg-line`, a plain "Back" outline pill, and an `EmberThread` with a drop-shadow
   glow and 7–16px halo caps. Cascade's `Begin` had its own 135° ember→pink gradient with
   `#fff` text.
5. **Resume / Custom deck one-offs.** Welcome back's resume CTA was a 999px pill with a 120°
   ember-soft→ember gradient and ember-soft border; Custom deck's Back was a glass pill, its
   type chips maroon gradients, its empty panel a radial ember wash with a glowing seal.

## Changed-element list (matches the numbered callouts on the A/B images)

**`src/app.css`**
- Felt + mesh-hidden rule extended to `#app:has(.mg-shell)`, `#app:has(.splash)`, and
  `[data-testid=...]` for `life`, `cascade`, `stack`, `closer-screen`, `custom-deck`,
  `seed-setup`, `record`, `wheel-screen`. **Felt only** — no tabletop vignette overlay, so
  minigame copy sits straight on the tabletop (r28 lesson).
- `--cta-border: color-mix(in srgb, var(--ember) 52%, var(--bg))` (dark ember rim, was cream
  `#ffd9a0`); `--cta-shadow` matte (quiet lip + 1px dark foot, no top gloss, no bloom);
  `--glow-cta` neutralised. One change lifts every `.btn-primary` / `.mg-primary` /
  `.mg-primary-ink` CTA, including The Read.
- `.ethread-line` drop-shadow removed; `.ethread-cap` 6px brass pin (no halo), active pin 8px.

**`src/components/AgeGate.svelte`** — `.age-gate` overlay background navy → felt stack (own
copy: paper-fiber 192px, paper-tooth 512px, felt-espresso 256px, color-mix gold 7% over
`--bg`). Card → opaque matte cardstock (gold 6% over `--bg`), gold rim, groove lip, dark
foot; `::before/::after` washes deleted. Flame mark glow removed. Rule → solid brass hairline
+ matte gold diamond (no gradient, no diamond glow). Primary → shared CTA plate. Fact strip →
matte stamped tag, one line. Ember-breath animation deleted.

**`src/components/Splash.svelte`** — `.splash` + `.sample` → matte cardstock, gold rim,
groove lip, dark foot (same stock as the gate). Flame glow + 7s breathing removed. `.ember-cta`
→ shared CTA plate. Thread → brass hairline + matte diamond (no travelling sweep, no glow
hexes). File is now 0 hex / 0 rgb (was flagged by the colour lint).

**`src/components/minigames/minigame-shared.css`** — `.mg-exit` / `.mg-room-ghost` → carved
matte key with a gold serif chevron in the display italic voice (same key as The Read r28).
`.mg-meta` → display-serif italic 13.5px, no uppercase. `.mg-rule` serif 16.5px; `.mg-hint`
serif italic 13.5px; `.mg-line`, `.mg-goal`, `.mg-sub` serif (`.mg-goal` no uppercase).

**`src/components/minigames/BlindDraw.svelte`** — `<span class="stage mg-meta">` →
`phase mg-meta` (ends the `.stage` collision).

**`src/components/minigames/Cascade.svelte`** — `stage mg-panel intro/result` → `turn
mg-panel intro/result`; own `.begin` (135° gradient, #fff, 14px) → shared CTA plate
(`--cta-radius`, `--font-display`, `--cta-shadow`); `.bead.on` glow → matte.

**`src/components/setup/SetupHeader.svelte`** — `.resume` (999px pill, 120° ember-soft→ember
gradient, ember-soft border) → shared CTA plate (`--cta-bg / --cta-ink / --cta-radius 18px`).

**`src/components/CustomDeck.svelte`** — `.back`, `.who-btn`(.on), `.type-btn`, `.empty`,
`.empty-seal` → matte stock tiles, gold rim, groove lip; no gradient, no glow; 12px radius /
`--cta-radius`.

## Still ugly — deferred, ranked (not fixed this round)

1. **Deck chooser (setup):** cards sit over the hero illustration → low contrast; legend text
   over the art; dock overlaps the bottom card; deck pills clipped (`05-setup-chooser-open.png`).
2. **Browse:** plain brown card panel, clipped deck pills, gradient "Next" (`24-browse.png`).
3. **Games hub bottom:** the "Two phone" section + the room-store notice ("room store this
   build doesn't have"); GamesHub still holds 15 raw hexes → `games-frame-contract` red (`08-hub-bottom.png`).
4. **Closer ("Hold That Thought"):** the card keeps its neon gradient top edge + diamond,
   and the body copy is still sans (`closer-intro.png`, `closer-run.png`).
5. **Wishes and Record:** sans forms on felt (`25-wishes.png`, `29-record.png`).
6. **Play HUD:** small icons (`stage` captures).
7. **Desktop:** narrow column.
8. **Colour lint:** 23 files over the raw-colour baseline (was 25; AgeGate 0/0 and Splash
   0/0 now pass). Biggest: TowerPull rgb 17>16, ModePicker hex 6>5, PauseOverlay hex 1>0,
   SeedSetup rgb 7>3, SetupHeader hex 7>0 / rgb 5>0 (pre-existing), WarnBlock rgb 6>5.

## What is lagging behind the 10/10 criteria

- **Calibrated grades were not measured this round.** The Gemini gateway (`127.0.0.1:8788`)
  returns HTTP 402 (prepayment credits depleted), so no grades were produced. The last
  measured numbers stand (r27 The Read: play cardcraft 4.0/4.0, tabletop-shell 7.0/9.0;
  result 7.5/7.5, 8.0/8.5; gate 9.5 NOT met — corrected in r32, the earlier "9.5" note
  was wrong).
- **Gates red at HEAD, pre-existing (not from r29):**
  - `tests/games-frame-contract.test.mjs` — 1 fail: GamesHub introduces 15 raw hexes
    (`#24161c`, `#000`×4, `#1f1319`, `#6b5848`, `#f3dfba`, `#b98444`×2, `#1d1217`, `#251720`,
    `#2a1a22`). The app.css half passes.
  - `scripts/lint-color-tokens.mjs` — 23 files over baseline.
  - `npm run counts` — art drift (`--write` not run).
- **Three journey fixtures were stale against Dec-30/31 engine changes** (found by running
  them; all three deadlocked on logic, not CSS — fixed here, same assertions):
  - `blind-draw.journey.mjs`: drew the same stroke for shapes 1–3; the Dec-31 repeat-shape
    rule (`isRepeatShape`, score > 0.75) rejects shape 2. Now offsets the drawer strokes
    (dy 0.12 / 0.24). **41 ok, 0 fail.**
  - `life.journey.mjs`: `realIds` list frozen before The Read, Stack and Compliment Rally
    shipped — the new real games were counted as prompt tiles. List updated. **112 ok, 0 fail.**
  - `stack.journey.mjs`: win-run loop advanced to flat `(beat+1)*750` targets; since Dec 31
    the beats RAMP within an act (840→660 etc.), so the taps landed outside the hit window and
    the run stalled at beat 2. The loop now mirrors the ramp. **37 ok, 0 fail.**
- **Game breadth:** only The Read is a flagship; Tether and The Long Way Home are not built;
  the hub shelf split is not built; Pulse rooms still shows the "room store this build doesn't
  have" notice.
- **No S23 on-device run this round** (browser 360×780 @2x only).

## Checks run (r29 tree, build `index-1GsZF0RR.js`)

- `npm run build` **PASS** (`/c/tmp/r29-build4.log`): index JS 265,945 / 268,000 · total JS
  1,565,046 / 1,575,000 · total CSS 271,275 / 274,000 · payload 3,794,860 / 4,900,000 ·
  largest chunk 331,516 / 700,000 · `check-bundle-budget` PASS.
- `check:svelte` 0 errors · `lint-games` PASS · `registry-completeness` PASS ·
  `count-registry` PASS (16) · `the-read.test.mjs` 84 ok · `minigame-coach` 11 ok ·
  `closer.test` PASS · `hub-grammar.journey` PASS.
- Journeys against the rebuilt dist (`BASE=http://127.0.0.1:4403`): `the-read` 152 ok ·
  `closer` PASS · `blind-draw` 41 ok · `life` 112 ok · `stack` 37 ok · `cascade` 17 ok.
- Probes after: all minigame/Closer/Wishes/Custom/Record/Wheel intro & run screens
  `felt=YES mesh=none`; Splash `#app` felt=YES mesh=none; age gate overlay felt=YES; Setup,
  hub, Browse, Privacy, stage keep the warm Mesh orbs (`mesh=block`) as designed; zero page
  errors.
- `tests/games-frame-contract.test.mjs`: **1 fail** (GamesHub raw hexes, pre-existing).
- Not run: S23 device pass; calibrated scorecard (gate 402).
