# Card art pipeline

How card art gets from the writing/art lane into the app, and what gates it has to pass. Written
2026-11-26 after the gates landed; every number here was measured, and each one names the command that
re-measures it.

## The hand-off, in order

```
writing lane          art rig (Python)              repo                    app
-----------           ----------------              ----                    ---
prompt text    ───▶   scene .svg             ───▶   content/art/*.svg   ──▶ CardArt band
                      recipe .json                   content/recipes/*.json
                                     │
                                     ▼
                       1. npm run lint:art          (SVG conformance)
                       2. npm run lint:recipes      (recipe conformance + coverage)
                       3. npm run perf:art          (frame cost, desktop)
                       4. npm run perf:art:device   (frame cost, phone, needs adb forward)
```

The app consumes **recipes**, not per-card code: `src/lib/art-recipe.ts` turns a recipe into CSS custom
properties so all scenes share one motion grammar.

## 1. Art conformance — `npm run lint:art`

Scans `content/art/*.svg`. Per scene:

| rule | why |
|---|---|
| animate **transform/opacity only** | layout properties force reflow; paint-cost ones burn GPU on a phone |
| `prefers-reduced-motion` block that actually sets `animation: none` | present-but-decorative is not a fallback |
| `aria-hidden="true"` or `role="presentation"` | decorative art must not be announced |
| no `<script>`, inline handlers, or SMIL (`<animate>`/`<set>`) | motion must be declarative CSS so reduced-motion and measurement work |
| no external references | art must render offline (PWA, sideloaded APK) |
| no CSS `filter` | expensive paint |
| ≤ 120 KB, ≤ 400 elements per scene | bounds bundle size and per-scene cost |

Structure is brace-matched, not regex-matched: an early loose pattern matched 3 of 30 keyframe blocks
and would have reported a clean bill of health.

## 2. Recipe conformance — `npm run lint:recipes`

Scans `content/recipes/*.json` against `content/decks`. Validates shape, that every `card_id` names a
real card (orphans and duplicates fail), the heat rules below, and prints per-deck coverage.

| heat | allowed |
|---|---|
| 1–3 | no anatomy at all (`openness` 0, `cum` false) |
| 4–8 | implied/detail allowed, **no** `cum` |
| 9–10 | `cum` permitted where the card calls for it |

`pose` is enumerated against the rig's 12 poses (the engine maps it). `camera` and `envelope` are
checked as non-empty strings on purpose — the rig may add vocabulary, and a validator that fights the
artist gets switched off.

## 3–4. Frame cost — `npm run perf:art` / `perf:art:device`

Three states are sampled and compared: **band**, **animations off**, and a **trivial null control**
(one 8 px div). The control is what separates "the band is expensive" from "this environment is slow".

Measured 2026-11-26, S23 (SM-S911U), 3 × 6 s, 360×780 @ dpr 3:

| state | p50 | p95 |
|---|---|---|
| band | 8.3 ms | 8.4 ms |
| trivial control | 8.3 ms | 8.4 ms |

Refresh detected at 8.30 ms (120 Hz) ⇒ the band runs at **1.00 refreshes**, i.e. full panel rate, with
no measurable cost above a trivial animation.

Harness rules, each earned by a real failure:

- A run with **zero frames is not a slow run**, it is no measurement — filtered before any median, so
  `NaN` can never read as a verdict.
- The sampler is **time-capped on the Node side**; an in-page timer cannot fire if CDP dies.
- Refresh is the **fastest cadence any mode achieved**. "Animations off" can be the *slowest* run on a
  phone (panel dims, rAF falls to 24 Hz) and must not be mistaken for the panel period.
- Verdict refuses to speak when the WebView is not drawing, or when the band's own spread exceeds 40 %
  of its median.

### Device measurement prerequisites (learned the hard way)

- Debug APK only; release builds do not expose DevTools.
- `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>` (SDK adb; `ANDROID_ADB_SERVER_PORT`
  if the router port differs).
- The phone must be **plugged in**: `stay_on_while_plugged_in` only applies to charging devices, and on
  battery the panel drops to `state=DOZE` at `brt=0.0`, where rAF produces zero frames.
- A `NotificationShade` holding `mCurrentFocus` blocks the WebView surface; no adb command clears it
  (BACK, HOME, `cmd statusbar collapse`, force-stop + relaunch all fail). It needs a physical dismiss.

## Content rules that gate the pack

| gate | limit | measured on the 600-card drop |
|---|---|---|
| `TEXT_MAX` | 260 chars for extreme only; 160 for all other decks | 141 / 600 exceed |
| fit ceiling | 260 effective | 141 / 600 exceed |
| `type` field | required by schema | 600 / 600 missing |
| `soften` field | required on dare/challenge | 600 / 600 missing |

Measure with `npm run preflight:extreme`. A rule-based `type` derivation was **measured and rejected**:
`npm run analyze:typing` classifies 25.7 % imperative, 0.2 % question, **74.2 % ambiguous**, because
most prompts are third-person narrative. Types and soften variants must come from the lane that writes
the cards.

## Anatomy vocabulary

House style is anatomy-neutral for `spark`, `closer`, `slowburn`, `afterdark`, `curious`.
Owner decisions 2026-11-26 (board msg 1794520594080, 1794520594087) exempt **`extreme` and `inferno`**
only; `ANATOMY_EXEMPT_DECKS` in `scripts/lint-decks.mjs` is the single source, and
`tests/lint-decks-anatomy.test.mjs` asserts all five base decks still fail — one assertion per deck.
"Adult" is **not** the exemption key: afterdark, curious and inferno are all `adult: true`, and only
inferno is exempt.

## Gates wired into `npm test`

`lint-decks`, `lint-fit`, `lint-games`, `sw-cache`, `heat-ceiling`, `lint-art`, `lint-recipes`,
`anatomy-scoping`, `text-cap-scoping`, `quote-sense`, `preflight-extreme`, `frame-stats`, `art-recipe`, `analyze-typing`. The two
content scanners no-op loudly when `content/art` or `content/recipes` does not exist yet, so they can be
wired before any art lands.
