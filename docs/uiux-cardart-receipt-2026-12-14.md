# Receipt — card-art treatment (board #8280, 2026-12-14)

Lane: pi-main-ember-uiux. Worktree `C:/Users/HP/repos/ember-cardart2`,
branch `uiux-card-art`, base gate `f07523e`. Awaiting sequencing.

Spec (muse-vm #8280, Fred GO): on-card art revealed with flip/deal-in;
art full-width at its real aspect (no crop), gold double frame, heat pips
on the art, deck eyebrow + serif title, text below, Done/Skip thumb-height.
Motion: deal-in flip, Ken Burns drift, gold shine sweep, rising embers,
3D tilt on drag/pointer, haptic on draw (APK). Tap art = fullscreen/TV
stage. Cards without staged art keep the current text card. Sideload-only
explicit-art rule unchanged.

## What shipped (`2a24d82`)

- **Treated mode (staged art only):** `CardArt` renders the keeper frame
  full-width at its natural aspect (`object-fit: contain`, replacing the
  old cover-crop letterbox), gold double frame (2px border + offset
  outline), 10 heat pips on the art matching the card level, deck eyebrow
  below the art, prompt below that (unchanged serif `.text`).
- **Motion:** deal-in rotateY flip on the art wrapper, Ken Burns drift on
  the image, looping shine sweep, 12 deterministic rising embers (same
  FNV hash as the motif tilt), pointer 3D tilt on the frame, `haptics.deal()`
  once per fresh card. Reduced motion kills every loop and the tilt.
- **Tap art → stage:** native `<dialog>` (top layer, so it escapes the
  card's overflow/backdrop-filter clip) with the same art contain-fitted
  and a 44px close button. Presses starting on the art no longer start a
  card swipe (they would retarget the click and kill tap-to-stage);
  swiping from the text area is unchanged.
- **Resolver fix (found during implementation):** staged filenames are
  short ids (`EXA-001.webp`) while deck records prefix them
  (`extreme-EXA-001`), and `art.ts` keyed only by the short form — so all
  195 staged frames silently missed and every card fell back to the
  procedural band. `art.ts` now normalises `extreme-` exactly as
  `build-art-registry.mjs` documents.
- **Unchanged:** no-art cards (motif / AdultMotion bands), PWA build
  (art manifest empty by construction), dock Next/Done + Skip (already
  48px), alt="" + aria-hidden decorative contract on every `<img>`.

## Evidence (provenance-exact: served chunk == dist in every run)

- `tests/card-art-treatment.journey.mjs` (new, APK-mode build): **PASS**,
  19 checks — treatment renders, image 512x384 loads, box ratio == natural
  ratio with `object-fit: contain`, gold double frame measured, pips 9/10
  at level 9, eyebrow `EXTREME`, prompt below art, deal/KenBurns/shine/
  embers present, pointer tilt `--tilt-y=9.2deg`, tap → stage opens with
  art loaded, close 44px, stage closes, dock Next/Skip 48px, no-art card
  keeps text card, reduced-motion loops off, zero page errors.
  Screenshot: `C:/tmp/card-art-treatment.png` (360x780, non-blank).
- `tests/adult-art.journey.mjs`: **PASS** (procedural path untouched).
- `tests/card-fit.journey.mjs`, `tests/consent-release.journey.mjs`: **PASS**.
- Units: cardart-alt, art-registry, lint-art, seed-art-guard,
  extreme-ingest-wiring all PASS; full `npm test` **exit 0**.
- `check:svelte`: no new diagnostics beyond baseline.
- PWA build re-verified art-free: 0 `.webp` in `dist/`,
  `scripts/assert-no-art.mjs` PASS. APK-mode build emits the 195 staged
  webps (expected — sideload only).

## Sequencing notes

- Files: `src/components/{Card,CardArt}.svelte`, `src/lib/{art,haptics}.ts`,
  `tests/card-art-treatment.journey.mjs`, this receipt + STATUS line.
- Native APK assembly (cap sync + gradle + sideload) stays with the
  landing lane's usual flow; the web APK-mode bundle above is what it
  packages. H3 long-form video stays parked per #8285.
