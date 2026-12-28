# Ember 10/10 scorecard (2026-12-27)

## Why `strict >= 9.5` on a full screen is not a ship gate

`C:/tmp/pathB-jury.py strict` grades a **whole interactive mobile screen** against "genuinely reads as a physical artisanal deck, not a mobile app skin". It penalizes the 18+ consent link, labelled 44px `Soften / Skip / Next` buttons, timer, turn indicator, and top-bar controls — all of which are functional/a11y requirements. Every live capture since 2026-12-27 has scored **4–7/10** under `strict` across Gemini 2.5 Flash, Gemini Flash Lite, GPT-5.2, Gemma-4, Nemotron, Qwen, and Command-A, including chrome-free stage mode and authored-art variants. The original **10/10** was measured on an isolated lab HTML card crop (`AB-CARD-CURIOUS-10-v12.html`) under a `cardcraft` rubric that explicitly accepts the app shell.

Two different objects were being graded with one ruler. This document defines the ruler.

## Official 10/10 gate

Grade **unmodified live captures** at 360×780 (no CSS injection, no chrome hiding) with `C:/tmp/ember-scorecard.py <tag> <capture.png>` (probe-verified `742 / cream / red` on both Gemini lanes):

| scope | what is graded | gate |
|---|---|---|
| `cardcraft` | the card object only: cotton-rag materiality, foil/deboss depth, deck identity, heat expression, composition, typography, illustration craft | **>= 9.5 on both jurors** |
| `tabletop-shell` | the surrounding shell/tabletop: matte opaque surfaces, pressed foil rules, absence of frosted glass/glowing gradient pills/drop-shadow UI layers, cohesive letterpress typography. **Functional accessible controls are REQUIRED and must NOT be penalized** — only glossy digital styling is penalized | **>= 9.5 on both jurors** |
| `strict` | whole-screen physical-deck critique | **directional critique only, not a ship gate** |

A capture is 10/10 when both `cardcraft` and `tabletop-shell` clear 9.5 on both jurors.

## Current measured baseline (`origin/master 22e6a44`)

| capture | `cardcraft` | `tabletop-shell` | `strict` |
|---|---|---|---|
| Curious no-art H6, chrome-free stage on felt (`C:/tmp/ember-scorecard-curious-h6.md`) | 7.0 / 7.0 | **7.0 / 7.0** | 5.5 / 6.0 |
| No-art engraved card on felt, stage mode (`C:/tmp/ember-scorecard-winner-stage.md`) | **7.5 / 7.5** | 5.5 / 5.0 | 5.5 / 5.0 |
| Final stage polish (`C:/tmp/ember-scorecard-stage5-final.md`) | 7.0 / 7.0 | 5.0 / 7.0 | 5.5 |
| Normal play with HUD (`C:/tmp/ember-scorecard-tex3-wb.md`) | 5.0 / 6.5 | 4.0 / 4.0 | 4.0 / 5.0 |

**Honest verdict: not yet 10/10.** Best live cardcraft is 7.5/7.5; best live shell is 7.0/7.0. The 2–3 missing points are consistent across all judges.

## What closes the remaining 2–3 points

1. **True metallic/letterpress finishing (cardcraft 7.5 → 9.5).** Jurors name flat gold gradients on the deck seal and vector linework lacking debossed bite. CSS `background-image` + `mix-blend-mode` cannot produce specular refraction; this needs real height/normal + roughness maps (or baked directional specular textures) applied to the engraving plates and deck seal.
2. **Lower sheet tactile depth (tabletop-shell 7.0 → 9.5).** The dark prompt sheet still reads as a flat black panel in stage mode. Give it a visible printed dark-cardstock grain, die-cut edge, and pressed inset frame (without the coarse halftone look of a high-contrast emboss overlay).
3. **Staged art selection loop.** `C:/tmp/anima-test/gen-select-loop.py` + `C:/tmp/select-loop-grade.py` auto-generate and rank object/silhouette copperplate variants; winner `sel-book-candle_00001_.png` scored 7.0/7.0 with zero anatomy complaints. Scaling the winning recipe across decks is owner-gated (explicit-art sideload-only gate holds).
4. **S23 @1.3 device verification** of the shipped delta before any 10/10 claim.

## Engineering gates are not the blocker

`origin/master 22e6a44`: 129/129 unit suites, 74 journeys (store-bound journeys with live room store), `check:types` 0 new, `check:svelte` 0/0, chunk budgets OK, `sw-cache` and `games-frame-contract` PASS, live two-phone rooms verified end-to-end.
