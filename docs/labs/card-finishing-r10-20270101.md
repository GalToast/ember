# Card finishing lab r10 — die-cut edge + pressed foil (2027-01-01)

Companion lab: `docs/labs/card-finishing-r10-20270101.html` (self-contained: before/after captures, injected CSS, grades).

## Why this lab

`docs/SCORECARD.md` puts the calibrated gate at ≥9.5 on `cardcraft` AND `tabletop-shell` on both probe-verified Gemini jurors; the last measured baseline was 8.5 / 8.5 (Dec 27, curious no-art stage on felt). Its "what closes the last 1.0 point" names (1) real metallic/letterpress finishing geometry and (2) die-cut card edge variance; baked normal/specular maps and last-mile CSS slices had been tried and reverted.

## Re-measure on live 2.9.47 (unmodified capture, official procedure)

- Capture: seeded `ember.night`, AgeGate confirm → Resume your night → Fullscreen, 360×780 @2x, wait 7 s (`C:/tmp/r10-scorecard/base.png`).
- Note: the seeded `curious-107` is not the card shown — the resumed night re-deals a level-3 ICE card from the curious deck (the Dec 27 capture behaved the same way). Both A/B captures landed on level-3 ICE cards.
- Grades (`C:/tmp/ember-scorecard-cal-r10-base.md`): `cardcraft` **7.5 / 8.0**; `tabletop-shell` **7.0 / 7.0** → gate NOT MET.
- Gaps the jurors now name: the bare `×` close (new since the stage-exit landed), the glossy HEAT pill, flat border/divider strokes, the background vignette reading digital.

## Experiment: CSS-only finishing slice (lab only, injected)

`C:/tmp/r10-scorecard/diecut.css`: die-cut corner variance + stacked-deck lip + worn foil nicks on `.card`; pressed-foil inner rule on `.sheet::before` (mask-composite gradient border); matte debossed `.lvl` cartouche; etched `.stage-exit` chip; debossed engraving filter (`drop-shadow` pair on `.plate-live .heat-engraving`).

| scope | live 2.9.47 | lab slice | delta |
|---|---|---|---|
| `cardcraft` | 7.5 / 8.0 | 7.5 / 7.5 | flat |
| `tabletop-shell` | 7.0 / 7.0 | **9.0 / 9.0** | +2.0 both jurors |

Gate still NOT MET (`C:/tmp/ember-scorecard-cal-r10-diecut.md`).

## Finding

- The shell scope responds strongly to matte / debossed / die-cut surface treatment: +2.0 on both jurors. The remaining named gaps are specific: the × chip still reads generic, borders/dividers are flat, the background vignette reads digital, the HEAT border is slightly glossy.
- The cardcraft scope does not move with CSS: it stays 7.5 / 7.5, matching the Dec 27 verdict that it needs real metallic/pressed geometry (baked maps or a canvas/WebGL lighting layer), not more blend modes.
- Caveat: the lab CSS replaced `.card`'s background-image layers, so the deck/heat wash was lost in the lab capture. A landing pass must restore the wash and put the worn-foil nicks on a separate overlay.

## Recommendation

Do not land the injected CSS as-is. If the owner wants the shell gain, land it as a proper slice: `.card` die-cut radius variance + stacked lip, `.sheet::before` foil rule, `.lvl` matte cartouche, `.stage-exit` etched chip — restore the `.card` wash, nicks as an overlay — then re-run the journey battery and grade the unmodified live capture with the calibrated scorecard. `cardcraft` stays gated on real finishing geometry: the larger design decision.
