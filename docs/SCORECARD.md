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

